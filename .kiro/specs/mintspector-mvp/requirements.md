# Requirements — MintSpector MVP

## Introduction

MintSpector MVP lets an airdrop hunter paste a BSC contract address (or a
project URL) and get a risk verdict — SAFE / CAUTION / DANGER — with the
evidence behind it, in seconds. All on-chain evidence comes from public
BSC RPC via `eth_call`; domain evidence comes from public RDAP. The app
is a static site with no backend, no accounts, and no wallet connection.

## Requirements

### Requirement 1 — Contract address input

**User Story:** As a hunter, I want to paste a BSC contract address, so
that I can scan it without connecting a wallet.

#### Acceptance Criteria

1. WHEN the input is a valid BSC address (0x + 40 hex chars) THEN the
   system SHALL accept it and start the scan.
2. WHEN the input is not a valid address THEN the system SHALL show a
   clear error and SHALL NOT start the scan.
3. WHEN the input is a checksummed address with a wrong checksum THEN the
   system SHALL still accept it (checksum is advisory in MVP).

### Requirement 2 — Project URL input

**User Story:** As a hunter, I want to paste a project URL, so that the
domain gets checked even when I have no contract address yet.

#### Acceptance Criteria

1. WHEN the input is a valid http(s) URL THEN the system SHALL extract
   the registrable domain and run the WHOIS check.
2. WHEN the input is neither a valid address nor a valid URL THEN the
   system SHALL show a clear error and SHALL NOT start the scan.
3. WHEN only a URL is given THEN the system SHALL show the domain verdict
   and SHALL label all on-chain checks "not run — no contract given".

### Requirement 3 — Contract existence

**User Story:** As a hunter, I want to know the address is actually a
contract, so that I do not waste time on an empty wallet address.

#### Acceptance Criteria

1. WHEN `eth_getCode` returns empty bytecode THEN the system SHALL return
   verdict DANGER with evidence "not a contract" and SHALL skip the
   remaining on-chain checks.
2. WHEN `eth_getCode` returns bytecode THEN the system SHALL continue
   with the remaining checks.

### Requirement 4 — Honeypot simulation

**User Story:** As a hunter, I want to know whether the token can actually
be sold, so that I do not claim a token I can never exit.

#### Acceptance Criteria

1. WHEN the simulated sell (eth_call transfer from a simulated buyer)
   reverts THEN the system SHALL add DANGER evidence "sell fails in
   simulation (honeypot pattern)".
2. WHEN the simulated sell succeeds THEN the system SHALL record the
   sell as possible and pass the result to the tax check.
3. WHEN the simulation cannot run (no PancakeSwap pair) THEN the system
   SHALL report the honeypot check as "unknown — no pair" and SHALL NOT
   treat it as a pass.

### Requirement 5 — Buy/sell tax

**User Story:** As a hunter, I want the real buy/sell tax, so that a 99%
   tax does not hide behind a working sell.

#### Acceptance Criteria

1. WHEN the simulated buy/sell tax is above 25% THEN the system SHALL add
   DANGER evidence with the measured percentage.
2. WHEN the tax is between 10% and 25% THEN the system SHALL add CAUTION
   evidence with the measured percentage.
3. WHEN the tax is below 10% THEN the system SHALL add SAFE evidence with
   the measured percentage.
4. WHEN the tax cannot be measured THEN the system SHALL report it as
   "unknown" and SHALL NOT invent a number.

### Requirement 6 — Owner powers

**User Story:** As a hunter, I want to know what the owner can still do
to the token, so that I can price in rug risk.

#### Acceptance Criteria

1. WHEN `owner()` returns the zero address THEN the system SHALL add SAFE
   evidence "ownership renounced".
2. WHEN `owner()` returns a live address THEN the system SHALL add
   CAUTION evidence "owner live: <address>".
3. WHEN the contract exposes pause, blacklist, or max-transaction
   setters callable by the owner THEN the system SHALL add one CAUTION
   evidence item per capability found.
