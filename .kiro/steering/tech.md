# Tech Steering — MintSpector

## Stack

- Frontend: static site, vanilla HTML/CSS/JS, no build step, no framework.
  Deploy free on Cloudflare Pages (fallback: Netlify / Vercel free tier).
- Backend: none in MVP. The browser calls public BSC RPC directly.
- Chain: BSC (chain 56) only in MVP.
  Public RPC endpoints (rotate, fail over on error/timeout):
  `https://bsc.publicnode.com`, `https://bsc-dataseed.binance.org`,
  `https://bsc-dataseed1.bnbchain.org`.
- On-chain reads only: `eth_getCode`, `eth_call`, `eth_blockNumber`.
  No private keys, no transactions, no wallet connection in MVP.
- WHOIS: RDAP fetch from the browser (`https://rdap.org/domain/<domain>`,
  fallback `https://rdap.verisign.com/net/v1/domain/<domain>`); if RDAP
  fails, show "unavailable — check manually" with a whois.com link.
- Tests: Node.js (system node) unit tests for the scoring engine;
  property-based tests for score invariants (bounds, monotonicity,
  determinism). No test framework dependency beyond Node's built-in runner.

## Rules

- Free-first: no paid service, no paid API key. An optional BscScan API
  key field may be added later for holder distribution — never required.
- Never commit secrets/keys. `.env` is never committed.
- Every number shown must be traceable to its on-chain source
  (show the call / block / pair address behind it).
- Estimates are labelled estimates; never present an estimate as verified.
- A check that fails (RPC timeout, RDAP down) reports "unknown" —
  never a silent pass, never a silent fail.

## Testing

- Unit tests for the scoring engine + each check's parser.
- Property-based tests: score always 0–100; adding a danger signal never
  lowers the score; same inputs always give the same score.
- Manual verification of every feature against real contracts before it
  counts as done: one known honeypot (must be DANGER) and one clean
  token (must be SAFE/CAUTION with honest evidence).
