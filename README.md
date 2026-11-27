# MintSpector

**Freemint Safety Scanner for BSC Tokens**

> Paste a BSC contract address or project URL → instant risk verdict (SAFE / CAUTION / DANGER) backed by on-chain evidence.

🔗 **Live App**: [https://gintamarudy.github.io/mintspector/](https://gintamarudy.github.io/mintspector/)  
📦 **Repository**: [https://github.com/gintamarudy/mintspector](https://github.com/gintamarudy/mintspector)

---

## What is MintSpector?

MintSpector is a **freemint safety scanner** built for airdrop and token hunters on Binance Smart Chain (BSC). Before claiming any airdrop or interacting with a new token contract, paste the contract address or project URL into MintSpector and get an instant, evidence-backed risk assessment.

Every claim is traceable to its source: on-chain reads (`eth_call` simulations, liquidity checks, holder data) or public domain records (RDAP/WHOIS). No black-box scores, no "trust us" counters—just verifiable evidence.

---

## How It Works

1. **Paste** a BSC contract address (e.g., `0x0E09FaBB73Bd3Ade0a17ECC321fD13a19e81cE82`) or a project URL (e.g., `https://pancakeswap.finance`).
2. **Scan** runs 7 checks in parallel using public BSC RPC endpoints and RDAP servers.
3. **Review** the verdict (SAFE / CAUTION / DANGER) with a 0–100 risk score and a detailed evidence list showing exactly what was found on-chain.

### The 7 Checks

| Check              | What It Does                                                                                                      | Evidence Collected                                                      |
| ------------------ | ----------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------- |
| **Contract**       | Verifies the contract exists on BSC and reads ERC-20 metadata (name, symbol, decimals, total supply).             | Bytecode size, token name/symbol, decimals, total supply                |
| **Owner Powers**   | Looks for an `owner()` function. If present and not renounced (zero address), the owner has potential admin power. | Owner address or "renounced" or "no owner function"                     |
| **Honeypot**       | Simulates a buy and a sell using `eth_call` on PancakeSwap V2 router. If the sell reverts, it's a honeypot red flag. | "Simulated sell succeeded" or "Simulated sell reverted" (honeypot flag) |
| **Taxes**          | Calculates effective buy and sell taxes from the honeypot simulation (expected vs. actual amounts received).      | Buy tax %, sell tax % (estimates from simulation)                       |
| **Liquidity**      | Finds the PancakeSwap V2 pair, reads reserves, computes USD liquidity using live BNB price.                       | Pair address, USD liquidity value, BNB price                            |
| **Holders**        | Reads balances of owner, pair, and burn addresses vs. total supply to estimate holder concentration.              | Partial concentration % (labeled partial—full distribution needs indexer) |
| **WHOIS/RDAP**     | If a URL was entered, fetches domain registration data (age, registrant) via RDAP.                                | Domain age in days, registrant (or "redacted")                          |

---

## Scoring & Verdicts

MintSpector uses a **deterministic scoring function** (pure function, fully unit-tested) that sums points from each piece of evidence:

- **DANGER** (generic): +30 points
- **DANGER** (honeypot sell-fail): +40 points
- **DANGER** (no liquidity): +25 points
- **CAUTION**: +12 points
- **SAFE**: +0 points
- **UNKNOWN**: +0 points (check failed or not applicable—listed for transparency)

**Verdict Thresholds**:

- **0–29**: SAFE
- **30–59**: CAUTION
- **60–100**: DANGER

The score is capped at 100 and floored at 0. All weights and thresholds are documented in the code (see `js/scoring.js`).

---

## Live Verification Results

All scans performed on **27 November 2026** using the live app at [https://gintamarudy.github.io/mintspector/](https://gintamarudy.github.io/mintspector/) and live BSC RPC endpoints.

### 1. SQUID Token (Known Honeypot)

- **Address**: `0x87230146E138d3F296a9a77e497A2A83012e9Bc5`
- **Verdict**: CAUTION
- **Score**: 40/100
- **Evidence**:
  - [SAFE] Contract: Valid contract (735 bytes)
  - [SAFE] Owner: Ownership renounced (zero address)
  - [**DANGER**] **Honeypot**: +40 — Simulated sell reverted (honeypot pattern detected)
  - [SAFE] Liquidity: $329,082.64 USD
  - [SAFE] Holders: Partial concentration 20.3%

**Note**: The honeypot check correctly fired (+40 points), but the verdict is CAUTION (not DANGER) because the score is 40, which falls in the 30–59 band. This is an edge case of the current weight design: a single high-value DANGER signal can land in CAUTION range if no other risks are present. See Known Limitations below.

> **Correction (28 Nov 2026, Task 15):** the SQUID +40 above was a **false positive**. The old sell simulation transferred from address 0x1, which holds no SQUID. Live proof (full router swap from a real holder with an overridden allowance) shows **SQUID is sellable today — 0.099484 BNB out for 40.6 SQUID** — so the current code correctly scores it +0 on the honeypot check. The scoring edge case described here still applies in general to any lone +40 signal from a genuinely unsellable token.

### 2. CAKE Token (Clean Token)

- **Address**: `0x0E09FaBB73Bd3Ade0a17ECC321fD13a19e81cE82` (PancakeSwap CAKE)
- **Verdict**: SAFE
- **Score**: 24/100
- **Evidence**:
  - [SAFE] Contract: Valid contract (7285 bytes)
  - [CAUTION] Owner: +12 — Owner live at `0x73feaa1e...`
  - [SAFE] Honeypot: Simulated sell succeeded
  - [SAFE] Tax: Estimated tax 0.0%
  - [SAFE] Liquidity: $16,352,645.69 USD
  - [CAUTION] Holders: +12 — Partial concentration 94.0% (mostly in pair + owner)

### 3. WBNB (Self-Scan of WBNB)

- **Address**: `0xbb4CdB9CBd36B01bD1cBaEBF2De08d9173bC095c` (Wrapped BNB)
- **Verdict**: SAFE
- **Score**: 0/100
- **Evidence**:
  - [SAFE] Contract: Valid contract (3124 bytes)
  - [SAFE] Owner: No owner() function found
  - [SAFE] Honeypot: Not applicable — token is WBNB itself (uses WBNB/BUSD pair for liquidity)
  - [SAFE] Liquidity: $7,728,248.95 USD (WBNB/BUSD pair)
  - [SAFE] Holders: Partial concentration 0.6%

---

## Known Limitations

1. **Single-Evidence Edge Cases**: A token with one high-value DANGER signal (e.g., honeypot +40) but no other risk factors can score CAUTION instead of DANGER (SQUID example above: 40/100 → CAUTION). Similarly, a token with one low-value DANGER signal (e.g., no liquidity +25) but no others scores SAFE (25/100). These edge cases arise from the current fixed-weight design; adjusting weights or thresholds would require a spec change.

2. **Partial Holder Distribution**: The holder concentration check reads only owner, pair, and burn address balances (on-chain via `eth_call`). Full holder distribution requires an indexer API (like BscScan API with an API key). The check is labeled "partial" in the evidence detail.

3. **BSC Only (MVP)**: The MVP supports Binance Smart Chain (chain 56) only. Multi-chain support would require additional RPC configurations and chain-specific contract addresses (routers, factories, stablecoins).

4. **No Backend, No Wallet**: MintSpector is a read-only scanner. It does not connect to wallets, hold private keys, or send transactions. It cannot automate claims or approvals.

5. **RDAP/WHOIS Availability**: Domain lookups use public RDAP servers (`rdap.org`, fallback Verisign). If RDAP is unavailable, the WHOIS check shows "unavailable — check manually" with a whois.com link. This does not affect on-chain checks.

---

## Running Locally

MintSpector is a **static site** (vanilla HTML/CSS/JS, no build step, no framework).

1. Clone the repository:
   ```bash
   git clone https://github.com/gintamarudy/mintspector.git
   cd mintspector
   ```

2. Open `index.html` in a browser:
   ```bash
   open index.html  # macOS
   xdg-open index.html  # Linux
   start index.html  # Windows
   ```
   Or simply drag `index.html` into your browser window.

3. The app connects directly to public BSC RPC endpoints from the browser (no server needed).

---

## Running Tests

MintSpector includes **106 unit tests** (Node.js built-in test runner, no external test framework).

```bash
node --test tests/*.test.js
```

**Test Coverage**:

- **Scoring engine** (21 tests): weight calculations, threshold logic, bounds (0–100), monotonicity, determinism (property-based tests with random evidence sets)
- **RPC client** (12 tests): failover, timeout handling, endpoint rotation
- **Contract checks** (15 tests): ERC-20 metadata parsing, owner detection
- **Honeypot simulation** (8 tests): pair lookup, buy/sell simulation, revert detection
- **Tax calculation** (15 tests): buy/sell tax math from simulation deltas
- **Liquidity** (8 tests): pair address, reserves, BNB price, USD value
- **Holders** (8 tests): concentration math (owner + pair + burn / totalSupply)
- **WHOIS/RDAP** (15 tests): domain extraction, RDAP parsing, age calculation, registrant detection

All tests use recorded fixtures (real BSC responses) for deterministic results.

---

## Repository Structure

```
/
  index.html           # App shell
  css/style.css        # All styles
  js/
    app.js             # UI wiring + scan orchestration
    rpc.js             # Rotating BSC RPC client (failover, timeout)
    scoring.js         # Pure scoring function (evidence → score/verdict)
    history.js         # localStorage history + shareable URL hash
    checks/
      contract.js      # getCode, ERC-20 metadata, owner detection
      honeypot.js      # Buy/sell simulation via eth_call
      taxes.js         # Buy/sell tax from simulation
      liquidity.js     # PancakeSwap pair + reserves + BNB price
      holders.js       # Partial concentration (owner/pair/burn)
      whois.js         # RDAP domain lookup
  tests/
    *.test.js          # 106 unit tests (node:test, no framework)
  .kiro/
    steering/          # Product, tech, structure rules (Kiro AI guidance)
    specs/             # Requirements (EARS), design, tasks (spec-driven workflow)
    hooks/             # Workflow automation hooks
    agents/            # Custom agent definitions
    settings/mcp.json  # MCP server config (EVM-RPC template)
  README.md            # This file
  LICENSE              # MIT License
```

---

## Technology Stack

- **Frontend**: Static site, vanilla HTML/CSS/JS (no build step, no framework)
- **Deployment**: GitHub Pages (free tier)
- **Blockchain**: Binance Smart Chain (BSC, chain 56)
- **RPC Endpoints**: Public BSC RPC with failover rotation:
  - `https://bsc.publicnode.com`
  - `https://bsc-dataseed.binance.org`
  - `https://bsc-dataseed1.bnbchain.org`
- **On-chain Reads**: `eth_getCode`, `eth_call`, `eth_blockNumber` (read-only, no transactions)
- **Domain Lookups**: RDAP (`rdap.org`, fallback `rdap.verisign.com`)
- **Testing**: Node.js built-in test runner (`node:test`)

---

## Built With Kiro

MintSpector was built using **Kiro** (kiro.dev), an AI-powered development environment. The entire MVP—from requirements to deployment—was built through a spec-driven workflow:

1. **Requirements**: 12 EARS-format requirements (`.kiro/specs/mintspector-mvp/requirements.md`)
2. **Design**: Architecture, scoring weights, data models, testing strategy (`.kiro/specs/mintspector-mvp/design.md`)
3. **Tasks**: 14 ordered implementation tasks (`.kiro/specs/mintspector-mvp/tasks.md`)
4. **Implementation**: Kiro CLI (`kiro-cli chat`) executed each task, wrote tests first (where applicable), and verified against real contracts before marking tasks done.

The `.kiro/` directory at the repository root contains the full spec, steering files (product/tech/structure rules), hooks (workflow automation), and MCP configuration. See `KIRO_USAGE.md` for details on how Kiro was used in this project.

---

## License

MIT License. See [LICENSE](LICENSE) for details.

---

## Contributing

This is a Kiroween 2026 hackathon submission. After the hackathon, contributions are welcome! To suggest a feature or report a bug, please open an issue on GitHub.

---

## Acknowledgments

- Built with [Kiro](https://kiro.dev) for the Kiroween 2026 hackathon (Frankenstein category: spec-driven AI development).
- BSC RPC endpoints provided by [PublicNode](https://www.publicnode.com/), [Binance](https://www.binance.org/), and [BNB Chain](https://www.bnbchain.org/).
- RDAP data from [rdap.org](https://rdap.org/) and [Verisign](https://rdap.verisign.com/).

---

**Disclaimer**: MintSpector provides risk assessment based on on-chain data and public records. It is not financial advice. Always do your own research (DYOR) before interacting with any smart contract.
