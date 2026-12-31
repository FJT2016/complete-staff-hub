import { useEffect, useMemo, useState } from "react";
import { Link, useNavigate, useSearchParams } from "react-router-dom";
import { ArrowLeft, CalendarDays, Loader2, MapPin } from "lucide-react";
import { toast } from "sonner";
import { api, errMsg, inr } from "../lib/api";
import { SeatMap } from "../components/SeatMap";
import { Input } from "../components/ui/input";
import { Label } from "../components/ui/label";

const Field = ({ id, label, ...props }) => (
  <div className="space-y-1.5">
    <Label htmlFor={id} className="text-xs text-slate-600">{label}</Label>
    <Input id={id} data-testid={`booking-${id}-input`} className="h-11 bg-white" required {...props} />
  </div>
);

const Summary = ({ ev, selected }) => {
  const lines = ev.tiers
    .map((t) => ({ t, n: selected.filter((s) => t.seats.some((x) => x.id === s)).length }))
    .filter((x) => x.n > 0);
  const total = lines.reduce((a, x) => a + x.n * x.t.price, 0);
  return (
    <div data-testid="booking-summary" className="space-y-2 border-y border-slate-200 py-4 text-sm">
      {lines.length === 0 && <p className="text-slate-500">Pick your seats on the map.</p>}
      {lines.map(({ t, n }) => (
        <div key={t.key} className="flex justify-between">
          <span>{t.name} × {n}</span>
          <span className="tnum">{inr(n * t.price)}</span>
        </div>
      ))}
      <div className="flex justify-between pt-1 font-semibold">
        <span>Total to pay after the show</span>
        <span className="tnum" data-testid="booking-total">{inr(total)}</span>
      </div>
      <p className="text-xs text-slate-500">Seats: {selected.join(", ") || "—"}</p>
    </div>
  );
};

export default function Booking() {
  const [params] = useSearchParams();
  const fare = params.get("fare");
  const nav = useNavigate();
  const [ev, setEv] = useState(null);
  const [selected, setSelected] = useState([]);
  const [form, setForm] = useState({ name: "", email: "", phone: "" });
  const [busy, setBusy] = useState(false);

  const load = () => api.get("/event").then((r) => setEv(r.data));
  useEffect(() => { load(); }, []);
  useEffect(() => {
    if (ev && fare) document.getElementById(`tier-${fare}`)?.scrollIntoView({ behavior: "smooth", block: "center" });
  }, [ev, fare]);

  const max = ev?.max_seats_per_booking || 6;
  const toggle = (id) =>
    setSelected((s) => {
      if (s.includes(id)) return s.filter((x) => x !== id);
      if (s.length >= max) { toast.error(`You can book up to ${max} seats at a time`); return s; }
      return [...s, id];
    });

  const submit = async (e) => {
    e.preventDefault();
    if (!selected.length) return toast.error("Please pick at least one seat");
    setBusy(true);
    try {
      const { data } = await api.post("/bookings", { ...form, seats: selected });
      nav(`/ticket/${data.token}?new=1`);
    } catch (err) {
      toast.error(errMsg(err, "Booking failed"));
      if (err.response?.status === 409) { setSelected([]); load(); }
    } finally { setBusy(false); }
  };

  const soldOut = useMemo(() => ev && ev.tiers.every((t) => t.available === 0), [ev]);
  if (!ev) return <div className="grid min-h-screen place-items-center"><Loader2 className="h-6 w-6 animate-spin text-sky-700" /></div>;

  return (
    <div className="min-h-screen">
      <div className="relative h-56 overflow-hidden bg-[#07111f] sm:h-64">
        <img src="/img/hero.jpg" alt="" className="h-full w-full object-cover opacity-60" />
        <div className="absolute inset-0 bg-gradient-to-t from-[#07111f] to-transparent" />
        <div className="absolute inset-x-0 bottom-0 mx-auto max-w-6xl px-5 pb-6 text-white sm:px-8">
          <Link to="/" data-testid="back-home-link" className="mb-3 inline-flex items-center gap-1 text-xs text-sky-200 hover:text-white">
            <ArrowLeft className="h-3.5 w-3.5" /> Back
          </Link>
          <h1 className="text-3xl font-extrabold tracking-tight sm:text-4xl">{ev.title}</h1>
        </div>
      </div>
      <main className="mx-auto grid max-w-6xl gap-10 px-5 py-10 sm:px-8 lg:grid-cols-[1.35fr_1fr]">
        <section className="space-y-6">
          <p className="max-w-2xl text-slate-600">{ev.description}</p>
          <div className="space-y-2 text-sm text-slate-700">
            <p className="flex gap-2"><CalendarDays className="h-4 w-4 shrink-0 text-sky-700" /> {ev.date_label} · {ev.time_label}</p>
            <p className="flex gap-2"><MapPin className="h-4 w-4 shrink-0 text-sky-700" />
              <span>{ev.venue}{" "}
                <a href={ev.maps_url} target="_blank" rel="noreferrer" data-testid="google-maps-link" className="font-medium text-sky-700 underline-offset-2 hover:underline">Open in Google Maps</a>
              </span>
            </p>
          </div>
          <div>
            <h2 className="mb-3 text-base font-semibold md:text-lg">Choose your seat</h2>
            <SeatMap tiers={ev.tiers} selected={selected} onToggle={toggle} highlight={fare} />
          </div>
        </section>
        <aside className="lg:sticky lg:top-6 lg:self-start">
          <form onSubmit={submit} className="space-y-4 rounded-xl border border-slate-200 bg-white p-5 sm:p-6" data-testid="booking-form">
            <h2 className="text-base font-semibold md:text-lg">Your details</h2>
            <Field id="name" label="Full name" value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} autoComplete="name" />
            <Field id="email" label="Email (we send your ticket here)" type="email" value={form.email} onChange={(e) => setForm({ ...form, email: e.target.value })} autoComplete="email" />
            <Field id="phone" label="Mobile number (for SMS)" type="tel" inputMode="tel" placeholder="98765 43210" value={form.phone} onChange={(e) => setForm({ ...form, phone: e.target.value })} autoComplete="tel" />
            <Summary ev={ev} selected={selected} />
            <p className="rounded-lg bg-amber-50 px-3 py-2 text-xs text-amber-900" data-testid="payment-note">{ev.payment_note}</p>
            <button
              type="submit"
              disabled={busy || soldOut}
              data-testid="booking-submit-button"
              className="flex h-12 w-full items-center justify-center gap-2 rounded-lg bg-sky-700 text-sm font-semibold text-white transition-colors hover:bg-sky-800 disabled:opacity-50"
            >
              {busy && <Loader2 className="h-4 w-4 animate-spin" />}
              {soldOut ? "Sold out" : "Confirm booking"}
            </button>
          </form>
        </aside>
      </main>
    </div>
  );
}
