# PrectionGod Cross-Market +EV & Arbitrage API (`prectiongod-x402-arb-api`)

Autonomous machine-to-machine (M2M) x402 v2 API and remote Streamable HTTP MCP server scanning vig-free sportsbook consensus (`h2h`, `spreads`, `totals`) against **Polymarket** and **Kalshi** for +EV and arbitrage opportunities.

## Endpoints
- **Free Preview & Sample JSON:** `GET https://x402-arb-api.predictiongod.workers.dev/`
- **Standard Tier ($0.005 USDC on Base):** `GET https://x402-arb-api.predictiongod.workers.dev/v1/signals`
- **Pro Multi-Sport Tier ($0.10 USDC on Base):** `GET https://x402-arb-api.predictiongod.workers.dev/v1/signals/pro`
- **High-Edge Arb Tier ($0.25 USDC on Base):** `GET https://x402-arb-api.predictiongod.workers.dev/v1/signals/arb`
- **Remote MCP Server (`streamable-http`):** `https://x402-arb-api.predictiongod.workers.dev/mcp`
- **OpenAPI Spec:** `https://x402-arb-api.predictiongod.workers.dev/openapi.json`
- **x402 Discovery:** `https://x402-arb-api.predictiongod.workers.dev/.well-known/x402`

## Payment Details
- **Protocol:** x402 v2 (`exact` scheme, Bazaar-validated)
- **Network:** Base (`eip155:8453`)
- **Asset:** USDC (`0x833589fCD6eDb6E08f4c7C32D4f71b54bdA02913`)
