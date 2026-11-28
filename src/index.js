const PAYOUT_WALLET = "0xe77F4Cd6497f188034256E0832490f180c1c4A34";
const FACILITATOR_URL = "https://x402.org/facilitator";
const NETWORK_V2 = "eip155:8453";
const NETWORK_V1 = "base";
const USDC_BASE_ADDRESS = "0x833589fCD6eDb6E08f4c7C32D4f71b54bdA02913";
const WORKER_URL = "https://x402-arb-api.predictiongod.workers.dev";
const KALSHI_MARKETS_URL = "https://external-api.kalshi.com/trade-api/v2/markets?status=open&limit=200";
const GLAMA_CLAIM_TOKEN = "glama_claim_Z5uOfXKg70N3F6cH1ERZwUxlPBrlEToc";
const GLAMA_CLAIM_PATH = "/mcp/.well-known/glama.json";
const SUPPORTED_MCP_VERSIONS = ["2025-03-26", "2024-11-05"];

const TIERS: Record<
  string,
  {
    micros: string;
    usdLabel: string;
    defaultMinEdge: number;
    defaultSports: string;
    markets: string;
    desc: string;
  }
> = {
  standard: {
    micros: "5000",
    usdLabel: "$0.005",
    defaultMinEdge: 2.0,
    defaultSports: "upcoming",
    markets: "h2h,spreads",
    desc: "Returns real-time +EV and arbitrage signals comparing vig-free sportsbook consensus against Polymarket and Kalshi (>=2% edge)."
  },
  pro: {
    micros: "100000",
    usdLabel: "$0.10",
    defaultMinEdge: 3.5,
    defaultSports: "basketball_nba,americanfootball_nfl,icehockey_nhl,soccer_epl",
    markets: "h2h,spreads,totals",
    desc: "Multi-sport +EV and arbitrage scan across NBA, NFL, NHL, and EPL comparing sportsbooks vs Polymarket & Kalshi (>=3.5% edge)."
  },
  arb: {
    micros: "250000",
    usdLabel: "$0.25",
    defaultMinEdge: 5.0,
    defaultSports: "upcoming",
    markets: "h2h,spreads,totals",
    desc: "High-conviction arbitrage and +EV filter returning >=5.0% mispricings across sportsbooks, Polymarket, and Kalshi."
  }
};

function jsonResponse(data: unknown, status = 200, extraHeaders: Record<string, string> = {}) {
  return new Response(JSON.stringify(data), {
    status,
    headers: { "Content-Type": "application/json", ...extraHeaders }
  });
}

function encodeBase64Json(obj: unknown) {
  const bytes = new TextEncoder().encode(JSON.stringify(obj));
  let binary = "";
  for (let i = 0; i < bytes.length; i += 1) {
    binary += String.fromCharCode(bytes[i]);
  }
  return btoa(binary);
}

