//! One-click trading. The owner approves a key kept in their browser, for up to 7 days. It can
//! place and cancel orders, set triggers and move the account back to Solana. It can never
//! withdraw: that always needs the owner's wallet. Works on Solana and on MagicBlock.
use crate::errors::WickError;
use crate::state::*;
use anchor_lang::prelude::*;

const MAX_SESSION_SECS: i64 = 7 * 86_400;

#[derive(Accounts)]
pub struct SetSession<'info> {
    pub owner: Signer<'info>,
    /// CHECK: the market, only used as a seed.
    pub market: UncheckedAccount<'info>,
    #[account(mut, seeds = [TRADER_SEED, market.key().as_ref(), owner.key().as_ref()], bump = trader_account.bump)]
    pub trader_account: Account<'info, TraderAccount>,
}

/// `expires` in the past (or 0) switches the session off.
pub fn handler(ctx: Context<SetSession>, session: Pubkey, expires: i64) -> Result<()> {
    // an hour of slack, because the two chains' clocks differ a little
    require!(expires <= Clock::get()?.unix_timestamp + MAX_SESSION_SECS + 3_600, WickError::SessionTooLong);
    ctx.accounts.trader_account.session = session;
    ctx.accounts.trader_account.session_expires = expires;
    Ok(())
}
