import { useState, type FormEvent } from "react";
import { adminApi, type Role } from "../api";
import { Dialog, Empty, ErrorState, Loading, Pill, fmtDateTime, humanize, useAction, useAsync, useAuth, useReason } from "../ui";

export function AdminsPage() {
  const { can } = useAuth();
  const [tab, setTab] = useState<"admins" | "roles">(can("admins.manage") ? "admins" : "roles");
  return (
    <>
      <div className="adm-head"><h1>Admins & roles</h1></div>
      <div className="tabs" role="tablist">
        {can("admins.manage") && <button role="tab" aria-selected={tab === "admins"} onClick={() => setTab("admins")}>Administrators</button>}
        {can("roles.manage") && <button role="tab" aria-selected={tab === "roles"} onClick={() => setTab("roles")}>Roles & permissions</button>}
      </div>
      {tab === "admins" ? <AdminList /> : <RoleList />}
    </>
  );
}

function AdminList() {
  const { admin: me, can } = useAuth();
  const admins = useAsync(() => adminApi.admins(), []);
  const roles = useAsync(() => (can("roles.manage") ? adminApi.roles() : Promise.resolve({ roles: [] as Role[], permissions: {} })), []);
  const ask = useReason();
  const { run, busy } = useAction();
  const [inviting, setInviting] = useState(false);
  const [editing, setEditing] = useState<{ id: string; roleIds: string[] } | null>(null);
  const [link, setLink] = useState<string | null>(null);

  const status = async (id: string, next: "active" | "suspended" | "revoked") => {
    const reason = await ask({ title: `${humanize(next === "active" ? "reactivate" : next === "revoked" ? "revoke" : "suspend")} administrator`, confirmLabel: "Confirm", danger: next !== "active", body: next !== "active" ? <p>Their sessions end immediately.</p> : undefined });
    if (reason && (await run(() => adminApi.setAdminStatus(id, next, reason), "Administrator updated."))) admins.reload();
  };
  const reset = async (id: string) => {
    const reason = await ask({ title: "Reset password and authenticator", confirmLabel: "Reset", danger: true, body: <p>Signs them out, clears their password and two-factor setup, and sends a new setup link. Reason must be at least 10 characters.</p> });
    if (!reason) return;
    const r = await run(() => adminApi.resetAdmin(id, reason), "Credentials reset.");
    if (r && !r.emailDelivered && r.inviteLink) setLink(r.inviteLink);
    admins.reload();
  };

  if (admins.error) return <ErrorState error={admins.error} onRetry={admins.reload} />;
  if (!admins.data) return <Loading rows={5} />;
  return (
    <>
      <div className="spread" style={{ marginBottom: 12 }}>
        <p className="small muted">Admins join by invitation only and must set up an authenticator app.</p>
        <button className="btn primary" onClick={() => setInviting(true)}>Invite administrator</button>
      </div>
      <div className="tbl-wrap">
        <table className="tbl">
          <thead><tr><th>Name</th><th>Email</th><th>Roles</th><th>Status</th><th>2FA</th><th>Last sign-in</th><th></th></tr></thead>
          <tbody>
            {admins.data.admins.map((a) => (
              <tr key={a.id}>
                <td>{a.name}{a.id === me.id && <span className="small muted"> (you)</span>}</td>
                <td>{a.email}</td>
                <td>{a.roleIds.map(humanize).join(", ")}</td>
                <td><Pill value={a.invitePending ? "invited" : a.status} /></td>
                <td>{a.mfaEnabled ? "On" : "Not set up"}</td>
                <td>{fmtDateTime(a.lastLoginAt)}</td>
                <td>
                  {a.id !== me.id && (
                    <div className="row" style={{ flexWrap: "nowrap" }}>
                      {can("roles.manage") && <button className="btn" disabled={busy} onClick={() => setEditing({ id: a.id, roleIds: a.roleIds })}>Roles</button>}
                      {a.status === "active" && <button className="btn" disabled={busy} onClick={() => status(a.id, "suspended")}>Suspend</button>}
                      {a.status === "suspended" && <button className="btn" disabled={busy} onClick={() => status(a.id, "active")}>Reactivate</button>}
                      {a.status !== "revoked" && <button className="btn danger" disabled={busy} onClick={() => status(a.id, "revoked")}>Revoke</button>}
                      {a.status !== "revoked" && <button className="btn" disabled={busy} onClick={() => reset(a.id)}>Reset login</button>}
                    </div>
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {inviting && <InviteDialog roles={roles.data?.roles || []} onClose={() => setInviting(false)} onDone={(l) => { setInviting(false); admins.reload(); if (l) setLink(l); }} />}
      {editing && (
        <RolesDialog
          roles={roles.data?.roles || []}
          current={editing.roleIds}
          onClose={() => setEditing(null)}
          onSave={async (roleIds, reason) => {
            if (await run(() => adminApi.setAdminRoles(editing.id, roleIds, reason), "Roles updated.")) { setEditing(null); admins.reload(); }
          }}
        />
      )}
      {link && (
        <Dialog title="Email wasn't delivered" onClose={() => setLink(null)}>
          <p>Send this one-time setup link to the administrator through a secure channel. It expires in 72 hours and won't be shown again.</p>
          <input className="input mono" readOnly value={link} onFocus={(e) => e.target.select()} />
          <div className="actions"><button className="btn" onClick={() => navigator.clipboard?.writeText(link)}>Copy</button><button className="btn primary" onClick={() => setLink(null)}>Done</button></div>
        </Dialog>
      )}
    </>
  );
}

function InviteDialog({ roles, onClose, onDone }: { roles: Role[]; onClose: () => void; onDone: (link?: string) => void }) {
  const [email, setEmail] = useState("");
  const [name, setName] = useState("");
  const [roleIds, setRoleIds] = useState<string[]>([]);
  const { run, busy } = useAction();
  const submit = async (e: FormEvent) => {
    e.preventDefault();
    const r = await run(() => adminApi.inviteAdmin({ email, name, roleIds }), "Invitation created.");
    if (r) onDone(r.emailDelivered ? undefined : r.inviteLink);
  };
  return (
    <Dialog title="Invite administrator" onClose={onClose}>
      <form className="stack" onSubmit={submit}>
        <label className="field"><span>Name</span><input className="input" required minLength={2} value={name} onChange={(e) => setName(e.target.value)} /></label>
        <label className="field"><span>Work email</span><input className="input" type="email" required value={email} onChange={(e) => setEmail(e.target.value)} /></label>
        <fieldset className="stack" style={{ border: 0, padding: 0, margin: 0, gap: 6 }}>
          <legend className="small muted" style={{ fontWeight: 600, marginBottom: 6 }}>Roles</legend>
          {roles.length === 0 && <p className="small muted">Your role can't list roles; ask a super admin.</p>}
          {roles.map((r) => <label key={r.id} className="row"><input type="checkbox" checked={roleIds.includes(r.id)} onChange={(e) => setRoleIds((s) => (e.target.checked ? [...s, r.id] : s.filter((x) => x !== r.id)))} /> {r.name} <span className="small muted">{r.description}</span></label>)}
        </fieldset>
        <p className="small muted">Inviting needs your authenticator code. You can only grant permissions you have yourself.</p>
        <div className="actions"><button type="button" className="btn" onClick={onClose}>Cancel</button><button className="btn primary" disabled={busy || !roleIds.length}>Send invitation</button></div>
      </form>
    </Dialog>
  );
}

function RolesDialog({ roles, current, onClose, onSave }: { roles: Role[]; current: string[]; onClose: () => void; onSave: (roleIds: string[], reason: string) => void }) {
  const [roleIds, setRoleIds] = useState(current);
  const [reason, setReason] = useState("");
  return (
    <Dialog title="Change roles" onClose={onClose}>
      {roles.map((r) => <label key={r.id} className="row"><input type="checkbox" checked={roleIds.includes(r.id)} onChange={(e) => setRoleIds((s) => (e.target.checked ? [...s, r.id] : s.filter((x) => x !== r.id)))} /> {r.name}</label>)}
      <label className="field"><span>Reason (required, audited)</span><textarea className="input" value={reason} onChange={(e) => setReason(e.target.value)} /></label>
      <div className="actions"><button className="btn" onClick={onClose}>Cancel</button><button className="btn primary" disabled={!roleIds.length || reason.trim().length < 5} onClick={() => onSave(roleIds, reason.trim())}>Save</button></div>
    </Dialog>
  );
}

function RoleList() {
  const { data, error, reload } = useAsync(() => adminApi.roles(), []);
  const { run, busy } = useAction();
  const [editing, setEditing] = useState<Role | "new" | null>(null);
  if (error) return <ErrorState error={error} onRetry={reload} />;
  if (!data) return <Loading rows={5} />;
  const remove = async (r: Role) => {
    if (!window.confirm(`Delete the role "${r.name}"? This can't be undone.`)) return;
    if (await run(() => adminApi.deleteRole(r.id), "Role deleted.")) reload();
  };
  return (
    <>
      <div className="spread" style={{ marginBottom: 12 }}>
        <p className="small muted">System roles can't be edited or deleted. Changes take effect on each admin's next request.</p>
        <button className="btn primary" onClick={() => setEditing("new")}>New role</button>
      </div>
      {data.roles.length === 0 ? <Empty title="No roles" /> : (
        <div className="tbl-wrap">
          <table className="tbl">
            <thead><tr><th>Role</th><th>Scope</th><th>Permissions</th><th>Members</th><th></th></tr></thead>
            <tbody>
              {data.roles.map((r) => (
                <tr key={r.id}>
                  <td><strong>{r.name}</strong>{r.system && <span className="pill" style={{ marginLeft: 6 }}>system</span>}<div className="small muted">{r.description}</div></td>
                  <td>{r.scope === "assigned" ? "Assigned users only" : "All users"}</td>
                  <td className="wrap small">{r.permissions.length} · {r.permissions.slice(0, 6).join(", ")}{r.permissions.length > 6 ? "…" : ""}</td>
                  <td className="num">{r.members}</td>
                  <td>{!r.system && <div className="row"><button className="btn" onClick={() => setEditing(r)}>Edit</button><button className="btn danger" disabled={busy || r.members > 0} title={r.members > 0 ? "Remove members first" : undefined} onClick={() => remove(r)}>Delete</button></div>}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      {editing && <RoleEditor role={editing === "new" ? null : editing} catalog={data.permissions} onClose={() => setEditing(null)} onDone={() => { setEditing(null); reload(); }} />}
    </>
  );
}

function RoleEditor({ role, catalog, onClose, onDone }: { role: Role | null; catalog: Record<string, string>; onClose: () => void; onDone: () => void }) {
  const { permissions: mine } = useAuth();
  const [name, setName] = useState(role?.name || "");
  const [description, setDescription] = useState(role?.description || "");
  const [scope, setScope] = useState<"all" | "assigned">(role?.scope || "all");
  const [perms, setPerms] = useState<string[]>(role?.permissions || []);
  const { run, busy } = useAction();
  const submit = async (e: FormEvent) => {
    e.preventDefault();
    const body = { name, description, scope, permissions: perms };
    if (await run(() => (role ? adminApi.updateRole(role.id, body) : adminApi.createRole(body)), "Role saved.")) onDone();
  };
  const groups = Object.keys(catalog).reduce<Record<string, string[]>>((acc, p) => { (acc[p.split(".")[0]] ||= []).push(p); return acc; }, {});
  return (
    <Dialog title={role ? `Edit ${role.name}` : "New role"} onClose={onClose} wide>
      <form className="stack" onSubmit={submit}>
        <div className="grid2">
          <label className="field"><span>Name</span><input className="input" required minLength={3} value={name} onChange={(e) => setName(e.target.value)} /></label>
          <label className="field"><span>Data scope</span><select className="input" value={scope} onChange={(e) => setScope(e.target.value as "all" | "assigned")}><option value="all">All users</option><option value="assigned">Only users assigned to them</option></select></label>
        </div>
        <label className="field"><span>Description</span><input className="input" value={description} onChange={(e) => setDescription(e.target.value)} /></label>
        <div className="grid2">
          {Object.entries(groups).map(([g, list]) => (
            <fieldset key={g} className="card" style={{ padding: 10 }}>
              <legend className="small" style={{ fontWeight: 700 }}>{humanize(g)}</legend>
              {list.map((p) => (
                <label key={p} className="row small" title={!mine.includes(p) ? "You can't grant a permission you don't have" : undefined}>
                  <input type="checkbox" disabled={!mine.includes(p)} checked={perms.includes(p)} onChange={(e) => setPerms((s) => (e.target.checked ? [...s, p] : s.filter((x) => x !== p)))} />
                  <span className="mono">{p}</span> <span className="muted">{catalog[p]}</span>
                </label>
              ))}
            </fieldset>
          ))}
        </div>
        <div className="actions"><button type="button" className="btn" onClick={onClose}>Cancel</button><button className="btn primary" disabled={busy}>Save role</button></div>
      </form>
    </Dialog>
  );
}
