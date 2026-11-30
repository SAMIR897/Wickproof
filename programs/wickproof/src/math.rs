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

/// What one fill does to a position: `delta` lots (positive = bought, negative = sold) at `price`.
/// Returns (new position, new entry price, realized profit or loss).
///   - growing a position: entry becomes the size-weighted average (REQ-16)
///   - shrinking it: the closed part's profit or loss is realized (REQ-17)
///   - flipping sides: the new side's entry is the fill price
pub fn apply_fill(position: i64, entry: u64, delta: i64, price: u64) -> (i64, u64, i64) {
    let new_position = position + delta;
    let same_direction = position == 0 || (position > 0) == (delta > 0);
    if same_direction {
        let old = position.unsigned_abs() as u128;
        let add = delta.unsigned_abs() as u128;
        let avg = (old * entry as u128 + add * price as u128) / (old + add);
        return (new_position, avg as u64, 0);
    }
    let closed = position.unsigned_abs().min(delta.unsigned_abs()) as i64;
    let closed_signed = if position > 0 { closed } else { -closed };
    let realized = pnl(closed_signed, entry, price);
    let new_entry = if new_position == 0 {
        0
    } else if (new_position > 0) == (position > 0) {
        entry // only part of it was closed
    } else {
        price // flipped to the other side
    };
    (new_position, new_entry, realized)
}

/// Add a profit or take a loss from collateral. A loss bigger than the collateral leaves
/// collateral at zero and returns the shortfall, which the caller records as bad debt
/// (REQ-36, REQ-46: collateral never goes below zero).
pub fn settle(collateral: u64, realized: i64) -> (u64, u64) {
    if realized >= 0 {
        (collateral + realized as u64, 0)
    } else {
        let loss = realized.unsigned_abs();
        if loss > collateral {
            (0, loss - collateral)
        } else {
            (collateral - loss, 0)
        }
    }
}

impl TraderAccount {
    /// Apply one fill to this trader and settle any realized profit or loss. Drops the take
    /// profit and stop loss when the position closes or flips.
    /// Returns the shortfall (bad debt) if a loss was bigger than the collateral.
    pub fn fill(&mut self, delta: i64, price: u64) -> Result<u64> {
        require!(delta != 0, WickError::InvalidOrder);
        let (position, entry, realized) = apply_fill(self.position, self.entry_price, delta, price);
        let (collateral, shortfall) = settle(self.collateral, realized);
        if position.signum() != self.position.signum() {
            self.take_profit = 0;
            self.stop_loss = 0;
        }
        self.position = position;
        self.entry_price = entry;
        self.collateral = collateral;
        Ok(shortfall)
    }

    /// Has the mark reached the take profit or the stop loss?
    pub fn trigger_reached(&self, mark: u64) -> bool {
        let (up, down) = if self.position > 0 { (self.take_profit, self.stop_loss) } else { (self.stop_loss, self.take_profit) };
        self.position != 0 && ((up != 0 && mark >= up) || (down != 0 && mark <= down))
    }
}
