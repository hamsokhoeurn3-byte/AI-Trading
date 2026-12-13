import { redirect } from "next/navigation";
import PageHeader from "@/components/PageHeader";
import { getSession } from "@/lib/auth";
import { prisma } from "@/lib/prisma";

function IntegrationStatus({ name, configured }: { name: string; configured: boolean }) {
  return (
    <div className="settings-integration">
      <div>
        <strong>{name}</strong>
        <p>{configured ? "Server-side configuration is present." : "Not configured."}</p>
      </div>
      <span className={`settings-status ${configured ? "configured" : ""}`}>
        {configured ? "Configured" : "Required"}
      </span>
    </div>
  );
}

export default async function SettingsPage() {
  const session = await getSession();
  const userId = Number(session?.sub);
  if (!Number.isSafeInteger(userId) || userId < 1) {
    redirect("/login");
  }

  let owner: { username: string; email: string; role: string; createdAt: Date } | null;
  try {
    owner = await prisma.user.findUnique({
      where: { id: userId },
      select: { username: true, email: true, role: true, createdAt: true },
    });
  } catch (error) {
    console.error(
      "Settings profile load failed:",
      error instanceof Error ? error.message : "Unknown error",
    );
    owner = null;
  }

  return (
    <>
      <PageHeader title="Settings" subtitle="Review your workspace profile and provider configuration." />
      <div className="content-grid">
        <section className="panel wide-panel">
          <div className="panel-heading">
            <div><h2>Owner profile</h2><p>Private account details for this workspace.</p></div>
          </div>
          {owner ? (
            <dl className="settings-profile">
              <div><dt>Username</dt><dd>{owner.username}</dd></div>
              <div><dt>Email</dt><dd>{owner.email}</dd></div>
              <div><dt>Role</dt><dd>{owner.role}</dd></div>
              <div><dt>Account created</dt><dd>{owner.createdAt.toISOString().slice(0, 10)}</dd></div>
            </dl>
          ) : (
            <p className="market-error" role="alert">
              Profile data is unavailable. Check the database connection and try again.
            </p>
          )}

          <div className="panel-heading settings-section-heading">
            <div><h2>Provider configuration</h2><p>Only checks whether server-side keys are set; key values are never displayed.</p></div>
          </div>
          <div className="settings-integrations">
            <IntegrationStatus name="Gemini AI" configured={Boolean(process.env.GEMINI_API_KEY)} />
            <IntegrationStatus name="Twelve Data market data" configured={Boolean(process.env.TWELVE_DATA_API_KEY)} />
          </div>
          <div className="notice">
            API keys belong in the local server environment file, never in browser code or database settings.
            Restart the development server after changing environment variables.
          </div>
        </section>

        <aside className="panel side-panel">
          <h3>Display preferences</h3>
          <p className="muted-text">
            Use the light/dark switch in the page header. Your choice is saved in this browser.
          </p>
          <hr />
          <h3>Security</h3>
          <p className="muted-text">
            Workspace pages and APIs require the Owner session. Provider credentials stay server-side.
          </p>
        </aside>
      </div>
    </>
  );
}
