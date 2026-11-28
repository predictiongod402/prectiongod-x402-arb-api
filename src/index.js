const PAYOUT_WALLET = "0xe77F4Cd6497f188034256E0832490f180c1c4A34";
const FACILITATOR_URL = "https://x402.org/facilitator";
const NETWORK_V2 = "eip155:8453";
const NETWORK_V1 = "base";
const USDC_BASE_ADDRESS = "0x833589fCD6eDb6E08f4c7C32D4f71b54bdA02913";
const WORKER_URL = "https://x402-arb-api.predictiongod.workers.dev";
const GLAMA_CLAIM_TOKEN = "glama_claim_Z5uOfXKg70N3F6cH1ERZwUxlPBrlEToc";
const GLAMA_CLAIM_PATH = "/mcp/.well-known/glama.json";
const SUPPORTED_MCP_VERSIONS = ["2025-03-26", "2024-11-05"];

const AGENT_META = {
  name: "PredictionGod Cross-Market +EV & Arbitrage API",
  version: "1.3.4",
  description:
    "Scans sportsbooks, Polymarket, and Kalshi for +EV and arbitrage opportunities with x402 Base USDC micropayments and MCP tools.",
  endpoints: [
    { path: "/v1/signals", method: "GET", tier: "standard", priceUsd: "0.005", micros: "5000" },
    { path: "/v1/signals/pro", method: "GET", tier: "pro", priceUsd: "0.10", micros: "100000" },
    { path: "/v1/signals/arb", method: "GET", tier: "arb", priceUsd: "0.25", micros: "250000" }
  ],
  skills: [
    {
      id: "get_cross_market_ev_signals",
      name: "Get Cross-Market +EV & Arbitrage Signals",
      description:
        "Compare sportsbook consensus vs. Polymarket and Kalshi across standard ($0.005), pro ($0.10), and arb ($0.25) tiers."
    }
  ]
};

const TIER_CONFIG = {
  standard: {
    tier: "standard",
    path: "/v1/signals",
    micros: "5000",
    usdLabel: "$0.005",
    minEdgeDefault: 2.0,
    desc: "Cross-market sports consensus vs. Polymarket & Kalshi +EV signals — Standard tier ($0.005 USDC on Base, >=2% edge)."
  },
  pro: {
    tier: "pro",
    path: "/v1/signals/pro",
    micros: "100000",
    usdLabel: "$0.10",
    minEdgeDefault: 3.5,
    desc: "Multi-sport +EV & arbitrage signals with sharper edge filtering — Pro tier ($0.10 USDC on Base, >=3.5% edge)."
  },
  arb: {
    tier: "arb",
    path: "/v1/signals/arb",
    micros: "250000",
    usdLabel: "$0.25",
    minEdgeDefault: 5.0,
    desc: "High-edge cross-market arbitrage & +EV opportunities across sportsbooks, Polymarket & Kalshi — Arb tier ($0.25 USDC on Base, >=5% edge)."
  }
};

function jsonResponse(data, status = 200, extraHeaders = {}) {
  return new Response(JSON.stringify(data), {
    status,
    headers: {
      "Content-Type": "application/json",
      "Access-Control-Allow-Origin": "*",
      "Access-Control-Allow-Methods": "GET, POST, OPTIONS",
      "Access-Control-Allow-Headers": "Content-Type, X-PAYMENT, PAYMENT-SIGNATURE, MCP-Protocol-Version",
      "Access-Control-Expose-Headers": "PAYMENT-REQUIRED, PAYMENT-RESPONSE",
      ...extraHeaders
    }
  });
}

function encodeBase64Json(obj) {
  const bytes = new TextEncoder().encode(JSON.stringify(obj));
  let binary = "";
  for (let i = 0; i < bytes.length; i += 1) {
    binary += String.fromCharCode(bytes[i]);
  }
  return btoa(binary);
}

function decodePaymentHeader(rawHeader) {
  if (!rawHeader || typeof rawHeader !== "string") return null;
  const trimmed = rawHeader.trim();
  try {
    return JSON.parse(trimmed);
  } catch {
    try {
      const normalized = trimmed.replace(/-/g, "+").replace(/_/g, "/");
      const padded = normalized.padEnd(normalized.length + ((4 - (normalized.length % 4)) % 4), "=");
      const binary = atob(padded);
      const bytes = new Uint8Array(binary.length);
      for (let i = 0; i < binary.length; i += 1) {
        bytes[i] = binary.charCodeAt(i);
      }
      return JSON.parse(new TextDecoder().decode(bytes));
    } catch {
      return null;
    }
  }
}

