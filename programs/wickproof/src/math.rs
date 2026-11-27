//! All the money math, as small pure functions so they are easy to read and test.
//! Spec "Terms" (section 1.7):
//!   profit or loss = size x (mark price - entry price), negative size for a short
//!   equity         = collateral + profit or loss
//!   value          = size x mark price
//!   unhealthy      = equity below value x maintenance margin
use crate::errors::WickError;
use crate::state::TraderAccount;
use anchor_lang::prelude::*;

/// Lots are 0.001 oz, so 1 oz = 1_000 lots.
pub const LOTS_PER_OZ: i128 = 1_000;
pub const BPS: u128 = 10_000;

/// USDC value of `lots` at `price` (both 6-decimal USD). 1 oz at $1,800 = 1_800_000_000.
pub fn notional(lots: u64, price: u64) -> u64 {
    (lots as u128 * price as u128 / LOTS_PER_OZ as u128) as u64
}

/// `rate_bps` of an amount. 10% of 1,800 USDC = 180 USDC.
pub fn apply_bps(amount: u64, rate_bps: u16) -> u64 {
    (amount as u128 * rate_bps as u128 / BPS) as u64
}

/// Unrealized profit or loss of a position at `mark`. Positive = profit.
pub fn pnl(position: i64, entry: u64, mark: u64) -> i64 {
    (position as i128 * (mark as i128 - entry as i128) / LOTS_PER_OZ) as i64
}

/// Collateral plus unrealized profit or loss. Can be negative.
pub fn equity(t: &TraderAccount, mark: u64) -> i64 {
    t.collateral as i64 + pnl(t.position, t.entry_price, mark)
}

/// REQ-27: the middle value of three prices.
pub fn median3(a: u64, b: u64, c: u64) -> u64 {
    a.max(b).min(a.min(b).max(c))
}

/// REQ-27: mark = middle of (oracle, book midpoint, last trade).
/// A value that does not exist yet (empty book side, no trade yet) is replaced by the oracle.
pub fn mark_price(oracle: u64, best_bid: Option<u64>, best_ask: Option<u64>, last_trade: u64) -> u64 {
    let mid = match (best_bid, best_ask) {
        (Some(b), Some(a)) => (b + a) / 2,
        _ => oracle,
    };
    let last = if last_trade == 0 { oracle } else { last_trade };
    median3(oracle, mid, last)
}

/// The biggest position the trader could reach if every one of their resting orders filled.
pub fn largest_reachable(position: i64, open_bid_lots: u64, open_ask_lots: u64) -> u64 {
    let if_bids_fill = (position as i128 + open_bid_lots as i128).unsigned_abs();
    let if_asks_fill = (position as i128 - open_ask_lots as i128).unsigned_abs();
    if_bids_fill.max(if_asks_fill) as u64
}

/// Initial margin the trader needs (REQ-19, REQ-31): initial rate x value of the largest
/// position they could reach.
pub fn initial_requirement(t: &TraderAccount, mark: u64, initial_margin_bps: u16) -> u64 {
    let lots = largest_reachable(t.position, t.open_bid_lots, t.open_ask_lots);
    apply_bps(notional(lots, mark), initial_margin_bps)
}

/// Maintenance margin of the open position (REQ-29).
pub fn maintenance_requirement(t: &TraderAccount, mark: u64, maintenance_margin_bps: u16) -> u64 {
    apply_bps(notional(t.position.unsigned_abs(), mark), maintenance_margin_bps)
}

/// The position is unhealthy when its equity is below its maintenance requirement.
pub fn is_unhealthy(t: &TraderAccount, mark: u64, maintenance_margin_bps: u16) -> bool {
    t.position != 0 && equity(t, mark) < maintenance_requirement(t, mark, maintenance_margin_bps) as i64
}

