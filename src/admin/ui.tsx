import { Component, createContext, useCallback, useContext, useEffect, useRef, useState, type ReactNode } from "react";
import { ApiError, type AdminProfile } from "./api";

/* ---------- auth context ---------- */

export type AdminAuth = {
  admin: AdminProfile;
  permissions: string[];
  scope: string;
  can: (permission: string) => boolean;
  signOut: () => void;
};

export const AuthContext = createContext<AdminAuth | null>(null);

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error("useAuth outside AuthContext");
  return ctx;
}

/* ---------- routing (hash based, keeps the admin entry a single static page) ---------- */

export function useRoute() {
  const read = () => {
    const raw = window.location.hash.replace(/^#\/?/, "");
    const [path, query = ""] = raw.split("?");
    return { parts: path.split("/").filter(Boolean), query: new URLSearchParams(query) };
  };
  const [route, setRoute] = useState(read);
  useEffect(() => {
    const on = () => setRoute(read());
    window.addEventListener("hashchange", on);
    return () => window.removeEventListener("hashchange", on);
  }, []);
  return route;
}

export function go(path: string, params?: Record<string, unknown>) {
  const q = new URLSearchParams();
  for (const [k, v] of Object.entries(params || {})) if (v !== undefined && v !== null && v !== "") q.set(k, String(v));
  const s = q.toString();
  window.location.hash = `#/${path}${s ? `?${s}` : ""}`;
}

/* ---------- data loading ---------- */

export function useAsync<T>(fn: () => Promise<T>, deps: unknown[]) {
  const [state, setState] = useState<{ data: T | null; error: ApiError | null; loading: boolean }>({ data: null, error: null, loading: true });
  const seq = useRef(0);
  const load = useCallback(() => {
    const id = ++seq.current;
    setState((s) => ({ ...s, loading: true, error: null }));
    fn().then(
      (data) => id === seq.current && setState({ data, error: null, loading: false }),
      (error) => id === seq.current && setState((s) => ({ data: s.data, error: toApiError(error), loading: false })),
    );
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, deps);
  useEffect(load, [load]);
  return { ...state, reload: load };
}

export function toApiError(error: unknown) {
  return error instanceof ApiError ? error : new ApiError(error instanceof Error ? error.message : "Something went wrong", 0);
}

/* ---------- toasts ---------- */

type Toast = { text: string; bad?: boolean } | null;
const ToastContext = createContext<(text: string, bad?: boolean) => void>(() => {});
export const useToast = () => useContext(ToastContext);

export function ToastProvider({ children }: { children: ReactNode }) {
  const [toast, setToast] = useState<Toast>(null);
  const timer = useRef<number | undefined>(undefined);
  const show = useCallback((text: string, bad?: boolean) => {
    setToast({ text, bad });
    window.clearTimeout(timer.current);
    timer.current = window.setTimeout(() => setToast(null), bad ? 7000 : 3500);
  }, []);
  return (
    <ToastContext.Provider value={show}>
      {children}
      {toast && (
        <div className={`toast${toast.bad ? " bad" : ""}`} role={toast.bad ? "alert" : "status"}>
          {toast.text}
        </div>
      )}
    </ToastContext.Provider>
  );
}

/** Runs an action, toasts the result and returns whether it succeeded. */
export function useAction() {
  const toast = useToast();
  const [busy, setBusy] = useState(false);
  const run = useCallback(
    async <T,>(fn: () => Promise<T>, success?: string): Promise<T | undefined> => {
      setBusy(true);
      try {
        const result = await fn();
        if (success) toast(success);
        return result;
      } catch (error) {
        const e = toApiError(error);
        toast(e.status === 409 ? `${e.message} Reload to see the latest state.` : e.message, true);
        return undefined;
      } finally {
        setBusy(false);
      }
    },
    [toast],
  );
  return { run, busy };
}

/* ---------- dialogs ---------- */

export function Dialog({ title, children, onClose, wide }: { title: string; children: ReactNode; onClose: () => void; wide?: boolean }) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const previous = document.activeElement as HTMLElement | null;
    const first = ref.current?.querySelector<HTMLElement>("input, textarea, select, button");
    first?.focus();
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", onKey);
    return () => {
      window.removeEventListener("keydown", onKey);
      previous?.focus();
    };
  }, [onClose]);
  return (
    <div className="dlg-backdrop" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div className={`dlg${wide ? " wide" : ""}`} role="dialog" aria-modal="true" aria-label={title} ref={ref}>
        <h2>{title}</h2>
        {children}
      </div>
    </div>
  );
}

