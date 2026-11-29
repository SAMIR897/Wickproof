//! IX-05 place_order (MagicBlock, trader). Implements REQ-05, REQ-09 to REQ-23, REQ-27,
//! REQ-45 to REQ-50. The core use case.
//!
//! Steps:
//!   1. read the oracle price (fresh, right feed) and check the price band
//!   2. margin check: could the trader afford it if all of it filled?
//!   3. match against the other side, best price first, oldest first, at most 8 fills
//!   4. whatever is left rests on the book at the limit price (not for a market order)
//!
//! The maker accounts of the orders it fills come in as `remaining_accounts`.
use crate::book::Side;
use crate::errors::WickError;
use crate::math;
use crate::oracle;
use crate::state::*;
use anchor_lang::prelude::*;

#[derive(AnchorSerialize, AnchorDeserialize, Clone, Copy, PartialEq, Eq, Debug)]
pub enum OrderKind {
    /// Fill what crosses now, rest the remainder.
    Limit,
    /// Only rest. Refused if any of it would fill right away.
    PostOnly,
    /// Fill what crosses now, drop the remainder. `price` is the worst price accepted.
    Market,
    /// A market order that can only shrink your position, so it needs no extra margin.
    Close,
}

#[derive(Accounts)]
pub struct PlaceOrder<'info> {
    /// The account's owner or their session key (checked in the handler).
    pub signer: Signer<'info>,

    #[account(mut)]
    pub market: Account<'info, Market>,

    #[account(mut, seeds = [BOOK_SEED, market.key().as_ref()], bump)]
    pub book: AccountLoader<'info, OrderBook>,

    /// REQ-10: the signer must be allowed to trade for this account.
    #[account(mut, seeds = [TRADER_SEED, market.key().as_ref(), trader_account.owner.as_ref()], bump = trader_account.bump)]
    pub trader_account: Account<'info, TraderAccount>,

    /// CHECK: the market's Pyth price account, checked in oracle::read_price (REQ-50).
    pub price_feed: UncheckedAccount<'info>,
}

#[event]
pub struct OrderFilled {
    pub market: Pubkey,
    pub taker: Pubkey,
    pub maker: Pubkey,
    pub taker_side: Side,
    pub price: u64,
    pub size: u64,
    pub time: i64,
}

#[event]
pub struct OrderPlaced {
    pub market: Pubkey,
    pub owner: Pubkey,
    pub order_id: u64,
    pub side: Side,
    pub price: u64,
    pub size: u64,
}

pub fn handler<'info>(ctx: Context<'info, PlaceOrder<'info>>, side: Side, price: u64, size: u64, kind: OrderKind) -> Result<()> {
    require!(price > 0 && size > 0, WickError::InvalidOrder);
    let now = Clock::get()?.unix_timestamp;
    let market = &mut ctx.accounts.market;
    let taker = &mut ctx.accounts.trader_account;
    let taker_key = taker.key();
    taker.check_signer(&ctx.accounts.signer.key(), now)?;

    // 1. Oracle price: right feed (REQ-50), fresh (REQ-21). Then the price band (REQ-20).
    let oracle_price = oracle::read_price(&ctx.accounts.price_feed, market, now)?;
    let band = math::apply_bps(oracle_price, market.price_band_bps);
    require!(price.abs_diff(oracle_price) <= band, WickError::OutsidePriceBand);

    let mut book = ctx.accounts.book.load_mut()?;
    let mark = math::mark_price(oracle_price, book.best_bid(), book.best_ask(), market.last_trade_price);

    let mut size = size;
    if kind == OrderKind::Close {
        require!(taker.position.signum() == -side.sign(), WickError::NothingToClose);
        size = size.min(taker.position.unsigned_abs());
    } else {
        // 2. Margin check (REQ-19): count this order as if all of it filled.
        let mut if_all_filled = (**taker).clone();
        match side {
            Side::Buy => if_all_filled.open_bid_lots += size,
            Side::Sell => if_all_filled.open_ask_lots += size,
        }
        let needed = math::initial_requirement(&if_all_filled, mark, market.initial_margin_bps);
        require!(math::equity(taker, mark) >= needed as i64, WickError::InsufficientMargin);
    }

    if kind == OrderKind::PostOnly {
        let crosses = match side {
            Side::Buy => book.best_ask().is_some_and(|ask| ask <= price),
            Side::Sell => book.best_bid().is_some_and(|bid| bid >= price),
        };
        require!(!crosses, WickError::WouldCross);
    }

    // 3. Match against the other side of the book.
    let market_key = market.key();
    let matched = match_order(market, market_key, &mut book, taker, taker_key, ctx.remaining_accounts, side, price, size, now)?;
    let remaining = size - matched.filled;

    if matches!(kind, OrderKind::Market | OrderKind::Close) {
        require!(matched.filled > 0, WickError::NothingFilled);
        return Ok(());
    }

    // 4. Rest the remainder on the book (REQ-13), unless the 8-fill limit was hit (REQ-14).
    if remaining > 0 && !matched.hit_limit {
        let order_id = market.next_order_id;
        market.next_order_id += 1;
        book.insert(side, Order { order_id, owner: taker_key, price, size: remaining })?; // REQ-23
        taker.open_orders += 1;
        match side {
            Side::Buy => taker.open_bid_lots += remaining,
            Side::Sell => taker.open_ask_lots += remaining,
        }
        emit!(OrderPlaced { market: market_key, owner: taker_key, order_id, side, price, size: remaining });
    }
    Ok(())
}

