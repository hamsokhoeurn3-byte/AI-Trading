import { NextResponse } from "next/server";
import { getSession } from "@/lib/auth";
import { prisma } from "@/lib/prisma";

const VALID_MARKETS = ["Forex", "Crypto", "Stocks", "Commodity"] as const;

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function validSymbol(symbol: unknown): symbol is string {
  return typeof symbol === "string" && /^[A-Za-z0-9][A-Za-z0-9./_-]{0,31}$/.test(symbol);
}

async function isAuthorized() {
  const session = await getSession();
  const userId = Number(session?.sub);
  return Number.isSafeInteger(userId) && userId > 0;
}

export async function GET() {
  if (!(await isAuthorized())) {
    return NextResponse.json({ error: "Please sign in to view your watchlist." }, { status: 401 });
  }

  try {
    const watchlist = await prisma.watchlist.findMany({
      orderBy: { symbol: "asc" },
      select: { symbol: true, market: true, createdAt: true },
    });

    return NextResponse.json({ watchlist });
  } catch (error) {
    console.error(
      "Market watchlist lookup failed:",
      error instanceof Error ? error.message : "Unknown error",
    );
    return NextResponse.json({ error: "Could not load the watchlist." }, { status: 500 });
  }
}

export async function POST(request: Request) {
  if (!(await isAuthorized())) {
    return NextResponse.json({ error: "Please sign in to update your watchlist." }, { status: 401 });
  }

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Invalid watchlist request." }, { status: 400 });
  }

  if (
    !isRecord(body) ||
    !validSymbol(body.symbol) ||
    typeof body.market !== "string" ||
    !VALID_MARKETS.includes(body.market as (typeof VALID_MARKETS)[number])
  ) {
    return NextResponse.json({ error: "Enter a valid symbol and market type." }, { status: 400 });
  }

  try {
    const item = await prisma.watchlist.upsert({
      where: { symbol: body.symbol.toUpperCase() },
      create: { symbol: body.symbol.toUpperCase(), market: body.market },
      update: { market: body.market },
      select: { symbol: true, market: true, createdAt: true },
    });

    return NextResponse.json({ item });
  } catch (error) {
    console.error(
      "Market watchlist save failed:",
      error instanceof Error ? error.message : "Unknown error",
    );
    return NextResponse.json({ error: "Could not save this watchlist item." }, { status: 500 });
  }
}

export async function DELETE(request: Request) {
  if (!(await isAuthorized())) {
    return NextResponse.json({ error: "Please sign in to update your watchlist." }, { status: 401 });
  }

  const symbol = new URL(request.url).searchParams.get("symbol")?.trim() ?? null;
  if (!validSymbol(symbol)) {
    return NextResponse.json({ error: "Enter a valid market symbol." }, { status: 400 });
  }

  try {
    await prisma.watchlist.deleteMany({ where: { symbol: symbol.toUpperCase() } });
    return NextResponse.json({ success: true });
  } catch (error) {
    console.error(
      "Market watchlist removal failed:",
      error instanceof Error ? error.message : "Unknown error",
    );
    return NextResponse.json({ error: "Could not remove this watchlist item." }, { status: 500 });
  }
}
