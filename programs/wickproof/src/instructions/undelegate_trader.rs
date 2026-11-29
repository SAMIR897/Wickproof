//! IX-08 undelegate_trader (MagicBlock, trader). Implements REQ-37 to REQ-40.
//! Saves the trader's latest balance on Solana and hands the account back to this program,
//! so they can withdraw. Only allowed with no resting orders and no open position.
use crate::errors::WickError;
use crate::state::*;
use anchor_lang::prelude::*;
use ephemeral_rollups_sdk::consts::{MAGIC_CONTEXT_ID, MAGIC_PROGRAM_ID};
use ephemeral_rollups_sdk::ephem::{FoldableIntentBuilder, MagicIntentBundleBuilder};

#[derive(Accounts)]
pub struct UndelegateTrader<'info> {
    /// The account's owner or their session key.
    #[account(mut)]
    pub signer: Signer<'info>,

    /// CHECK: the market, only used as a seed.
    pub market: UncheckedAccount<'info>,

    /// REQ-37: the signer must be allowed to act for this account.
    #[account(mut, seeds = [TRADER_SEED, market.key().as_ref(), trader_account.owner.as_ref()], bump = trader_account.bump)]
    pub trader_account: Account<'info, TraderAccount>,

    /// CHECK: MagicBlock's program that schedules commits.
    #[account(address = MAGIC_PROGRAM_ID)]
    pub magic_program: UncheckedAccount<'info>,
    /// CHECK: MagicBlock's context account that holds scheduled commits.
    #[account(mut, address = MAGIC_CONTEXT_ID)]
    pub magic_context: UncheckedAccount<'info>,
}

pub fn handler(ctx: Context<UndelegateTrader>) -> Result<()> {
    let account = &ctx.accounts.trader_account;
    account.check_signer(&ctx.accounts.signer.key(), Clock::get()?.unix_timestamp)?;
    // An order or position left behind could never be filled or liquidated (red team 3 and 4).
    require!(account.open_orders == 0, WickError::HasOpenOrders); // REQ-38
    require!(account.position == 0, WickError::HasOpenPosition); // REQ-39

    // REQ-40: commit the latest collateral to Solana and give the account back.
    MagicIntentBundleBuilder::new(
        ctx.accounts.signer.to_account_info(),
        ctx.accounts.magic_context.to_account_info(),
        ctx.accounts.magic_program.to_account_info(),
    )
    .commit_and_undelegate(&[ctx.accounts.trader_account.to_account_info()])
    .build_and_invoke()?;
    Ok(())
}
