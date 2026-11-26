//! IX-01 initialize_market (Solana, admin). Implements REQ-01 to REQ-03, REQ-50.
//! Creates the market, its empty order book and its USDC vault.
use crate::errors::WickError;
use crate::program::Wickproof;
use crate::state::*;
use anchor_lang::prelude::*;
use anchor_spl::token::{Mint, Token, TokenAccount};

#[derive(AnchorSerialize, AnchorDeserialize, Clone)]
pub struct MarketParams {
    pub initial_margin_bps: u16,
    pub maintenance_margin_bps: u16,
    pub liquidation_penalty_bps: u16,
    pub price_band_bps: u16,
    pub max_price_age_secs: u32,
    pub price_decimals: u8,
}

#[derive(Accounts)]
#[instruction(name: [u8; 16])]
pub struct InitializeMarket<'info> {
    #[account(mut)]
    pub admin: Signer<'info>,

    #[account(init, payer = admin, space = 8 + Market::INIT_SPACE, seeds = [MARKET_SEED, name.as_ref()], bump)]
    pub market: Account<'info, Market>,

    #[account(init, payer = admin, space = 8 + std::mem::size_of::<OrderBook>(), seeds = [BOOK_SEED, market.key().as_ref()], bump)]
    pub book: AccountLoader<'info, OrderBook>,

    /// The market's USDC vault. It is its own authority, so the program signs for it with
    /// the seeds ["vault", market] (that also works while the market is on MagicBlock).
    #[account(init, payer = admin, seeds = [VAULT_SEED, market.key().as_ref()], bump, token::mint = usdc_mint, token::authority = vault)]
    pub vault: Account<'info, TokenAccount>,

    pub usdc_mint: Account<'info, Mint>,

    /// REQ-01: the admin must be this program's upgrade authority.
    #[account(constraint = program.programdata_address()? == Some(program_data.key()))]
    pub program: Program<'info, Wickproof>,
    #[account(constraint = program_data.upgrade_authority_address == Some(admin.key()) @ WickError::NotUpgradeAuthority)]
    pub program_data: Account<'info, ProgramData>,

    pub token_program: Program<'info, Token>,
    pub system_program: Program<'info, System>,
}

pub fn handler(ctx: Context<InitializeMarket>, name: [u8; 16], feed_id: [u8; 32], params: MarketParams) -> Result<()> {
    // REQ-03: maintenance must be below initial margin. The other checks stop silly settings.
    require!(
        params.maintenance_margin_bps > 0
            && params.maintenance_margin_bps < params.initial_margin_bps
            && params.initial_margin_bps <= 10_000
            && params.liquidation_penalty_bps < params.maintenance_margin_bps
            && params.price_band_bps > 0
            && params.max_price_age_secs > 0
            && params.price_decimals <= 12,
        WickError::InvalidMargin
    );

    // REQ-02: store the settings and the Pyth feed (REQ-50: the only feed this market reads).
    ctx.accounts.market.set_inner(Market {
        admin: ctx.accounts.admin.key(),
        name,
        feed_id,
        usdc_mint: ctx.accounts.usdc_mint.key(),
        vault: ctx.accounts.vault.key(),
        initial_margin_bps: params.initial_margin_bps,
        maintenance_margin_bps: params.maintenance_margin_bps,
        liquidation_penalty_bps: params.liquidation_penalty_bps,
        price_band_bps: params.price_band_bps,
        max_price_age_secs: params.max_price_age_secs,
        last_trade_price: 0,
        bad_debt: 0,
        next_order_id: 1,
        price_decimals: params.price_decimals,
        bump: ctx.bumps.market,
    });

    // An empty book: both counts start at zero.
    let mut book = ctx.accounts.book.load_init()?;
    book.market = ctx.accounts.market.key();
    book.bump = ctx.bumps.book;
    Ok(())
}
