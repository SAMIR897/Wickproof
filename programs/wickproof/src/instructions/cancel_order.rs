//! IX-06 cancel_order (MagicBlock, trader). Implements REQ-24 to REQ-26.
//! Removes what is left of one of your resting orders. Needs no price, so it works even
//! when the oracle is stale (REQ-26).
use crate::book::Side;
use crate::errors::WickError;
use crate::state::*;
use anchor_lang::prelude::*;

#[derive(Accounts)]
pub struct CancelOrder<'info> {
    /// The account's owner or their session key.
    pub signer: Signer<'info>,

    pub market: Account<'info, Market>,

    #[account(mut, seeds = [BOOK_SEED, market.key().as_ref()], bump)]
    pub book: AccountLoader<'info, OrderBook>,

    #[account(mut, seeds = [TRADER_SEED, market.key().as_ref(), trader_account.owner.as_ref()], bump = trader_account.bump)]
    pub trader_account: Account<'info, TraderAccount>,
}

#[event]
pub struct OrderCancelled {
    pub market: Pubkey,
    pub owner: Pubkey,
    pub order_id: u64,
}

pub fn handler(ctx: Context<CancelOrder>, order_id: u64) -> Result<()> {
    let mut book = ctx.accounts.book.load_mut()?;
    let trader = &mut ctx.accounts.trader_account;
    trader.check_signer(&ctx.accounts.signer.key(), Clock::get()?.unix_timestamp)?;

    let (side, index) = book.find(order_id).ok_or(WickError::NotOrderOwner)?;
    let order = book.side(side)[index];
    require_keys_eq!(order.owner, trader.key(), WickError::NotOrderOwner); // REQ-24

    book.remove(side, index); // REQ-25
    trader.open_orders -= 1;
    match side {
        Side::Buy => trader.open_bid_lots -= order.size,
        Side::Sell => trader.open_ask_lots -= order.size,
    }
    emit!(OrderCancelled { market: ctx.accounts.market.key(), owner: trader.key(), order_id });
    Ok(())
}

impl TraderAccount {
    /// Cancel every resting order of this account (liquidation, take profit, stop loss).
    pub fn cancel_all(&mut self, book: &mut OrderBook, key: &Pubkey) {
        book.remove_all_of(key);
        self.open_orders = 0;
        self.open_bid_lots = 0;
        self.open_ask_lots = 0;
    }
}
