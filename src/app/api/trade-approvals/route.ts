import { NextResponse } from "next/server";
import { Prisma } from "@prisma/client";
import { getSession } from "@/lib/auth";
import { prisma } from "@/lib/prisma";

const PRICE_DECIMAL = /^\d{1,12}(?:\.\d{1,8})?$/;
const QUANTITY_DECIMAL = /^\d{1,14}(?:\.\d{1,10})?$/;
const SYMBOL = /^[A-Za-z0-9][A-Za-z0-9./_-]{0,31}$/;
const FIELDS = new Set([
  "symbol",
  "direction",
  "entryPrice",
  "stopLoss",
  "takeProfit",
  "quantity",
  "reasoning",
]);

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

async function isAuthorized() {
  const session = await getSession();
  const userId = Number(session?.sub);
  return Number.isSafeInteger(userId) && userId > 0;
}

function serializeProposal(proposal: Awaited<ReturnType<typeof prisma.tradeProposal.findMany>>[number]) {
  return {
    ...proposal,
    entryPrice: proposal.entryPrice.toString(),
    stopLoss: proposal.stopLoss.toString(),
    takeProfit: proposal.takeProfit.toString(),
    quantity: proposal.quantity?.toString() ?? null,
    riskPercent: proposal.riskPercent?.toString() ?? null,
    approvedAt: proposal.approvedAt?.toISOString() ?? null,
    rejectedAt: proposal.rejectedAt?.toISOString() ?? null,
    createdAt: proposal.createdAt.toISOString(),
  };
}

export async function GET() {
  if (!(await isAuthorized())) {
    return NextResponse.json({ error: "Please sign in to view trade proposals." }, { status: 401 });
  }

  try {
    const proposals = await prisma.tradeProposal.findMany({
      orderBy: [{ createdAt: "desc" }, { id: "desc" }],
    });
    return NextResponse.json({ proposals: proposals.map(serializeProposal) });
  } catch (error) {
    console.error(
      "Trade proposal lookup failed:",
      error instanceof Error ? error.message : "Unknown error",
    );
    return NextResponse.json({ error: "Could not load trade proposals." }, { status: 500 });
  }
}

export async function POST(request: Request) {
  if (!(await isAuthorized())) {
    return NextResponse.json({ error: "Please sign in to create a proposal." }, { status: 401 });
  }

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Invalid proposal request." }, { status: 400 });
  }

  if (!isRecord(body) || Object.keys(body).some((key) => !FIELDS.has(key))) {
    return NextResponse.json({ error: "The proposal contains unsupported fields." }, { status: 400 });
  }

  const { symbol, direction, entryPrice, stopLoss, takeProfit, quantity, reasoning } = body;
  if (typeof symbol !== "string" || !SYMBOL.test(symbol.trim())) {
    return NextResponse.json({ error: "Enter a valid market symbol." }, { status: 400 });
  }
  if (direction !== "LONG" && direction !== "SHORT") {
    return NextResponse.json({ error: "Choose LONG or SHORT." }, { status: 400 });
  }

  const prices = [entryPrice, stopLoss, takeProfit];
  if (
    prices.some((price) =>
      (typeof price !== "string" && typeof price !== "number") ||
      typeof price === "boolean" ||
      !PRICE_DECIMAL.test(String(price)) ||
      !Number.isFinite(Number(price)) ||
      Number(price) <= 0
    )
  ) {
    return NextResponse.json({ error: "Enter valid prices with up to 8 decimals." }, { status: 400 });
  }
  const entry = new Prisma.Decimal(String(entryPrice));
  const stop = new Prisma.Decimal(String(stopLoss));
  const target = new Prisma.Decimal(String(takeProfit));
  if (
    (direction === "LONG" && !(stop.lt(entry) && entry.lt(target))) ||
    (direction === "SHORT" && !(target.lt(entry) && entry.lt(stop)))
  ) {
    return NextResponse.json(
      { error: "For LONG, use stop loss < entry < take profit; reverse this order for SHORT." },
      { status: 400 },
    );
  }

  let quantityValue: string | null = null;
  if (quantity !== undefined && quantity !== null && quantity !== "") {
    if (
      (typeof quantity !== "string" && typeof quantity !== "number") ||
      typeof quantity === "boolean" ||
      !QUANTITY_DECIMAL.test(String(quantity)) ||
      !Number.isFinite(Number(quantity)) ||
      !new Prisma.Decimal(String(quantity)).gt(0)
    ) {
      return NextResponse.json({ error: "Quantity must be a positive decimal." }, { status: 400 });
    }
    quantityValue = String(quantity);
  }
  if (reasoning !== undefined && (typeof reasoning !== "string" || reasoning.trim().length > 2000)) {
    return NextResponse.json({ error: "Reasoning must be 2,000 characters or fewer." }, { status: 400 });
  }

  try {
    const proposal = await prisma.tradeProposal.create({
      data: {
        symbol: symbol.trim().toUpperCase(),
        direction,
        entryPrice: String(entryPrice),
        stopLoss: String(stopLoss),
        takeProfit: String(takeProfit),
        quantity: quantityValue,
        reasoning: typeof reasoning === "string" ? reasoning.trim() || null : null,
      },
    });
    return NextResponse.json({ proposal: serializeProposal(proposal) }, { status: 201 });
  } catch (error) {
    console.error(
      "Trade proposal creation failed:",
      error instanceof Error ? error.message : "Unknown error",
    );
    return NextResponse.json({ error: "Could not create this proposal." }, { status: 500 });
  }
}

export async function PATCH(request: Request) {
  if (!(await isAuthorized())) {
    return NextResponse.json({ error: "Please sign in to review proposals." }, { status: 401 });
  }

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Invalid proposal review request." }, { status: 400 });
  }

  if (
    !isRecord(body) ||
    Object.keys(body).some((key) => key !== "id" && key !== "status") ||
    !Number.isSafeInteger(body.id) ||
    Number(body.id) < 1 ||
    (body.status !== "APPROVED" && body.status !== "REJECTED")
  ) {
    return NextResponse.json({ error: "Provide a valid proposal ID and review decision." }, { status: 400 });
  }

  const id = Number(body.id);
  const status = body.status;
  try {
    const result = await prisma.tradeProposal.updateMany({
      where: { id, status: "PENDING" },
      data: {
        status,
        approvedAt: status === "APPROVED" ? new Date() : null,
        rejectedAt: status === "REJECTED" ? new Date() : null,
      },
    });
    if (result.count === 0) {
      const existing = await prisma.tradeProposal.findUnique({ where: { id }, select: { status: true } });
      return existing
        ? NextResponse.json({ error: "This proposal has already been reviewed." }, { status: 409 })
        : NextResponse.json({ error: "Proposal not found." }, { status: 404 });
    }
    const proposal = await prisma.tradeProposal.findUnique({ where: { id } });
    if (!proposal) {
      return NextResponse.json({ error: "Proposal not found." }, { status: 404 });
    }
    return NextResponse.json({ proposal: serializeProposal(proposal) });
  } catch (error) {
    console.error(
      "Trade proposal review failed:",
      error instanceof Error ? error.message : "Unknown error",
    );
    return NextResponse.json({ error: "Could not review this proposal." }, { status: 500 });
  }
}
