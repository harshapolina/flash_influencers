import { useEffect, useState, type FormEvent } from "react";
import { adminApi, type WaitlistPolicy } from "../api";
import { Dialog, Empty, ErrorState, Loading, Pager, Pill, fmtDate, fmtDateTime, go, humanize, useAction, useAsync, useAuth, useReason } from "../ui";

export function WaitlistPage({ query }: { query: URLSearchParams }) {
  const { can } = useAuth();
  const p = { status: query.get("status") || "open", role: query.get("role") || "", city: query.get("city") || "", reason: query.get("reason") || "", page: Number(query.get("page")) || 1 };
  const { data, error, loading, reload } = useAsync(() => adminApi.waitlist({ ...p, pageSize: 25 }), [query.toString()]);
  const set = (patch: Partial<typeof p>) => go("waitlist", { ...p, page: 1, ...patch });
  const ask = useReason();
  const { run, busy } = useAction();
  const [policyOpen, setPolicyOpen] = useState(false);
  const [batchOpen, setBatchOpen] = useState(false);

  const act = async (id: string, action: "invite" | "resend" | "return" | "reject" | "admit" | "priority") => {
    let body: Record<string, unknown> = {};
    if (action === "return" || action === "reject") {
      const reason = await ask({ title: action === "return" ? "Return to review queue" : "Reject from waitlist", confirmLabel: humanize(action), danger: action === "reject" });
      if (!reason) return;
      body = { reason };
    } else if (action === "priority") {
      const value = window.prompt("New priority (0–100, higher is admitted first)");
      if (value === null || !/^\d+$/.test(value) || Number(value) > 100) return;
      const reason = await ask({ title: "Reason for changing priority", confirmLabel: "Save priority" });
      if (!reason) return;
      body = { priority: Number(value), reason };
    } else if (action === "resend") {
      body = { resend: true };
    }
    const path = action === "resend" ? "invite" : action;
    if (await run(() => adminApi.waitlistAction(id, path, body), "Waitlist updated.")) reload();
  };

  return (
    <>
      <div className="adm-head">
        <h1>Waitlist</h1>
        <div className="row">
          {can("settings.manage") && can("waitlist.manage") && <button className="btn" onClick={() => setPolicyOpen(true)}>Capacity & cities</button>}
          {can("waitlist.admit") && can("applications.approve") && <button className="btn primary" onClick={() => setBatchOpen(true)}>Admit next batch…</button>}
        </div>
      </div>
      <div className="filters">
        <select className="input" value={p.status} onChange={(e) => set({ status: e.target.value })} aria-label="Status">
          {["open", "waiting", "invited", "admitted", "returned", "rejected", "removed", "all"].map((s) => <option key={s} value={s}>{humanize(s)}</option>)}
        </select>
        <select className="input" value={p.role} onChange={(e) => set({ role: e.target.value })} aria-label="Role"><option value="">All roles</option><option value="brand">Brands</option><option value="creator">Creators</option></select>
        <select className="input" value={p.reason} onChange={(e) => set({ reason: e.target.value })} aria-label="Reason">
          <option value="">Any reason</option>{Object.entries(data?.reasons || {}).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
        </select>
        <input className="input" placeholder="City" defaultValue={p.city} onBlur={(e) => e.target.value !== p.city && set({ city: e.target.value })} aria-label="City" />
      </div>
      {error && <ErrorState error={error} onRetry={reload} />}
      {!data && loading && <Loading rows={8} />}
      {data && (
        <>
          <div className="tbl-wrap">
            {data.entries.length === 0 ? <Empty title="No one here">No waitlist entries match these filters.</Empty> : (
              <table className="tbl">
                <thead><tr><th>Position</th><th>User</th><th>Role</th><th>City</th><th>Reason</th><th>Priority</th><th>Status</th><th>Waiting since</th><th>Invitation</th><th></th></tr></thead>
                <tbody>
                  {data.entries.map((e) => {
                    const inv = e.invitations[0];
                    const openEntry = e.status === "waiting" || e.status === "invited";
                    return (
                      <tr key={e.id}>
                        <td className="num">{e.position ? `${e.position.position} / ${e.position.total}` : "—"}</td>
                        <td><button className="btn link" onClick={() => go(`users/${e.userId}`)}>{e.user?.name || e.userId}</button><div className="small muted">{e.user?.email}</div></td>
                        <td>{humanize(e.role)}</td>
                        <td>{e.city || e.cityKey || "—"}</td>
                        <td className="wrap">{data.reasons[e.reason] || e.reason}{e.reasonNote && <div className="small muted">{e.reasonNote}</div>}</td>
                        <td className="num">{e.priority}</td>
                        <td><Pill value={e.status} /></td>
                        <td>{fmtDate(e.enteredAt)}</td>
                        <td className="small">{inv ? <><Pill value={inv.status} /> exp. {fmtDateTime(inv.expiresAt)}{inv.resendCount ? ` · resent ${inv.resendCount}×` : ""}</> : "—"}</td>
                        <td>
                          {openEntry && (
                            <div className="row" style={{ flexWrap: "nowrap" }}>
                              {can("waitlist.manage") && e.status === "waiting" && <button className="btn" disabled={busy} onClick={() => act(e.id, "invite")}>Invite</button>}
                              {can("waitlist.manage") && e.status === "invited" && <button className="btn" disabled={busy} onClick={() => act(e.id, "resend")}>Resend</button>}
                              {can("waitlist.admit") && can("applications.approve") && <button className="btn primary" disabled={busy} onClick={() => act(e.id, "admit")}>Admit</button>}
                              {can("waitlist.manage") && <button className="btn" disabled={busy} onClick={() => act(e.id, "return")}>Return to review</button>}
                              {can("waitlist.manage") && <button className="btn" disabled={busy} onClick={() => act(e.id, "priority")}>Priority</button>}
                              {can("waitlist.manage") && can("applications.reject") && <button className="btn danger" disabled={busy} onClick={() => act(e.id, "reject")}>Reject</button>}
                            </div>
                          )}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            )}
          </div>
          <Pager page={data.page} pageSize={data.pageSize} total={data.total} onPage={(page) => go("waitlist", { ...p, page })} />
        </>
      )}
      {policyOpen && <PolicyDialog onClose={() => setPolicyOpen(false)} />}
      {batchOpen && <BatchDialog onClose={() => setBatchOpen(false)} onDone={reload} />}
    </>
  );
}

const toMap = (s: string) => Object.fromEntries(s.split(",").map((x) => x.split("=").map((y) => y.trim())).filter(([k, v]) => k && /^\d+$/.test(v || "")).map(([k, v]) => [k.toLowerCase(), Number(v)]));
const fromMap = (m: Record<string, number>) => Object.entries(m).map(([k, v]) => `${k}=${v}`).join(", ");
const optNum = (s: string) => (s.trim() === "" ? null : Math.max(0, Number(s) || 0));

function PolicyDialog({ onClose }: { onClose: () => void }) {
  const { data, error, reload } = useAsync(() => adminApi.waitlistPolicy(), []);
  const { run, busy } = useAction();
  const [form, setForm] = useState<Record<string, string> | null>(null);

  useEffect(() => {
    if (!data) return;
    const p = data.policy;
    setForm({
      launchedCities: p.launchedCities.join(", "),
      maxCreatorsPerCity: fromMap(p.maxCreatorsPerCity),
      maxBrandsPerCity: fromMap(p.maxBrandsPerCity),
      defaultMaxCreatorsPerCity: p.defaultMaxCreatorsPerCity?.toString() ?? "",
      defaultMaxBrandsPerCity: p.defaultMaxBrandsPerCity?.toString() ?? "",
      creatorCap: p.roleCapacity.creator?.toString() ?? "",
      brandCap: p.roleCapacity.brand?.toString() ?? "",
      categoryLimits: fromMap(p.categoryLimits),
      invitationTtlHours: String(p.invitationTtlHours),
      maxResends: String(p.maxResends),
      batchSize: String(p.batchSize),
    });
  }, [data]);

  const save = async (e: FormEvent) => {
    e.preventDefault();
    if (!form) return;
    const policy: WaitlistPolicy = {
      launchedCities: form.launchedCities.split(",").map((s) => s.trim().toLowerCase()).filter(Boolean),
      maxCreatorsPerCity: toMap(form.maxCreatorsPerCity),
      maxBrandsPerCity: toMap(form.maxBrandsPerCity),
      defaultMaxCreatorsPerCity: optNum(form.defaultMaxCreatorsPerCity),
      defaultMaxBrandsPerCity: optNum(form.defaultMaxBrandsPerCity),
      roleCapacity: { creator: optNum(form.creatorCap), brand: optNum(form.brandCap) },
      categoryLimits: toMap(form.categoryLimits),
      invitationTtlHours: Math.max(1, Number(form.invitationTtlHours) || 72),
      maxResends: Math.max(0, Number(form.maxResends) || 0),
      batchSize: Math.max(1, Number(form.batchSize) || 25),
    };
    if (await run(() => adminApi.saveWaitlistPolicy(policy), "Capacity policy saved.")) onClose();
  };

  const f = (k: string, label: string, hint?: string) => (
    <label className="field" key={k}>
      <span>{label}</span>
      <input className="input" value={form?.[k] ?? ""} onChange={(e) => setForm((s) => ({ ...s!, [k]: e.target.value }))} placeholder={hint} />
    </label>
  );

  return (
    <Dialog title="Capacity & launched cities" onClose={onClose} wide>
      {error && <ErrorState error={error} onRetry={reload} />}
      {!form ? <Loading /> : (
        <form className="stack" onSubmit={save}>
          <p className="small muted">Leave a limit empty for no limit. If no cities are listed, every city is open. Saving needs your authenticator code.</p>
          {f("launchedCities", "Launched cities", "hyderabad, bengaluru")}
          <div className="grid2">
            {f("creatorCap", "Total creator capacity")}
            {f("brandCap", "Total brand capacity")}
            {f("defaultMaxCreatorsPerCity", "Default creators per city")}
            {f("defaultMaxBrandsPerCity", "Default brands per city")}
          </div>
          {f("maxCreatorsPerCity", "Creators per city (overrides)", "hyderabad=500, pune=200")}
          {f("maxBrandsPerCity", "Brands per city (overrides)", "hyderabad=100")}
          {f("categoryLimits", "Creator category limits", "food=50, fashion=80")}
          <div className="grid2">
            {f("invitationTtlHours", "Invitation validity (hours)")}
            {f("maxResends", "Max invitation resends")}
            {f("batchSize", "Max batch admission size")}
          </div>
          {data!.counters.length > 0 && (
            <div className="small">
              <strong>Admitted so far:</strong> {data!.counters.map((c) => `${c.key}: ${c.admitted}`).join(" · ")}
            </div>
          )}
          <div className="actions"><button type="button" className="btn" onClick={onClose}>Cancel</button><button className="btn primary" disabled={busy}>Save policy</button></div>
        </form>
      )}
    </Dialog>
  );
}

function BatchDialog({ onClose, onDone }: { onClose: () => void; onDone: () => void }) {
  const [role, setRole] = useState<"creator" | "brand">("creator");
  const [city, setCity] = useState("");
  const [limit, setLimit] = useState(10);
  const { run, busy } = useAction();
  const [result, setResult] = useState<{ admitted: number; results: { entryId: string; ok: boolean; error?: string }[] } | null>(null);
  const submit = async (e: FormEvent) => {
    e.preventDefault();
    const r = await run(() => adminApi.admitBatch({ role, city: city || undefined, limit }));
    if (r) { setResult(r); onDone(); }
  };
  return (
    <Dialog title="Admit next batch" onClose={onClose}>
      {result ? (
        <>
          <p>{result.admitted} admitted. {result.results.filter((r) => !r.ok).length} skipped.</p>
          {result.results.filter((r) => !r.ok).map((r) => <div key={r.entryId} className="small">{r.entryId}: {r.error}</div>)}
          <div className="actions"><button className="btn primary" onClick={onClose}>Done</button></div>
        </>
      ) : (
        <form className="stack" onSubmit={submit}>
          <p className="small muted">Admits the highest-priority, longest-waiting entries while capacity allows. Each admission is checked against requirements and capacity individually.</p>
          <label className="field"><span>Role</span><select className="input" value={role} onChange={(e) => setRole(e.target.value as "creator" | "brand")}><option value="creator">Creators</option><option value="brand">Brands</option></select></label>
          <label className="field"><span>City (optional)</span><input className="input" value={city} onChange={(e) => setCity(e.target.value)} /></label>
          <label className="field"><span>How many</span><input className="input" type="number" min={1} max={200} value={limit} onChange={(e) => setLimit(Number(e.target.value))} /></label>
          <div className="actions"><button type="button" className="btn" onClick={onClose}>Cancel</button><button className="btn primary" disabled={busy}>{busy ? "Admitting…" : "Admit"}</button></div>
        </form>
      )}
    </Dialog>
  );
}