function decodePaymentHeader(rawHeader: string | null) {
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

function americanToProb(odds: number) {
  return odds > 0 ? 100 / (odds + 100) : Math.abs(odds) / (Math.abs(odds) + 100);
}

function normalizeName(str: unknown) {
  return String(str || "").toLowerCase().replace(/[^a-z0-9\s]/g, "").trim();
}

function parseKalshiPriceDollars(market: any) {
  if (market.yes_ask_dollars != null && !Number.isNaN(Number(market.yes_ask_dollars))) return Number(market.yes_ask_dollars);
  if (market.last_price_dollars != null && !Number.isNaN(Number(market.last_price_dollars))) return Number(market.last_price_dollars);
  if (market.yes_ask != null && !Number.isNaN(Number(market.yes_ask))) return Number(market.yes_ask) / 100;
  if (market.last_price != null && !Number.isNaN(Number(market.last_price))) return Number(market.last_price) / 100;
  return null;
}

function buildPaymentPayload(
  resourceUrl: string,
  tier: {
    micros: string;
    usdLabel: string;
    defaultMinEdge: number;
    defaultSports: string;
    markets: string;
    desc: string;
  }
) {
  const bazaarExtension = {
    info: {
      input: {
        type: "http",
        method: "GET",
        queryParams: {
          sports: tier.defaultSports,
          min_edge: tier.defaultMinEdge
        }
      },
      output: {
        type: "json",
        example: {
          timestamp: "2026-11-28T12:00:00.000Z",
          tier: "standard",
          opportunities_found: 1,
          signals: [
            {
              venue: "polymarket",
              market_type: "h2h",
              event: "Away @ Home",
              target_outcome: "Home",
              edge_percent: 4.5,
              action: "BUY_HOME_ON_POLYMARKET"
            }
          ]
        }
      }
    },
    schema: {
      $schema: "https://json-schema.org/draft/2020-12/schema",
      type: "object",
      properties: {
        input: {
          type: "object",
          properties: {
            type: { type: "string", const: "http" },
            method: { type: "string", const: "GET" },
            queryParams: {
              type: "object",
              properties: {
                sports: { type: "string" },
                min_edge: { type: "number" }
              },
              additionalProperties: false
            }
          },
          required: ["type", "method"],
          additionalProperties: false
        },
        output: {
          type: "object",
          properties: {
            type: { type: "string", const: "json" },
            example: {
              type: "object",
              properties: {
                timestamp: { type: "string" },
                tier: { type: "string" },
                opportunities_found: { type: "number" },
                signals: { type: "array" }
              },
              required: ["timestamp", "opportunities_found", "signals"]
            }
          },
          required: ["type", "example"]
        }
      },
      required: ["input"]
    }
  };

  return {
    x402Version: 2,
    error: "Payment Required",
    resource: {
      url: resourceUrl,
      description: tier.desc,
      mimeType: "application/json"
    },
    accepts: [
      {
        scheme: "exact",
        network: NETWORK_V2,
        amount: tier.micros,
        maxAmountRequired: tier.micros,
        resource: resourceUrl,
        description: tier.desc,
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
      bazaar: bazaarExtension
    }
  };
}

function computeTwoWayConsensus(
  game: any,
  marketKey: string,
  homeNorm: string,
  awayNorm: string,
  targetPoint: number | null = null
) {
  let homeFairSum = 0;
  let awayFairSum = 0;
  let validBooks = 0;
  for (const book of game.bookmakers || []) {
    const market = book.markets?.find((m: any) => m.key === marketKey);
    if (!market || !Array.isArray(market.outcomes) || market.outcomes.length < 2) continue;
    const homeOutcome = market.outcomes.find(
      (o: any) =>
        normalizeName(o.name) === homeNorm &&
        (marketKey !== "spreads" || targetPoint == null || Number(o.point) === targetPoint)
    );
    const awayOutcome = market.outcomes.find(
      (o: any) =>
        normalizeName(o.name) === awayNorm &&
        (marketKey !== "spreads" || targetPoint == null || Number(o.point) === -targetPoint)
    );
    if (!homeOutcome || !awayOutcome) continue;
    const rawHome = americanToProb(Number(homeOutcome.price));
    const rawAway = americanToProb(Number(awayOutcome.price));
    const totalOverround = rawHome + rawAway;
    if (!totalOverround || totalOverround <= 0) continue;
    homeFairSum += rawHome / totalOverround;
    awayFairSum += rawAway / totalOverround;
    validBooks++;
  }
  if (validBooks === 0) return null;
  return {
    booksSampled: validBooks,
    fairHomeProb: Number((homeFairSum / validBooks).toFixed(4)),
    fairAwayProb: Number((awayFairSum / validBooks).toFixed(4))
  };
}

async function handleTieredSignals(request: Request, env: any, ctx: any, tierKey: string) {
  const tier = TIERS[tierKey] || TIERS.standard;
  const url = new URL(request.url);
  const sportsParam = (url.searchParams.get("sports") || url.searchParams.get("sport") || tier.defaultSports)
    .split(",")
    .map((s) => s.trim())
    .filter(Boolean);
  const minEdge = Number(url.searchParams.get("min_edge") || tier.defaultMinEdge);
  const rawPaymentHeader = request.headers.get("PAYMENT-SIGNATURE") || request.headers.get("X-PAYMENT");
  const paymentPayload402 = buildPaymentPayload(request.url, tier);
  const encodedReq = encodeBase64Json(paymentPayload402);

  if (!rawPaymentHeader) {
    return jsonResponse(paymentPayload402, 402, {
      "PAYMENT-REQUIRED": encodedReq,
      "Access-Control-Expose-Headers": "PAYMENT-REQUIRED, PAYMENT-RESPONSE"
    });
  }

  const paymentPayload = decodePaymentHeader(rawPaymentHeader);
  if (!paymentPayload) {
    return jsonResponse(
      { ...paymentPayload402, error: "Malformed payment header" },
      402,
      {
        "PAYMENT-REQUIRED": encodedReq,
        "Access-Control-Expose-Headers": "PAYMENT-REQUIRED, PAYMENT-RESPONSE"
      }
    );
  }

  try {
    const verifyRes = await fetch(`${FACILITATOR_URL}/verify`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        x402Version: 2,
        paymentPayload,
        paymentRequirements: paymentPayload402.accepts[0]
      })
    });
    const verifyData: any = await verifyRes.json().catch(() => ({}));
    if (!verifyRes.ok || verifyData?.isValid === false) {
      return jsonResponse(
        { ...paymentPayload402, error: "Invalid or unverified payment", details: verifyData },
        402,
        {
          "PAYMENT-REQUIRED": encodedReq,
          "Access-Control-Expose-Headers": "PAYMENT-REQUIRED, PAYMENT-RESPONSE"
        }
      );
    }

    const cache = (caches as any).default;
    const cacheKey = new Request(
      `https://cache.internal/v1/${tierKey}?sports=${encodeURIComponent(sportsParam.join(","))}&edge=${minEdge}&v=1.3.4`,
      { method: "GET" }
    );
    const cachedResponse = await cache.match(cacheKey);
    let dataResponse: Response;

    if (cachedResponse) {
      const hit = new Response(cachedResponse.body, cachedResponse);
      hit.headers.set("X-Cache-Status", "HIT");
      dataResponse = hit;
    } else {
      const apiKey = env?.ODDS_API_KEY || "";
      const [oddsResults, polyRes, kalshiRes] = await Promise.all([
        Promise.all(
          sportsParam.map((sp) =>
            fetch(
              `https://api.the-odds-api.com/v4/sports/${encodeURIComponent(sp)}/odds/?apiKey=${encodeURIComponent(apiKey)}&regions=us,eu&markets=${tier.markets}&oddsFormat=american`
            ).then((r) => (r.ok ? r.json() : []))
          )
        ),
        fetch("https://gamma-api.polymarket.com/events?closed=false&limit=100&order=volume24hr&ascending=false"),
        fetch(KALSHI_MARKETS_URL).catch(() => null)
      ]);
      if (!polyRes.ok) return jsonResponse({ error: "Upstream market feed temporarily unavailable" }, 502);

      const sportsEvents = oddsResults.flat();
      const polyEvents: any[] = await polyRes.json();
      const kalshiBody: any = kalshiRes && kalshiRes.ok ? await kalshiRes.json().catch(() => ({})) : {};
      const kalshiMarkets: any[] = Array.isArray(kalshiBody?.markets) ? kalshiBody.markets : [];
      const signals: any[] = [];

      for (const game of sportsEvents) {
        if (!game.bookmakers || game.bookmakers.length === 0) continue;
        const homeNorm = normalizeName(game.home_team);
        const awayNorm = normalizeName(game.away_team);
        const homeLastWord = homeNorm.split(" ").pop() || homeNorm;
        const awayLastWord = awayNorm.split(" ").pop() || awayNorm;
        const h2hConsensus = computeTwoWayConsensus(game, "h2h", homeNorm, awayNorm);

        const spreadPoints = new Set<number>();
        for (const book of game.bookmakers) {
          const spMarket = book.markets?.find((m: any) => m.key === "spreads");
          for (const out of spMarket?.outcomes || []) {
            if (normalizeName(out.name) === homeNorm && out.point != null) spreadPoints.add(Number(out.point));
          }
        }
        const spreadConsensuses: any[] = [];
        for (const pt of spreadPoints) {
          const spCons = computeTwoWayConsensus(game, "spreads", homeNorm, awayNorm, pt);
          if (spCons) spreadConsensuses.push({ point: pt, ...spCons });
        }

        for (const pEvent of polyEvents) {
          const titleNorm = normalizeName(pEvent.title || "");
          if (!titleNorm.includes(homeLastWord) || !titleNorm.includes(awayLastWord)) continue;
          for (const market of pEvent.markets || []) {
            if (!market?.outcomePrices || !market?.outcomes) continue;
            let outcomes: string[], prices: any[];
            try {
              outcomes = JSON.parse(market.outcomes);
              prices = JSON.parse(market.outcomePrices);
            } catch {
              continue;
            }
            outcomes.forEach((outcomeLabel, idx) => {
              const marketPrice = Number(prices[idx]);
              if (Number.isNaN(marketPrice) || marketPrice <= 0.02 || marketPrice >= 0.98) return;
              const outNorm = normalizeName(outcomeLabel);
              const isSpreadMarket = titleNorm.includes("spread") || outNorm.includes("+") || outNorm.includes("-");
              if (isSpreadMarket && spreadConsensuses.length > 0) {
                for (const sp of spreadConsensuses) {
                  if (!outNorm.includes(String(Math.abs(sp.point)))) continue;
                  const fairProb = outNorm.includes(homeLastWord)
                    ? sp.fairHomeProb
                    : outNorm.includes(awayLastWord)
                    ? sp.fairAwayProb
                    : null;
                  if (fairProb !== null) {
                    const edgePercent = Number(((fairProb - marketPrice) * 100).toFixed(2));
                    if (edgePercent >= minEdge) {
                      signals.push({
                        venue: "polymarket",
                        market_type: "spread",
                        line_point: sp.point,
                        event: `${game.away_team} @ ${game.home_team}`,
                        commence_time: game.commence_time,
                        target_outcome: outcomeLabel,
                        market_ref: { slug: pEvent.slug, price_usdc: marketPrice },
                        sportsbook_consensus: { books_sampled: sp.booksSampled, vig_free_prob: fairProb },
                        edge_percent: edgePercent,
                        action: `BUY_${outcomeLabel.toUpperCase().replace(/[^A-Z0-9]+/g, "_")}_ON_POLYMARKET`
                      });
                    }
                  }
                }
              } else if (h2hConsensus) {
                const fairProb =
                  outNorm.includes(homeLastWord) || outNorm === "yes"
                    ? h2hConsensus.fairHomeProb
                    : outNorm.includes(awayLastWord)
                    ? h2hConsensus.fairAwayProb
                    : null;
                if (fairProb !== null) {
                  const edgePercent = Number(((fairProb - marketPrice) * 100).toFixed(2));
                  if (edgePercent >= minEdge) {
                    signals.push({
                      venue: "polymarket",
                      market_type: "h2h",
                      event: `${game.away_team} @ ${game.home_team}`,
                      commence_time: game.commence_time,
                      target_outcome: outcomeLabel,
                      market_ref: { slug: pEvent.slug, price_usdc: marketPrice },
                      sportsbook_consensus: { books_sampled: h2hConsensus.booksSampled, vig_free_prob: fairProb },
                      edge_percent: edgePercent,
                      action: `BUY_${outcomeLabel.toUpperCase().replace(/[^A-Z0-9]+/g, "_")}_ON_POLYMARKET`
                    });
                  }
                }
              }
            });
          }
        }

        for (const kMarket of kalshiMarkets) {
          const kTitleNorm = normalizeName(`${kMarket.title || ""} ${kMarket.subtitle || ""}`);
          if (!kTitleNorm.includes(homeLastWord) || !kTitleNorm.includes(awayLastWord)) continue;
          const kPrice = parseKalshiPriceDollars(kMarket);
          if (kPrice == null || Number.isNaN(kPrice) || kPrice <= 0.02 || kPrice >= 0.98) continue;
          const isSpread = kTitleNorm.includes("by ") || kTitleNorm.includes("spread") || kTitleNorm.includes("points");
          if (isSpread && spreadConsensuses.length > 0) {
            for (const sp of spreadConsensuses) {
              if (!kTitleNorm.includes(String(Math.abs(sp.point)))) continue;
              let fairProb: number | null = null;
              let sideLabel = kMarket.ticker;
              if (kTitleNorm.includes(homeLastWord)) {
                fairProb = sp.fairHomeProb;
                sideLabel = `${game.home_team} ${sp.point > 0 ? `+${sp.point}` : sp.point}`;
              } else if (kTitleNorm.includes(awayLastWord)) {
                fairProb = sp.fairAwayProb;
                sideLabel = `${game.away_team} ${-sp.point > 0 ? `+${-sp.point}` : -sp.point}`;
              }
              if (fairProb !== null) {
                const edgePercent = Number(((fairProb - kPrice) * 100).toFixed(2));
                if (edgePercent >= minEdge) {
                  signals.push({
                    venue: "kalshi",
                    market_type: "spread",
                    line_point: sp.point,
                    event: `${game.away_team} @ ${game.home_team}`,
                    commence_time: game.commence_time,
                    target_outcome: sideLabel,
                    market_ref: { ticker: kMarket.ticker, price_usd: kPrice },
                    sportsbook_consensus: { books_sampled: sp.booksSampled, vig_free_prob: fairProb },
                    edge_percent: edgePercent,
                    action: `BUY_YES_ON_KALSHI_${kMarket.ticker}`
                  });
                }
              }
            }
          } else if (h2hConsensus) {
            let fairProb: number | null = null;
            let sideLabel = kMarket.ticker;
            if (kTitleNorm.includes(homeLastWord)) {
              fairProb = h2hConsensus.fairHomeProb;
              sideLabel = game.home_team;
            } else if (kTitleNorm.includes(awayLastWord)) {
              fairProb = h2hConsensus.fairAwayProb;
              sideLabel = game.away_team;
            }
            if (fairProb !== null) {
              const edgePercent = Number(((fairProb - kPrice) * 100).toFixed(2));
              if (edgePercent >= minEdge) {
                signals.push({
                  venue: "kalshi",
                  market_type: "h2h",
                  event: `${game.away_team} @ ${game.home_team}`,
                  commence_time: game.commence_time,
                  target_outcome: sideLabel,
                  market_ref: { ticker: kMarket.ticker, price_usd: kPrice },
                  sportsbook_consensus: { books_sampled: h2hConsensus.booksSampled, vig_free_prob: fairProb },
                  edge_percent: edgePercent,
                  action: `BUY_YES_ON_KALSHI_${kMarket.ticker}`
                });
              }
            }
          }
        }
      }

      signals.sort((a, b) => b.edge_percent - a.edge_percent);
      const payload = {
        timestamp: new Date().toISOString(),
        tier: tierKey,
        price_usdc: tier.usdLabel,
        min_edge_percent: minEdge,
        sports_queried: sportsParam,
        venues_compared: ["polymarket", "kalshi"],
        books_events_scanned: sportsEvents.length,
        polymarket_events_scanned: polyEvents.length,
        kalshi_markets_scanned: kalshiMarkets.length,
        opportunities_found: signals.length,
        signals
      };

      const freshResponse = jsonResponse(payload, 200, {
        "Cache-Control": "public, max-age=60",
        "X-Cache-Status": "MISS"
      });
      if (ctx?.waitUntil) ctx.waitUntil(cache.put(cacheKey, freshResponse.clone()));
      dataResponse = freshResponse;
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

    const settleData: any = settleRes && settleRes.ok ? await settleRes.json().catch(() => ({})) : {};
    const outHeaders: Record<string, string> = {
      "Access-Control-Expose-Headers": "PAYMENT-REQUIRED, PAYMENT-RESPONSE"
    };
    if (Object.keys(settleData).length > 0) {
      outHeaders["PAYMENT-RESPONSE"] = encodeBase64Json(settleData);
    }

    return new Response(dataResponse.body, {
      status: dataResponse.status,
      headers: { ...Object.fromEntries(dataResponse.headers.entries()), ...outHeaders }
    });
  } catch (err: any) {
    return jsonResponse(
      { ...paymentPayload402, error: "Payment verification or engine error", details: err.message },
      402,
      {
        "PAYMENT-REQUIRED": encodedReq,
        "Access-Control-Expose-Headers": "PAYMENT-REQUIRED, PAYMENT-RESPONSE"
      }
    );
  }
}

