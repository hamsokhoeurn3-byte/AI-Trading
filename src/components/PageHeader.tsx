"use client";

import { useEffect, useState } from "react";
import { Bell, Moon, Search, Sun } from "lucide-react";

export default function PageHeader({ title, subtitle }: { title: string; subtitle: string }) {
  const [theme, setTheme] = useState<"dark" | "light">("dark");

  useEffect(() => {
    const savedTheme = localStorage.getItem("tradelab-theme");
    const currentTheme = savedTheme === "light" || savedTheme === "dark"
      ? savedTheme
      : document.documentElement.dataset.theme === "light"
        ? "light"
        : "dark";
    setTheme(currentTheme);
  }, []);

  function toggleTheme() {
    const nextTheme = theme === "dark" ? "light" : "dark";
    setTheme(nextTheme);
    document.documentElement.dataset.theme = nextTheme;
    localStorage.setItem("tradelab-theme", nextTheme);
  }

  return <header className="page-header">
    <div><div className="eyebrow">TRADELAB AI / WORKSPACE</div><h1>{title}</h1><p>{subtitle}</p></div>
    <div className="header-actions">
      <button className="icon-button" aria-label="Search"><Search size={18}/></button>
      <button className="icon-button" aria-label="Notifications"><Bell size={18}/></button>
      <button
        className="theme-switch"
        type="button"
        role="switch"
        aria-checked={theme === "light"}
        aria-label={`Switch to ${theme === "dark" ? "light" : "dark"} mode`}
        onClick={toggleTheme}
      >
        <span className="theme-switch-icon"><Moon size={13}/></span>
        <span className="theme-switch-thumb"/>
        <span className="theme-switch-icon"><Sun size={13}/></span>
      </button>
      <div className="header-avatar">O</div>
    </div>
  </header>;
}
