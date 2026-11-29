//! IX-09 withdraw (Solana, trader). Implements REQ-41 to REQ-46.
//! USDC goes from the vault back to the trader's wallet.
use crate::errors::WickError;
use crate::state::*;
use anchor_lang::prelude::*;
use anchor_spl::token::{transfer_checked, Mint, Token, TokenAccount, TransferChecked};

#[derive(Accounts)]
pub struct Withdraw<'info> {
    pub trader: Signer<'info>,

    /// CHECK: the market, only used as a seed (it may be on MagicBlock).
    pub market: UncheckedAccount<'info>,

    /// REQ-41: derived from the signer. REQ-44: `Account` requires this program to own it, so
    /// an account still on MagicBlock is refused (AccountOwnedByWrongProgram).
    #[account(mut, seeds = [TRADER_SEED, market.key().as_ref(), trader.key().as_ref()], bump = trader_account.bump)]
    pub trader_account: Account<'info, TraderAccount>,

    #[account(mut, seeds = [VAULT_SEED, market.key().as_ref()], bump)]
    pub vault: Account<'info, TokenAccount>,

    #[account(address = vault.mint)]
    pub usdc_mint: Account<'info, Mint>,

    #[account(mut, token::mint = usdc_mint)]
    pub trader_usdc: Account<'info, TokenAccount>,

    pub token_program: Program<'info, Token>,
}

pub fn handler(ctx: Context<Withdraw>, amount: u64) -> Result<()> {
    require!(amount > 0, WickError::ZeroAmount);
    let account = &mut ctx.accounts.trader_account;
    require!(amount <= account.collateral, WickError::InsufficientCollateral); // REQ-43
    account.collateral -= amount; // REQ-42

    // The vault signs with its own seeds.
    let market = ctx.accounts.market.key();
    let bump = [ctx.bumps.vault];
    let seeds: &[&[u8]] = &[VAULT_SEED, market.as_ref(), &bump];
    transfer_checked(
        CpiContext::new_with_signer(
            ctx.accounts.token_program.key(),
            TransferChecked {
                from: ctx.accounts.vault.to_account_info(),
                mint: ctx.accounts.usdc_mint.to_account_info(),
                to: ctx.accounts.trader_usdc.to_account_info(),
                authority: ctx.accounts.vault.to_account_info(),
            },
            &[seeds],
        ),
        amount,
        ctx.accounts.usdc_mint.decimals,
    )?;
    Ok(())
}
