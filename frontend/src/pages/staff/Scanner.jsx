import { useEffect, useRef, useState } from "react";
import { Html5Qrcode } from "html5-qrcode";
import { Camera, CameraOff, CheckCircle2, XCircle, AlertTriangle, Loader2 } from "lucide-react";
import { staffApi, errMsg } from "../../lib/api";
import { Input } from "../../components/ui/input";

const RESULT = {
  admitted: { bg: "bg-green-600", icon: CheckCircle2, title: "Admitted" },
  already: { bg: "bg-red-600", icon: XCircle, title: "Already used" },
  cancelled: { bg: "bg-red-600", icon: XCircle, title: "Cancelled ticket" },
  invalid: { bg: "bg-amber-500", icon: AlertTriangle, title: "Invalid ticket" },
};

const beep = (ok) => {
  try {
    const ctx = new (window.AudioContext || window.webkitAudioContext)();
    const o = ctx.createOscillator();
    o.frequency.value = ok ? 880 : 220;
    o.connect(ctx.destination); o.start(); o.stop(ctx.currentTime + (ok ? 0.15 : 0.4));
    navigator.vibrate?.(ok ? 80 : [120, 80, 120]);
  } catch (e) { /* audio not available */ }
};

const ResultCard = ({ res, onNext }) => {
  const s = RESULT[res.result];
  const b = res.booking;
  return (
    <div data-testid="scan-result" data-result={res.result} className={`rise rounded-2xl ${s.bg} p-6 text-white`}>
      <div className="flex items-center gap-3"><s.icon className="h-10 w-10" /><p className="text-3xl font-bold" data-testid="scan-result-title">{s.title}</p></div>
      {b ? (
        <div className="mt-5 grid grid-cols-2 gap-3 text-sm">
          <div><p className="text-white/70">Guest</p><p className="text-lg font-semibold">{b.name}</p></div>
          <div><p className="text-white/70">Seats</p><p className="text-lg font-semibold" data-testid="scan-result-seats">{b.seats.join(", ")}</p></div>
          <div><p className="text-white/70">Code</p><p className="font-mono font-semibold">{b.code}</p></div>
          <div><p className="text-white/70">Collect after show</p><p className="font-semibold">INR {b.total.toLocaleString("en-IN")}{b.payment_status === "paid" ? " (paid)" : ""}</p></div>
          {res.result === "already" && <p className="col-span-2 text-white/90">Checked in at {new Date(b.checked_in_at).toLocaleTimeString("en-IN", { timeStyle: "short" })}</p>}
        </div>
      ) : <p className="mt-3 text-white/90">{res.message}</p>}
      <button onClick={onNext} data-testid="scan-next-button" className="mt-6 h-12 w-full rounded-xl bg-white/95 text-base font-semibold text-slate-900 hover:bg-white">Scan next</button>
    </div>
  );
};

export default function Scanner() {
  const [cameraOn, setCameraOn] = useState(false);
  const [camError, setCamError] = useState("");
  const [result, setResult] = useState(null);
  const [manual, setManual] = useState("");
  const [busy, setBusy] = useState(false);
  const scanner = useRef(null);
  const lock = useRef(false);

  const check = async (code) => {
    if (lock.current) return;
    lock.current = true;
    setBusy(true);
    try {
      const { data } = await staffApi.post("/checkin", { code });
      setResult(data);
      beep(data.result === "admitted");
    } catch (e) {
      setResult({ result: "invalid", message: errMsg(e, "Could not check this ticket") });
      beep(false);
    } finally { setBusy(false); }
  };

  const next = () => { setResult(null); setManual(""); lock.current = false; };

  const stop = async () => {
    if (scanner.current?.isScanning) await scanner.current.stop().catch(() => {});
    setCameraOn(false);
  };

  const start = async () => {
    setCamError("");
    try {
      scanner.current = scanner.current || new Html5Qrcode("qr-reader", { verbose: false });
      await scanner.current.start({ facingMode: "environment" }, { fps: 10, qrbox: { width: 240, height: 240 } }, (text) => check(text), () => {});
      setCameraOn(true);
    } catch (e) {
      setCamError("Camera could not start. Allow camera access, or type the ticket code below.");
      setCameraOn(false);
    }
  };

  useEffect(() => () => { if (scanner.current?.isScanning) scanner.current.stop().catch(() => {}); }, []);

  return (
    <div className="mx-auto max-w-lg space-y-5">
      <div className="flex items-center justify-between">
        <h1 className="text-2xl font-semibold">Gate scanner</h1>
        <button onClick={cameraOn ? stop : start} data-testid="camera-toggle-button" className="flex h-10 items-center gap-2 rounded-lg border border-slate-300 bg-white px-3 text-sm font-medium hover:bg-slate-50">
          {cameraOn ? <><CameraOff className="h-4 w-4" /> Stop camera</> : <><Camera className="h-4 w-4" /> Start camera</>}
        </button>
      </div>
      {result && <ResultCard res={result} onNext={next} />}
      <div className={`overflow-hidden rounded-2xl bg-slate-900 ${result ? "hidden" : ""}`}>
        <div id="qr-reader" data-testid="qr-reader" className="w-full" />
        {!cameraOn && (
          <button onClick={start} data-testid="camera-start-big" className="flex aspect-square w-full flex-col items-center justify-center gap-3 text-slate-300 hover:text-white">
            <Camera className="h-12 w-12" /><span className="text-sm font-medium">Tap to start scanning</span>
          </button>
        )}
      </div>
      {camError && <p className="text-sm text-red-700" data-testid="camera-error">{camError}</p>}
      <form onSubmit={(e) => { e.preventDefault(); if (manual.trim()) check(manual.trim()); }} className="space-y-2 rounded-xl border border-slate-200 bg-white p-4">
        <label htmlFor="manual" className="text-xs text-slate-600">Or type the ticket code</label>
        <div className="flex gap-2">
          <Input id="manual" value={manual} onChange={(e) => setManual(e.target.value)} placeholder="NWS-ABC234" className="h-12 font-mono uppercase" data-testid="manual-code-input" />
          <button disabled={busy || !manual.trim()} data-testid="manual-check-button" className="flex h-12 items-center gap-2 rounded-lg bg-sky-700 px-5 text-sm font-semibold text-white hover:bg-sky-800 disabled:opacity-50">
            {busy && <Loader2 className="h-4 w-4 animate-spin" />} Check in
          </button>
        </div>
      </form>
    </div>
  );
}
