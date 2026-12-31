import { NavLink, Navigate, Outlet, useNavigate } from "react-router-dom";
import { LayoutDashboard, ListChecks, ScanLine, Settings2, MessageSquare, LogOut, Droplets } from "lucide-react";
import { clearStaffToken, getStaffToken } from "../../lib/api";

const NAV = [
  { to: "/staff", label: "Dashboard", icon: LayoutDashboard, end: true, id: "dashboard" },
  { to: "/staff/scanner", label: "Scanner", icon: ScanLine, id: "scanner" },
  { to: "/staff/bookings", label: "Bookings", icon: ListChecks, id: "bookings" },
  { to: "/staff/messages", label: "Messages", icon: MessageSquare, id: "messages" },
  { to: "/staff/settings", label: "Event settings", icon: Settings2, id: "settings" },
];

export default function StaffLayout() {
  const nav = useNavigate();
  if (!getStaffToken()) return <Navigate to="/staff/login" replace />;
  const logout = () => { clearStaffToken(); nav("/staff/login"); };

  return (
    <div className="min-h-screen bg-slate-50">
      <header className="sticky top-0 z-30 border-b border-slate-200 bg-white/90 backdrop-blur">
        <div className="mx-auto flex max-w-7xl items-center gap-4 px-4 sm:px-6">
          <div className="flex items-center gap-2 py-3 text-sm font-semibold">
            <Droplets className="h-4 w-4 text-sky-700" /> <span className="hidden sm:inline">Water Show · Staff</span>
          </div>
          <nav className="flex flex-1 gap-1 overflow-x-auto py-2">
            {NAV.map(({ to, label, icon: Icon, end, id }) => (
              <NavLink key={to} to={to} end={end} data-testid={`staff-nav-${id}`}
                className={({ isActive }) => `flex shrink-0 items-center gap-1.5 rounded-md px-3 py-2 text-sm font-medium transition-colors ${isActive ? "bg-sky-50 text-sky-800" : "text-slate-600 hover:bg-slate-100"}`}>
                <Icon className="h-4 w-4" /> <span className={id === "scanner" ? "" : "hidden md:inline"}>{label}</span>
              </NavLink>
            ))}
          </nav>
          <button onClick={logout} data-testid="staff-logout-button" className="flex items-center gap-1.5 rounded-md px-2 py-2 text-sm text-slate-500 hover:bg-slate-100">
            <LogOut className="h-4 w-4" /><span className="hidden sm:inline">Log out</span>
          </button>
        </div>
      </header>
      <main className="mx-auto max-w-7xl px-4 py-6 sm:px-6 sm:py-8"><Outlet /></main>
    </div>
  );
}