async function handleMcpPost(request: Request, env: any, ctx: any) {
  const body: any = await request.json().catch(() => ({}));
  const id = body.id ?? 1;
  const method = body.method;
  const requestedProtocol = body.params?.protocolVersion;
  const protocolVersion = SUPPORTED_MCP_VERSIONS.includes(requestedProtocol)
    ? requestedProtocol
    : "2025-03-26";

  const toolDefinition = {
    name: "get_cross_market_ev_signals",
    title: "Get Cross-Market +EV & Arbitrage Signals",
    description:
      "Scans sportsbooks, Polymarket, and Kalshi for +EV edges. Choose tier: standard ($0.005, >=2%), pro ($0.10, multi-sport >=3.5%), or arb ($0.25, high-edge >=5%) via x402 on Base.",
    inputSchema: {
      type: "object",
      properties: {
        tier: { type: "string", enum: ["standard", "pro", "arb"], default: "standard" },
        sport: { type: "string", description: "Optional sport key or comma-separated sports" },
        min_edge: { type: "number", description: "Optional minimum edge percentage" }
      }
    },
    annotations: {
      title: "Get Cross-Market +EV & Arbitrage Signals",
      readOnlyHint: true,
      destructiveHint: false,
      openWorldHint: true
    }
  };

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
  if (method === "notifications/initialized") return new Response(null, { status: 202 });
  if (method === "tools/list") return jsonResponse({ jsonrpc: "2.0", id, result: { tools: [toolDefinition] } });
  if (method === "resources/list") return jsonResponse({ jsonrpc: "2.0", id, result: { resources: [] } });
  if (method === "prompts/list") return jsonResponse({ jsonrpc: "2.0", id, result: { prompts: [] } });

  if (method === "tools/call") {
    const args = body.params?.arguments || {};
    const tierKey = TIERS[args.tier] ? args.tier : "standard";
    const routePath = tierKey === "pro" ? "/v1/signals/pro" : tierKey === "arb" ? "/v1/signals/arb" : "/v1/signals";
    const qs = new URLSearchParams();
    if (args.sport) qs.set("sports", args.sport);
    if (args.min_edge != null) qs.set("min_edge", String(args.min_edge));
    const targetUrl = `${WORKER_URL}${routePath}${qs.toString() ? `?${qs.toString()}` : ""}`;
    const paymentHeader = request.headers.get("PAYMENT-SIGNATURE") || request.headers.get("X-PAYMENT");
    const internalRes = await handleTieredSignals(
      new Request(targetUrl, {
        method: "GET",
        headers: paymentHeader ? { "PAYMENT-SIGNATURE": paymentHeader } : {}
      }),
      env,
      ctx,
      tierKey
    );
    const data = await internalRes.json();
    if (internalRes.status === 402) {
      return jsonResponse(
        { jsonrpc: "2.0", id, error: { code: 402, message: `Payment Required (${TIERS[tierKey].usdLabel} USDC on Base)`, data } },
        402
      );
    }
    return jsonResponse({
      jsonrpc: "2.0",
      id,
      result: { content: [{ type: "text", text: JSON.stringify(data) }], structuredContent: data }
    });
  }

  return jsonResponse({ jsonrpc: "2.0", id, error: { code: -32601, message: "Method not found" } });
}

