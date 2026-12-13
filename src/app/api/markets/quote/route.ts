import { NextResponse } from "next/server";
import { getSession } from "@/lib/auth";
import { getMarketQuote, TwelveDataError } from "@/lib/market-data/twelve-data";

function validSymbol(symbol: string | null): symbol is string {
  return symbol !== null && /^[A-Za-z0-9][A-Za-z0-9./_-]{0,31}$/.test(symbol);
}

export async function GET(request: Request) {
  const session = await getSession();
  const userId = Number(session?.sub);
  if (!Number.isSafeInteger(userId) || userId < 1) {
    return NextResponse.json({ error: "Please sign in to view market data." }, { status: 401 });
  }

  const symbol = new URL(request.url).searchParams.get("symbol")?.trim() ?? null;
  if (!validSymbol(symbol)) {
    return NextResponse.json({ error: "Enter a valid market symbol." }, { status: 400 });
  }

  try {
    const quote = await getMarketQuote(symbol.toUpperCase());
    return NextResponse.json({ quote });
  } catch (error) {
    if (error instanceof TwelveDataError) {
      return NextResponse.json({ error: error.message }, { status: error.statusCode });
    }

    console.error(
      "Market quote request failed:",
      error instanceof Error ? error.message : "Unknown error",
    );
    return NextResponse.json({ error: "Could not load this market quote." }, { status: 500 });
  }
}
