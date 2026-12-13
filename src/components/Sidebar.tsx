"use client";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { Activity, BookOpen, ChartCandlestick, FlaskConical, LayoutDashboard, Newspaper, BrainCircuit, ClipboardCheck, BookMarked, FileBarChart, Settings, Menu, X, LogOut } from "lucide-react";
import { useState } from "react";
import { useRouter } from "next/navigation";

const links = [
  { href: "/", label: "Dashboard", icon: LayoutDashboard },
  { href: "/academy", label: "Academy", icon: BookOpen },
  { href: "/markets", label: "Markets", icon: ChartCandlestick },
  { href: "/ai-analyst", label: "AI Analyst", icon: BrainCircuit },
  { href: "/research", label: "Market Research", icon: Newspaper },
  { href: "/practice-lab", label: "Practice Lab", icon: FlaskConical },
  { href: "/trade-approvals", label: "Trade Approval Center", icon: ClipboardCheck },
  { href: "/trading-journal", label: "Trading Journal", icon: BookMarked },
  { href: "/reports", label: "Reports", icon: FileBarChart },
  { href: "/settings", label: "Settings", icon: Settings },
];

export default function Sidebar() {
  const pathname = usePathname();
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [loggingOut, setLoggingOut] = useState(false);
  const [logoutError, setLogoutError] = useState("");

  async function handleLogout() {
    setLoggingOut(true);
    setLogoutError("");

    try {
      const response = await fetch("/api/auth/logout", { method: "POST" });
      const data = await response.json();

      if (!response.ok) {
        setLogoutError(data.message || "Logout failed. Please try again.");
        return;
      }

      router.replace("/login");
      router.refresh();
    } catch {
      setLogoutError("Unable to log out. Please try again.");
    } finally {
      setLoggingOut(false);
    }
  }

  return <>
    <button className="mobile-menu" onClick={() => setOpen(!open)} aria-label="Toggle navigation" aria-expanded={open} aria-controls="workspace-navigation">{open ? <X size={20}/> : <Menu size={20}/>}</button>
    <aside className={`sidebar ${open ? "sidebar-open" : ""}`}>
      <Link href="/" className="brand" onClick={() => setOpen(false)}><span className="brand-mark"><Activity size={21}/></span><span>TRADELAB <b>AI</b><small>LEARN · PRACTICE · GROW</small></span></Link>
      <div className="nav-caption">WORKSPACE</div>
      <nav id="workspace-navigation">{links.map(({href,label,icon:Icon}) => {
        const isActive = pathname === href;
        return <Link key={href} href={href} onClick={() => setOpen(false)} className={`nav-link ${isActive ? "active" : ""}`} aria-current={isActive ? "page" : undefined}><Icon size={18}/><span>{label}</span></Link>;
      })}</nav>
      <div className="sidebar-bottom">
        <div className="sidebar-owner">
          <div className="owner-avatar">O</div>
          <div><strong>Owner account</strong><small>Single-user workspace</small></div>
        </div>
        <button className="logout-button" type="button" onClick={handleLogout} disabled={loggingOut}>
          <LogOut size={16}/>
          <span>{loggingOut ? "Signing out..." : "Log out"}</span>
        </button>
        {logoutError && <p className="logout-error" role="alert">{logoutError}</p>}
      </div>
    </aside>
    {open && <button className="mobile-backdrop" onClick={() => setOpen(false)} aria-label="Close navigation"/>}
  </>;
}
