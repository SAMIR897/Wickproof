//! IX-02 delegate_market (Solana, admin). Implements REQ-04, REQ-05.
//! Moves the market and its order book onto the MagicBlock rollup, where orders are placed.
use crate::errors::WickError;
use crate::state::*;
use anchor_lang::prelude::*;
use ephemeral_rollups_sdk::anchor::delegate;
use ephemeral_rollups_sdk::cpi::DelegateConfig;

#[delegate] // adds the delegation program's buffer, record and metadata accounts for each `del`
#[derive(Accounts)]
pub struct DelegateMarket<'info> {
    #[account(mut)]
    pub admin: Signer<'info>,

    /// CHECK: the market PDA. Read by hand in the handler (admin check), then delegated.
    #[account(mut, del)]
    pub market: UncheckedAccount<'info>,

    /// CHECK: the book PDA ["book", market], checked by seeds.
    #[account(mut, del, seeds = [BOOK_SEED, market.key().as_ref()], bump)]
    pub book: UncheckedAccount<'info>,

    /// CHECK: which MagicBlock validator gets the accounts (the local one on localnet).
    pub validator: Option<UncheckedAccount<'info>>,
}

pub fn handler(ctx: Context<DelegateMarket>) -> Result<()> {
    // Read the market to check the admin (REQ-04) and get its name for the PDA seeds.
    let market = {
        let data = ctx.accounts.market.try_borrow_data()?;
        Market::try_deserialize(&mut &data[..])?
    };
    require_keys_eq!(*ctx.accounts.market.owner, crate::ID, WickError::NotAdmin);
    require_keys_eq!(market.admin, ctx.accounts.admin.key(), WickError::NotAdmin);

    let config = || DelegateConfig {
        validator: ctx.accounts.validator.as_ref().map(|v| v.key()),
        ..Default::default()
    };
    let market_key = ctx.accounts.market.key();

    // The delegation program checks these seeds really derive each PDA.
    ctx.accounts.delegate_market(&ctx.accounts.admin, &[MARKET_SEED, market.name.as_ref()], config())?;
    ctx.accounts.delegate_book(&ctx.accounts.admin, &[BOOK_SEED, market_key.as_ref()], config())?;
    Ok(())
}
