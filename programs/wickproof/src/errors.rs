//! One named error per refusal in the spec. The REQ each one implements is next to it.
use anchor_lang::prelude::*;

#[error_code]
pub enum WickError {
    #[msg("Only the program's upgrade authority can create a market")]
    NotUpgradeAuthority, // REQ-01
    #[msg("Maintenance margin must be below initial margin, and all rates must be sensible")]
    InvalidMargin, // REQ-03
    #[msg("Only the market's admin can do this")]
    NotAdmin, // REQ-04
    #[msg("Equity would be below the initial margin needed if all your orders filled")]
    InsufficientMargin, // REQ-19
    #[msg("Price is more than the price band away from the oracle price")]
    OutsidePriceBand, // REQ-20
    #[msg("The oracle price is too old")]
    StalePrice, // REQ-21, REQ-30
    #[msg("This order would fill against your own resting order")]
    SelfTrade, // REQ-22
    #[msg("That side of the book is full")]
    BookFull, // REQ-23
    #[msg("This price account is not the market's own Pyth feed")]
    WrongPriceFeed, // REQ-50
    #[msg("You can only cancel your own orders")]
    NotOrderOwner, // REQ-24
    #[msg("The position is healthy and cannot be liquidated")]
    PositionHealthy, // REQ-29
    #[msg("The liquidator would be below initial margin after taking over the position")]
    LiquidatorUnderMargin, // REQ-31
    #[msg("Close or cancel all resting orders first")]
    HasOpenOrders, // REQ-38
    #[msg("Close your position first")]
    HasOpenPosition, // REQ-39
    #[msg("Withdrawal is more than your collateral")]
    InsufficientCollateral, // REQ-43
    #[msg("Size and price must be above zero")]
    InvalidOrder,
    #[msg("A maker account passed in does not match the order on the book")]
    WrongMakerAccount,
    #[msg("A liquidator cannot liquidate their own account")]
    SelfLiquidation,
    #[msg("Amount must be above zero")]
    ZeroAmount,
    #[msg("Number too large")]
    MathOverflow,
    #[msg("The local test oracle is only available in localnet builds")]
    TestOracleDisabled,
    #[msg("Only the account owner or their active session key can do this")]
    NotAuthorized,
    #[msg("A post-only order must not fill right away")]
    WouldCross,
    #[msg("You have no position on that side to close")]
    NothingToClose,
    #[msg("Nothing on the book at that price")]
    NothingFilled,
    #[msg("The mark price has not reached this take profit or stop loss")]
    TriggerNotReached,
    #[msg("Take profit and stop loss must be on the right sides of the mark price")]
    InvalidTrigger,
    #[msg("A session can last at most 7 days")]
    SessionTooLong,
}
