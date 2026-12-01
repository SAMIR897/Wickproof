//! Wickproof: gold and silver perps on Solana with an on-chain order book on MagicBlock,
//! where no single bad price can liquidate you.
//!
//! Where things run:
//!   Solana (base layer):  IX-01 create market, IX-02 move market to MagicBlock,
//!                         IX-03 deposit, IX-04 move account to MagicBlock, IX-09 withdraw
//!   MagicBlock rollup:    IX-05 place order, IX-06 cancel, IX-07 liquidate,
//!                         IX-08 move account back to Solana
//!
//! Who owns which part (spec section 2.1):
//!   Ansh    - order book + MagicBlock: book.rs, IX-02, IX-04, IX-05, IX-06, IX-08
//!   Samir   - mark price + liquidation: math.rs, oracle.rs, IX-07
//!   Prateek - markets, deposit, withdraw: state.rs, IX-01, IX-03, IX-09
use anchor_lang::prelude::*;
use ephemeral_rollups_sdk::anchor::ephemeral;

pub mod book;
pub mod errors;
pub mod instructions;
pub mod math;
pub mod oracle;
pub mod state;

use book::Side;
use instructions::*;

// The devnet program, and a separate one for the local test chain.
#[cfg(not(feature = "localnet"))]
declare_id!("3uYwfc8iU6C2BrEnormhc7DCLwHEg9vPW37WsEid8HcP");
#[cfg(feature = "localnet")]
declare_id!("BAodFLwFWvuwccUj1B2bGXcweTLfVxEDzkb8zXKfg2Nk");

#[ephemeral] // adds the instruction MagicBlock calls when an account comes back to Solana
#[program]
pub mod wickproof {
    use super::*;

    /// IX-01 (Solana, admin): create a market, its empty book and its USDC vault.
    pub fn initialize_market(ctx: Context<InitializeMarket>, name: [u8; 16], feed_id: [u8; 32], params: MarketParams) -> Result<()> {
        instructions::initialize_market::handler(ctx, name, feed_id, params)
    }

    /// IX-02 (Solana, admin): move the market and its book onto MagicBlock.
    pub fn delegate_market(ctx: Context<DelegateMarket>) -> Result<()> {
        instructions::delegate_market::handler(ctx)
    }

    /// IX-03 (Solana, trader): deposit USDC as collateral.
    pub fn deposit(ctx: Context<Deposit>, amount: u64) -> Result<()> {
        instructions::deposit::handler(ctx, amount)
    }

    /// IX-04 (Solana, trader): move your trader account onto MagicBlock.
    pub fn delegate_trader(ctx: Context<DelegateTrader>) -> Result<()> {
        instructions::delegate_trader::handler(ctx)
    }

    /// IX-05 (MagicBlock, trader): place a limit, post-only or market order. Makers being filled come in as
    /// remaining accounts.
    pub fn place_order<'info>(ctx: Context<'info, PlaceOrder<'info>>, side: Side, price: u64, size: u64, kind: OrderKind) -> Result<()> {
        instructions::place_order::handler(ctx, side, price, size, kind)
    }

    /// IX-06 (MagicBlock, trader): cancel one of your resting orders.
    pub fn cancel_order(ctx: Context<CancelOrder>, order_id: u64) -> Result<()> {
        instructions::cancel_order::handler(ctx, order_id)
    }

    /// (MagicBlock, trader): set or clear your take profit and stop loss.
    pub fn set_triggers(ctx: Context<SetTriggers>, take_profit: u64, stop_loss: u64) -> Result<()> {
        instructions::triggers::set_handler(ctx, take_profit, stop_loss)
    }

    /// (MagicBlock, anyone): close a position whose take profit or stop loss was reached.
    pub fn execute_trigger<'info>(ctx: Context<'info, ExecuteTrigger<'info>>) -> Result<()> {
        instructions::triggers::execute_handler(ctx)
    }

    /// (either chain, owner): let a browser key trade for you until `expires`.
    pub fn set_session(ctx: Context<SetSession>, session: Pubkey, expires: i64) -> Result<()> {
        instructions::set_session::handler(ctx, session, expires)
    }

    /// IX-07 (MagicBlock, any trader): take over an unhealthy position at the mark price.
    pub fn liquidate(ctx: Context<Liquidate>) -> Result<()> {
        instructions::liquidate::handler(ctx)
    }

    /// IX-08 (MagicBlock, trader): move your account back to Solana with its final balance.
    pub fn undelegate_trader(ctx: Context<UndelegateTrader>) -> Result<()> {
        instructions::undelegate_trader::handler(ctx)
    }

    /// IX-09 (Solana, trader): withdraw USDC.
    pub fn withdraw(ctx: Context<Withdraw>, amount: u64) -> Result<()> {
        instructions::withdraw::handler(ctx, amount)
    }

    // ---- localnet only: a stand-in for Pyth (see instructions/test_oracle.rs) ----

    pub fn init_test_price(ctx: Context<InitTestPrice>, feed_id: [u8; 32]) -> Result<()> {
        instructions::test_oracle::init_handler(ctx, feed_id)
    }

    pub fn delegate_test_price(ctx: Context<DelegateTestPrice>, feed_id: [u8; 32]) -> Result<()> {
        instructions::test_oracle::delegate_handler(ctx, feed_id)
    }

    pub fn push_test_price(ctx: Context<PushTestPrice>, price: i64, exponent: i32) -> Result<()> {
        instructions::test_oracle::push_handler(ctx, price, exponent)
    }
}