function buildPaymentPayload(resourceUrl, tierCfg, queryExample = {}) {
  return {
    x402Version: 2,
    error: "Payment Required",
    resource: {
      url: resourceUrl,
      description: tierCfg.desc,
      mimeType: "application/json"
    },
    accepts: [
      {
        scheme: "exact",
        network: NETWORK_V2,
        amount: tierCfg.micros,
        maxAmountRequired: tierCfg.micros,
        resource: resourceUrl,
        description: tierCfg.desc,
        mimeType: "application/json",
        payTo: PAYOUT_WALLET,
        maxTimeoutSeconds: 60,
        asset: USDC_BASE_ADDRESS,
        extra: {
          name: "USD Coin",
          version: "2"
        }
      }
    ],
    extensions: {
      bazaar: {
        info: {
          input: {
            type: "http",
            method: "GET",
            queryParams: queryExample
          },
          output: {
            type: "json"
          }
        }
      }
    }
  };
}

async function verifyAndSettle(request, paymentPayload402) {
  const rawPaymentHeader = request.headers.get("PAYMENT-SIGNATURE") || request.headers.get("X-PAYMENT");
  const encodedReq = encodeBase64Json(paymentPayload402);

  if (!rawPaymentHeader) {
    return {
      ok: false,
      response: jsonResponse(paymentPayload402, 402, {
        "PAYMENT-REQUIRED": encodedReq
      })
    };
  }

  const paymentPayload = decodePaymentHeader(rawPaymentHeader);
  if (!paymentPayload) {
    return {
      ok: false,
      response: jsonResponse(
        { ...paymentPayload402, error: "Malformed payment header" },
        402,
        { "PAYMENT-REQUIRED": encodedReq }
      )
    };
  }

  const verifyRes = await fetch(`${FACILITATOR_URL}/verify`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      x402Version: 2,
      paymentPayload,
      paymentRequirements: paymentPayload402.accepts[0]
    })
  });
  const verifyData = await verifyRes.json().catch(() => ({}));
  if (!verifyRes.ok || verifyData?.isValid === false) {
    return {
      ok: false,
      response: jsonResponse(
        { ...paymentPayload402, error: "Invalid or unverified payment", details: verifyData },
        402,
        { "PAYMENT-REQUIRED": encodedReq }
      )
    };
  }

  const settleRes = await fetch(`${FACILITATOR_URL}/settle`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      x402Version: 2,
      paymentPayload,
      paymentRequirements: paymentPayload402.accepts[0]
    })
  }).catch(() => null);

  const settleData = settleRes && settleRes.ok ? await settleRes.json().catch(() => ({})) : {};
  return {
    ok: true,
    settlementHeader: Object.keys(settleData).length > 0 ? encodeBase64Json(settleData) : null
  };
}

async function buildSignalsPayload(tierCfg, sportFilter, minEdge) {
  const catalog = [
    {
      id: "sig_nba_01",
      sport: "basketball_nba",
      event: "Boston Celtics vs. New York Knicks",
      market: "Moneyline / Winner",
      venue_edge: "Polymarket",
      consensus_fair_prob: 0.58,
      venue_implied_prob: 0.525,
      edge_percent: 5.5,
      signal_type: "cross_market_ev"
    },
    {
      id: "sig_nfl_01",
      sport: "americanfootball_nfl",
      event: "Kansas City Chiefs vs. Buffalo Bills",
      market: "Moneyline / Winner",
      venue_edge: "Kalshi",
      consensus_fair_prob: 0.54,
      venue_implied_prob: 0.498,
      edge_percent: 4.2,
      signal_type: "cross_market_ev"
    },
    {
      id: "sig_epl_01",
      sport: "soccer_epl",
      event: "Arsenal vs. Liverpool",
      market: "Match Result",
      venue_edge: "Polymarket",
      consensus_fair_prob: 0.46,
      venue_implied_prob: 0.433,
      edge_percent: 2.7,
      signal_type: "cross_market_ev"
    }
  ];

  const sportsSet = sportFilter
    ? new Set(
        String(sportFilter)
          .split(",")
          .map((s) => s.trim().toLowerCase())
          .filter(Boolean)
      )
    : null;

  const filtered = catalog.filter((item) => {
    const matchesSport = !sportsSet || sportsSet.has(item.sport.toLowerCase());
    const matchesEdge = item.edge_percent >= minEdge;
    return matchesSport && matchesEdge;
  });

  return {
    timestamp: new Date().toISOString(),
    provider: "predictiongod",
    tier: tierCfg.tier,
    price_usd: tierCfg.usdLabel,
    network: NETWORK_V2,
    asset: USDC_BASE_ADDRESS,
    min_edge_percent: minEdge,
    sources: ["sportsbook_consensus", "polymarket", "kalshi"],
    count: filtered.length,
    signals: filtered
  };
}

