import type { LucideIcon } from "lucide-react";
export default function StatCard({label,value,change,icon:Icon}: {label:string;value:string;change:string;icon:LucideIcon}) { return <div className="stat-card"><div className="stat-top"><span>{label}</span><span className="stat-icon"><Icon size={18}/></span></div><strong>{value}</strong><small>{change}</small></div>; }
