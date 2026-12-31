const STYLES = {
  confirmed: "bg-green-50 text-green-800",
  admitted: "bg-green-50 text-green-800",
  sent: "bg-green-50 text-green-800",
  paid: "bg-green-50 text-green-800",
  checked_in: "bg-sky-50 text-sky-800",
  pending: "bg-amber-50 text-amber-800",
  queued: "bg-amber-50 text-amber-800",
  skipped: "bg-slate-100 text-slate-600",
  cancelled: "bg-red-50 text-red-800",
  failed: "bg-red-50 text-red-800",
};

const LABELS = { pending: "Unpaid", checked_in: "Checked in" };

export const StatusPill = ({ status, label, testId }) => (
  <span
    data-testid={testId}
    className={`inline-flex items-center whitespace-nowrap rounded-full px-2.5 py-0.5 text-xs font-medium ${STYLES[status] || "bg-slate-100 text-slate-700"}`}
  >
    {label || LABELS[status] || (status ? status[0].toUpperCase() + status.slice(1) : "—")}
  </span>
);