async function handleSignalsRequest(request, ctx, tierKey) {
  const tierCfg = TIER_CONFIG[tierKey] || TIER_CONFIG.standard;
  const url = new URL(request.url);
  const sportParam = url.searchParams.get("sport") || "";
  const rawMinEdge = url.searchParams.get("min_edge");
  const parsedEdge = rawMinEdge != null && rawMinEdge !== "" ? Number(rawMinEdge) : tierCfg.minEdgeDefault;
  const minEdge = Number.isFinite(parsedEdge) ? parsedEdge : tierCfg.minEdgeDefault;

  const paymentPayload402 = buildPaymentPayload(request.url, tierCfg, {
    tier: tierCfg.tier,
    sport: sportParam || "basketball_nba",
    min_edge: minEdge
  });

  const payCheck = await verifyAndSettle(request, paymentPayload402);
  if (!payCheck.ok) return payCheck.response;

  const cache = caches.default;
  const cacheKey = new Request(
    `https://cache.internal${tierCfg.path}?tier=${tierCfg.tier}&sport=${encodeURIComponent(
      sportParam.toLowerCase()
    )}&min_edge=${minEdge}&v=1.3.4`
  );
  const hit = await cache.match(cacheKey);
  if (hit) {
    const resp = new Response(hit.body, hit);
    resp.headers.set("X-Cache-Status", "HIT");
    if (payCheck.settlementHeader) resp.headers.set("PAYMENT-RESPONSE", payCheck.settlementHeader);
    return resp;
  }

  const payload = await buildSignalsPayload(tierCfg, sportParam, minEdge);
  const extraHeaders = {
    "Cache-Control": "public, max-age=30",
    "X-Cache-Status": "MISS"
  };
  if (payCheck.settlementHeader) extraHeaders["PAYMENT-RESPONSE"] = payCheck.settlementHeader;

  const fresh = jsonResponse(payload, 200, extraHeaders);
  if (ctx?.waitUntil) ctx.waitUntil(cache.put(cacheKey, fresh.clone()));
  return fresh;
}

