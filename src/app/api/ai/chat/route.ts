import { NextResponse } from "next/server";
import { getSession } from "@/lib/auth";
import { gemini } from "@/lib/gemini";
import { prisma } from "@/lib/prisma";

const MODEL = "gemini-3.8-flash";
const MAX_MESSAGE_LENGTH = 4000;
const MAX_CONTEXT_MESSAGES = 12;
const MAX_SEARCH_WIDGET_LENGTH = 20000;
const GROUNDED_MESSAGE_FORMAT = "tradelab-ai-grounded-v1";

const SYSTEM_INSTRUCTION = `You are the commercial trading and course-creation AI assistant for TRADELAB AI.
Help the operator analyze market setups, structure paid trading courses and curriculum, and
manage trading workflows clearly. Do not guarantee profits, present search results as live
market prices, or present your answers as personalized financial advice. Use Google Search
when a question depends on current news, market developments, or economic announcements. For
general strategy or course-building tasks, answer without searching unless it materially helps.
If current information cannot be verified with sources, say so; never invent prices, search
results, or publication dates. Do not place or execute trades. When discussing a possible
trade, emphasize risk management and human review.`;

const NO_SEARCH_SYSTEM_INSTRUCTION = `${SYSTEM_INSTRUCTION}
Google Search is not enabled for this request. Answer strategy, analysis, or course-creation
questions, but do not assert current prices, news, market conditions, or event schedules.
If asked for current information, explain that it cannot be verified in this response.`;

type GroundingSource = {
  title: string;
  url: string;
};

type StoredGrounding = {
  format: typeof GROUNDED_MESSAGE_FORMAT;
  text: string;
  retrievedAt: string;
  sources: GroundingSource[];
  searchSuggestionsHtml: string | null;
};

type GroundingSupportLike = {
  segment?: { endIndex?: number };
  groundingChunkIndices?: number[];
};

type GeminiGroundingLike = {
  groundingChunks?: { web?: { uri?: string; title?: string } }[];
  groundingSupports?: GroundingSupportLike[];
  webSearchQueries?: string[];
  searchEntryPoint?: { renderedContent?: string };
};

function shouldUseGoogleSearch(message: string) {
  const currentInformation =
    /\b(today|tonight|yesterday|tomorrow|currently|current|latest|recent|news|price|prices|quote|quotes|moving|moved|upcoming|right now|happening|market overview|market update|market updates|economic events?|economic calendar|economic releases?)\b/i;
  const marketAsset =
    /\b(gold|xau(?:\s*\/?\s*usd)?|bitcoin|btc(?:\s*\/?\s*usd)?|ethereum|eth(?:\s*\/?\s*usd)?|eur\s*\/?\s*usd|forex|crypto(?:currency)?|stocks?|shares?)\b/i;
  const analysisIntent =
    /\b(analy[sz]e|analysis|technical|compare|trend|support|resistance|bullish|bearish|moving|move|price|opportunit(?:y|ies))\b/i;

  return (
    currentInformation.test(message) ||
    /\bopportunit(?:y|ies)\b/i.test(message) ||
    (marketAsset.test(message) && analysisIntent.test(message))
  );
}

function unauthorized() {
  return NextResponse.json({ error: "Please sign in to use AI chat." }, { status: 401 });
}

async function getOwnerId() {
  const session = await getSession();
  const userId = Number(session?.sub);

  return Number.isSafeInteger(userId) && userId > 0 ? userId : null;
}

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

function normalizeWebUrl(value: string | undefined) {
  if (!value) {
    return null;
  }

  try {
    const url = new URL(value);
    return url.protocol === "https:" || url.protocol === "http:" ? url.toString() : null;
  } catch {
    return null;
  }
}

