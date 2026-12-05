import { useState } from "react";
import { adminApi, type Requirement } from "../api";
import { Dialog, ErrorState, Loading, humanize, useAction, useAsync } from "../ui";

export function SettingsPage() {
  const reqs = useAsync(() => adminApi.requirements(), []);
  const system = useAsync(() => adminApi.system(), []);
  const [editing, setEditing] = useState<Requirement | null>(null);

  return (
    <>
      <div className="adm-head"><h1>Settings</h1></div>
      <div className="stack" style={{ gap: 20 }}>
        <section className="card">
          <h2>Verification requirements</h2>
          <p className="small muted" style={{ marginBottom: 10 }}>What each role must provide before approval. Changes are audited and re-check affected users. Saving needs your authenticator code.</p>
          {reqs.error && <ErrorState error={reqs.error} onRetry={reqs.reload} />}
          {!reqs.data && !reqs.error && <Loading />}
          {reqs.data && (
            <table className="tbl">
              <thead><tr><th>Requirement</th><th>Role</th><th>Kind</th><th>Mandatory</th><th>Overridable</th><th>High risk</th><th>Valid for</th><th>Active</th><th></th></tr></thead>
              <tbody>
                {reqs.data.requirements.map((r) => (
                  <tr key={r.key}>
                    <td>{r.label}<div className="small muted">{r.description}</div></td>
                    <td>{humanize(r.role)}</td>
                    <td>{humanize(r.kind)}{r.documentType ? `: ${reqs.data!.documentTypes[r.documentType] || r.documentType}` : ""}</td>
                    <td>{r.mandatory ? "Yes" : "No"}</td>
                    <td>{r.overridable ? "Yes" : "No"}</td>
                    <td>{r.highRisk ? "Yes" : "No"}</td>
                    <td>{r.validityDays ? `${r.validityDays} days` : "No expiry"}</td>
                    <td>{r.active ? "Yes" : "No"}</td>
                    <td><button className="btn" onClick={() => setEditing(r)}>Edit</button></td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </section>
        <section className="card">
          <h2>System status</h2>
          <p className="small muted" style={{ marginBottom: 10 }}>What's configured on the server. Secrets are never shown.</p>
          {system.error && <ErrorState error={system.error} onRetry={system.reload} />}
          {!system.data && !system.error && <Loading />}
          {system.data && (
            <dl className="dl">
              {Object.entries(system.data).map(([k, v]) => (
                <div key={k} style={{ display: "contents" }}>
                  <dt>{humanize(k.replace(/([A-Z])/g, " $1").toLowerCase())}</dt>
                  <dd>{typeof v === "object" && v ? Object.entries(v as Record<string, string>).map(([a, b]) => `${a.toUpperCase()}: ${b}`).join(" · ") : String(v)}</dd>
                </div>
              ))}
            </dl>
          )}
        </section>
      </div>
      {editing && <RequirementEditor req={editing} onClose={() => setEditing(null)} onDone={() => { setEditing(null); reqs.reload(); }} />}
    </>
  );
}

function RequirementEditor({ req, onClose, onDone }: { req: Requirement; onClose: () => void; onDone: () => void }) {
  const [form, setForm] = useState({ mandatory: req.mandatory, active: req.active, overridable: req.overridable, highRisk: req.highRisk, validityDays: req.validityDays, businessTypes: (req.businessTypes || []).join(", "), reason: "" });
  const { run, busy } = useAction();
  const toggle = (k: "mandatory" | "active" | "overridable" | "highRisk", label: string) => (
    <label className="row"><input type="checkbox" checked={form[k]} onChange={(e) => setForm({ ...form, [k]: e.target.checked })} /> {label}</label>
  );
  return (
    <Dialog title={`Edit: ${req.label}`} onClose={onClose}>
      <form
        className="stack"
        onSubmit={async (e) => {
          e.preventDefault();
          const r = await run(() => adminApi.saveRequirement(req.key, { ...form, businessTypes: form.businessTypes.split(",").map((x) => x.trim()).filter(Boolean) }), "Requirement saved.");
          if (r) onDone();
        }}
      >
        {toggle("mandatory", "Mandatory for approval")}
        {toggle("active", "Active")}
        {toggle("overridable", "Admins can override it")}
        {toggle("highRisk", "High risk (overrides need a second admin)")}
        <label className="field"><span>Valid for (days, 0 = no expiry)</span><input className="input" type="number" min={0} max={3650} value={form.validityDays} onChange={(e) => setForm({ ...form, validityDays: Number(e.target.value) })} /></label>
        {req.role === "brand" && <label className="field"><span>Only for business types (comma separated, empty = all)</span><input className="input" value={form.businessTypes} onChange={(e) => setForm({ ...form, businessTypes: e.target.value })} /></label>}
        <label className="field"><span>Reason (required, audited)</span><textarea className="input" value={form.reason} onChange={(e) => setForm({ ...form, reason: e.target.value })} /></label>
        <div className="actions"><button type="button" className="btn" onClick={onClose}>Cancel</button><button className="btn primary" disabled={busy || form.reason.trim().length < 5}>Save</button></div>
      </form>
    </Dialog>
  );
}