export type ReasonRequest = {
  title: string;
  body?: ReactNode;
  confirmLabel: string;
  danger?: boolean;
  /** Reason is mandatory unless false. */
  required?: boolean;
  placeholder?: string;
  label?: string;
};

const ReasonContext = createContext<(req: ReasonRequest) => Promise<string | null>>(async () => null);
export const useReason = () => useContext(ReasonContext);

export function ReasonProvider({ children }: { children: ReactNode }) {
  const [req, setReq] = useState<(ReasonRequest & { resolve: (v: string | null) => void }) | null>(null);
  const [text, setText] = useState("");
  const ask = useCallback((r: ReasonRequest) => new Promise<string | null>((resolve) => {
    setText("");
    setReq({ ...r, resolve });
  }), []);
  const close = (value: string | null) => {
    req?.resolve(value);
    setReq(null);
  };
  const required = req?.required !== false;
  return (
    <ReasonContext.Provider value={ask}>
      {children}
      {req && (
        <Dialog title={req.title} onClose={() => close(null)}>
          {req.body}
          <form
            className="stack"
            onSubmit={(e) => {
              e.preventDefault();
              if (required && text.trim().length < 5) return;
              close(text.trim());
            }}
          >
            <label className="field">
              <span>{req.label || (required ? "Reason (required, recorded in the audit log)" : "Note (optional)")}</span>
              <textarea className="input" value={text} onChange={(e) => setText(e.target.value)} placeholder={req.placeholder} maxLength={1000} />
            </label>
            <div className="actions">
              <button type="button" className="btn" onClick={() => close(null)}>Cancel</button>
              <button type="submit" className={`btn ${req.danger ? "danger solid" : "primary"}`} disabled={required && text.trim().length < 5}>
                {req.confirmLabel}
              </button>
            </div>
          </form>
        </Dialog>
      )}
    </ReasonContext.Provider>
  );
}

/* ---------- states ---------- */

export function Loading({ rows = 4 }: { rows?: number }) {
  return (
    <div className="stack" aria-busy="true" aria-label="Loading">
      {Array.from({ length: rows }, (_, i) => <div key={i} className="skeleton" style={{ width: `${90 - i * 12}%` }} />)}
    </div>
  );
}

export function ErrorState({ error, onRetry }: { error: ApiError; onRetry?: () => void }) {
  if (error.status === 403 && error.code !== "STEP_UP_REQUIRED") return <Denied message={error.message} />;
  return (
    <div className="banner bad" role="alert">
      <div className="spread">
        <span>{error.message}</span>
        {onRetry && <button className="btn" onClick={onRetry}>Try again</button>}
      </div>
    </div>
  );
}

export function Denied({ message }: { message?: string }) {
  return (
    <div className="state">
      <h3>You don't have access to this</h3>
      <p>{message || "Your role doesn't include this permission. Ask a super admin if you need it."}</p>
    </div>
  );
}

export function Empty({ title, children }: { title: string; children?: ReactNode }) {
  return (
    <div className="state">
      <h3>{title}</h3>
      {children && <p>{children}</p>}
    </div>
  );
}

export function Guard({ permission, children }: { permission: string; children: ReactNode }) {
  const { can } = useAuth();
  return can(permission) ? <>{children}</> : <Denied />;
}

/* ---------- formatting ---------- */

