# TRADELAB AI

A single-owner trading education and paper-trading workspace. The project is an
early foundation, not a production-ready financial platform.

## Current foundation

- Next.js App Router, React, TypeScript, and Tailwind CSS.
- Owner registration, login, logout, and HTTP-only JWT session cookies.
- Middleware protection for workspace pages and API routes.
- Prisma with MySQL and versioned migrations under `prisma/migrations`.
- An Owner-scoped AI Analyst chat backed by Gemini, with Google Search
  grounding, source links, retrieval timestamps, and saved conversations.
- Academy course and lesson browsing with Owner-specific lesson progress.
- A Twelve Data-backed Markets page for quotes and historical candles, plus a
  signed-in watchlist. Live market data requires `TWELVE_DATA_API_KEY`.
- Search-grounded Market Research that saves its searches as AI Analyst
  conversations and displays the sources returned for each response.
- Paper-trade proposal creation and review, a private Owner-scoped trading
  journal, and database-backed learning/trading activity reports.
- A dashboard based on saved workspace records rather than sample prices.
- A development-only AI test endpoint.

The Practice Lab currently provides an illustrative calculator, not persistent
paper trading. Trade proposal approval records a review decision only; it does
not create an order or execute a virtual or real trade. Twelve Data coverage,
licensing, and delay depend on the user's subscription. Google Search grounding
may be unavailable when the Gemini project quota is exhausted.

## Windows 11 local setup

Open the project folder in VS Code, then open a PowerShell terminal in:

```powershell
D:\PERSONAL\tradelab-ai
```

Create `.env.local` from the example only if it does not already exist:

```powershell
if (-not (Test-Path .env.local)) {
  Copy-Item .env.example .env.local
}
```

Set `DATABASE_URL`, `SESSION_SECRET`, `GEMINI_API_KEY`, and
`TWELVE_DATA_API_KEY` in `.env.local`. The market-data provider key is optional
until you use the Markets page.
Never put secrets in `NEXT_PUBLIC_` variables or commit them. To generate a
session secret in Windows PowerShell:

```powershell
$bytes = New-Object byte[] 32
$rng = [Security.Cryptography.RandomNumberGenerator]::Create()
$rng.GetBytes($bytes)
[Convert]::ToBase64String($bytes)
$rng.Dispose()
```

Install dependencies if needed and start the development server:

```powershell
npm install
npm run dev
```

Open `http://localhost:3000`. If port 3000 is already in use, Next.js may use
another port; use the URL printed in the terminal.

## MySQL and migrations

Start MySQL through WAMP. For an existing database, back it up and inspect
migration status before changing it:

```powershell
npx prisma validate
npx prisma migrate status
```

Review every generated SQL migration and confirm the backup before applying
schema changes with Prisma. Do not import `database/schema.sql` into the current
database: it is a legacy starter schema with table names that do not match the
current Prisma models.

## Checks

```powershell
npx prisma validate
npx tsc --noEmit
npm run build
```

Avoid running a production build while another Next.js development server is
using the same `.next` directory. Stop a server you started with `Ctrl+C` in its
terminal before building.

## Safety and integration status

- Keep all API credentials server-side.
- Workspace pages and non-public API routes require a valid Owner session.
- `/api/db-test` and `/api/ai/test` are for development only.
- Login rate limiting and production deployment hardening still need to be
  completed before public deployment.
- AI output can be inaccurate and must not execute trades. Paper trading only;
  no real broker execution is configured.
- Gemini Google Search grounding can incur usage charges; check the current
  Gemini API pricing and terms before enabling this for other users.
- Twelve Data's individual plans are for personal/internal use; check its
  licensing before displaying data to other users. Plan coverage, delay, and
  request limits vary by instrument and subscription.
- Use market/news sources only when their API terms and licenses permit it.