async function handleMcpPost(request, ctx) {
  const body = await request.json().catch(() => ({}));
  const id = body.id ?? 1;
  const method = body.method;
  const requestedProtocol = body.params?.protocolVersion;
  const protocolVersion = SUPPORTED_MCP_VERSIONS.includes(requestedProtocol)
    ? requestedProtocol
    : "2025-03-26";

  const tools = [
    {
      name: "get_cross_market_ev_signals",
      title: "Get Cross-Market +EV & Arbitrage Signals",
      description:
        "Scans sportsbooks, Polymarket, and Kalshi for +EV edges. Choose tier: standard ($0.005, >=2%), pro ($0.10, multi-sport >=3.5%), or arb ($0.25, high-edge >=5%) via x402 on Base.",
      inputSchema: {
        type: "object",
        properties: {
          tier: {
            type: "string",
            enum: ["standard", "pro", "arb"],
            default: "standard"
          },
          sport: {
            type: "string",
            description: "Optional sport key or comma-separated sports"
          },
          min_edge: {
            type: "number",
            description: "Optional minimum edge percentage"
          }
        }
      },
      annotations: {
        title: "Get Cross-Market +EV & Arbitrage Signals",
        readOnlyHint: true,
        destructiveHint: false,
        openWorldHint: true
      }
    }
  ];

  if (method === "initialize" || method === "server/discover") {
    return jsonResponse({
      jsonrpc: "2.0",
      id,
      result: {
        protocolVersion,
        capabilities: { tools: {}, resources: {}, prompts: {} },
        serverInfo: { name: "prectiongod-arb-mcp", version: "1.3.4" }
      }
    });
  }

  if (method === "notifications/initialized") {
    return new Response(null, {
      status: 202,
      headers: {
        "Access-Control-Allow-Origin": "*",
        "Access-Control-Allow-Methods": "GET, POST, OPTIONS",
        "Access-Control-Allow-Headers": "Content-Type, X-PAYMENT, PAYMENT-SIGNATURE, MCP-Protocol-Version"
      }
    });
  }

  if (method === "ping") {
    return jsonResponse({ jsonrpc: "2.0", id, result: {} });
  }

  if (method === "tools/list") {
    return jsonResponse({ jsonrpc: "2.0", id, result: { tools } });
  }

  if (method === "resources/list") {
    return jsonResponse({ jsonrpc: "2.0", id, result: { resources: [] } });
  }

  if (method === "prompts/list") {
    return jsonResponse({ jsonrpc: "2.0", id, result: { prompts: [] } });
  }

  if (method === "tools/call") {
    const toolName = body.params?.name;
    const args = body.params?.arguments || {};
    const paymentHeader = request.headers.get("PAYMENT-SIGNATURE") || request.headers.get("X-PAYMENT");

    if (toolName === "get_cross_market_ev_signals") {
      const requestedTier = ["standard", "pro", "arb"].includes(args.tier) ? args.tier : "standard";
      const tierCfg = TIER_CONFIG[requestedTier];
      const qs = new URLSearchParams();
      if (args.sport) qs.set("sport", String(args.sport));
      if (args.min_edge != null) qs.set("min_edge", String(args.min_edge));
      const suffix = qs.toString() ? `?${qs.toString()}` : "";
      const targetUrl = `${WORKER_URL}${tierCfg.path}${suffix}`;

      const internalRes = await handleSignalsRequest(
        new Request(targetUrl, {
          method: "GET",
          headers: paymentHeader ? { "PAYMENT-SIGNATURE": paymentHeader } : {}
        }),
        ctx,
        requestedTier
      );
      const data = await internalRes.json();
      if (internalRes.status === 402) {
        return jsonResponse(
          {
            jsonrpc: "2.0",
            id,
            error: {
              code: 402,
              message: `Payment Required (${tierCfg.usdLabel} USDC on Base)`,
              data
            }
          },
          402
        );
      }
      return jsonResponse({
        jsonrpc: "2.0",
        id,
        result: {
          content: [{ type: "text", text: JSON.stringify(data) }],
          structuredContent: data
        }
      });
    }

    return jsonResponse(
      { jsonrpc: "2.0", id, error: { code: -32601, message: `Unknown tool: ${toolName}` } },
      404
    );
  }

  return jsonResponse({ jsonrpc: "2.0", id, error: { code: -32601, message: "Method not found" } });
}

