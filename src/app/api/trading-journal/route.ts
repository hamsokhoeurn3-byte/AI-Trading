import { NextResponse } from "next/server";
import { getSession } from "@/lib/auth";
import { prisma } from "@/lib/prisma";

const EDITABLE_FIELDS = [
  "title",
  "notes",
  "symbol",
  "direction",
  "entryPrice",
  "exitPrice",
  "profitLoss",
  "emotionalState",
  "lessonsLearned",
] as const;

type EditableField = (typeof EDITABLE_FIELDS)[number];
type JournalData = Partial<{
  title: string;
  notes: string | null;
  symbol: string | null;
  direction: string | null;
  entryPrice: string | null;
  exitPrice: string | null;
  profitLoss: string | null;
  emotionalState: string | null;
  lessonsLearned: string | null;
}>;

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

async function getOwnerId() {
  const session = await getSession();
  const userId = Number(session?.sub);
  return Number.isSafeInteger(userId) && userId > 0 ? userId : null;
}

async function readBody(request: Request): Promise<unknown | null> {
  try {
    return await request.json();
  } catch {
    return null;
  }
}

function validateFields(
  body: Record<string, unknown>,
  requireTitle: boolean,
  allowId = false,
): { data?: JournalData; error?: string } {
  const allowedFields = new Set<string>(EDITABLE_FIELDS);
  if (Object.keys(body).some((key) => !allowedFields.has(key) && !(allowId && key === "id"))) {
    return { error: "The request contains unsupported fields." };
  }

  const data: JournalData = {};
  for (const field of EDITABLE_FIELDS) {
    if (!(field in body)) continue;
    const value = body[field];

    if (field === "title") {
      if (typeof value !== "string" || !value.trim() || value.trim().length > 191) {
        return { error: "Enter a title of 1 to 191 characters." };
      }
      data.title = value.trim();
      continue;
    }

    if (field === "notes" || field === "lessonsLearned") {
      const maxLength = 65535;
      if (value !== null && (typeof value !== "string" || value.length > maxLength)) {
        return { error: "Notes and lessons must be 65,535 characters or fewer." };
      }
      data[field] = typeof value === "string" ? value.trim() || null : null;
      continue;
    }

    if (field === "symbol") {
      if (
        value !== null &&
        (typeof value !== "string" ||
          value.trim().length > 191 ||
          !/^[A-Za-z0-9][A-Za-z0-9./_-]{0,31}$/.test(value.trim()))
      ) {
        return { error: "Enter a valid market symbol of up to 32 characters." };
      }
      data.symbol = typeof value === "string" ? value.trim().toUpperCase() || null : null;
      continue;
    }

    if (field === "direction" || field === "emotionalState") {
      const choices =
        field === "direction"
          ? ["Long", "Short", "Flat"]
          : ["Confident", "Calm", "Anxious", "Fearful", "Greedy", "Frustrated", "Neutral"];
      if (value !== null && (typeof value !== "string" || !choices.includes(value))) {
        return {
          error:
            field === "direction"
              ? "Select a valid trade direction."
              : "Select a valid emotional state.",
        };
      }
      data[field] = typeof value === "string" ? value : null;
      continue;
    }

    if (value === null) {
      data[field] = null;
      continue;
    }
    if (
      (typeof value !== "string" && typeof value !== "number") ||
      typeof value === "boolean" ||
      !/^-?\d{1,14}(?:\.\d{1,10})?$/.test(String(value))
    ) {
      return { error: "Prices and profit/loss must be valid decimals with up to 10 decimal places." };
    }
    if (field !== "profitLoss" && Number(value) <= 0) {
      return { error: "Entry and exit prices must be greater than zero." };
    }
    data[field] = String(value);
  }

  if (requireTitle && !data.title) {
    return { error: "A title is required." };
  }
  if (Object.keys(data).length === 0) {
    return { error: "Provide at least one field to update." };
  }
  return { data };
}

export async function GET() {
  const userId = await getOwnerId();
  if (!userId) {
    return NextResponse.json({ error: "Please sign in to view your journal." }, { status: 401 });
  }

  try {
    const entries = await prisma.tradingJournal.findMany({
      where: { userId },
      orderBy: [{ createdAt: "desc" }, { id: "desc" }],
    });
    return NextResponse.json({ entries });
  } catch (error) {
    console.error(
      "Trading journal lookup failed:",
      error instanceof Error ? error.message : "Unknown error",
    );
    return NextResponse.json({ error: "Could not load your journal." }, { status: 500 });
  }
}

export async function POST(request: Request) {
  const userId = await getOwnerId();
  if (!userId) {
    return NextResponse.json({ error: "Please sign in to save journal entries." }, { status: 401 });
  }

  const body = await readBody(request);
  if (!isRecord(body)) {
    return NextResponse.json({ error: "Invalid journal entry request." }, { status: 400 });
  }
  const validation = validateFields(body, true);
  if (!validation.data) {
    return NextResponse.json({ error: validation.error }, { status: 400 });
  }

  try {
    const entry = await prisma.tradingJournal.create({
      data: { ...validation.data, title: validation.data.title!, userId },
    });
    return NextResponse.json({ entry }, { status: 201 });
  } catch (error) {
    console.error(
      "Trading journal save failed:",
      error instanceof Error ? error.message : "Unknown error",
    );
    return NextResponse.json({ error: "Could not save this journal entry." }, { status: 500 });
  }
}

export async function PATCH(request: Request) {
  const userId = await getOwnerId();
  if (!userId) {
    return NextResponse.json({ error: "Please sign in to edit journal entries." }, { status: 401 });
  }

  const body = await readBody(request);
  if (!isRecord(body) || !Number.isSafeInteger(body.id) || Number(body.id) < 1) {
    return NextResponse.json({ error: "Provide a valid journal entry ID." }, { status: 400 });
  }
  const validation = validateFields(body, false, true);
  if (!validation.data) {
    return NextResponse.json({ error: validation.error }, { status: 400 });
  }

  try {
    const result = await prisma.tradingJournal.updateMany({
      where: { id: Number(body.id), userId },
      data: validation.data,
    });
    if (result.count === 0) {
      return NextResponse.json({ error: "Journal entry not found." }, { status: 404 });
    }
    const entry = await prisma.tradingJournal.findFirst({
      where: { id: Number(body.id), userId },
    });
    if (!entry) {
      return NextResponse.json({ error: "Journal entry not found." }, { status: 404 });
    }
    return NextResponse.json({ entry });
  } catch (error) {
    console.error(
      "Trading journal update failed:",
      error instanceof Error ? error.message : "Unknown error",
    );
    return NextResponse.json({ error: "Could not update this journal entry." }, { status: 500 });
  }
}

export async function DELETE(request: Request) {
  const userId = await getOwnerId();
  if (!userId) {
    return NextResponse.json({ error: "Please sign in to delete journal entries." }, { status: 401 });
  }

  const id = Number(new URL(request.url).searchParams.get("id"));
  if (!Number.isSafeInteger(id) || id < 1) {
    return NextResponse.json({ error: "Provide a valid journal entry ID." }, { status: 400 });
  }

  try {
    const result = await prisma.tradingJournal.deleteMany({ where: { id, userId } });
    if (result.count === 0) {
      return NextResponse.json({ error: "Journal entry not found." }, { status: 404 });
    }
    return NextResponse.json({ success: true });
  } catch (error) {
    console.error(
      "Trading journal deletion failed:",
      error instanceof Error ? error.message : "Unknown error",
    );
    return NextResponse.json({ error: "Could not delete this journal entry." }, { status: 500 });
  }
}
