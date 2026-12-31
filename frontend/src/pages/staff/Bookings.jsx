import { useState } from "react";
import useSWR from "swr";
import { Download, Search, MoreHorizontal, Loader2 } from "lucide-react";
import { toast } from "sonner";
import { staffApi, errMsg, inr, fmtTime } from "../../lib/api";
import { StatusPill } from "../../components/StatusPill";
import { Input } from "../../components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "../../components/ui/select";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuSeparator, DropdownMenuTrigger } from "../../components/ui/dropdown-menu";
import { AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle } from "../../components/ui/alert-dialog";

const fetcher = (u) => staffApi.get(u).then((r) => r.data);

const RowActions = ({ b, run, onCancel }) => (
  <DropdownMenu>
    <DropdownMenuTrigger data-testid={`booking-actions-${b.code}`} className="rounded-md p-2 hover:bg-slate-100"><MoreHorizontal className="h-4 w-4" /></DropdownMenuTrigger>
    <DropdownMenuContent align="end">
      {b.status === "confirmed" && <>
        <DropdownMenuItem data-testid="action-resend-email" onClick={() => run(`/bookings/${b.id}/resend`, { channel: "email" }, "resend")}>Resend email</DropdownMenuItem>
        <DropdownMenuItem data-testid="action-resend-sms" onClick={() => run(`/bookings/${b.id}/resend`, { channel: "sms" }, "resend")}>Resend SMS</DropdownMenuItem>
        <DropdownMenuSeparator />
        {b.payment_status === "paid"
          ? <DropdownMenuItem data-testid="action-mark-unpaid" onClick={() => run(`/bookings/${b.id}/payment`, { paid: false }, "Marked unpaid")}>Mark unpaid</DropdownMenuItem>
          : <>
            <DropdownMenuItem data-testid="action-paid-cash" onClick={() => run(`/bookings/${b.id}/payment`, { paid: true, method: "cash" }, "Paid in cash")}>Mark paid · cash</DropdownMenuItem>
            <DropdownMenuItem data-testid="action-paid-upi" onClick={() => run(`/bookings/${b.id}/payment`, { paid: true, method: "upi" }, "Paid by UPI")}>Mark paid · UPI</DropdownMenuItem>
            <DropdownMenuItem data-testid="action-paid-card" onClick={() => run(`/bookings/${b.id}/payment`, { paid: true, method: "card" }, "Paid by card")}>Mark paid · card</DropdownMenuItem>
          </>}
        {b.checked_in_at && <DropdownMenuItem data-testid="action-undo-checkin" onClick={() => run(`/bookings/${b.id}/undo-checkin`, {}, "Check-in undone")}>Undo check-in</DropdownMenuItem>}
        <DropdownMenuSeparator />
        <DropdownMenuItem data-testid="action-cancel" className="text-red-700" onClick={() => onCancel(b)}>Cancel booking</DropdownMenuItem>
      </>}
      {b.status !== "confirmed" && <DropdownMenuItem disabled>Cancelled</DropdownMenuItem>}
    </DropdownMenuContent>
  </DropdownMenu>
);

const Row = ({ b, run, onCancel }) => (
  <tr className="border-t border-slate-100 align-top" data-testid={`booking-row-${b.code}`}>
    <td className="px-4 py-3"><p className="font-mono text-xs font-semibold text-sky-800">{b.code}</p><p className="mt-0.5 text-xs text-slate-500">{fmtTime(b.created_at)}</p></td>
    <td className="px-4 py-3"><p className="font-medium">{b.name}</p><p className="text-xs text-slate-500">{b.email}</p><p className="whitespace-nowrap text-xs text-slate-500">{b.phone}</p></td>
    <td className="px-4 py-3"><p className="whitespace-nowrap font-medium">{b.seats.join(", ")}</p><p className="text-xs text-slate-500">{b.tiers.map((t) => `${t.name} ×${t.count}`).join(", ")}</p></td>
    <td className="tnum whitespace-nowrap px-4 py-3 text-right">{inr(b.total)}</td>
    <td className="px-4 py-3"><div className="flex flex-wrap gap-1">
      <StatusPill status={b.status === "cancelled" ? "cancelled" : b.checked_in_at ? "checked_in" : "confirmed"} label={b.status === "cancelled" ? "Cancelled" : b.checked_in_at ? "Checked in" : "Not arrived"} />
      {b.status === "confirmed" && <StatusPill status={b.payment_status} label={b.payment_status === "paid" ? `Paid · ${b.payment_method}` : "Unpaid"} />}
    </div></td>
    <td className="px-4 py-3"><div className="flex flex-col gap-1 text-xs">
      <span>Email <StatusPill status={b.email_status} /></span><span>SMS <StatusPill status={b.sms_status} /></span>
    </div></td>
    <td className="px-2 py-2 text-right"><RowActions b={b} run={run} onCancel={onCancel} /></td>
  </tr>
);