pub struct Matched {
    pub filled: u64,
    pub hit_limit: bool,
}

/// Fill up to `size` lots against the other side of the book, no worse than `price`.
/// Used by place_order and by take profit / stop loss (execute_trigger).
#[allow(clippy::too_many_arguments)]
pub fn match_order(
    market: &mut Market,
    market_key: Pubkey,
    book: &mut OrderBook,
    taker: &mut TraderAccount,
    taker_key: Pubkey,
    makers: &[AccountInfo],
    side: Side,
    price: u64,
    size: u64,
    now: i64,
) -> Result<Matched> {
    let other = side.opposite();
    let mut remaining = size;
    let mut fills = 0;
    while remaining > 0 && fills < MAX_FILLS_PER_ORDER {
        let Some(best) = book.side(other).first().copied() else { break };
        let crosses = match side {
            Side::Buy => best.price <= price,
            Side::Sell => best.price >= price,
        };
        if !crosses {
            break;
        }
        require_keys_neq!(best.owner, taker_key, WickError::SelfTrade); // REQ-22

        // REQ-11: fill at the resting order's price, as much as both sides allow.
        let fill_size = remaining.min(best.size);
        let fill_price = best.price;

        // The maker's side of the fill.
        let maker_info = makers.iter().find(|a| a.key() == best.owner).ok_or(WickError::WrongMakerAccount)?;
        let mut maker = load_trader(maker_info, &market_key)?;
        let maker_shortfall = maker.fill(other.sign() * fill_size as i64, fill_price)?; // REQ-15
        match other {
            Side::Buy => maker.open_bid_lots -= fill_size,
            Side::Sell => maker.open_ask_lots -= fill_size,
        }
        if fill_size == best.size {
            book.remove(other, 0);
            maker.open_orders -= 1;
        } else {
            match other {
                Side::Buy => book.bids[0].size -= fill_size,
                Side::Sell => book.asks[0].size -= fill_size,
            }
        }
        save_trader(maker_info, &maker)?;

        // The taker's side of the fill (REQ-15 to REQ-17).
        let taker_shortfall = taker.fill(side.sign() * fill_size as i64, fill_price)?;

        market.bad_debt += maker_shortfall + taker_shortfall;
        market.last_trade_price = fill_price; // REQ-18
        emit!(OrderFilled {
            market: market_key,
            taker: taker_key,
            maker: best.owner,
            taker_side: side,
            price: fill_price,
            size: fill_size,
            time: now,
        });
        remaining -= fill_size;
        fills += 1;
    }
    Ok(Matched { filled: size - remaining, hit_limit: fills == MAX_FILLS_PER_ORDER })
}

/// Read a maker's trader account passed in `remaining_accounts`, checking it is really one
/// of ours and in this market.
pub fn load_trader(info: &AccountInfo, market: &Pubkey) -> Result<TraderAccount> {
    require_keys_eq!(*info.owner, crate::ID, WickError::WrongMakerAccount);
    require!(info.is_writable, WickError::WrongMakerAccount);
    let data = info.try_borrow_data()?;
    let account = TraderAccount::try_deserialize(&mut &data[..])?;
    require_keys_eq!(account.market, *market, WickError::WrongMakerAccount);
    Ok(account)
}

/// Write a maker's trader account back.
pub fn save_trader(info: &AccountInfo, account: &TraderAccount) -> Result<()> {
    let mut data = info.try_borrow_mut_data()?;
    account.try_serialize(&mut &mut data[..])
}