export default {
  async fetch(request: Request, env: any, ctx: any) {
    const url = new URL(request.url);
    const path = url.pathname;

    if (request.method === "GET" && path === GLAMA_CLAIM_PATH) {
      return jsonResponse(
        {
          $schema: "https://glama.ai/mcp/schemas/connector.json",
          claim: GLAMA_CLAIM_TOKEN
        },
        200,
        { "Cache-Control": "public, max-age=300" }
      );
    }

    if (path === "/") {
      return jsonResponse({
        name: "PrectionGod Cross-Market +EV & Arbitrage API",
        version: "1.3.4",
        network: NETWORK_V1,
        chainId: NETWORK_V2,
        asset: USDC_BASE_ADDRESS,
        payTo: PAYOUT_WALLET,
        discoverable: true,
        endpoints: {
          standard: { path: "/v1/signals", price: "$0.005 USDC", micros: "5000", default_min_edge: 2.0 },
          pro: { path: "/v1/signals/pro", price: "$0.10 USDC", micros: "100000", default_min_edge: 3.5 },
          arb: { path: "/v1/signals/arb", price: "$0.25 USDC", micros: "250000", default_min_edge: 5.0 },
          mcp: { path: "/mcp", price: "Matches selected tier" },
          openapi: "/openapi.json",
          x402_discovery: "/.well-known/x402"
        },
        sample_signal: {
          venue: "polymarket",
          market_type: "h2h",
          event: "Sample Away @ Sample Home",
          target_outcome: "Sample Home",
          market_ref: { slug: "example-event-slug", price_usdc: 0.44 },
          sportsbook_consensus: { books_sampled: 6, vig_free_prob: 0.485 },
          edge_percent: 4.5,
          action: "BUY_SAMPLE_HOME_ON_POLYMARKET"
        }
      });
    }

    if (path === "/.well-known/x402") {
      return jsonResponse({
        x402Version: 2,
        name: "PrectionGod Cross-Market +EV & Arbitrage API",
        description: "Tiered cross-market +EV & arbitrage signals (Sportsbooks vs Polymarket & Kalshi).",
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
        info: { title: "PrectionGod Cross-Market +EV & Arbitrage API", version: "1.3.4" },
        servers: [{ url: WORKER_URL }],
        paths: {
          "/v1/signals": {
            get: { summary: "Standard tier ($0.005 USDC)", responses: { "200": { description: "OK" }, "402": { description: "Payment Required" } } }
          },
          "/v1/signals/pro": {
            get: { summary: "Pro multi-sport tier ($0.10 USDC)", responses: { "200": { description: "OK" }, "402": { description: "Payment Required" } } }
          },
          "/v1/signals/arb": {
            get: { summary: "High-edge arb tier ($0.25 USDC)", responses: { "200": { description: "OK" }, "402": { description: "Payment Required" } } }
          }
        }
      });
    }

    if (path === "/mcp") {
      if (request.method === "POST") return handleMcpPost(request, env, ctx);
      return jsonResponse({
        name: "prectiongod-arb-mcp",
        version: "1.3.4",
        protocolVersion: "2025-03-26",
        transport: "streamable-http",
        x402: {
          network: NETWORK_V2,
          asset: USDC_BASE_ADDRESS,
          payTo: PAYOUT_WALLET,
          tiers: { standard: "5000", pro: "100000", arb: "250000" }
        }
      });
    }

    if (path === "/v1/signals" || path === "/v1/signals/") return handleTieredSignals(request, env, ctx, "standard");
    if (path === "/v1/signals/pro" || path === "/v1/signals/pro/") return handleTieredSignals(request, env, ctx, "pro");
    if (path === "/v1/signals/arb" || path === "/v1/signals/arb/") return handleTieredSignals(request, env, ctx, "arb");

    return jsonResponse({ error: "Not found" }, 404);
  }
};