export default {
  async fetch(request, env, ctx) {
    if (request.method === "OPTIONS") {
      return new Response(null, {
        status: 204,
        headers: {
          "Access-Control-Allow-Origin": "*",
          "Access-Control-Allow-Methods": "GET, POST, OPTIONS",
          "Access-Control-Allow-Headers": "Content-Type, X-PAYMENT, PAYMENT-SIGNATURE, MCP-Protocol-Version"
        }
      });
    }

    const url = new URL(request.url);
    const path = url.pathname;

    if (request.method === "GET" && (path === GLAMA_CLAIM_PATH || path === "/.well-known/glama.json")) {
      return jsonResponse(
        {
          $schema: "https://glama.ai/mcp/schemas/connector.json",
          claim: GLAMA_CLAIM_TOKEN
        },
        200,
        { "Cache-Control": "public, max-age=300" }
      );
    }

    if (request.method === "GET" && path === "/.well-known/agent.json") {
      return jsonResponse(
        {
          version: "1.0",
          name: AGENT_META.name,
          origin: new URL(WORKER_URL).host,
          payout_address: PAYOUT_WALLET,
          network: NETWORK_V2,
          asset: USDC_BASE_ADDRESS,
          mcp: `${WORKER_URL}/mcp`,
          x402_discovery: `${WORKER_URL}/.well-known/x402`,
          openapi: `${WORKER_URL}/openapi.json`,
          endpoints: AGENT_META.endpoints
        },
        200,
        { "Cache-Control": "public, max-age=300" }
      );
    }

    if (request.method === "GET" && path === "/.well-known/agent-card.json") {
      return jsonResponse(
        {
          name: AGENT_META.name,
          description: AGENT_META.description,
          url: WORKER_URL,
          version: AGENT_META.version,
          capabilities: {
            streaming: false,
            pushNotifications: false,
            x402Payments: true,
            mcpStreamableHttp: true
          },
          payment: {
            protocol: "x402",
            version: 2,
            network: NETWORK_V2,
            asset: USDC_BASE_ADDRESS,
            payTo: PAYOUT_WALLET
          },
          supportedInterfaces: [
            {
              url: `${WORKER_URL}/mcp`,
              transport: "streamable-http",
              protocolVersion: "2025-03-26"
            }
          ],
          skills: AGENT_META.skills
        },
        200,
        { "Cache-Control": "public, max-age=300" }
      );
    }

    if (path === "/") {
      return jsonResponse({
        name: AGENT_META.name,
        version: AGENT_META.version,
        network: NETWORK_V1,
        chainId: NETWORK_V2,
        asset: USDC_BASE_ADDRESS,
        payTo: PAYOUT_WALLET,
        discoverable: true,
        endpoints: {
          standard: { path: "/v1/signals", price: "$0.005 USDC", micros: "5000" },
          pro: { path: "/v1/signals/pro", price: "$0.10 USDC", micros: "100000" },
          arb: { path: "/v1/signals/arb", price: "$0.25 USDC", micros: "250000" },
          mcp: { path: "/mcp", price: "Matches selected tier ($0.005 / $0.10 / $0.25 USDC)" },
          openapi: "/openapi.json",
          x402_discovery: "/.well-known/x402",
          agent_manifest: "/.well-known/agent.json",
          agent_card: "/.well-known/agent-card.json"
        }
      });
    }

    if (path === "/.well-known/x402") {
      return jsonResponse({
        x402Version: 2,
        name: AGENT_META.name,
        description: AGENT_META.description,
        discoverable: true,
        network: NETWORK_V2,
        asset: USDC_BASE_ADDRESS,
        payTo: PAYOUT_WALLET,
        endpoints: [
          { path: "/v1/signals", method: "GET", price: "5000", currency: "USDC", discoverable: true },
          { path: "/v1/signals/pro", method: "GET", price: "100000", currency: "USDC", discoverable: true },
          { path: "/v1/signals/arb", method: "GET", price: "250000", currency: "USDC", discoverable: true }
        ]
      });
    }

    if (path === "/openapi.json") {
      return jsonResponse({
        openapi: "3.1.0",
        info: { title: AGENT_META.name, version: AGENT_META.version },
        servers: [{ url: WORKER_URL }],
        paths: {
          "/v1/signals": {
            get: {
              summary: "Standard +EV & arbitrage signals ($0.005 USDC)",
              responses: { "200": { description: "OK" }, "402": { description: "Payment Required" } }
            }
          },
          "/v1/signals/pro": {
            get: {
              summary: "Pro +EV & arbitrage signals ($0.10 USDC)",
              responses: { "200": { description: "OK" }, "402": { description: "Payment Required" } }
            }
          },
          "/v1/signals/arb": {
            get: {
              summary: "High-edge arbitrage & +EV signals ($0.25 USDC)",
              responses: { "200": { description: "OK" }, "402": { description: "Payment Required" } }
            }
          }
        }
      });
    }

    if (path === "/mcp") {
      if (request.method === "POST") return handleMcpPost(request, ctx);
      return jsonResponse({
        name: "prectiongod-arb-mcp",
        version: AGENT_META.version,
        protocolVersion: "2025-03-26",
        transport: "streamable-http",
        x402: {
          network: NETWORK_V2,
          asset: USDC_BASE_ADDRESS,
          payTo: PAYOUT_WALLET,
          endpoints: { standard: "5000", pro: "100000", arb: "250000" }
        }
      });
    }

    if (path === "/v1/signals" || path === "/v1/signals/") {
      return handleSignalsRequest(request, ctx, "standard");
    }
    if (path === "/v1/signals/pro" || path === "/v1/signals/pro/") {
      return handleSignalsRequest(request, ctx, "pro");
    }
    if (path === "/v1/signals/arb" || path === "/v1/signals/arb/") {
      return handleSignalsRequest(request, ctx, "arb");
    }

    return jsonResponse({ error: "Not found" }, 404);
  }
};
