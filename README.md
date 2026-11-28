# PredictionGod Cross-Market +EV & Arbitrage API (`x402-arb-api`)

MCP server and HTTP API returning cross-market +EV and arbitrage opportunities comparing sportsbook consensus against Polymarket and Kalshi, monetized via **x402 v2** USDC micropayments on **Base** (`eip155:8453`).

## Endpoints & Pricing (Base USDC)

| Route / Tier | Price | Atomic Units (`6` decimals) | Default Edge Filter |
| :--- | :--- | :--- | :--- |
| `GET /v1/signals` (`standard`) | `$0.005 USDC` | `5000` | `>= 2.0%` |
| `GET /v1/signals/pro` (`pro`) | `$0.10 USDC` | `100000` | `>= 3.5%` |
| `GET /v1/signals/arb` (`arb`) | `$0.25 USDC` | `250000` | `>= 5.0%` |
| `POST /mcp` (`get_cross_market_ev_signals`) | Matches selected tier | `5000` / `100000` / `250000` | Tier default or custom `min_edge` |

## Payment & Discovery Config

* **Live Base URL:** `https://x402-arb-api.predictiongod.workers.dev`
* **MCP Streamable HTTP Endpoint:** `https://x402-arb-api.predictiongod.workers.dev/mcp`
* **Network:** `eip155:8453` (Base)
* **Asset (Base USDC):** `0x833589fCD6eDb6E08f4c7C32D4f71b54bdA02913`
* **Payout Address:** `0xe77F4Cd6497f188034256E0832490f180c1c4A34`
* **Discovery Routes:** `/.well-known/x402`, `/.well-known/agent.json`, `/.well-known/agent-card.json`, `/.well-known/glama.json`, `/mcp/.well-known/glama.json`, `/openapi.json`