const dtf = new Intl.DateTimeFormat("en-IN", { dateStyle: "medium", timeStyle: "short", timeZone: "Asia/Kolkata" });
const df = new Intl.DateTimeFormat("en-IN", { dateStyle: "medium", timeZone: "Asia/Kolkata" });
/** Formats ISO timestamps; anything unparseable (legacy/seed text) is shown as-is rather than throwing. */
function safeFormat(f: Intl.DateTimeFormat, v?: string | null) {
  if (!v || v === "—") return "—";
  const d = new Date(v);
  return Number.isNaN(d.getTime()) ? v : f.format(d);
}
export const fmtDateTime = (v?: string | null) => safeFormat(dtf, v);
export const fmtDate = (v?: string | null) => safeFormat(df, v);
export const fmtNum = (v?: number | null) => (v === null || v === undefined ? "—" : new Intl.NumberFormat("en-IN").format(v));
export const fmtInr = (v?: number | null) => (v === null || v === undefined ? "—" : new Intl.NumberFormat("en-IN", { style: "currency", currency: "INR", maximumFractionDigits: 0 }).format(v));
export const humanize = (s?: string | null) => (s ? s.replace(/[_.]/g, " ").replace(/^\w/, (c) => c.toUpperCase()) : "—");

const TONES: Record<string, string> = {
  active: "ok", approved: "ok", verified: "ok", clean: "ok", completed: "ok", accepted: "ok", returned: "ok", success: "ok", admitted: "ok", resolved: "ok", fresh: "ok",
  pending_review: "info", under_review: "info", submitted: "info", invited: "info", uploaded: "info", open: "info", in_progress: "info",
  info_required: "warn", waitlisted: "warn", waiting: "warn", restricted: "warn", replacement_required: "warn", expiring: "warn", suspended: "warn", escalated: "warn", not_scanned: "warn", pending: "info", stale: "warn", on_hold: "warn",
  rejected: "bad", blocked: "bad", revoked: "bad", infected: "bad", expired: "bad", failure: "bad", denied: "bad", deleted: "bad", deletion_pending: "bad", disabled: "bad",
};

export function Pill({ value }: { value?: string | null }) {
  if (!value) return <span className="pill">—</span>;
  return <span className={`pill ${TONES[value] || ""}`}>{humanize(value)}</span>;
}

export function Avatar({ name, src }: { name?: string; src?: string | null }) {
  if (src) return <img className="avatar" src={src} alt="" referrerPolicy="no-referrer" />;
  return <span className="avatar" aria-hidden="true">{(name || "?").trim().charAt(0).toUpperCase()}</span>;
}

export function Pager({ page, pageSize, total, onPage }: { page: number; pageSize: number; total: number; onPage: (p: number) => void }) {
  const pages = Math.max(1, Math.ceil(total / pageSize));
  return (
    <div className="pager">
      <span className="muted num">
        {total === 0 ? "0 results" : `${(page - 1) * pageSize + 1}–${Math.min(total, page * pageSize)} of ${fmtNum(total)}`}
      </span>
      <button className="btn" disabled={page <= 1} onClick={() => onPage(page - 1)}>Previous</button>
      <button className="btn" disabled={page >= pages} onClick={() => onPage(page + 1)}>Next</button>
    </div>
  );
}

export function downloadBlob(blob: Blob, filename: string) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export function JsonBlock({ value }: { value: unknown }) {
  if (value === undefined || value === null) return <span className="muted">—</span>;
  return <pre className="mono" style={{ whiteSpace: "pre-wrap", margin: 0 }}>{JSON.stringify(value, null, 2)}</pre>;
}

/** Keeps one broken page from blanking the whole console. */
export class PageBoundary extends Component<{ children: ReactNode; resetKey: string }, { error: Error | null }> {
  state = { error: null as Error | null };
  static getDerivedStateFromError(error: Error) {
    return { error };
  }
  componentDidUpdate(prev: { resetKey: string }) {
    if (prev.resetKey !== this.props.resetKey && this.state.error) this.setState({ error: null });
  }
  render() {
    if (!this.state.error) return this.props.children;
    return (
      <div className="banner bad" role="alert">
        This page hit an error and couldn't be shown: {this.state.error.message}. Other pages still work.
      </div>
    );
  }
}
