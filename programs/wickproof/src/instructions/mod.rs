// Every file has its own `handler`; lib.rs calls them by full path, so the clash is fine.
#![allow(ambiguous_glob_reexports)]

pub mod deposit; // IX-03
pub mod initialize_market; // IX-01

pub use deposit::*;
pub use initialize_market::*;
