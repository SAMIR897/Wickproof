//! LOCALNET ONLY: a stand-in for Pyth, because a local validator has no Pyth prices.
//!
//! The admin creates one price account per feed on Solana, moves it onto MagicBlock, and a
//! local script then pushes a new price every second. The account uses the exact byte
//! layout of a Pyth PriceUpdateV2, so place_order and liquidate read it with the same code
//! as a real feed. A build without the `localnet` feature refuses all three instructions,
//! and oracle.rs would not accept these accounts anyway.
use crate::errors::WickError;
use crate::program::Wickproof;
use crate::state::*;
use anchor_lang::prelude::*;
use anchor_lang::system_program::{create_account, CreateAccount};
use ephemeral_rollups_sdk::anchor::delegate;
use ephemeral_rollups_sdk::cpi::DelegateConfig;

fn localnet_only() -> Result<()> {
    require!(cfg!(feature = "localnet"), WickError::TestOracleDisabled);
    Ok(())
}

// ---- create (Solana) ----

#[derive(Accounts)]
#[instruction(feed_id: [u8; 32])]
pub struct InitTestPrice<'info> {
    #[account(mut)]
    pub admin: Signer<'info>,
    /// CHECK: created here with the Pyth layout.
    #[account(mut, seeds = [TEST_PRICE_SEED, feed_id.as_ref()], bump)]
    pub price_account: UncheckedAccount<'info>,
    #[account(constraint = program.programdata_address()? == Some(program_data.key()))]
    pub program: Program<'info, Wickproof>,
    #[account(constraint = program_data.upgrade_authority_address == Some(admin.key()) @ WickError::NotUpgradeAuthority)]
    pub program_data: Account<'info, ProgramData>,
    pub system_program: Program<'info, System>,
}

pub fn init_handler(ctx: Context<InitTestPrice>, feed_id: [u8; 32]) -> Result<()> {
    localnet_only()?;
    let bump = [ctx.bumps.price_account];
    let seeds: &[&[u8]] = &[TEST_PRICE_SEED, feed_id.as_ref(), &bump];
    create_account(
        CpiContext::new_with_signer(
            ctx.accounts.system_program.key(),
            CreateAccount { from: ctx.accounts.admin.to_account_info(), to: ctx.accounts.price_account.to_account_info() },
            &[seeds],
        ),
        Rent::get()?.minimum_balance(TEST_PRICE_SPACE),
        TEST_PRICE_SPACE as u64,
        &crate::ID,
    )?;
    let mut data = ctx.accounts.price_account.try_borrow_mut_data()?;
    data[8..40].copy_from_slice(ctx.accounts.admin.key().as_ref()); // who may push prices
    data[40] = 1; // verification level: full
    data[41..73].copy_from_slice(&feed_id);
    Ok(())
}

// ---- move onto MagicBlock (Solana) ----

#[delegate]
#[derive(Accounts)]
#[instruction(feed_id: [u8; 32])]
pub struct DelegateTestPrice<'info> {
    #[account(mut)]
    pub admin: Signer<'info>,
    /// CHECK: the test price PDA.
    #[account(mut, del, seeds = [TEST_PRICE_SEED, feed_id.as_ref()], bump)]
    pub price_account: UncheckedAccount<'info>,
    /// CHECK: which MagicBlock validator gets the account.
    pub validator: Option<UncheckedAccount<'info>>,
}

pub fn delegate_handler(ctx: Context<DelegateTestPrice>, feed_id: [u8; 32]) -> Result<()> {
    localnet_only()?;
    ctx.accounts.delegate_price_account(
        &ctx.accounts.admin,
        &[TEST_PRICE_SEED, feed_id.as_ref()],
        DelegateConfig { validator: ctx.accounts.validator.as_ref().map(|v| v.key()), ..Default::default() },
    )?;
    Ok(())
}

// ---- push a price (MagicBlock) ----

#[derive(Accounts)]
pub struct PushTestPrice<'info> {
    pub authority: Signer<'info>,
    /// CHECK: a test price account; the stored authority is checked below.
    #[account(mut, owner = crate::ID)]
    pub price_account: UncheckedAccount<'info>,
}

/// `price` x 10^`exponent` = USD, like Pyth. Publish time is the rollup's clock.
pub fn push_handler(ctx: Context<PushTestPrice>, price: i64, exponent: i32) -> Result<()> {
    localnet_only()?;
    let now = Clock::get()?.unix_timestamp;
    let mut data = ctx.accounts.price_account.try_borrow_mut_data()?;
    require!(data.len() == TEST_PRICE_SPACE, WickError::WrongPriceFeed);
    require!(data[8..40] == ctx.accounts.authority.key().to_bytes(), WickError::NotAdmin);
    data[73..81].copy_from_slice(&price.to_le_bytes());
    data[89..93].copy_from_slice(&exponent.to_le_bytes());
    data[93..101].copy_from_slice(&now.to_le_bytes());
    Ok(())
}