export default function Bookings() {
  const [q, setQ] = useState("");
  const [status, setStatus] = useState("all");
  const [cancelling, setCancelling] = useState(null);
  const [exporting, setExporting] = useState(false);
  const { data, mutate } = useSWR(`/bookings?q=${encodeURIComponent(q)}&status=${status}`, fetcher, { keepPreviousData: true });

  const run = async (url, body, done) => {
    try {
      const { data: res } = await staffApi.post(url, body);
      if (done === "resend") res.results.forEach((r) => (r.status === "sent" ? toast.success(`${r.channel.toUpperCase()} sent`) : toast.error(`${r.channel.toUpperCase()} ${r.status}: ${r.detail || ""}`)));
      else toast.success(done);
      mutate();
    } catch (e) { toast.error(errMsg(e)); }
  };

  const exportCsv = async () => {
    setExporting(true);
    try {
      const res = await staffApi.get("/bookings/export", { responseType: "blob" });
      const url = URL.createObjectURL(res.data);
      const a = document.createElement("a");
      a.href = url; a.download = "water-show-bookings.csv"; a.click();
      URL.revokeObjectURL(url);
    } catch (e) { toast.error("Export failed"); } finally { setExporting(false); }
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-2xl font-semibold">Bookings</h1>
        <button onClick={exportCsv} disabled={exporting} data-testid="export-csv-button" className="flex h-10 items-center gap-2 rounded-lg border border-slate-300 bg-white px-4 text-sm font-medium hover:bg-slate-50">
          {exporting ? <Loader2 className="h-4 w-4 animate-spin" /> : <Download className="h-4 w-4" />} Export CSV
        </button>
      </div>
      <div className="flex flex-col gap-3 sm:flex-row">
        <div className="relative flex-1">
          <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
          <Input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search name, email, phone, code or seat" className="h-10 bg-white pl-9" data-testid="bookings-search-input" />
        </div>
        <Select value={status} onValueChange={setStatus}>
          <SelectTrigger className="h-10 w-full bg-white sm:w-48" data-testid="bookings-status-filter"><SelectValue /></SelectTrigger>
          <SelectContent>
            <SelectItem value="all">All bookings</SelectItem>
            <SelectItem value="not_checked_in">Not arrived</SelectItem>
            <SelectItem value="checked_in">Checked in</SelectItem>
            <SelectItem value="unpaid">Unpaid</SelectItem>
            <SelectItem value="cancelled">Cancelled</SelectItem>
          </SelectContent>
        </Select>
      </div>
      <div className="overflow-x-auto rounded-xl border border-slate-200 bg-white">
        <table className="w-full min-w-[900px] text-sm" data-testid="bookings-table">
          <thead className="sticky top-0 bg-slate-100 text-xs text-slate-600">
            <tr>
              <th className="px-4 py-2.5 text-left font-medium">Code</th><th className="px-4 py-2.5 text-left font-medium">Guest</th>
              <th className="px-4 py-2.5 text-left font-medium">Seats</th><th className="px-4 py-2.5 text-right font-medium">Total</th>
              <th className="px-4 py-2.5 text-left font-medium">Status</th><th className="px-4 py-2.5 text-left font-medium">Delivery</th><th />
            </tr>
          </thead>
          <tbody>
            {(data || []).map((b) => <Row key={b.id} b={b} run={run} onCancel={setCancelling} />)}
            {data && data.length === 0 && <tr><td colSpan={7} className="px-4 py-10 text-center text-slate-500" data-testid="bookings-empty">No bookings found</td></tr>}
          </tbody>
        </table>
      </div>
      <AlertDialog open={!!cancelling} onOpenChange={(o) => !o && setCancelling(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Cancel booking {cancelling?.code}?</AlertDialogTitle>
            <AlertDialogDescription>Seats {cancelling?.seats.join(", ")} will be released for others to book. The ticket will stop working at the gate.</AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel data-testid="cancel-dialog-keep">Keep booking</AlertDialogCancel>
            <AlertDialogAction data-testid="cancel-dialog-confirm" className="bg-red-700 hover:bg-red-800" onClick={() => { run(`/bookings/${cancelling.id}/cancel`, {}, "Booking cancelled"); setCancelling(null); }}>Cancel booking</AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}