function readStoredGrounding(content: string): StoredGrounding | null {
  let value: unknown;

  try {
    value = JSON.parse(content);
  } catch {
    return null;
  }

  if (
    !isRecord(value) ||
    value.format !== GROUNDED_MESSAGE_FORMAT ||
    typeof value.text !== "string" ||
    typeof value.retrievedAt !== "string" ||
    Number.isNaN(Date.parse(value.retrievedAt)) ||
    !Array.isArray(value.sources)
  ) {
    return null;
  }

  const sources: GroundingSource[] = [];
  for (const source of value.sources) {
    if (!isRecord(source) || typeof source.title !== "string" || typeof source.url !== "string") {
      return null;
    }

    const url = normalizeWebUrl(source.url);
    if (!url) {
      return null;
    }

    sources.push({ title: source.title, url });
  }

  return {
    format: GROUNDED_MESSAGE_FORMAT,
    text: value.text,
    retrievedAt: value.retrievedAt,
    sources,
    searchSuggestionsHtml:
      typeof value.searchSuggestionsHtml === "string" &&
      value.searchSuggestionsHtml.length <= MAX_SEARCH_WIDGET_LENGTH
        ? value.searchSuggestionsHtml
        : null,
  };
}

function addInlineCitations(
  text: string,
  supports: GroundingSupportLike[],
  sourceIndexByChunk: Map<number, number>,
) {
  const citationsByEndIndex = new Map<number, Set<number>>();

  for (const support of supports) {
    const endIndex = support.segment?.endIndex;
    if (typeof endIndex !== "number" || !Number.isInteger(endIndex) || endIndex < 0 || endIndex > text.length) {
      continue;
    }

    for (const chunkIndex of support.groundingChunkIndices ?? []) {
      const sourceIndex = sourceIndexByChunk.get(chunkIndex);
      if (sourceIndex === undefined) {
        continue;
      }

      const citations = citationsByEndIndex.get(endIndex) ?? new Set<number>();
      citations.add(sourceIndex);
      citationsByEndIndex.set(endIndex, citations);
    }
  }

  let citedText = text;
  for (const [endIndex, sourceIndexes] of [...citationsByEndIndex.entries()].sort(
    ([left], [right]) => right - left,
  )) {
    const markers = [...sourceIndexes]
      .sort((left, right) => left - right)
      .map((sourceIndex) => `[${sourceIndex + 1}]`)
      .join("");
    citedText = `${citedText.slice(0, endIndex)} ${markers}${citedText.slice(endIndex)}`;
  }

  return citedText;
}

function storeGroundedAnswer(text: string, metadata: GeminiGroundingLike | undefined) {
  if (!metadata) {
    return text;
  }

  const sources: GroundingSource[] = [];
  const sourceIndexByChunk = new Map<number, number>();

  for (const [chunkIndex, chunk] of (metadata.groundingChunks ?? []).entries()) {
    const url = normalizeWebUrl(chunk.web?.uri);
    if (!url) {
      continue;
    }

    const existingIndex = sources.findIndex((source) => source.url === url);
    if (existingIndex >= 0) {
      sourceIndexByChunk.set(chunkIndex, existingIndex);
      continue;
    }

    let title = chunk.web?.title?.trim();
    if (!title) {
      title = new URL(url).hostname;
    }

    sourceIndexByChunk.set(chunkIndex, sources.length);
    sources.push({ title: title.slice(0, 300), url });
  }

  const searchSuggestionsHtml = metadata.searchEntryPoint?.renderedContent;
  const hasSearchEvidence =
    sources.length > 0 ||
    Boolean(metadata.webSearchQueries?.length) ||
    Boolean(searchSuggestionsHtml?.trim());

  if (!hasSearchEvidence) {
    return text;
  }

  const stored: StoredGrounding = {
    format: GROUNDED_MESSAGE_FORMAT,
    text: addInlineCitations(text, metadata.groundingSupports ?? [], sourceIndexByChunk),
    retrievedAt: new Date().toISOString(),
    sources,
    searchSuggestionsHtml:
      searchSuggestionsHtml && searchSuggestionsHtml.length <= MAX_SEARCH_WIDGET_LENGTH
        ? searchSuggestionsHtml
        : null,
  };

  return JSON.stringify(stored);
}

