import { useState, type FormEvent } from "react";
import { adminApi } from "../api";
import { ErrorState, Loading, Pill, fmtDateTime, useAction, useAsync, useAuth } from "../ui";

export function AccountPage() {
  const { admin, permissions, scope, signOut } = useAuth();
  const me = useAsync(() => adminApi.me(), []);
  const sessions = useAsync(() => adminApi.sessions(), []);
  const { run, busy } = useAction();
  const [pw, setPw] = useState({ current: "", next: "", confirm: "" });

  const changePassword = async (e: FormEvent) => {
    e.preventDefault();
    if (pw.next !== pw.confirm) return window.alert("The new passwords don't match.");
    if (await run(() => adminApi.changePassword(pw.current, pw.next), "Password changed. Other sessions were signed out.")) {
      setPw({ current: "", next: "", confirm: "" });
      sessions.reload();
    }
  };

  return (
    <>
      <div className="adm-head"><h1>My account</h1></div>
      <div className="grid2">
        <section className="card">
          <h2>Profile</h2>
          <dl className="dl">
            <dt>Name</dt><dd>{admin.name}</dd>
            <dt>Email</dt><dd>{admin.email}</dd>
            <dt>Roles</dt><dd>{admin.roleIds.join(", ")}</dd>
            <dt>Scope</dt><dd>{scope === "assigned" ? "Assigned users only" : "All users"}</dd>
            <dt>Two-factor</dt><dd>On{me.data ? ` · ${me.data.recoveryCodesLeft} recovery code(s) left` : ""}</dd>
            <dt>Session ends</dt><dd>{fmtDateTime(me.data?.session.expiresAt)}</dd>
          </dl>
          <details style={{ marginTop: 12 }}>
            <summary className="small">My permissions ({permissions.length})</summary>
            <p className="mono small">{permissions.join(", ")}</p>
          </details>
        </section>
        <section className="card">
          <h2>Change password</h2>
          <form className="stack" onSubmit={changePassword}>
            <label className="field"><span>Current password</span><input className="input" type="password" autoComplete="current-password" required value={pw.current} onChange={(e) => setPw({ ...pw, current: e.target.value })} /></label>
            <label className="field"><span>New password (12+ characters)</span><input className="input" type="password" autoComplete="new-password" minLength={12} required value={pw.next} onChange={(e) => setPw({ ...pw, next: e.target.value })} /></label>
            <label className="field"><span>Confirm new password</span><input className="input" type="password" autoComplete="new-password" required value={pw.confirm} onChange={(e) => setPw({ ...pw, confirm: e.target.value })} /></label>
            <div><button className="btn primary" disabled={busy}>Change password</button></div>
          </form>
        </section>
      </div>
      <section className="card" style={{ marginTop: 16 }}>
        <div className="spread">
          <h2>Sessions</h2>
          <div className="row">
            <button className="btn" disabled={busy} onClick={async () => { if (await run(() => adminApi.revokeAll(true), "Other sessions signed out.")) sessions.reload(); }}>Sign out other sessions</button>
            <button className="btn danger" disabled={busy} onClick={async () => { await run(() => adminApi.revokeAll(false)); signOut(); }}>Sign out everywhere</button>
          </div>
        </div>
        {sessions.error && <ErrorState error={sessions.error} onRetry={sessions.reload} />}
        {!sessions.data && !sessions.error && <Loading />}
        {sessions.data && (
          <table className="tbl" style={{ marginTop: 10 }}>
            <thead><tr><th>Device</th><th>IP</th><th>Started</th><th>Last seen</th><th>Status</th><th></th></tr></thead>
            <tbody>
              {sessions.data.sessions.map((s) => (
                <tr key={s.id}>
                  <td className="wrap small">{s.userAgent || "Unknown"}{s.current && <strong> (this session)</strong>}</td>
                  <td className="mono">{s.ip || "—"}</td>
                  <td>{fmtDateTime(s.createdAt)}</td>
                  <td>{fmtDateTime(s.lastSeenAt)}</td>
                  <td>{s.active ? <Pill value="active" /> : <span className="small muted">{s.revokeReason || "ended"}</span>}</td>
                  <td>{s.active && !s.current && <button className="btn" disabled={busy} onClick={async () => { if (await run(() => adminApi.revokeSession(s.id), "Session ended.")) sessions.reload(); }}>Sign out</button>}</td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </section>
    </>
  );
}
