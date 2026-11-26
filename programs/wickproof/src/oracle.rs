//! Reading the market's Pyth price (REQ-21, REQ-30, REQ-50).
//!
//! A Pyth `PriceUpdateV2` account has this byte layout (the parts we use):
//!   [8..40]   write authority
//!   [41..73]  feed id (which asset this price is for)
//!   [73..81]  price, i64
//!   [93..101] publish time, i64 unix seconds
//! On MagicBlock, the pricing oracle keeps Pyth prices in the same layout.
//!
//! The account also has an exponent, but it is not used: on MagicBlock's devnet the silver feed
//! says 8 decimals while its price has 5. The market stores the right number instead
//! (`price_decimals`), set by the admin when the market is created.
use crate::errors::WickError;
use crate::state::Market;
use anchor_lang::prelude::*;

/// Pyth's receiver program on Solana.
pub const PYTH_RECEIVER: Pubkey = pubkey!("rec5EKMGg6MxZYaMdyBfgwp4d5rB9T1VQH5pJv5LtFJ");
/// MagicBlock's pricing oracle program (Pyth prices inside the rollup).
pub const MAGICBLOCK_PRICE_PROGRAM: Pubkey = pubkey!("PriCems5tHihc6UDXDjzjeawomAwBduWMGAi8ZUjppd");

/// Which programs may own a price account. In a localnet build the program also accepts the
/// test price accounts it writes itself (there is no Pyth on a local validator).
fn trusted_owner(owner: &Pubkey) -> bool {
    *owner == PYTH_RECEIVER
        || *owner == MAGICBLOCK_PRICE_PROGRAM
        || (cfg!(feature = "localnet") && *owner == crate::ID)
}

/// The market's oracle price in USD with 6 decimals. Refuses another asset's feed (REQ-50)
/// and a price older than the market's staleness limit (REQ-21, REQ-30).
pub fn read_price(price_account: &AccountInfo, market: &Market, now: i64) -> Result<u64> {
    require!(trusted_owner(price_account.owner), WickError::WrongPriceFeed);
    let data = price_account.try_borrow_data()?;
    require!(data.len() >= 101, WickError::WrongPriceFeed);
    require!(data[41..73] == market.feed_id, WickError::WrongPriceFeed);

    let price = i64::from_le_bytes(data[73..81].try_into().unwrap());
    let publish_time = i64::from_le_bytes(data[93..101].try_into().unwrap());
    require!(price > 0, WickError::StalePrice);
    require!(now - publish_time <= market.max_price_age_secs as i64, WickError::StalePrice);

    to_six_decimals(price as u64, market.price_decimals)
}

/// Convert a price with `decimals` decimals into 6-decimal USD.
pub fn to_six_decimals(price: u64, decimals: u8) -> Result<u64> {
    let value = if decimals <= 6 {
        (price as u128).checked_mul(10u128.pow(6 - decimals as u32))
    } else {
        Some(price as u128 / 10u128.pow(decimals as u32 - 6))
    };
    value.and_then(|v| u64::try_from(v).ok()).ok_or(error!(WickError::MathOverflow))
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn converts_decimals() {
        assert_eq!(to_six_decimals(180_000_000_000, 8).unwrap(), 1_800_000_000);
        assert_eq!(to_six_decimals(3_730_635, 3).unwrap(), 3_730_635_000); // real gold feed
        assert_eq!(to_six_decimals(4_382_101, 5).unwrap(), 43_821_010); // real silver feed
    }
}
