import axios from "axios";

export const API = `${process.env.REACT_APP_BACKEND_URL}/api`;
const TOKEN_KEY = "nws_staff_token";

export const getStaffToken = () => localStorage.getItem(TOKEN_KEY);
export const setStaffToken = (t) => localStorage.setItem(TOKEN_KEY, t);
export const clearStaffToken = () => localStorage.removeItem(TOKEN_KEY);

export const api = axios.create({ baseURL: API });

export const staffApi = axios.create({ baseURL: `${API}/staff` });
staffApi.interceptors.request.use((cfg) => {
  const t = getStaffToken();
  if (t) cfg.headers.Authorization = `Bearer ${t}`;
  return cfg;
});
staffApi.interceptors.response.use(
  (r) => r,
  (err) => {
    if (err.response?.status === 401) {
      clearStaffToken();
      if (!window.location.pathname.startsWith("/staff/login")) window.location.href = "/staff/login";
    }
    return Promise.reject(err);
  }
);

export const errMsg = (e, fallback = "Something went wrong") => {
  const d = e?.response?.data?.detail;
  if (Array.isArray(d)) return d.map((x) => (x.msg || "").replace(/^Value error, /, "")).join(". ");
  return d || fallback;
};

export const inr = (n) => `INR ${Number(n || 0).toLocaleString("en-IN")}`;

export const fmtTime = (iso) =>
  iso ? new Date(iso).toLocaleString("en-IN", { dateStyle: "medium", timeStyle: "short", timeZone: "Asia/Kolkata" }) : "—";
