import useSWR from "swr";
import { Mail, MessageSquare } from "lucide-react";
import { staffApi, fmtTime } from "../../lib/api";
import { StatusPill } from "../../components/StatusPill";

const fetcher = (u) => staffApi.get(u).then((r) => r.data);

export default function Messages() {
  const { data } = useSWR("/messages", fetcher, { refreshInterval: 8000 });
  return (
    <div className="space-y-5">
      <h1 className="text-2xl font-semibold">Messages</h1>
      <p className="text-sm text-slate-500">Every ticket email, SMS and admin alert the app has sent.</p>
      <div className="overflow-x-auto rounded-xl border border-slate-200 bg-white">
        <table className="w-full min-w-[760px] text-sm" data-testid="messages-table">
          <thead className="bg-slate-100 text-xs text-slate-600">
            <tr>
              <th className="px-4 py-2.5 text-left font-medium">Time</th><th className="px-4 py-2.5 text-left font-medium">Channel</th>
              <th className="px-4 py-2.5 text-left font-medium">Booking</th><th className="px-4 py-2.5 text-left font-medium">To</th>
              <th className="px-4 py-2.5 text-left font-medium">Status</th><th className="px-4 py-2.5 text-left font-medium">Detail</th>
            </tr>
          </thead>
          <tbody>
            {(data || []).map((m) => (
              <tr key={m.id} className="border-t border-slate-100" data-testid={`message-row-${m.id}`}>
                <td className="whitespace-nowrap px-4 py-3 text-xs text-slate-500">{fmtTime(m.created_at)}</td>
                <td className="px-4 py-3"><span className="flex items-center gap-1.5 whitespace-nowrap">
                  {m.channel === "email" ? <Mail className="h-4 w-4 text-sky-700" /> : <MessageSquare className="h-4 w-4 text-teal-700" />}
                  {m.channel === "email" ? "Email" : `SMS · ${m.provider}`}{m.kind === "admin_alert" && <span className="text-xs text-slate-500">(admin)</span>}
                </span></td>
                <td className="px-4 py-3"><p className="font-mono text-xs font-semibold">{m.booking_code}</p><p className="text-xs text-slate-500">{m.guest_name}</p></td>
                <td className="whitespace-nowrap px-4 py-3 text-xs">{m.to}</td>
                <td className="px-4 py-3"><StatusPill status={m.status} /></td>
                <td className="max-w-xs px-4 py-3 text-xs text-slate-500">{m.status === "sent" ? "" : m.detail}</td>
              </tr>
            ))}
            {data && data.length === 0 && <tr><td colSpan={6} className="px-4 py-10 text-center text-slate-500">No messages yet</td></tr>}
          </tbody>
        </table>
      </div>
    </div>
  );
}
