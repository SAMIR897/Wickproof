//! Order book helpers: keep each side sorted, best price first, then oldest first (REQ-11,
//! REQ-12). Bids: highest price at index 0. Asks: lowest price at index 0.
use crate::errors::WickError;
use crate::state::{Order, OrderBook, MAX_ORDERS_PER_SIDE};
use anchor_lang::prelude::*;

#[derive(AnchorSerialize, AnchorDeserialize, Clone, Copy, PartialEq, Eq, Debug)]
pub enum Side {
    Buy,
    Sell,
}

impl Side {
    /// +1 for a buy (position goes up), -1 for a sell.
    pub fn sign(self) -> i64 {
        match self {
            Side::Buy => 1,
            Side::Sell => -1,
        }
    }
    pub fn opposite(self) -> Side {
        match self {
            Side::Buy => Side::Sell,
            Side::Sell => Side::Buy,
        }
    }
}

impl OrderBook {
    /// The orders on one side (only the filled-in part of the array).
    pub fn side(&self, side: Side) -> &[Order] {
        match side {
            Side::Buy => &self.bids[..self.bid_count as usize],
            Side::Sell => &self.asks[..self.ask_count as usize],
        }
    }

    pub fn best_bid(&self) -> Option<u64> {
        self.side(Side::Buy).first().map(|o| o.price)
    }

    pub fn best_ask(&self) -> Option<u64> {
        self.side(Side::Sell).first().map(|o| o.price)
    }

    /// The array and count for one side, so it can be changed.
    fn side_mut(&mut self, side: Side) -> (&mut [Order; MAX_ORDERS_PER_SIDE], &mut u8) {
        match side {
            Side::Buy => (&mut self.bids, &mut self.bid_count),
            Side::Sell => (&mut self.asks, &mut self.ask_count),
        }
    }

    /// Put an order on the book in its sorted place. Same price goes behind the older ones.
    pub fn insert(&mut self, side: Side, order: Order) -> Result<()> {
        let (orders, count) = self.side_mut(side);
        let n = *count as usize;
        require!(n < MAX_ORDERS_PER_SIDE, WickError::BookFull); // REQ-23

        // First index where the new order is strictly better than the one there.
        let at = (0..n)
            .find(|&i| match side {
                Side::Buy => order.price > orders[i].price,
                Side::Sell => order.price < orders[i].price,
            })
            .unwrap_or(n);

        // Shift the worse orders one place down and drop the new one in.
        orders.copy_within(at..n, at + 1);
        orders[at] = order;
        *count += 1;
        Ok(())
    }

    /// Remove the order at `index` and close the gap.
    pub fn remove(&mut self, side: Side, index: usize) {
        let (orders, count) = self.side_mut(side);
        let n = *count as usize;
        orders.copy_within(index + 1..n, index);
        orders[n - 1] = Order::default();
        *count -= 1;
    }

    /// Find an order by its id. Returns which side it is on and where.
    pub fn find(&self, order_id: u64) -> Option<(Side, usize)> {
        for side in [Side::Buy, Side::Sell] {
            if let Some(i) = self.side(side).iter().position(|o| o.order_id == order_id) {
                return Some((side, i));
            }
        }
        None
    }

    /// Remove every order owned by `owner` (used by liquidation, REQ-35).
    /// Returns how many orders were removed.
    pub fn remove_all_of(&mut self, owner: &Pubkey) -> u8 {
        let mut removed = 0;
        for side in [Side::Buy, Side::Sell] {
            let mut i = 0;
            while i < self.side(side).len() {
                if self.side(side)[i].owner == *owner {
                    self.remove(side, i);
                    removed += 1;
                } else {
                    i += 1;
                }
            }
        }
        removed
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use bytemuck::Zeroable; // OrderBook::zeroed() = an empty book

    fn order(id: u64, price: u64) -> Order {
        Order { order_id: id, owner: Pubkey::default(), price, size: 1 }
    }

    #[test]
    fn req_11_req_12_best_price_then_oldest_first() {
        let mut book = OrderBook::zeroed();
        book.insert(Side::Sell, order(1, 1_802)).unwrap();
        book.insert(Side::Sell, order(2, 1_801)).unwrap();
        book.insert(Side::Sell, order(3, 1_801)).unwrap();
        let ids: Vec<u64> = book.side(Side::Sell).iter().map(|o| o.order_id).collect();
        assert_eq!(ids, vec![2, 3, 1]);

        book.insert(Side::Buy, order(4, 1_798)).unwrap();
        book.insert(Side::Buy, order(5, 1_799)).unwrap();
        assert_eq!(book.best_bid(), Some(1_799));
        assert_eq!(book.best_ask(), Some(1_801));
    }

    #[test]
    fn req_23_full_side_is_refused() {
        let mut book = OrderBook::zeroed();
        for i in 0..MAX_ORDERS_PER_SIDE as u64 {
            book.insert(Side::Buy, order(i, 1_700 + i)).unwrap();
        }
        assert!(book.insert(Side::Buy, order(99, 1_750)).is_err());
    }

    #[test]
    fn remove_and_find() {
        let mut book = OrderBook::zeroed();
        book.insert(Side::Buy, order(1, 10)).unwrap();
        book.insert(Side::Buy, order(2, 12)).unwrap();
        assert_eq!(book.find(1), Some((Side::Buy, 1)));
        book.remove(Side::Buy, 0);
        assert_eq!(book.find(1), Some((Side::Buy, 0)));
        assert_eq!(book.bid_count, 1);
    }
}
