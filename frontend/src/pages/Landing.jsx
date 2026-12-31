import { Link } from "react-router-dom";
import { CalendarDays, MapPin, ArrowRight } from "lucide-react";
import useSWR from "swr";
import { api, inr } from "../lib/api";
import { PublicHeader } from "../components/PublicHeader";

const fetcher = (u) => api.get(u).then((r) => r.data);

const PriceRow = ({ tier, i }) => (
  <li className="rise" style={{ animationDelay: `${300 + i * 90}ms` }}>
    <Link
      to={`/events/new-years-water-show?fare=${tier.key}`}
      data-testid={`price-link-${tier.key}`}
      className="group flex items-center justify-between gap-6 border-b border-white/10 py-5 transition-colors hover:bg-white/[0.03]"
    >
      <div>
        <div className="flex items-baseline gap-3">
          <span className="text-lg font-semibold text-white">{tier.name}</span>
          <span className="text-sm text-sky-200/80">{tier.row}</span>
        </div>
        {tier.description && <p className="mt-1 max-w-md text-sm text-slate-400">{tier.description}</p>}
        <p className="mt-1 text-xs text-slate-500" data-testid={`price-availability-${tier.key}`}>
          {tier.available > 0 ? `${tier.available} of ${tier.capacity} seats left` : "Sold out"}
        </p>
      </div>
      <div className="flex items-center gap-3">
        <span className="tnum whitespace-nowrap text-base font-semibold text-white">{inr(tier.price)}</span>
        <ArrowRight className="h-4 w-4 text-sky-300 transition-transform group-hover:translate-x-1" />
      </div>
    </Link>
  </li>
);

export default function Landing() {
  const { data: ev } = useSWR("/event", fetcher);
  return (
    <div className="min-h-screen bg-[#07111f] text-white">
      <PublicHeader dark />
      <section className="relative isolate overflow-hidden">
        <img src="/img/hero.jpg" alt="Water show" className="absolute inset-0 -z-10 h-full w-full object-cover opacity-70" />
        <div className="absolute inset-0 -z-10 bg-gradient-to-b from-[#07111f]/40 via-[#07111f]/50 to-[#07111f]" />
        <div className="mx-auto max-w-6xl px-5 pb-20 pt-36 sm:px-8 sm:pt-44 lg:pb-28">
          <p className="rise text-xs font-semibold uppercase tracking-[0.3em] text-sky-300">Live in Mysore</p>
          <h1 data-testid="event-title" className="rise mt-4 max-w-3xl text-4xl font-extrabold leading-[1.05] tracking-tight sm:text-5xl lg:text-6xl" style={{ animationDelay: "80ms" }}>
            {ev?.title || "NEW YEARS WATER SHOW"}
          </h1>
          <div className="rise mt-8 space-y-3 text-sm text-slate-200 sm:text-base" style={{ animationDelay: "160ms" }}>
            <p data-testid="event-date" className="flex items-start gap-3">
              <CalendarDays className="mt-0.5 h-4 w-4 shrink-0 text-sky-300" />
              <span>{ev ? `${ev.date_label} · ${ev.time_label}` : "…"}</span>
            </p>
            <p data-testid="event-venue" className="flex items-start gap-3">
              <MapPin className="mt-0.5 h-4 w-4 shrink-0 text-sky-300" />
              <span className="max-w-xl">{ev?.venue}</span>
            </p>
          </div>
          <Link
            to="/events/new-years-water-show"
            data-testid="book-seat-button"
            className="rise mt-10 inline-flex h-12 items-center gap-2 rounded-full bg-sky-400 px-7 text-sm font-semibold text-slate-950 transition-colors hover:bg-sky-300"
            style={{ animationDelay: "240ms" }}
          >
            Book your seat <ArrowRight className="h-4 w-4" />
          </Link>
        </div>
      </section>
      <section className="mx-auto max-w-6xl px-5 pb-24 sm:px-8">
        <div className="grid gap-10 lg:grid-cols-[1fr_1.4fr]">
          <div>
            <h2 className="text-base font-semibold md:text-lg">Prices per person</h2>
            <p className="mt-2 max-w-sm text-sm text-slate-400">{ev?.payment_note}</p>
          </div>
          <ul data-testid="price-list" className="border-t border-white/10">
            {(ev?.tiers || []).map((t, i) => <PriceRow key={t.key} tier={t} i={i} />)}
          </ul>
        </div>
      </section>
    </div>
  );
}
