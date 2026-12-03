// Creates everything after a deploy. Safe to run again: it skips what already exists.
//   1. test USDC mint                     3. IX-01 create both markets, IX-02 move them onto MagicBlock
//   2. test price accounts (localnet)     4. fund the bots and move their accounts onto MagicBlock
import { BN } from "@coral-xyz/anchor";
import { PublicKey } from "@solana/web3.js";
import { createMint } from "@solana/spl-token";
import { writeFileSync } from "node:fs";
import { CLUSTER, ER_VALIDATOR, MARKETS, PROGRAM_ID, SETTINGS, type MarketInfo } from "../app/src/chain/config";
import { WickproofClient, hexBytes, marketPda, nameBytes, testPricePda } from "../app/src/chain/wickproof";
import { base, giveSol, key, mintFile, mintUsdc, readMint, sleep } from "./common";
import { BOTS } from "./bots-config";

const local = CLUSTER === "localnet";
const admin = key("admin");
const client = new WickproofClient(admin);
const programData = PublicKey.findProgramAddressSync([PROGRAM_ID.toBuffer()], new PublicKey("BPFLoaderUpgradeab1e11111111111111111111111"))[0];

async function main() {
  console.log(CLUSTER, "admin", admin.publicKey.toBase58());
  if (local) await giveSol(admin, admin.publicKey, 100);

  // 1. Test USDC.
  let usdcMint = readMint();
  const existing = await base.getAccountInfo(usdcMint);
  if (!existing || existing.data.length !== 82) {
    usdcMint = await createMint(base, admin, admin.publicKey, null, 6);
    writeFileSync(mintFile, JSON.stringify({ usdcMint: usdcMint.toBase58() }, null, 2) + "\n");
  }
  console.log("test USDC", usdcMint.toBase58());

  for (const m of MARKETS) {
    const feedId = hexBytes(m.feedId);

    // 2. Localnet has no Pyth, so a test price account stands in for it.
    if (local && !(await base.getAccountInfo(testPricePda(m)))) {
      await client.sendBase([
        await client.baseProgram.methods.initTestPrice(feedId).accountsPartial({ admin: admin.publicKey, programData }).instruction(),
        await client.baseProgram.methods.delegateTestPrice(feedId).accountsPartial({ admin: admin.publicKey, validator: ER_VALIDATOR }).instruction(),
      ]);
      await pushPrice(m.startPrice, m);
    }

    // 3. IX-01 + IX-02.
    if (!(await base.getAccountInfo(marketPda(m)))) {
      await client.sendBase([
        await client.baseProgram.methods
          .initializeMarket(nameBytes(m.name), feedId, { ...SETTINGS, priceDecimals: m.priceDecimals })
          .accountsPartial({ admin: admin.publicKey, usdcMint, programData })
          .instruction(),
        await client.baseProgram.methods
          .delegateMarket()
          .accountsPartial({ admin: admin.publicKey, market: marketPda(m), validator: ER_VALIDATOR })
          .instruction(),
      ]);
    }
    console.log(m.name, marketPda(m).toBase58());
  }

  // 4. The bots, each with test USDC in both markets.
  for (const [name, usdc] of Object.entries(BOTS)) {
    const bot = new WickproofClient(key(name));
    for (const m of MARKETS) {
      const where = await bot.location(m);
      if (where === "magicblock") continue;
      await giveSol(admin, bot.me, 0.03);
      if (where === "none") {
        if ((await bot.usdcBalance(usdcMint)) < usdc) await mintUsdc(admin, usdcMint, bot.me, usdc);
        await bot.depositAndDelegate(m, usdcMint, usdc);
      } else await bot.sendBase(await bot.startTradingIxs(m));
    }
    console.log(`bot ${name} ready (${usdc.toLocaleString()} test USDC per market)`);
  }

  for (const m of MARKETS) while (!(await client.market(m))) await sleep(500);
  console.log("Setup done.");
  process.exit(0); // open websockets would keep it running
}

/** Push a test price on the local rollup. */
async function pushPrice(usd: number, m: MarketInfo) {
  const ix = await client.erProgram.methods
    .pushTestPrice(new BN(Math.round(usd * 1e8)), -8)
    .accountsPartial({ authority: admin.publicKey, priceAccount: testPricePda(m) })
    .instruction();
  for (let tries = 0; ; tries++) {
    try {
      return await client.sendEr([ix]);
    } catch (e) {
      if (tries > 20) throw e;
      await sleep(500); // the rollup may still be copying the account
    }
  }
}

main().catch((e) => {
  console.error(e);
  if (e.logs) console.error(e.logs.join("\n"));
  process.exit(1);
});
