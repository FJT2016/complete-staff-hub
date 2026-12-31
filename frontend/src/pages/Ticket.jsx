import { useEffect, useState } from "react";
import { Link, useParams, useSearchParams } from "react-router-dom";
import { QRCodeSVG } from "qrcode.react";
import { CheckCircle2, Loader2, MapPin, CalendarDays, Download } from "lucide-react";
import { api, inr, API } from "../lib/api";
import { StatusPill } from "../components/StatusPill";

const Pass = ({ b, ev, token }) => (
  <div data-testid="ticket-pass" className="overflow-hidden rounded-2xl bg-white shadow-[0_20px_60px_-20px_rgba(3,105,161,0.35)]">
    <div className="bg-[#07111f] px-6 py-6 text-white">
      <p className="text-[10px] font-semibold uppercase tracking-[0.3em] text-sky-300">Admission pass</p>
      <h1 className="mt-2 text-2xl font-extrabold tracking-tight">{ev.title}</h1>
      <p className="mt-3 flex gap-2 text-sm text-slate-300"><CalendarDays className="h-4 w-4 shrink-0 text-sky-300" />{ev.date_label} · {ev.time_label}</p>
      <p className="mt-1.5 flex gap-2 text-sm text-slate-300"><MapPin className="h-4 w-4 shrink-0 text-sky-300" />{ev.venue}</p>
    </div>
    <div className="ticket-perf relative h-5 border-t-2 border-dashed border-slate-200" />
    <div className="grid gap-6 px-6 pb-6 sm:grid-cols-[auto_1fr]">
      <div className="mx-auto rounded-xl border border-slate-200 p-3" data-testid="ticket-qr">
        <QRCodeSVG value={`NWS:${token}`} size={176} level="M" />
      </div>
      <div className="space-y-3 text-sm">
        <div>
          <p className="text-xs text-slate-500">Ticket code</p>
          <p data-testid="ticket-code" className="text-xl font-bold tracking-widest text-sky-700">{b.code}</p>
        </div>
        <div className="grid grid-cols-2 gap-3">
          <div><p className="text-xs text-slate-500">Guest</p><p className="font-medium" data-testid="ticket-name">{b.name}</p></div>
          <div><p className="text-xs text-slate-500">Seats</p><p className="font-medium" data-testid="ticket-seats">{b.seats.join(", ")}</p></div>
          <div><p className="text-xs text-slate-500">Pay after show</p><p className="tnum font-medium" data-testid="ticket-total">{inr(b.total)}</p></div>
          <div><p className="text-xs text-slate-500">Status</p>
            <StatusPill testId="ticket-status" status={b.status === "cancelled" ? "cancelled" : b.checked_in_at ? "checked_in" : "confirmed"} />
          </div>
        </div>
        <p className="text-xs text-slate-500">{b.tiers.map((t) => `${t.name} × ${t.count}`).join(" · ")}</p>
      </div>
    </div>
  </div>
);

export default function Ticket() {
  const { token } = useParams();
  const [params] = useSearchParams();
  const [data, setData] = useState(null);
  const [error, setError] = useState(false);

  useEffect(() => {
    api.get(`/tickets/${token}`).then((r) => setData(r.data)).catch(() => setError(true));
  }, [token]);

  if (error) return (
    <div className="grid min-h-screen place-items-center px-6 text-center">
      <div><p className="text-lg font-semibold" data-testid="ticket-not-found">Ticket not found</p>
        <Link to="/" className="mt-3 inline-block text-sm text-sky-700">Back to the show</Link></div>
    </div>
  );
  if (!data) return <div className="grid min-h-screen place-items-center"><Loader2 className="h-6 w-6 animate-spin text-sky-700" /></div>;

  return (
    <div className="min-h-screen bg-slate-50 px-4 py-10 sm:py-16">
      <div className="mx-auto max-w-xl space-y-6">
        {params.get("new") && (
          <div data-testid="booking-success-banner" className="rise flex gap-3 rounded-xl border border-green-200 bg-green-50 p-4 text-sm text-green-900">
            <CheckCircle2 className="h-5 w-5 shrink-0" />
            <div>
              <p className="font-semibold">Booking confirmed</p>
              <p className="mt-0.5">We're sending this ticket to your email and phone. Save this page or take a screenshot.</p>
            </div>
          </div>
        )}
        <div className="rise" style={{ animationDelay: "80ms" }}><Pass b={data.booking} ev={data.event} token={token} /></div>
        <a
          href={`${API}/tickets/${token}/pdf`}
          download
          data-testid="ticket-download-pdf-button"
          className="flex h-12 w-full items-center justify-center gap-2 rounded-lg bg-sky-700 text-sm font-semibold text-white transition-colors hover:bg-sky-800"
        >
          <Download className="h-4 w-4" /> Download PDF ticket
        </a>
        <p className="text-center text-sm text-slate-600">{data.event.payment_note} Show the QR code at the gate.</p>
        <div className="flex justify-center gap-4 text-sm">
          <a href={data.event.maps_url} target="_blank" rel="noreferrer" className="text-sky-700 hover:underline" data-testid="ticket-maps-link">Directions</a>
          <Link to="/" className="text-sky-700 hover:underline" data-testid="ticket-home-link">Event page</Link>
        </div>
      </div>
    </div>
  );
}