4. WHEN the contract has no `owner()` function THEN the system SHALL
   report the owner check as "unknown — no owner() function".

### Requirement 7 — Liquidity

**User Story:** As a hunter, I want the real liquidity depth, so that I
know whether an exit is possible at all.

#### Acceptance Criteria

1. WHEN no PancakeSwap V2 pair exists for the token THEN the system SHALL
   add DANGER evidence "no liquidity pair found".
2. WHEN pair liquidity in USD is below $1,000 THEN the system SHALL add
   DANGER evidence with the measured USD value.
3. WHEN pair liquidity is between $1,000 and $10,000 THEN the system
   SHALL add CAUTION evidence with the measured USD value.
4. WHEN pair liquidity is above $10,000 THEN the system SHALL add SAFE
   evidence with the measured USD value.
5. WHEN the USD value is computed THEN the system SHALL show the pair
   address and the BNB price source used.

### Requirement 8 — Holder concentration (partial)

**User Story:** As a hunter, I want to know if a few wallets control the
supply, so that I can spot dump risk.

#### Acceptance Criteria

1. WHEN the owner + pair + burn addresses together hold more than 50% of
   total supply THEN the system SHALL add CAUTION evidence with the
   measured percentage.
2. WHEN the measured concentration is below 50% THEN the system SHALL add
   SAFE evidence with the measured percentage.
3. WHEN the check runs THEN the system SHALL label it "partial — full
   holder distribution needs an indexer" and SHALL NOT claim full
   coverage.

### Requirement 9 — Domain / WHOIS

**User Story:** As a hunter, I want the domain's age and registrant, so
that a 2-day-old anonymous domain raises a flag before I click anything.

#### Acceptance Criteria

1. WHEN the domain was created less than 30 days ago THEN the system
   SHALL add CAUTION evidence with the creation date.
2. WHEN the registrant is hidden/redacted THEN the system SHALL add
   evidence "registrant hidden — origin unverified" and SHALL NOT treat
   it as a veto on its own.
3. WHEN RDAP fails THEN the system SHALL report the WHOIS check as
   "unavailable — check manually" with a whois.com link and SHALL NOT
   invent domain data.

### Requirement 10 — Score and verdict

**User Story:** As a hunter, I want one number and one label, so that I
can decide in a glance — and the evidence behind it when I want detail.

#### Acceptance Criteria

1. WHEN a scan finishes THEN the system SHALL produce a score from 0 to
   100 and a verdict: 0–29 SAFE, 30–59 CAUTION, 60–100 DANGER.
2. WHEN the score is shown THEN the system SHALL list every evidence item
   with the points it contributed.
3. WHEN the same inputs are scanned twice THEN the system SHALL produce
   the same score (deterministic, no randomness, no time-based inputs
   except the fetched on-chain data).

### Requirement 11 — History and sharing

**User Story:** As a hunter, I want my past scans and a link I can share,
so that I do not rescan the same contract and can show a friend the result.

#### Acceptance Criteria

1. WHEN a scan finishes THEN the system SHALL save it to localStorage
   history (most recent 20).
2. WHEN a scan finishes THEN the system SHALL offer a shareable URL that
   encodes the scanned address (URL hash) and re-runs the scan on open.
3. WHEN history is shown THEN each entry SHALL show address, verdict,
   score, and time.

### Requirement 12 — Robustness and speed

**User Story:** As a hunter, I want a scan that finishes quickly and
honestly reports what it could not check, so that a dead RPC does not
look like a clean token.

#### Acceptance Criteria

1. WHEN a scan runs on a normal connection THEN the system SHALL finish
   within 30 seconds.
2. WHEN one RPC endpoint fails or times out (8s) THEN the system SHALL
   fail over to the next endpoint automatically.
3. WHEN an individual check fails THEN the system SHALL report it as
   "unknown" and SHALL NOT count it as a pass.
4. WHEN all RPC endpoints fail THEN the system SHALL show a clear error
   and SHALL NOT show a verdict.
