import useSWR from "swr";
import { Link } from "react-router-dom";
import { ScanLine, AlertTriangle } from "lucide-react";
import { staffApi, inr } from "../../lib/api";

const fetcher = (u) => staffApi.get(u).then((r) => r.data);

const Kpi = ({ label, value, sub, id }) => (
  <div className="p-4 sm:p-5">
    <p className="text-xs text-slate-500">{label}</p>
    <p className="tnum mt-1 text-2xl font-semibold" data-testid={`kpi-${id}`}>{value}</p>
    {sub && <p className="mt-0.5 text-xs text-slate-500">{sub}</p>}
  </div>
);

const Bar = ({ value, max, color }) => (
  <div className="h-1.5 w-full rounded-full bg-slate-100">
    <div className={`h-1.5 rounded-full ${color}`} style={{ width: `${max ? Math.min(100, (value / max) * 100) : 0}%` }} />
  </div>
);

const TierTable = ({ tiers }) => (
  <div className="overflow-x-auto rounded-xl border border-slate-200 bg-white">
    <table className="w-full min-w-[640px] text-sm" data-testid="tier-stats-table">
      <thead className="bg-slate-100 text-xs text-slate-600">
        <tr>
          <th className="px-4 py-2.5 text-left font-medium">Seat type</th>
          <th className="px-4 py-2.5 text-right font-medium">Booked</th>
          <th className="px-4 py-2.5 text-right font-medium">Checked in</th>
          <th className="px-4 py-2.5 text-right font-medium">Expected</th>
          <th className="px-4 py-2.5 text-right font-medium">Collected</th>
        </tr>
      </thead>
      <tbody>
        {tiers.map((t) => (
          <tr key={t.key} className="border-t border-slate-100" data-testid={`tier-stats-${t.key}`}>
            <td className="px-4 py-3"><p className="font-medium">{t.name}</p><p className="text-xs text-slate-500">{t.row} · {inr(t.price)}</p></td>
            <td className="px-4 py-3 text-right"><p className="tnum">{t.booked} / {t.capacity}</p><div className="ml-auto mt-1 w-24"><Bar value={t.booked} max={t.capacity} color="bg-sky-700" /></div></td>
            <td className="px-4 py-3 text-right"><p className="tnum">{t.checked_in} / {t.booked}</p><div className="ml-auto mt-1 w-24"><Bar value={t.checked_in} max={t.booked} color="bg-teal-600" /></div></td>
            <td className="tnum px-4 py-3 text-right">{inr(t.expected)}</td>
            <td className="tnum px-4 py-3 text-right">{inr(t.collected)}</td>
          </tr>
        ))}
      </tbody>
    </table>
  </div>
);

export default function Dashboard() {
  const { data } = useSWR("/stats", fetcher, { refreshInterval: 10000 });
  if (!data) return <p className="text-sm text-slate-500">Loading…</p>;
  const t = data.totals;
  const smsReady = data.sms_provider !== "none" && data.sms_configured[data.sms_provider];
  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-2xl font-semibold">Dashboard</h1>
        <Link to="/staff/scanner" data-testid="dashboard-open-scanner" className="flex h-10 items-center gap-2 rounded-lg bg-sky-700 px-4 text-sm font-semibold text-white hover:bg-sky-800">
          <ScanLine className="h-4 w-4" /> Open scanner
        </Link>
      </div>
      {!smsReady && (
        <div data-testid="sms-warning" className="flex gap-2 rounded-lg border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-900">
          <AlertTriangle className="h-4 w-4 shrink-0" />
          {data.sms_provider === "none" ? "SMS tickets are off. Choose Twilio or MSG91 in Event settings." : `SMS provider ${data.sms_provider} is selected but its keys are not added yet.`}
        </div>
      )}
      <div className="grid grid-cols-2 divide-x divide-y divide-slate-200 rounded-xl border border-slate-200 bg-white sm:divide-y-0 lg:grid-cols-5">
        <Kpi id="bookings" label="Bookings" value={t.bookings} />
        <Kpi id="seats" label="Seats booked" value={`${t.booked} / ${t.capacity}`} sub={`${t.capacity - t.booked} left`} />
        <Kpi id="checked-in" label="Seats checked in" value={`${t.checked_in} / ${t.booked}`} />
        <Kpi id="expected" label="To collect after show" value={inr(t.expected)} />
        <Kpi id="collected" label="Collected" value={inr(t.collected)} sub={`${inr(t.expected - t.collected)} pending`} />
      </div>
      <TierTable tiers={data.tiers} />
    </div>
  );
}
