//! Take profit and stop loss (MagicBlock).
//!
//! `set_triggers` stores the two prices on the trader account. When the mark price reaches one,
//! anyone can call `execute_trigger` to close the position against the book. They use the same
//! three-price mark as liquidation, so one bad oracle print can't fire a stop either.
use super::place_order::match_order;
use crate::book::Side;
use crate::errors::WickError;
use crate::math;
use crate::oracle;
use crate::state::*;
use anchor_lang::prelude::*;

#[derive(Accounts)]
pub struct SetTriggers<'info> {
    pub signer: Signer<'info>,
    pub market: Account<'info, Market>,
    #[account(seeds = [BOOK_SEED, market.key().as_ref()], bump)]
    pub book: AccountLoader<'info, OrderBook>,
    #[account(mut, seeds = [TRADER_SEED, market.key().as_ref(), trader_account.owner.as_ref()], bump = trader_account.bump)]
    pub trader_account: Account<'info, TraderAccount>,
    /// CHECK: the market's Pyth price account, checked in oracle::read_price.
    pub price_feed: UncheckedAccount<'info>,
}

/// Zero clears a trigger.
pub fn set_handler(ctx: Context<SetTriggers>, take_profit: u64, stop_loss: u64) -> Result<()> {
    let now = Clock::get()?.unix_timestamp;
    let market = &ctx.accounts.market;
    let trader = &mut ctx.accounts.trader_account;
    trader.check_signer(&ctx.accounts.signer.key(), now)?;
    trader.take_profit = take_profit;
    trader.stop_loss = stop_loss;
    if take_profit != 0 || stop_loss != 0 {
        require!(trader.position != 0, WickError::InvalidTrigger);
        let book = ctx.accounts.book.load()?;
        let oracle_price = oracle::read_price(&ctx.accounts.price_feed, market, now)?;
        let mark = math::mark_price(oracle_price, book.best_bid(), book.best_ask(), market.last_trade_price);
        require!(!trader.trigger_reached(mark), WickError::InvalidTrigger); // it would fire at once
    }
    Ok(())
}

#[derive(Accounts)]
pub struct ExecuteTrigger<'info> {
    /// Anyone.
    pub caller: Signer<'info>,
    #[account(mut)]
    pub market: Account<'info, Market>,
    #[account(mut, seeds = [BOOK_SEED, market.key().as_ref()], bump)]
    pub book: AccountLoader<'info, OrderBook>,
    #[account(mut, seeds = [TRADER_SEED, market.key().as_ref(), trader_account.owner.as_ref()], bump = trader_account.bump)]
    pub trader_account: Account<'info, TraderAccount>,
    /// CHECK: the market's Pyth price account, checked in oracle::read_price.
    pub price_feed: UncheckedAccount<'info>,
}

#[event]
pub struct TriggerExecuted {
    pub market: Pubkey,
    pub owner: Pubkey,
    pub side: Side,
    pub size: u64,
    pub mark: u64,
    pub time: i64,
}

pub fn execute_handler<'info>(ctx: Context<'info, ExecuteTrigger<'info>>) -> Result<()> {
    let now = Clock::get()?.unix_timestamp;
    let market = &mut ctx.accounts.market;
    let trader = &mut ctx.accounts.trader_account;
    let trader_key = trader.key();
    let market_key = market.key();
    let mut book = ctx.accounts.book.load_mut()?;

    let oracle_price = oracle::read_price(&ctx.accounts.price_feed, market, now)?;
    let mark = math::mark_price(oracle_price, book.best_bid(), book.best_ask(), market.last_trade_price);
    require!(trader.trigger_reached(mark), WickError::TriggerNotReached);

    // The owner's own resting orders would get in the way (REQ-22), so they go first.
    trader.cancel_all(&mut book, &trader_key);

    // Close at any price inside the band. If the book is too thin, the rest closes next time.
    let band = math::apply_bps(oracle_price, market.price_band_bps);
    let (side, worst) = if trader.position > 0 { (Side::Sell, oracle_price - band) } else { (Side::Buy, oracle_price + band) };
    let size = trader.position.unsigned_abs();
    let matched = match_order(market, market_key, &mut book, trader, trader_key, ctx.remaining_accounts, side, worst, size, now)?;
    require!(matched.filled > 0, WickError::NothingFilled);
    emit!(TriggerExecuted { market: market_key, owner: trader_key, side, size: matched.filled, mark, time: now });
    Ok(())
}
