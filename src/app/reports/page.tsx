import Link from "next/link";
import { redirect } from "next/navigation";
import { Activity, BookOpen, ChartNoAxesCombined, Sparkles } from "lucide-react";
import PageHeader from "@/components/PageHeader";
import StatCard from "@/components/StatCard";
import { getSession } from "@/lib/auth";
import { prisma } from "@/lib/prisma";

type ClosedTrade = { profitLoss: { toString(): string } | null };
type CourseProgressRow = {
  course: { title: string };
  progressPercent: { toString(): string };
};
type AnalysisRow = { symbol: string; analysisType: string | null; createdAt: Date };

export default async function ReportsPage() {
  const session = await getSession();
  const userId = Number(session?.sub);
  if (!Number.isSafeInteger(userId) || userId < 1) {
    redirect("/login");
  }

  let courses: CourseProgressRow[] = [];
  let closedTrades: ClosedTrade[] = [];
  let openTradeCount = 0;
  let completedLessonCount = 0;
  let analysisCount = 0;
  let analyses: AnalysisRow[] = [];

  try {
    [courses, closedTrades, openTradeCount, completedLessonCount, analysisCount, analyses] =
      await Promise.all([
        prisma.courseProgress.findMany({
          where: { userId },
          orderBy: { updatedAt: "desc" },
          take: 8,
          select: { progressPercent: true, course: { select: { title: true } } },
        }),
        prisma.virtualTrade.findMany({
          where: { account: { is: { userId } }, status: "CLOSED" },
          select: { profitLoss: true },
        }),
        prisma.virtualTrade.count({
          where: { account: { is: { userId } }, status: "OPEN" },
        }),
        prisma.lessonProgress.count({ where: { userId, completed: true } }),
        prisma.aIAnalysis.count({ where: { userId } }),
        prisma.aIAnalysis.findMany({
          where: { userId },
          orderBy: { createdAt: "desc" },
          take: 8,
          select: { symbol: true, analysisType: true, createdAt: true },
        }),
      ]);
  } catch (error) {
    console.error(
      "Reports data load failed:",
      error instanceof Error ? error.message : "Unknown error",
    );

    return (
      <>
        <PageHeader title="Reports" subtitle="Review your saved learning and practice activity." />
        <div className="panel dashboard-error" role="alert">
          Report data is unavailable. Check the database connection and try again.
        </div>
      </>
    );
  }

  const knownOutcomes = closedTrades.filter((trade) => trade.profitLoss !== null);
  const wins = knownOutcomes.filter((trade) => Number(trade.profitLoss?.toString()) > 0).length;
  const winRate = knownOutcomes.length
    ? `${((wins / knownOutcomes.length) * 100).toFixed(1)}%`
    : "—";

  return (
    <>
      <PageHeader title="Reports" subtitle="A summary of activity saved to your workspace." />
      <div className="stats-grid">
        <StatCard label="Closed-trade win rate" value={winRate} change={`${knownOutcomes.length} trades with recorded outcomes`} icon={ChartNoAxesCombined} />
        <StatCard label="Open practice trades" value={String(openTradeCount)} change="Virtual positions only" icon={Activity} />
        <StatCard label="Completed lessons" value={String(completedLessonCount)} change="Saved lesson progress" icon={BookOpen} />
        <StatCard label="AI analyses" value={String(analysisCount)} change="Saved analysis records" icon={Sparkles} />
      </div>

      <div className="content-grid">
        <section className="panel wide-panel">
          <div className="panel-heading">
            <div><h2>Learning progress</h2><p>Courses with saved progress</p></div>
            <Link className="soft-tag dashboard-link" href="/academy">Open Academy</Link>
          </div>
          {courses.length ? (
            <div className="report-list">
              {courses.map((course) => {
                const progress = Number(course.progressPercent.toString());
                return (
                  <div className="report-row" key={course.course.title}>
                    <div className="report-row-heading">
                      <strong>{course.course.title}</strong>
                      <span>{progress.toFixed(0)}%</span>
                    </div>
                    <div className="report-progress" role="progressbar" aria-valuenow={progress} aria-valuemin={0} aria-valuemax={100}>
                      <span style={{ width: `${Math.min(100, Math.max(0, progress))}%` }} />
                    </div>
                  </div>
                );
              })}
            </div>
          ) : (
            <p className="dashboard-empty">No course progress has been saved yet.</p>
          )}
        </section>

        <section className="panel side-panel">
          <div className="panel-heading">
            <div><h2>Recent AI analyses</h2><p>Saved analysis activity</p></div>
          </div>
          {analyses.length ? (
            <div className="report-list">
              {analyses.map((analysis) => (
                <div className="report-analysis" key={`${analysis.symbol}-${analysis.createdAt.toISOString()}`}>
                  <strong>{analysis.symbol}</strong>
                  <span>{analysis.analysisType || "Analysis"}</span>
                  <time dateTime={analysis.createdAt.toISOString()}>{analysis.createdAt.toISOString().slice(0, 10)}</time>
                </div>
              ))}
            </div>
          ) : (
            <p className="dashboard-empty">No AI analyses have been saved yet.</p>
          )}
          <Link className="report-chat-link" href="/ai-analyst">Open AI Analyst</Link>
        </section>
      </div>
    </>
  );
}
