// Every file has its own `handler`; lib.rs calls them by full path, so the clash is fine.
#![allow(ambiguous_glob_reexports)]

pub mod cancel_order; // IX-06
pub mod delegate_market; // IX-02
pub mod delegate_trader; // IX-04
pub mod deposit; // IX-03
pub mod initialize_market; // IX-01
pub mod liquidate; // IX-07
pub mod place_order; // IX-05
pub mod set_session; // one-click trading
pub mod test_oracle; // localnet only
pub mod triggers; // take profit, stop loss
pub mod undelegate_trader; // IX-08
pub mod withdraw; // IX-09

pub use cancel_order::*;
pub use delegate_market::*;
pub use delegate_trader::*;
pub use deposit::*;
pub use initialize_market::*;
pub use liquidate::*;
pub use place_order::*;
pub use set_session::*;
pub use triggers::*;
pub use test_oracle::*;
pub use undelegate_trader::*;
pub use withdraw::*;
