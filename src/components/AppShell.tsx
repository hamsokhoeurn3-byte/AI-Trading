"use client";

import { usePathname } from "next/navigation";
import Sidebar from "@/components/Sidebar";
import JavisWidget from "@/components/JavisWidget";

export default function AppShell({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();

  if (pathname === "/login" || pathname === "/register") {
    return <>{children}</>;
  }

  return (
    <div className="app-shell">
      <Sidebar />
      <main className="main-area">
        <div key={pathname} className="page-transition">{children}</div>
      </main>
      <JavisWidget />
    </div>
  );
}
