import { useState } from "react";
import { useNavigate, Link } from "react-router-dom";
import { Loader2, Lock } from "lucide-react";
import { api, errMsg, setStaffToken } from "../../lib/api";
import { Input } from "../../components/ui/input";
import { Label } from "../../components/ui/label";

export default function StaffLogin() {
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const nav = useNavigate();

  const submit = async (e) => {
    e.preventDefault();
    setBusy(true);
    setError("");
    try {
      const { data } = await api.post("/staff/login", { password });
      setStaffToken(data.token);
      nav("/staff");
    } catch (err) {
      setError(errMsg(err, "Login failed"));
    } finally { setBusy(false); }
  };

  return (
    <div className="grid min-h-screen place-items-center bg-[#07111f] px-5">
      <form onSubmit={submit} className="w-full max-w-sm space-y-5 rounded-2xl bg-white p-7" data-testid="staff-login-form">
        <div className="grid h-11 w-11 place-items-center rounded-full bg-sky-50"><Lock className="h-5 w-5 text-sky-700" /></div>
        <div>
          <h1 className="text-xl font-semibold">Staff portal</h1>
          <p className="mt-1 text-sm text-slate-500">New Years Water Show · gate and box office</p>
        </div>
        <div className="space-y-1.5">
          <Label htmlFor="pw" className="text-xs text-slate-600">Staff password</Label>
          <Input id="pw" type="password" value={password} onChange={(e) => setPassword(e.target.value)} className="h-11" autoFocus required data-testid="staff-password-input" />
          {error && <p className="text-sm text-red-700" data-testid="staff-login-error">{error}</p>}
        </div>
        <button disabled={busy} data-testid="staff-login-button" className="flex h-11 w-full items-center justify-center gap-2 rounded-lg bg-sky-700 text-sm font-semibold text-white transition-colors hover:bg-sky-800 disabled:opacity-60">
          {busy && <Loader2 className="h-4 w-4 animate-spin" />} Log in
        </button>
        <Link to="/" className="block text-center text-xs text-slate-500 hover:text-slate-800">Back to event page</Link>
      </form>
    </div>
  );
}
