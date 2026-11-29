//! IX-07 liquidate (MagicBlock, any trader). Implements REQ-27 to REQ-36, REQ-45 to REQ-47,
//! REQ-50. The second core use case.
//!
//! An unhealthy position (equity below maintenance margin at the three-price mark) moves
//! whole to the liquidator at the mark price, and the owner pays a 1% penalty.
use crate::errors::WickError;
use crate::math;
use crate::oracle;
use crate::state::*;
use anchor_lang::prelude::*;

#[derive(Accounts)]
pub struct Liquidate<'info> {
    pub liquidator: Signer<'info>,

    #[account(mut)]
    pub market: Account<'info, Market>,

    #[account(mut, seeds = [BOOK_SEED, market.key().as_ref()], bump)]
    pub book: AccountLoader<'info, OrderBook>,

    /// REQ-28: any trader with an account in this market can liquidate.
    #[account(mut, seeds = [TRADER_SEED, market.key().as_ref(), liquidator.key().as_ref()], bump = liquidator_account.bump)]
    pub liquidator_account: Account<'info, TraderAccount>,

    /// The unhealthy trader. Must be a different account from the liquidator's.
    #[account(
        mut,
        seeds = [TRADER_SEED, market.key().as_ref(), target_account.owner.as_ref()],
        bump = target_account.bump,
        constraint = target_account.key() != liquidator_account.key() @ WickError::SelfLiquidation
    )]
    pub target_account: Account<'info, TraderAccount>,

    /// CHECK: the market's Pyth price account, checked in oracle::read_price (REQ-50).
    pub price_feed: UncheckedAccount<'info>,
}

#[event]
pub struct Liquidated {
    pub market: Pubkey,
    pub target: Pubkey,
    pub liquidator: Pubkey,
    pub position: i64,
    pub mark: u64,
    pub penalty: u64,
    pub bad_debt: u64,
    pub time: i64,
}

pub fn handler(ctx: Context<Liquidate>) -> Result<()> {
    let now = Clock::get()?.unix_timestamp;
    let market = &mut ctx.accounts.market;
    let target = &mut ctx.accounts.target_account;
    let liquidator = &mut ctx.accounts.liquidator_account;
    let mut book = ctx.accounts.book.load_mut()?;

    // REQ-27 / REQ-30 / REQ-50: the three-price mark, with a fresh oracle from the right feed.
    let oracle_price = oracle::read_price(&ctx.accounts.price_feed, market, now)?;
    let mark = math::mark_price(oracle_price, book.best_bid(), book.best_ask(), market.last_trade_price);

    // REQ-29: only unhealthy positions.
    require!(math::is_unhealthy(target, mark, market.maintenance_margin_bps), WickError::PositionHealthy);

    // REQ-35: cancel all the owner's resting orders.
    let target_key = target.key();
    target.cancel_all(&mut book, &target_key);

    // REQ-32 / REQ-33: the whole position moves to the liquidator at the mark price, and the
    // owner's profit or loss is settled at that price. REQ-36: a loss bigger than the
    // collateral becomes bad debt.
    let position = target.position;
    let target_shortfall = target.fill(-position, mark)?;
    let liquidator_shortfall = liquidator.fill(position, mark)?;
    market.bad_debt += target_shortfall + liquidator_shortfall;

    // REQ-34: penalty = position value x penalty rate, limited to what the owner has left.
    let value = math::notional(position.unsigned_abs(), mark);
    let penalty = math::apply_bps(value, market.liquidation_penalty_bps).min(target.collateral);
    target.collateral -= penalty;
    liquidator.collateral += penalty;

    // REQ-31: the liquidator must still meet initial margin after taking over.
    let needed = math::initial_requirement(liquidator, mark, market.initial_margin_bps);
    require!(math::equity(liquidator, mark) >= needed as i64, WickError::LiquidatorUnderMargin);

    emit!(Liquidated {
        market: market.key(),
        target: target_key,
        liquidator: liquidator.key(),
        position,
        mark,
        penalty,
        bad_debt: target_shortfall,
        time: now,
    });
    Ok(())
}
