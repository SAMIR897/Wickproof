//! IX-04 delegate_trader (Solana, trader). Implements REQ-08, REQ-09.
//! Moves the trader's own account onto MagicBlock so they can place orders there.
use crate::state::*;
use anchor_lang::prelude::*;
use ephemeral_rollups_sdk::anchor::delegate;
use ephemeral_rollups_sdk::cpi::DelegateConfig;

#[delegate]
#[derive(Accounts)]
pub struct DelegateTrader<'info> {
    #[account(mut)]
    pub trader: Signer<'info>,

    /// CHECK: the market, only used as a seed.
    pub market: UncheckedAccount<'info>,

    /// CHECK: REQ-08: the seeds include the signer, so only the owner can move their account
    /// (anyone else gets ConstraintSeeds).
    #[account(mut, del, seeds = [TRADER_SEED, market.key().as_ref(), trader.key().as_ref()], bump)]
    pub trader_account: UncheckedAccount<'info>,

    /// CHECK: which MagicBlock validator gets the account.
    pub validator: Option<UncheckedAccount<'info>>,
}

pub fn handler(ctx: Context<DelegateTrader>) -> Result<()> {
    let market = ctx.accounts.market.key();
    let trader = ctx.accounts.trader.key();
    ctx.accounts.delegate_trader_account(
        &ctx.accounts.trader,
        &[TRADER_SEED, market.as_ref(), trader.as_ref()],
        DelegateConfig {
            validator: ctx.accounts.validator.as_ref().map(|v| v.key()),
            ..Default::default()
        },
    )?;
    Ok(())
}
