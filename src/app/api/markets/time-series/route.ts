import { NextResponse } from "next/server";
import { getSession } from "@/lib/auth";
import {
  getMarketTimeSeries,
  TwelveDataError,
  TWELVE_DATA_INTERVALS,
  type TwelveDataInterval,
} from "@/lib/market-data/twelve-data";

function validSymbol(symbol: string | null): symbol is string {
  return symbol !== null && /^[A-Za-z0-9][A-Za-z0-9./_-]{0,31}$/.test(symbol);
}

export async function GET(request: Request) {
  const session = await getSession();
  const userId = Number(session?.sub);
  if (!Number.isSafeInteger(userId) || userId < 1) {
    return NextResponse.json({ error: "Please sign in to view market data." }, { status: 401 });
  }

  const params = new URL(request.url).searchParams;
  const symbol = params.get("symbol")?.trim() ?? null;
  const interval = params.get("interval") ?? "1day";
  const outputsizeParam = params.get("outputsize") ?? "60";
  const outputsize = Number(outputsizeParam);

  if (!validSymbol(symbol)) {
    return NextResponse.json({ error: "Enter a valid market symbol." }, { status: 400 });
  }
  if (!TWELVE_DATA_INTERVALS.includes(interval as TwelveDataInterval)) {
    return NextResponse.json({ error: "Select a supported candle interval." }, { status: 400 });
  }
  if (!Number.isSafeInteger(outputsize) || outputsize < 1 || outputsize > 250) {
    return NextResponse.json({ error: "Candle count must be between 1 and 250." }, { status: 400 });
  }

  try {
    const series = await getMarketTimeSeries(
      symbol.toUpperCase(),
      interval as TwelveDataInterval,
      outputsize,
    );
    return NextResponse.json({ series });
  } catch (error) {
    if (error instanceof TwelveDataError) {
      return NextResponse.json({ error: error.message }, { status: error.statusCode });
    }

    console.error(
      "Market time-series request failed:",
      error instanceof Error ? error.message : "Unknown error",
    );
    return NextResponse.json({ error: "Could not load historical market data." }, { status: 500 });
  }
}
