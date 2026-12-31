import { Armchair } from "lucide-react";
import { inr } from "../lib/api";

const SeatButton = ({ seat, selected, onToggle }) => (
  <button
    type="button"
    disabled={seat.taken}
    onClick={() => onToggle(seat.id)}
    data-testid={`seat-${seat.id}`}
    aria-pressed={selected}
    className={`flex h-14 w-14 flex-col items-center justify-center rounded-lg border text-xs font-semibold transition-colors sm:h-16 sm:w-16 ${
      seat.taken
        ? "cursor-not-allowed border-slate-200 bg-slate-100 text-slate-400 line-through"
        : selected
        ? "border-sky-700 bg-sky-700 text-white"
        : "border-slate-300 bg-white text-slate-700 hover:border-sky-600 hover:bg-sky-50"
    }`}
  >
    <Armchair className="mb-0.5 h-4 w-4" />
    {seat.id}
  </button>
);

const TierRow = ({ tier, selected, onToggle, highlight }) => (
  <div
    id={`tier-${tier.key}`}
    data-testid={`tier-row-${tier.key}`}
    className={`rounded-xl border p-4 transition-colors sm:p-5 ${highlight ? "border-sky-600 bg-sky-50/60" : "border-slate-200 bg-white"}`}
  >
    <div className="mb-4 flex flex-wrap items-start justify-between gap-2">
      <div>
        <p className="font-semibold">
          {tier.name} <span className="ml-1 text-sm font-normal text-slate-500">{tier.row}</span>
        </p>
        {tier.description && <p className="mt-0.5 text-sm text-slate-500">{tier.description}</p>}
      </div>
      <div className="text-right">
        <p className="tnum font-semibold">{inr(tier.price)}</p>
        <p className="text-xs text-slate-500">per person</p>
      </div>
    </div>
    {tier.seats.length === 0 ? (
      <p className="text-sm text-slate-500">No seats in this row</p>
    ) : (
      <div className="flex flex-wrap justify-center gap-2 sm:gap-3">
        {tier.seats.map((s) => (
          <SeatButton key={s.id} seat={s} selected={selected.includes(s.id)} onToggle={onToggle} />
        ))}
      </div>
    )}
  </div>
);

export const SeatMap = ({ tiers, selected, onToggle, highlight }) => (
  <div data-testid="seat-map" className="space-y-3">
    <div className="relative overflow-hidden rounded-xl bg-gradient-to-b from-sky-900 to-sky-700 py-5 text-center text-xs font-semibold uppercase tracking-[0.3em] text-sky-100">
      Show area
    </div>
    {tiers.map((t) => (
      <TierRow key={t.key} tier={t} selected={selected} onToggle={onToggle} highlight={highlight === t.key} />
    ))}
    <div className="flex flex-wrap gap-4 pt-1 text-xs text-slate-500">
      <span className="flex items-center gap-1.5"><span className="h-3 w-3 rounded border border-slate-300 bg-white" /> Available</span>
      <span className="flex items-center gap-1.5"><span className="h-3 w-3 rounded bg-sky-700" /> Your pick</span>
      <span className="flex items-center gap-1.5"><span className="h-3 w-3 rounded bg-slate-200" /> Taken</span>
    </div>
  </div>
);
