import { Link } from "react-router-dom";
import { Droplets } from "lucide-react";

export const PublicHeader = ({ dark = false }) => (
  <header className={`absolute inset-x-0 top-0 z-20 ${dark ? "text-white" : "text-slate-900"}`}>
    <div className="mx-auto flex max-w-6xl items-center justify-between px-5 py-5 sm:px-8">
      <Link to="/" data-testid="brand-home-link" className="flex items-center gap-2 font-semibold tracking-tight">
        <span className="grid h-8 w-8 place-items-center rounded-full bg-sky-500/20 ring-1 ring-sky-300/40">
          <Droplets className="h-4 w-4 text-sky-300" />
        </span>
        <span className="text-sm sm:text-base">Mysore Water Show</span>
      </Link>
      <Link
        to="/staff"
        data-testid="staff-portal-link"
        className={`text-xs font-medium transition-opacity hover:opacity-100 ${dark ? "opacity-70" : "opacity-60"}`}
      >
        Staff portal
      </Link>
    </div>
  </header>
);
