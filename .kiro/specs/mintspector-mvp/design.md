# Design — MintSpector MVP

## Overview

MintSpector MVP is a static web app. The browser fetches all evidence
directly from public BSC RPC endpoints (`eth_getCode`, `eth_call`) and
public RDAP, runs a deterministic scoring function over the collected
evidence, and renders one verdict (SAFE / CAUTION / DANGER) plus the
evidence list. There is no backend, no account, no wallet, and no
server-side secret. The scoring engine is a pure function, unit-tested
in Node.

## Architecture

```
User pastes address/URL
        │
        ▼
┌─────────────┐   eth_getCode / eth_call (rotating RPC)
│  app.js     │──────────────────────────────────┐
│  (orchestr.)│   RDAP fetch (browser)            │
└──────┬──────┘                                   ▼
       │                              ┌───────────────────┐
       ├─ checks/contract.js ────────►│  BSC public RPC   │
       ├─ checks/honeypot.js ────────►│  (3 endpoints,    │
       ├─ checks/taxes.js ───────────►│   failover)       │
       ├─ checks/liquidity.js ───────►└───────────────────┘
       ├─ checks/holders.js ─────────┐
       └─ checks/whois.js ───────────► RDAP (rdap.org)
       │
       ▼
┌─────────────┐
│ scoring.js  │  pure function: evidence[] -> {score, verdict}
└──────┬──────┘
       │
       ▼
  Verdict card + evidence list + history (localStorage)
  + shareable URL hash
```

## Components and Interfaces

### rpc.js — rotating RPC client

- Input: method + params (JSON-RPC). Output: parsed result or throw.
- Tries endpoints in order; 8s timeout per attempt; on failure moves to
  the next endpoint; throws only after all 3 fail.
- Endpoints: `bsc.publicnode.com`, `bsc-dataseed.binance.org`,
  `bsc-dataseed1.bnbchain.org`.

### checks/contract.js

- `getCode(address)` → bytecode length; `getMetadata(address)` →
  `{name, symbol, decimals, totalSupply}` via `eth_call` to the standard
  ERC-20 selectors; `getOwner(address)` → `owner()` result or null when
  the function does not exist (call reverts → treated as "no owner()").

### checks/honeypot.js

- Finds the PancakeSwap V2 pair via `factory.getPair(token, WBNB)`.
- Simulates a buy: `eth_call` `getAmountsOut` on the router for a small
  BNB amount, then simulates the buyer holding the received tokens.
- Simulates a sell: `eth_call` `transfer(pair, amount)` from the
  simulated buyer address. Revert → honeypot signal. Success →
  compares received vs expected to derive the effective sell tax.
- Never sends a transaction; all simulation is `eth_call` with a chosen
  `from` address.

### checks/taxes.js

- Derives buy tax and sell tax from the honeypot simulation
  (expected vs actual amounts). Pure arithmetic on simulation results.

### checks/liquidity.js

- `getPair` → pair address; `getReserves` → BNB + token reserves;
  BNB price via router `getAmountsOut(1 BNB → BUSD)`; USD liquidity =
  2 × BNB reserve × BNB price. Returns `{pair, usd, bnbPrice}`.

### checks/holders.js

- Reads `balanceOf(owner)`, `balanceOf(pair)`, `balanceOf(burn)` and
  `totalSupply`; concentration = (owner + pair + burn) / totalSupply.
  Labels the result partial (see Requirement 8).

### checks/whois.js

- Fetches `https://rdap.org/domain/<domain>` (fallback Verisign RDAP).
  Parses `events` (registration date) and `entities` (registrant,
  redacted or not). On any fetch/parse failure returns `{status:
  "unavailable"}` — never invented data.

### scoring.js — pure function

- Input: `evidence[]`, each `{check, level: "safe"|"caution"|"danger"|
  "unknown", points, detail}`.
- Output: `{score (0–100), verdict ("SAFE"|"CAUTION"|"DANGER"),
  evidence}`.
- Weights (fixed, documented in code): danger +30 (honeypot sell-fail
  +40, no liquidity +25), caution +12, safe +0, unknown +0 but listed.
  Score is capped at 100 and floored at 0. Thresholds: 0–29 SAFE,
  30–59 CAUTION, 60–100 DANGER.
- Invariants (property-tested): bounds 0–100; monotonicity (adding a
  danger item never lowers the score); determinism (same input, same
  output); unknown items never change the score.

### history.js

- `save(scan)` → localStorage `mintspector.history` (max 20, newest
  first). `shareUrl(scan)` → `#scan=<address>` hash; on load, `app.js`
  reads the hash and re-runs the scan.

## Data Models

```jsonc
// ScanResult
{
  "address": "0x…",
  "chain": 56,
  "scannedAt": "2026-11-28T00:00:00Z",
  "contract": { "name": "…", "symbol": "…", "decimals": 18,
                "totalSupply": "…" },
  "evidence": [
    { "check": "honeypot", "level": "danger", "points": 40,
      "detail": "Simulated sell reverted (eth_call)" }
  ],
  "score": 72,
  "verdict": "DANGER"
}
```

## Error Handling

- Invalid input → inline error, no scan, no verdict.
- Single RPC failure → failover to next endpoint (invisible to user).
- All RPCs down → full-page error "RPC unreachable — try again", no
  verdict shown.
- Single check failure → that check shows "unknown" with the reason;
  the scan continues and the verdict is computed from the checks that
  ran.
- RDAP failure → WHOIS check "unavailable — check manually" + whois.com
  link.

## Testing Strategy

- `tests/scoring.test.js` (node:test): unit tests for every weight and
  threshold; property-based tests for bounds, monotonicity, determinism
  (random evidence sets, hundreds of iterations).
- `tests/checks.test.js`: parser unit tests (tax math, liquidity math,
  RDAP parsing) with recorded real responses as fixtures.
- Manual verification (required before "done"): one known honeypot
  contract must score DANGER; one known clean token must score SAFE or
  honest CAUTION; both recorded in BUILD.md with addresses and scores.
