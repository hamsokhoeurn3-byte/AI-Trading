import { NextResponse } from "next/server";
import { getSession } from "@/lib/auth";
import { prisma } from "@/lib/prisma";

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

async function getOwnerId() {
  const session = await getSession();
  const userId = Number(session?.sub);

  return Number.isSafeInteger(userId) && userId > 0 ? userId : null;
}

export async function GET() {
  const userId = await getOwnerId();
  if (!userId) {
    return NextResponse.json({ error: "Please sign in to view the Academy." }, { status: 401 });
  }

  try {
    const courses = await prisma.course.findMany({
      where: { status: "PUBLISHED" },
      orderBy: [{ createdAt: "desc" }, { id: "asc" }],
      select: {
        id: true,
        title: true,
        description: true,
        category: true,
        level: true,
        thumbnail: true,
        lessons: {
          orderBy: [{ lessonOrder: "asc" }, { id: "asc" }],
          select: {
            id: true,
            title: true,
            content: true,
            lessonOrder: true,
            durationMinutes: true,
            progress: {
              where: { userId },
              select: { completed: true },
            },
          },
        },
      },
    });

    return NextResponse.json({
      courses: courses.map(({ lessons, ...course }) => ({
        ...course,
        lessons: lessons.map(({ progress, ...lesson }) => ({
          ...lesson,
          completed: progress[0]?.completed ?? false,
        })),
      })),
    });
  } catch (error) {
    console.error(
      "Academy course lookup failed:",
      error instanceof Error ? error.message : "Unknown error",
    );
    return NextResponse.json({ error: "Could not load Academy courses." }, { status: 500 });
  }
}

export async function PATCH(request: Request) {
  const userId = await getOwnerId();
  if (!userId) {
    return NextResponse.json({ error: "Please sign in to update lesson progress." }, { status: 401 });
  }

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Invalid lesson progress request." }, { status: 400 });
  }

  if (
    !isRecord(body) ||
    !Number.isSafeInteger(body.lessonId) ||
    (body.lessonId as number) < 1 ||
    typeof body.completed !== "boolean"
  ) {
    return NextResponse.json(
      { error: "Provide a valid lesson ID and completion status." },
      { status: 400 },
    );
  }

  const lessonId = body.lessonId as number;

  try {
    const lesson = await prisma.lesson.findFirst({
      where: { id: lessonId, course: { status: "PUBLISHED" } },
      select: { id: true },
    });
    if (!lesson) {
      return NextResponse.json({ error: "Published lesson not found." }, { status: 404 });
    }

    const progress = await prisma.lessonProgress.upsert({
      where: { userId_lessonId: { userId, lessonId } },
      create: {
        userId,
        lessonId,
        completed: body.completed,
        completedAt: body.completed ? new Date() : null,
      },
      update: {
        completed: body.completed,
        completedAt: body.completed ? new Date() : null,
      },
      select: { lessonId: true, completed: true, completedAt: true },
    });

    return NextResponse.json({ progress });
  } catch (error) {
    console.error(
      "Academy lesson progress update failed:",
      error instanceof Error ? error.message : "Unknown error",
    );
    return NextResponse.json({ error: "Could not update lesson progress." }, { status: 500 });
  }
}
