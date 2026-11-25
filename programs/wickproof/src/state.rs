//! The accounts Wickproof stores (spec section 1.8).
//!
//! Units used everywhere:
//!   - USDC amounts: 6 decimals (1_000_000 = $1)
//!   - prices: USD with 6 decimals ($1,800 = 1_800_000_000)
//!   - sizes: lots of 0.001 oz (1 oz = 1_000 lots)
//!   - rates: basis points (100 = 1%)
use crate::errors::WickError;
use anchor_lang::prelude::*;

pub const MAX_ORDERS_PER_SIDE: usize = 32;
pub const MAX_FILLS_PER_ORDER: usize = 8;

pub const MARKET_SEED: &[u8] = b"market";
pub const BOOK_SEED: &[u8] = b"book";
pub const TRADER_SEED: &[u8] = b"trader";
pub const VAULT_SEED: &[u8] = b"vault";
pub const TEST_PRICE_SEED: &[u8] = b"test_price";

/// One market, such as XAU-PERP. PDA ["market", name].
/// Created by IX-01, moved to MagicBlock by IX-02, changed by IX-05 and IX-07.
#[account]
#[derive(InitSpace)]
pub struct Market {
    pub admin: Pubkey,
    pub name: [u8; 16],               // "XAU-PERP" or "XAG-PERP", padded with zeros
    pub feed_id: [u8; 32],            // the Pyth feed, set once
    pub usdc_mint: Pubkey,
    pub vault: Pubkey,
    pub initial_margin_bps: u16,      // 1000 = 10%
    pub maintenance_margin_bps: u16,  // 500 = 5%
    pub liquidation_penalty_bps: u16, // 100 = 1%
    pub price_band_bps: u16,          // 200 = 2%
    pub max_price_age_secs: u32,      // 60
    pub last_trade_price: u64,        // 0 until the first fill
    pub bad_debt: u64,
    pub next_order_id: u64,
    pub price_decimals: u8,           // decimals of this market's price feed (gold 3, silver 5)
    pub bump: u8,
}

/// One resting order on the book.
#[zero_copy]
#[derive(Default, Debug, PartialEq)]
pub struct Order {
    pub order_id: u64,
    pub owner: Pubkey, // the trader account that placed it
    pub price: u64,    // USD, 6 decimals
    pub size: u64,     // lots of 0.001 oz still open
}

/// The order book of one market. PDA ["book", market].
/// Created by IX-01, moved to MagicBlock by IX-02, changed by IX-05, IX-06 and IX-07.
///
/// Both sides are kept sorted: the best price is at index 0, and orders with the same price
/// are in the order they arrived (oldest first). It is "zero copy" because it is big (~3.6 KB):
/// the program reads it in place instead of copying it onto the small stack.
#[account(zero_copy)]
#[repr(C)]
pub struct OrderBook {
    pub market: Pubkey,
    pub bids: [Order; MAX_ORDERS_PER_SIDE], // highest price first
    pub asks: [Order; MAX_ORDERS_PER_SIDE], // lowest price first
    pub bid_count: u8,
    pub ask_count: u8,
    pub bump: u8,
    pub _padding: [u8; 5],
}

/// One trader in one market. PDA ["trader", market, owner].
/// Created by IX-03, moved to MagicBlock by IX-04, back to Solana by IX-08.
/// Changed by IX-03, IX-05, IX-06, IX-07 and IX-09.
#[account]
#[derive(InitSpace)]
pub struct TraderAccount {
    pub owner: Pubkey,
    pub market: Pubkey,
    pub collateral: u64,    // USDC, 6 decimals
    pub position: i64,      // lots, positive = long, negative = short
    pub entry_price: u64,   // average price of the open position
    pub open_orders: u8,    // how many resting orders this trader has
    pub open_bid_lots: u64, // lots waiting on the bid side (for the margin check)
    pub open_ask_lots: u64, // lots waiting on the ask side
    pub take_profit: u64,   // close the position when the mark reaches this price (0 = not set)
    pub stop_loss: u64,
    pub session: Pubkey,    // a browser key that may trade for the owner, but never withdraw
    pub session_expires: i64,
    pub bump: u8,
}

impl TraderAccount {
    /// The owner can always sign. Their session key can too, until it expires.
    pub fn check_signer(&self, signer: &Pubkey, now: i64) -> Result<()> {
        let session_ok = *signer == self.session && self.session != Pubkey::default() && now < self.session_expires;
        require!(*signer == self.owner || session_ok, WickError::NotAuthorized);
        Ok(())
    }
}

/// LOCALNET ONLY. A price account the program writes itself, in the same byte layout as a
/// Pyth `PriceUpdateV2`, so the rest of the program reads it exactly like a real Pyth price.
/// On devnet and mainnet the program does not accept it (see oracle.rs).
/// PDA ["test_price", feed_id]. Not an Anchor account: oracle.rs reads it by byte offset.
pub const TEST_PRICE_SPACE: usize = 134; // the size of a real PriceUpdateV2
