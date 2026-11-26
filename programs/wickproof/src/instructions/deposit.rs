//! IX-03 deposit (Solana, trader). Implements REQ-06, REQ-07, REQ-45.
//! USDC goes from the trader's wallet into the market vault and their collateral goes up.
use crate::errors::WickError;
use crate::state::*;
use anchor_lang::prelude::*;
use anchor_spl::token::{transfer_checked, Mint, Token, TokenAccount, TransferChecked};

#[derive(Accounts)]
pub struct Deposit<'info> {
    #[account(mut)]
    pub trader: Signer<'info>,

    /// CHECK: the market. Only used as a seed: it may already live on MagicBlock, so it is
    /// not read here. The vault below only exists for a real market (IX-01 creates it).
    pub market: UncheckedAccount<'info>,

    /// Created on the first deposit. If the account is on MagicBlock, it is owned by the
    /// delegation program and Anchor refuses it (REQ-07: AccountOwnedByWrongProgram).
    #[account(
        init_if_needed,
        payer = trader,
        space = 8 + TraderAccount::INIT_SPACE,
        seeds = [TRADER_SEED, market.key().as_ref(), trader.key().as_ref()],
        bump
    )]
    pub trader_account: Account<'info, TraderAccount>,

    #[account(mut, seeds = [VAULT_SEED, market.key().as_ref()], bump)]
    pub vault: Account<'info, TokenAccount>,

    #[account(address = vault.mint)]
    pub usdc_mint: Account<'info, Mint>,

    #[account(mut, token::mint = usdc_mint, token::authority = trader)]
    pub trader_usdc: Account<'info, TokenAccount>,

    pub token_program: Program<'info, Token>,
    pub system_program: Program<'info, System>,
}

pub fn handler(ctx: Context<Deposit>, amount: u64) -> Result<()> {
    require!(amount > 0, WickError::ZeroAmount);

    let account = &mut ctx.accounts.trader_account;
    if account.owner == Pubkey::default() {
        // First deposit: fill in who this account belongs to.
        account.owner = ctx.accounts.trader.key();
        account.market = ctx.accounts.market.key();
        account.bump = ctx.bumps.trader_account;
    }

    // Move the USDC (the trader signs).
    transfer_checked(
        CpiContext::new(
            ctx.accounts.token_program.key(),
            TransferChecked {
                from: ctx.accounts.trader_usdc.to_account_info(),
                mint: ctx.accounts.usdc_mint.to_account_info(),
                to: ctx.accounts.vault.to_account_info(),
                authority: ctx.accounts.trader.to_account_info(),
            },
        ),
        amount,
        ctx.accounts.usdc_mint.decimals,
    )?;

    // REQ-06: collateral goes up by the same amount (keeps REQ-45: vault covers collateral).
    account.collateral = account.collateral.checked_add(amount).ok_or(WickError::MathOverflow)?;
    Ok(())
}
