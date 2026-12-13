import { NextResponse } from "next/server";
import { Type, type Content, type FunctionDeclaration } from "@google/genai";
import { getSession } from "@/lib/auth";
import { gemini } from "@/lib/gemini";
import { prisma } from "@/lib/prisma";
import {
  getMarketQuote,
  getMarketTimeSeries,
  TWELVE_DATA_INTERVALS,
  TwelveDataError,
  type TwelveDataInterval,
} from "@/lib/market-data/twelve-data";

const MODEL = "gemini-3.8-flash";
const MAX_MESSAGE_LENGTH = 2000;
const MAX_HISTORY_ITEMS = 10;
const MAX_TOOL_ROUNDS = 3;

type IncomingHistoryItem = {
  role: "user" | "assistant";
  content: string;
};

const JAVIS_SYSTEM_INSTRUCTION = `You are Javis, the commercial trading and course-studio copilot inside TRADELAB AI.
Be concise, sharp, and practical—well suited for quick reading or spoken voice replies.
You can:
1. Analyze market setups, risk management, and trading strategies, and help outline, structure, and market paid trading courses.
2. Call get_market_quote and get_market_candles to fetch real market data from Twelve Data when asked about a symbol's price, change, or recent candles.
3. Use the user's Watchlist and recent Trading Journal entries provided in the context when relevant.

Rules:
- Never invent prices, percentages, or journal entries; use tool results or provided context, or state what is unavailable.
- Never guarantee profits or give personalized financial advice; emphasize risk management.
- Keep answers concise (short paragraphs or brief bullet points) unless the user asks for deep detail.`;

const TOOL_DECLARATIONS: FunctionDeclaration[] = [
  {
    name: "get_market_quote",
    description:
      "Fetch the latest market quote (price, change, percentChange, marketOpen, exchange, currency) from Twelve Data for a symbol such as EUR/USD, AAPL, or BTC/USD.",
    parameters: {
      type: Type.OBJECT,
      properties: {
        symbol: {
          type: Type.STRING,
          description: "Ticker or pair symbol, e.g. EUR/USD, XAU/USD, AAPL, BTC/USD.",
        },
      },
      required: ["symbol"],
    },
  },
  {
    name: "get_market_candles",
    description:
      "Fetch recent historical OHLCV candles from Twelve Data for a symbol and interval.",
    parameters: {
      type: Type.OBJECT,
      properties: {
        symbol: {
          type: Type.STRING,
          description: "Ticker or pair symbol, e.g. EUR/USD, AAPL, BTC/USD.",
        },
        interval: {
          type: Type.STRING,
          description: "Candle interval, e.g. 1min, 5min, 15min, 1h, 4h, 1day, 1week.",
        },
        count: {
          type: Type.INTEGER,
          description: "Number of recent candles to fetch (1 to 20, default 10).",
        },
      },
      required: ["symbol"],
    },
  },
];

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function isQuotaError(error: unknown) {
  if (isRecord(error)) {
    if (
      error.status === 429 ||
      error.code === 429 ||
      error.status === "RESOURCE_EXHAUSTED" ||
      error.code === "RESOURCE_EXHAUSTED"
    ) {
      return true;
    }
  }
  const message = error instanceof Error ? error.message : "";
  return message.toLowerCase().includes("quota") || message.includes("RESOURCE_EXHAUSTED");
}

function isUnavailableError(error: unknown) {
  if (isRecord(error) && (error.status === 503 || error.code === 503)) {
    return true;
  }
  const message = error instanceof Error ? error.message : "";
  return message.includes("UNAVAILABLE") || message.includes("503");
}

function parseInterval(value: unknown): TwelveDataInterval {
  if (typeof value === "string" && (TWELVE_DATA_INTERVALS as readonly string[]).includes(value)) {
    return value as TwelveDataInterval;
  }
  return "1day";
}

async function executeToolCall(name: string, args: Record<string, unknown> | undefined) {
  const rawSymbol = typeof args?.symbol === "string" ? args.symbol.trim().toUpperCase() : "";
  if (!rawSymbol) {
    return { error: "A symbol is required." };
  }

  try {
    if (name === "get_market_quote") {
      const quote = await getMarketQuote(rawSymbol);
      return { quote };
    }

    if (name === "get_market_candles") {
      const interval = parseInterval(args?.interval);
      const rawCount = typeof args?.count === "number" ? Math.round(args.count) : 10;
      const count = Math.min(20, Math.max(1, Number.isFinite(rawCount) ? rawCount : 10));
      const series = await getMarketTimeSeries(rawSymbol, interval, count);
      return {
        symbol: series.symbol,
        interval: series.interval,
        currency: series.currency,
        candles: series.candles.slice(-count),
      };
    }

    return { error: `Unknown tool: ${name}` };
  } catch (error) {
    if (error instanceof TwelveDataError) {
      return { error: error.message };
    }
    return { error: "Market data request failed." };
  }
}

