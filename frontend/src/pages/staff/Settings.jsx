import { useEffect, useState } from "react";
import { Loader2 } from "lucide-react";
import { toast } from "sonner";
import { staffApi, errMsg } from "../../lib/api";
import { Input } from "../../components/ui/input";
import { Textarea } from "../../components/ui/textarea";
import { Label } from "../../components/ui/label";
import { StatusPill } from "../../components/StatusPill";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "../../components/ui/select";

const F = ({ label, id, children }) => (
  <div className="space-y-1.5"><Label htmlFor={id} className="text-xs text-slate-600">{label}</Label>{children}</div>
);

const Card = ({ title, children }) => (
  <section className="space-y-4 rounded-xl border border-slate-200 bg-white p-5"><h2 className="font-semibold">{title}</h2>{children}</section>
);

const TierEditor = ({ t, onChange }) => (
  <div className="grid gap-3 border-t border-slate-100 pt-4 sm:grid-cols-6" data-testid={`tier-editor-${t.key}`}>
    <F label="Name" id={`${t.key}-name`}><Input id={`${t.key}-name`} value={t.name} onChange={(e) => onChange({ name: e.target.value })} data-testid={`tier-${t.key}-name`} /></F>
    <F label="Row" id={`${t.key}-row`}><Input id={`${t.key}-row`} value={t.row} onChange={(e) => onChange({ row: e.target.value })} data-testid={`tier-${t.key}-row`} /></F>
    <div className="sm:col-span-2"><F label="Description" id={`${t.key}-desc`}><Input id={`${t.key}-desc`} value={t.description} onChange={(e) => onChange({ description: e.target.value })} data-testid={`tier-${t.key}-description`} /></F></div>
    <F label="Price (INR)" id={`${t.key}-price`}><Input id={`${t.key}-price`} type="number" min="0" value={t.price} onChange={(e) => onChange({ price: e.target.value })} data-testid={`tier-${t.key}-price`} /></F>
    <F label={`Seats (${t.capacity - t.available} booked)`} id={`${t.key}-cap`}><Input id={`${t.key}-cap`} type="number" min="0" value={t.capacity} onChange={(e) => onChange({ capacity: e.target.value })} data-testid={`tier-${t.key}-capacity`} /></F>
  </div>
);

export default function Settings() {
  const [ev, setEv] = useState(null);
  const [saving, setSaving] = useState(false);
  useEffect(() => { staffApi.get("/event").then((r) => setEv(r.data)); }, []);
  if (!ev) return <p className="text-sm text-slate-500">Loading…</p>;

  const set = (k) => (e) => setEv({ ...ev, [k]: e.target.value });
  const setTier = (key, patch) => setEv({ ...ev, tiers: ev.tiers.map((t) => (t.key === key ? { ...t, ...patch } : t)) });

  const save = async () => {
    setSaving(true);
    try {
      const body = {
        title: ev.title, description: ev.description, date_label: ev.date_label, time_label: ev.time_label, venue: ev.venue,
        payment_note: ev.payment_note, sms_provider: ev.sms_provider, max_seats_per_booking: Number(ev.max_seats_per_booking),
        tiers: ev.tiers.map((t) => ({ key: t.key, name: t.name, row: t.row, description: t.description, price: Number(t.price), capacity: Number(t.capacity) })),
      };
      const { data } = await staffApi.put("/event", body);
      setEv(data);
      toast.success("Event saved");
    } catch (e) { toast.error(errMsg(e, "Could not save")); } finally { setSaving(false); }
  };

  const cfg = ev.sms_configured;
  return (
    <div className="space-y-5 pb-20">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-2xl font-semibold">Event settings</h1>
        <button onClick={save} disabled={saving} data-testid="settings-save-button" className="flex h-10 items-center gap-2 rounded-lg bg-sky-700 px-5 text-sm font-semibold text-white hover:bg-sky-800 disabled:opacity-60">
          {saving && <Loader2 className="h-4 w-4 animate-spin" />} Save changes
        </button>
      </div>
      <Card title="Event details">
        <div className="grid gap-4 sm:grid-cols-2">
          <F label="Title" id="title"><Input id="title" value={ev.title} onChange={set("title")} data-testid="settings-title" /></F>
          <F label="Max seats per booking" id="max"><Input id="max" type="number" min="1" max="20" value={ev.max_seats_per_booking} onChange={set("max_seats_per_booking")} data-testid="settings-max-seats" /></F>
          <F label="Date" id="date"><Input id="date" value={ev.date_label} onChange={set("date_label")} data-testid="settings-date" /></F>
          <F label="Time" id="time"><Input id="time" value={ev.time_label} onChange={set("time_label")} data-testid="settings-time" /></F>
          <div className="sm:col-span-2"><F label="Venue" id="venue"><Input id="venue" value={ev.venue} onChange={set("venue")} data-testid="settings-venue" /></F></div>
          <div className="sm:col-span-2"><F label="Description" id="desc"><Textarea id="desc" rows={3} value={ev.description} onChange={set("description")} data-testid="settings-description" /></F></div>
          <div className="sm:col-span-2"><F label="Payment note" id="pay"><Input id="pay" value={ev.payment_note} onChange={set("payment_note")} data-testid="settings-payment-note" /></F></div>
        </div>
      </Card>
      <Card title="Seat types, prices and seat limits">
        {ev.tiers.map((t) => <TierEditor key={t.key} t={t} onChange={(p) => setTier(t.key, p)} />)}
      </Card>
      <Card title="SMS tickets">
        <div className="grid gap-4 sm:grid-cols-2">
          <F label="Send SMS with" id="sms">
            <Select value={ev.sms_provider} onValueChange={(v) => setEv({ ...ev, sms_provider: v })}>
              <SelectTrigger id="sms" data-testid="settings-sms-provider"><SelectValue /></SelectTrigger>
              <SelectContent>
                <SelectItem value="none">Off (email only)</SelectItem>
                <SelectItem value="twilio">Twilio</SelectItem>
                <SelectItem value="msg91">MSG91</SelectItem>
              </SelectContent>
            </Select>
          </F>
          <div className="space-y-2 text-sm">
            <p className="flex items-center gap-2">Twilio keys <StatusPill testId="twilio-status" status={cfg.twilio ? "confirmed" : "pending"} label={cfg.twilio ? "Added" : "Not added"} /></p>
            <p className="flex items-center gap-2">MSG91 keys <StatusPill testId="msg91-status" status={cfg.msg91 ? "confirmed" : "pending"} label={cfg.msg91 ? "Added" : "Not added"} /></p>
          </div>
        </div>
        <p className="text-xs text-slate-500">MSG91 needs a DLT-approved template with the variables ##name##, ##seat_type## and ##ticket_code##.</p>
      </Card>
    </div>
  );
}