function messageContentForPrompt(role: string, content: string) {
  if (role !== "model") {
    return content;
  }

  const grounding = readStoredGrounding(content);
  if (!grounding) {
    return content;
  }

  const sourceList = grounding.sources
    .map((source, index) => `[${index + 1}] ${source.title}: ${source.url}`)
    .join("\n");

  return sourceList
    ? `${grounding.text}\n\nSources retrieved at ${grounding.retrievedAt}:\n${sourceList}`
    : grounding.text;
}

function serializeMessage(message: { id: bigint; role: string; content: string }) {
  const stored = message.role === "model" ? readStoredGrounding(message.content) : null;

  return {
    id: message.id.toString(),
    role: message.role === "user" ? "user" : "model",
    content: stored?.text ?? message.content,
    grounding: stored
      ? {
          retrievedAt: stored.retrievedAt,
          sources: stored.sources,
          searchSuggestionsHtml: stored.searchSuggestionsHtml,
        }
      : null,
  };
}

export async function GET(request: Request) {
  const userId = await getOwnerId();

  if (!userId) {
    return unauthorized();
  }

  const conversationIdParam = new URL(request.url).searchParams.get("conversationId");

  try {
    if (conversationIdParam === null) {
      const conversations = await prisma.aIConversation.findMany({
        where: { userId },
        orderBy: { updatedAt: "desc" },
        take: 30,
        select: { id: true, title: true, updatedAt: true },
      });

      return NextResponse.json({ conversations });
    }

    const conversationId = Number(conversationIdParam);

    if (!Number.isSafeInteger(conversationId) || conversationId < 1) {
      return NextResponse.json({ error: "Invalid conversation." }, { status: 400 });
    }

    const conversation = await prisma.aIConversation.findFirst({
      where: { id: conversationId, userId },
      select: { id: true, title: true, updatedAt: true },
    });

    if (!conversation) {
      return NextResponse.json({ error: "Conversation not found." }, { status: 404 });
    }

    const messages = await prisma.aIMessage.findMany({
      where: { conversationId },
      orderBy: { id: "desc" },
      take: 100,
      select: { id: true, role: true, content: true },
    });

    return NextResponse.json({
      conversation,
      messages: messages.reverse().map(serializeMessage),
    });
  } catch (error) {
    console.error(
      "AI chat history error:",
      error instanceof Error ? error.message : "Unknown error"
    );

    return NextResponse.json(
      { error: "Could not load chat history." },
      { status: 500 }
    );
  }
}

