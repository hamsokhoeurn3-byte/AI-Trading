import Link from "next/link";
import { redirect } from "next/navigation";
import { Activity, BookOpen, ChartNoAxesCombined, ShieldCheck } from "lucide-react";
import PageHeader from "@/components/PageHeader";
import StatCard from "@/components/StatCard";
import { getSession } from "@/lib/auth";
import { prisma } from "@/lib/prisma";

export default async function Dashboard() {
  const session = await getSession();
  const userId = Number(session?.sub);

  if (!Number.isSafeInteger(userId) || userId < 1) {
    redirect("/login");
  }

  let inProgressCourses = 0;
  let practiceTradeCount = 0;
  let closedTrades: { profitLoss: { toString(): string } | null }[] = [];
  let analysisCount = 0;
  let watchlist: { symbol: string; market: string }[] = [];

  try {
    [inProgressCourses, practiceTradeCount, closedTrades, analysisCount, watchlist] =
      await Promise.all([
        prisma.courseProgress.count({ where: { userId, completedAt: null } }),
        prisma.virtualTrade.count({ where: { account: { is: { userId } } } }),
        prisma.virtualTrade.findMany({
          where: { account: { is: { userId } }, status: "CLOSED" },
          select: { profitLoss: true },
        }),
        prisma.aIAnalysis.count({ where: { userId } }),
        prisma.watchlist.findMany({
          orderBy: { createdAt: "desc" },
          take: 6,
          select: { symbol: true, market: true },
        }),
      ]);
  } catch (error) {
    console.error(
      "Dashboard data load failed:",
      error instanceof Error ? error.message : "Unknown error",
    );

    return (
      <>
        <PageHeader title="Dashboard" subtitle="Your trading performance, market research, and course studio." />
        <div className="panel dashboard-error" role="alert">
          Dashboard data is unavailable. Check the database connection and try again.
        </div>
      </>
    );
  }

  const validClosedTrades = closedTrades.filter((trade) => trade.profitLoss !== null);
  const wins = validClosedTrades.filter((trade) => Number(trade.profitLoss?.toString()) > 0).length;
  const winRate = validClosedTrades.length
    ? `${((wins / validClosedTrades.length) * 100).toFixed(1)}%`
    : "—";

  return (
    <>
      <PageHeader title="Dashboard" subtitle="Your trading performance, market research, and course studio." />
      <div className="welcome-banner">
        <div>
          <span className="welcome-kicker">TRADING & COURSE STUDIO</span>
          <h2>Analyze markets. Build courses. Scale your trading business.</h2>
          <p>Track live market data, manage trade setups, and create premium courses for your members.</p>
        </div>
        <div className="welcome-art"><ChartNoAxesCombined size={78} /></div>
      </div>

      <div className="stats-grid">
        <StatCard
          label="Courses in progress"
          value={String(inProgressCourses)}
          change="From your learning records"
          icon={BookOpen}
        />
        <StatCard
          label="Practice trades"
          value={String(practiceTradeCount)}
          change="Saved paper-trade records"
          icon={Activity}
        />
        <StatCard
          label="Closed-trade win rate"
          value={winRate}
          change={`${validClosedTrades.length} closed trades`}
          icon={ChartNoAxesCombined}
        />
        <StatCard
          label="AI analyses"
          value={String(analysisCount)}
          change="Saved analysis records"
          icon={ShieldCheck}
        />
      </div>

      <div className="content-grid">
        <section className="panel wide-panel">
          <div className="panel-heading">
            <div>
              <h2>Watchlist</h2>
              <p>Prices are loaded on the Markets page from the configured provider.</p>
            </div>
            <Link className="soft-tag dashboard-link" href="/markets">Open Markets</Link>
          </div>
          {watchlist.length ? (
            <div className="market-table">
              <div className="market-row market-head">
                <span>SYMBOL</span><span>MARKET</span><span>PRICE</span><span>ACTION</span>
              </div>
              {watchlist.map((item) => (
                <div className="market-row" key={item.symbol}>
                  <strong>{item.symbol}</strong>
                  <span>{item.market}</span>
                  <span>Load on Markets</span>
                  <Link href="/markets">View</Link>
                </div>
              ))}
            </div>
          ) : (
            <p className="dashboard-empty">
              No instruments saved yet. Add a symbol to your watchlist from Markets.
            </p>
          )}
        </section>

        <aside className="panel side-panel">
          <div className="panel-heading">
            <div><h2>Quick start</h2><p>Choose your next step</p></div>
          </div>
          <Link className="quick-item dashboard-quick-link" href="/academy">
            <span className="quick-number">1</span>
            <div><b>Continue learning</b><small>Explore your Academy courses</small></div>
          </Link>
          <Link className="quick-item dashboard-quick-link" href="/markets">
            <span className="quick-number">2</span>
            <div><b>Review markets</b><small>Look up provider-sourced prices</small></div>
          </Link>
          <Link className="quick-item dashboard-quick-link" href="/practice-lab">
            <span className="quick-number">3</span>
            <div><b>Practice safely</b><small>Use virtual money only</small></div>
          </Link>
          <div className="notice">
            <ShieldCheck size={18} />
            <span>Practice mode only. No real orders are sent.</span>
          </div>
        </aside>
      </div>
    </>
  );
}
