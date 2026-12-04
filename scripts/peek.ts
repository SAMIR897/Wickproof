// Prints both books and prices from the local rollup:  npx tsx scripts/peek.ts
import { Keypair } from "@solana/web3.js";
import { MARKETS } from "../app/src/chain/config";
import { WickproofClient } from "../app/src/chain/wickproof";

const c = new WickproofClient(Keypair.generate());
for (const m of MARKETS) {
  const [book, market, price] = await Promise.all([c.book(m), c.market(m), c.oraclePrice(m)]);
  const age = price ? Math.round(Date.now() / 1000 - price.publishTime) : "-";
  console.log(`\n${m.name}  oracle $${price?.price.toFixed(3)} (${age}s old)  last trade $${market?.lastTradePrice}  bad debt $${market?.badDebt}`);
  console.log("  asks", book.asks.slice(0, 4).map((o) => `${o.price} x ${o.size / 1000}oz`).join("  "));
  console.log("  bids", book.bids.slice(0, 4).map((o) => `${o.price} x ${o.size / 1000}oz`).join("  "));
}