export async function POST(request: Request) {
  const userId = await getOwnerId();

  if (!userId) {
    return unauthorized();
  }

  let body: Record<string, unknown>;

  try {
    const parsedBody: unknown = await request.json();
    if (typeof parsedBody !== "object" || parsedBody === null || Array.isArray(parsedBody)) {
      return NextResponse.json({ error: "Invalid chat request." }, { status: 400 });
    }
    body = parsedBody as Record<string, unknown>;
  } catch {
    return NextResponse.json({ error: "Invalid chat request." }, { status: 400 });
  }

  if (typeof body.message !== "string") {
    return NextResponse.json({ error: "Enter a message to continue." }, { status: 400 });
  }

  const message = body.message.trim();

  if (!message || message.length > MAX_MESSAGE_LENGTH) {
    return NextResponse.json(
      { error: `Messages must be between 1 and ${MAX_MESSAGE_LENGTH} characters.` },
      { status: 400 }
    );
  }

  let conversationId: number | null = null;
  if (body.conversationId !== undefined && body.conversationId !== null) {
    if (
      typeof body.conversationId !== "number" ||
      !Number.isSafeInteger(body.conversationId) ||
      body.conversationId < 1
    ) {
      return NextResponse.json({ error: "Invalid conversation." }, { status: 400 });
    }
    conversationId = body.conversationId;
  }

  let existingConversation: { id: number; title: string } | null = null;
  let history: { role: string; content: string }[] = [];

  try {
    if (conversationId !== null) {
      existingConversation = await prisma.aIConversation.findFirst({
        where: { id: conversationId, userId },
        select: { id: true, title: true },
      });

      if (!existingConversation) {
        return NextResponse.json({ error: "Conversation not found." }, { status: 404 });
      }

      const storedHistory = await prisma.aIMessage.findMany({
        where: { conversationId },
        orderBy: { id: "desc" },
        take: MAX_CONTEXT_MESSAGES,
        select: { role: true, content: true },
      });
      history = storedHistory.reverse().map(({ role, content }) => ({
        role,
        content: messageContentForPrompt(role, content),
      }));
    }
  } catch (error) {
    console.error(
      "AI chat lookup error:",
      error instanceof Error ? error.message : "Unknown error"
    );

    return NextResponse.json(
      { error: "Could not load the conversation." },
      { status: 500 }
    );
  }

  let reply: string;
  const useGoogleSearch = shouldUseGoogleSearch(message);

  try {
    const response = await gemini.models.generateContent({
      model: MODEL,
      contents: [
        ...history.map(({ role, content }) => ({
          role: role === "user" ? "user" : "model",
          parts: [{ text: content }],
        })),
        { role: "user", parts: [{ text: message }] },
      ],
      config: {
        systemInstruction: useGoogleSearch ? SYSTEM_INSTRUCTION : NO_SEARCH_SYSTEM_INSTRUCTION,
        maxOutputTokens: 1024,
        ...(useGoogleSearch ? { tools: [{ googleSearch: {} }] } : {}),
      },
    });

    reply = response.text?.trim() ?? "";

    if (!reply) {
      return NextResponse.json(
        { error: "Gemini returned an empty response. Please try again." },
        { status: 502 }
      );
    }

    reply = storeGroundedAnswer(reply, response.candidates?.[0]?.groundingMetadata);
  } catch (error) {
    console.error(
      "Gemini chat request failed:",
      error instanceof Error ? error.message : "Unknown error"
    );

    if (isQuotaError(error)) {
      return NextResponse.json(
        {
          error: "Gemini could not complete this request because the project quota was exceeded. Check Google AI Studio usage and billing, then try again.",
        },
        { status: 429 }
      );
    }

    return NextResponse.json(
      { error: "Gemini could not answer right now. Please try again shortly." },
      { status: 502 }
    );
  }

  try {
    const saved = await prisma.$transaction(async (transaction) => {
      const conversation = existingConversation
        ? await transaction.aIConversation.update({
            where: { id: existingConversation.id },
            data: { updatedAt: new Date() },
            select: { id: true, title: true, updatedAt: true },
          })
        : await transaction.aIConversation.create({
            data: {
              userId,
              title: message.split(/\r?\n/, 1)[0].slice(0, 80),
            },
            select: { id: true, title: true, updatedAt: true },
          });

      const userMessage = await transaction.aIMessage.create({
        data: { conversationId: conversation.id, role: "user", content: message },
      });
      const assistantMessage = await transaction.aIMessage.create({
        data: { conversationId: conversation.id, role: "model", content: reply },
      });

      return { conversation, userMessage, assistantMessage };
    });

    return NextResponse.json({
      conversation: saved.conversation,
      messages: [
        serializeMessage(saved.userMessage),
        serializeMessage(saved.assistantMessage),
      ],
    });
  } catch (error) {
    console.error(
      "AI chat save error:",
      error instanceof Error ? error.message : "Unknown error"
    );

    return NextResponse.json(
      { error: "The answer was generated but could not be saved." },
      { status: 500 }
    );
  }
}