async function loadWorkspaceContext(userId: number) {
  const [watchlist, journals] = await Promise.all([
    prisma.watchlist.findMany({
      orderBy: { createdAt: "desc" },
      take: 15,
      select: { symbol: true, market: true },
    }),
    prisma.tradingJournal.findMany({
      where: { userId },
      orderBy: { createdAt: "desc" },
      take: 5,
      select: {
        title: true,
        symbol: true,
        direction: true,
        profitLoss: true,
        emotionalState: true,
        lessonsLearned: true,
        createdAt: true,
      },
    }),
  ]);

  const watchlistText = watchlist.length
    ? watchlist.map((item) => `${item.symbol} (${item.market})`).join(", ")
    : "Empty";

  const journalText = journals.length
    ? journals
        .map((entry) => {
          const pnl = entry.profitLoss !== null ? `PnL=${entry.profitLoss.toString()}` : "PnL=n/a";
          const sym = entry.symbol || "n/a";
          const dir = entry.direction || "n/a";
          const mood = entry.emotionalState || "n/a";
          const lesson = entry.lessonsLearned ? ` | Lesson: ${entry.lessonsLearned.slice(0, 120)}` : "";
          return `- ${entry.title} [${sym} ${dir}, ${pnl}, mood=${mood}]${lesson}`;
        })
        .join("\n")
    : "No journal entries yet";

  return {
    watchlistCount: watchlist.length,
    journalCount: journals.length,
    summary: `Workspace context:\nWatchlist: ${watchlistText}\nRecent Trading Journal entries:\n${journalText}`,
  };
}

function normalizeHistory(raw: unknown): Content[] {
  if (!Array.isArray(raw)) {
    return [];
  }

  return raw
    .filter(
      (item): item is IncomingHistoryItem =>
        isRecord(item) &&
        (item.role === "user" || item.role === "assistant") &&
        typeof item.content === "string" &&
        item.content.trim().length > 0,
    )
    .slice(-MAX_HISTORY_ITEMS)
    .map((item) => ({
      role: item.role === "assistant" ? "model" : "user",
      parts: [{ text: item.content.trim().slice(0, MAX_MESSAGE_LENGTH) }],
    }));
}

export async function POST(request: Request) {
  const session = await getSession();
  const userId = Number(session?.sub);
  if (!Number.isSafeInteger(userId) || userId <= 0) {
    return NextResponse.json({ error: "Please sign in to use Javis." }, { status: 401 });
  }

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Invalid request body." }, { status: 400 });
  }

  const rawMessage = isRecord(body) && typeof body.message === "string" ? body.message.trim() : "";
  if (!rawMessage) {
    return NextResponse.json({ error: "Please enter or speak a message for Javis." }, { status: 400 });
  }
  if (rawMessage.length > MAX_MESSAGE_LENGTH) {
    return NextResponse.json(
      { error: `Message must be ${MAX_MESSAGE_LENGTH} characters or less.` },
      { status: 400 },
    );
  }

  const history = normalizeHistory(isRecord(body) ? body.history : undefined);
  const context = await loadWorkspaceContext(userId);
  const usedTools: string[] = [];

  const contents: Content[] = [
    ...history,
    { role: "user", parts: [{ text: rawMessage }] },
  ];

  try {
    let reply = "";

    for (let round = 0; round <= MAX_TOOL_ROUNDS; round++) {
      const response = await gemini.models.generateContent({
        model: MODEL,
        contents,
        config: {
          systemInstruction: `${JAVIS_SYSTEM_INSTRUCTION}\n\n${context.summary}`,
          maxOutputTokens: 900,
          tools: [{ functionDeclarations: TOOL_DECLARATIONS }],
        },
      });

      const functionCalls = response.functionCalls;
      if (functionCalls && functionCalls.length > 0 && round < MAX_TOOL_ROUNDS) {
        const modelContent = response.candidates?.[0]?.content;
        if (modelContent) {
          contents.push(modelContent);
        }

        const responseParts = await Promise.all(
          functionCalls.map(async (call) => {
            const toolName = call.name ?? "unknown";
            const symbol = isRecord(call.args) && typeof call.args.symbol === "string" ? call.args.symbol : "";
            usedTools.push(symbol ? `${toolName}(${symbol.toUpperCase()})` : toolName);
            const result = await executeToolCall(
              toolName,
              isRecord(call.args) ? call.args : undefined,
            );
            return {
              functionResponse: {
                name: toolName,
                response: result,
              },
            };
          }),
        );

        contents.push({ role: "user", parts: responseParts });
        continue;
      }

      reply = response.text?.trim() ?? "";
      break;
    }

    if (!reply) {
      return NextResponse.json(
        { error: "Javis received an empty response. Please try again." },
        { status: 502 },
      );
    }

    return NextResponse.json({
      reply,
      toolsUsed: [...new Set(usedTools)],
      context: {
        watchlistCount: context.watchlistCount,
        journalCount: context.journalCount,
      },
    });
  } catch (error) {
    console.error("Javis request failed:", error instanceof Error ? error.message : "Unknown error");

    if (isQuotaError(error)) {
      return NextResponse.json(
        { error: "Javis could not reply because your Gemini project quota was exceeded." },
        { status: 429 },
      );
    }

    if (isUnavailableError(error)) {
      return NextResponse.json(
        { error: "Gemini is temporarily busy (503). Please try again in a moment." },
        { status: 503 },
      );
    }

    return NextResponse.json(
      { error: "Javis could not answer right now. Please try again." },
      { status: 502 },
    );
  }
}
