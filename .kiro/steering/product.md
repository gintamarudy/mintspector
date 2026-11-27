# Product Steering — MintSpector

## What this product is

MintSpector is a freemint safety scanner. An airdrop hunter pastes a
contract address (BSC first) or a project URL and gets a risk verdict —
SAFE / CAUTION / DANGER — plus the evidence behind it, in seconds. Every
claim is backed by an on-chain read (eth_call simulation, owner powers,
liquidity) or a domain lookup (RDAP/WHOIS), never by a site counter or a
marketing page.

## Target user

Airdrop / freemint hunters who check every lead before claiming. Today
they do this by hand: WHOIS the domain, read the contract, guess whether
sell works. MintSpector codifies that workflow into one paste.

## Core value

One paste, one verdict, every point of the score traceable to evidence.

## Non-goals (MVP)

- Multi-chain (MVP: BSC only; one more chain only if time remains)
- User accounts / login (MVP: no accounts; history in localStorage)
- Full holder distribution (needs an indexer API key — MVP reports the
  partial picture: owner + pair + burn balances vs total supply, and
  labels it partial)
- Price prediction / "will it pump" (never)
- Automated trading, claiming, or approvals (scanner only — read-only)

## Language

- UI + README + submission materials: English (Devpost requirement).
- Code comments: English.
