# Structure Steering — MintSpector

## Repo layout

```
/
  README.md            # how to run + how to use (English)
  LICENSE              # MIT
  .gitignore           # NEVER ignore .kiro
  index.html           # app shell
  css/style.css        # all styles
  js/
    app.js             # UI wiring + scan orchestration
    rpc.js             # rotating BSC RPC client (failover, timeout)
    checks/
      contract.js      # getCode, ERC-20 metadata, owner detection
      honeypot.js      # buy/sell simulation via eth_call
      taxes.js         # buy/sell tax from simulation
      liquidity.js     # PancakeSwap pair + reserves + BNB price
      holders.js       # partial concentration (owner/pair/burn)
      whois.js         # RDAP domain lookup
    scoring.js         # pure score function + evidence list
    history.js         # localStorage history + shareable URL hash
  tests/
    scoring.test.js    # unit + property-based tests (node:test)
    checks.test.js     # parser/unit tests for checks
  .kiro/
    steering/          # product.md, tech.md, structure.md (this file)
    specs/             # one folder per feature
    hooks/             # hooks.json
    agents/            # custom agents
    settings/mcp.json  # MCP servers (EVM-RPC for the Kiro agent)
```

## Spec workflow (Kiro spec-driven)

1. Write `specs/<feature>/requirements.md` (EARS format).
2. Write `specs/<feature>/design.md` (architecture + decisions).
3. Write `specs/<feature>/tasks.md` (implementation checklist).
4. Kiro implements one task at a time, tests each task, marks it done.
5. Never jump to coding before requirements + design are written.
6. Verify each feature against a real contract before calling it done.
