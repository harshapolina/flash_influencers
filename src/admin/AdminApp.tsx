import { useCallback, useEffect, useMemo, useRef, useState, type FormEvent } from "react";
import { adminApi, latestSession, refresh, setAccessToken, setSignedOutHandler, setStepUpHandler, toSession, type Session } from "./api";
import { AuthContext, Dialog, PageBoundary, ReasonProvider, ToastProvider, go, toApiError, useRoute, type AdminAuth } from "./ui";
import { DashboardPage } from "./pages/Dashboard";
import { UsersPage, UserDetailPage } from "./pages/Users";
import { ApplicationsPage, ApplicationDetailPage, OverridesPage } from "./pages/Applications";
import { DocumentsPage } from "./pages/Documents";
import { WaitlistPage } from "./pages/Waitlist";
import { AdminsPage } from "./pages/Admins";
import { AuditPage } from "./pages/Audit";
import { BookingsPage, CampaignsPage, FinancePage, PrivacyPage, SupportPage } from "./pages/Operations";
import { SettingsPage } from "./pages/Settings";
import { AccountPage } from "./pages/Account";
import { useBackHandler } from "../lib/backButton";

type NavItem = { path: string; label: string; permission?: string };
const NAV: NavItem[] = [
  { path: "dashboard", label: "Dashboard", permission: "analytics.read" },
  { path: "users", label: "Users", permission: "users.read" },
  { path: "applications", label: "Applications", permission: "applications.read" },
  { path: "overrides", label: "Override approvals", permission: "applications.override" },
  { path: "documents", label: "Documents", permission: "documents.read" },
  { path: "waitlist", label: "Waitlist", permission: "waitlist.read" },
  { path: "bookings", label: "Bookings", permission: "bookings.read" },
  { path: "campaigns", label: "Campaigns", permission: "campaigns.read" },
  { path: "finance", label: "Finance", permission: "payments.read" },
  { path: "support", label: "Support", permission: "support.manage" },
  { path: "privacy", label: "Privacy requests", permission: "privacy.manage" },
  { path: "admins", label: "Admins & roles", permission: "admins.manage" },
  { path: "audit", label: "Audit log", permission: "audit.read" },
  { path: "settings", label: "Settings", permission: "settings.manage" },
  { path: "account", label: "My account" },
];

/** `onExit` is set when the console runs inside the Orbitly app: it leads back to the account picker. */
export function AdminApp({ onExit }: { onExit?: () => void } = {}) {
  return (
    <ToastProvider>
      <ReasonProvider>
        <Root onExit={onExit} />
      </ReasonProvider>
    </ToastProvider>
  );
}

/** Accepts a pasted invitation link (…#invite=TOKEN) or the bare token. */
function inviteTokenFrom(text: string) {
  const value = text.trim();
  const m = value.match(/#invite=([^&\s]+)/);
  if (m) return decodeURIComponent(m[1]);
  return /^[A-Za-z0-9_-]{20,}$/.test(value) ? value : null;
}

function Root({ onExit }: { onExit?: () => void }) {
  const [session, setSession] = useState<Session | null>(null);
  const [booting, setBooting] = useState(true);
  const [inviteToken, setInviteToken] = useState<string | null>(() => {
    const m = window.location.hash.match(/^#invite=([^&]+)/);
    return m ? decodeURIComponent(m[1]) : null;
  });

  useEffect(() => {
    if (inviteToken) {
      // Keep the token out of history and referrers once read.
      window.history.replaceState(null, "", window.location.pathname);
      setBooting(false);
      return;
    }
    refresh().then((ok) => {
      if (ok && latestSession) setSession(latestSession);
      setBooting(false);
    });
  }, [inviteToken]);

  useEffect(() => {
    setSignedOutHandler(() => {
      setAccessToken(null);
      setSession(null);
    });
  }, []);

  const signOut = useCallback(() => {
    adminApi.logout().catch(() => {});
    setAccessToken(null);
    setSession(null);
  }, []);

  if (booting) return <div className="auth"><p className="muted">Loading…</p></div>;
  if (inviteToken) return <InviteAccept token={inviteToken} onDone={() => setInviteToken(null)} />;
  if (!session) return <SignIn onSignedIn={(s) => { setAccessToken(s.accessToken); setSession(s); }} onInvite={setInviteToken} onExit={onExit} />;
  return <Console session={session} signOut={signOut} onExit={onExit} />;
}

function Console({ session, signOut, onExit }: { session: Session; signOut: () => void; onExit?: () => void }) {
  const auth: AdminAuth = useMemo(() => {
    const perms = new Set(session.permissions);
    return { admin: session.admin, permissions: session.permissions, scope: session.scope, can: (p) => perms.has(p), signOut };
  }, [session, signOut]);
  const { parts, query } = useRoute();
  const nav = NAV.filter((n) => !n.permission || auth.can(n.permission));
  const section = parts[0] || nav[0]?.path || "account";
  const [codes, setCodes] = useState(session.recoveryCodes || null);
  // Android back in the app: a detail page goes to its list, any other section to the first one.
  const home = nav[0]?.path || "account";
  useBackHandler(() => go(parts[1] ? section : home), Boolean(parts[1]) || section !== home, { root: true });
  // On phones the sections are one swipeable row: keep the current one in view.
  useEffect(() => {
    document.querySelector('.adm-links a[aria-current="page"]')?.scrollIntoView({ block: "nearest", inline: "center" });
  }, [section]);

  return (
    <AuthContext.Provider value={auth}>
      <StepUp />
      <div className="adm-shell">
        <nav className="adm-nav" aria-label="Admin sections">
          <div className="adm-brand">
            Orbitly <span>Admin</span>
            <div className="adm-top-actions">
              <button type="button" className="btn link" onClick={signOut}>Sign out</button>
              {onExit && <button type="button" className="btn link" onClick={onExit}>Exit</button>}
            </div>
          </div>
          <div className="adm-links">
            {nav.map((n) => (
              <a key={n.path} href={`#/${n.path}`} aria-current={section === n.path ? "page" : undefined}>{n.label}</a>
            ))}
          </div>
          <div className="grow" />
          <div className="who">
            <div style={{ color: "#fff", fontWeight: 600 }}>{session.admin.name}</div>
            <div>{session.admin.roleIds.join(", ")}</div>
            <button className="btn link" style={{ color: "var(--lime)", paddingLeft: 0 }} onClick={signOut}>Sign out</button>
            {onExit && <button className="btn link" style={{ color: "#aab0a7", paddingLeft: 0, display: "block" }} onClick={onExit}>Back to Orbitly app</button>}
          </div>
        </nav>
        <main className="adm-main">
          {session.newDevice && <div className="banner info">This sign-in was from a new device or network. If it wasn't you, change your password and sign out other sessions under My account.</div>}
          <PageBoundary resetKey={`${section}/${parts[1] || ""}`}>
            <Page section={section} id={parts[1]} query={query} />
          </PageBoundary>
        </main>
      </div>
      {codes && (
        <Dialog title="Save your recovery codes" onClose={() => setCodes(null)}>
          <p>Each code works once if you lose your authenticator. They won't be shown again.</p>
          <div className="codes">{codes.map((c) => <span key={c}>{c}</span>)}</div>
          <div className="actions"><button className="btn primary" onClick={() => setCodes(null)}>I've saved them</button></div>
        </Dialog>
      )}
    </AuthContext.Provider>
  );
}

function Page({ section, id, query }: { section: string; id?: string; query: URLSearchParams }) {
  switch (section) {
    case "dashboard": return <DashboardPage />;
    case "users": return id ? <UserDetailPage id={id} /> : <UsersPage query={query} />;
    case "applications": return id ? <ApplicationDetailPage id={id} /> : <ApplicationsPage query={query} />;
    case "overrides": return <OverridesPage />;
    case "documents": return <DocumentsPage id={id} />;
    case "waitlist": return <WaitlistPage query={query} />;
    case "bookings": return <BookingsPage query={query} />;
    case "campaigns": return <CampaignsPage />;
    case "finance": return <FinancePage />;
    case "support": return <SupportPage />;
    case "privacy": return <PrivacyPage />;
    case "admins": return <AdminsPage />;
    case "audit": return <AuditPage query={query} />;
    case "settings": return <SettingsPage />;
    case "account": return <AccountPage />;
    default: return <div className="state"><h3>Page not found</h3></div>;
  }
}

/* ---------- step-up (re-confirm with TOTP for sensitive actions) ---------- */

function StepUp() {
  const [open, setOpen] = useState(false);
  const [code, setCode] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const resolver = useRef<((ok: boolean) => void) | null>(null);

  useEffect(() => {
    setStepUpHandler(() => new Promise<boolean>((resolve) => {
      resolver.current = resolve;
      setCode("");
      setError("");
      setOpen(true);
    }));
  }, []);

  const finish = (ok: boolean) => {
    resolver.current?.(ok);
    resolver.current = null;
    setOpen(false);
  };

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setError("");
    try {
      await adminApi.stepUp(code);
      finish(true);
    } catch (err) {
      setError(toApiError(err).message);
    } finally {
      setBusy(false);
    }
  };

  if (!open) return null;
  return (
    <Dialog title="Confirm it's you" onClose={() => finish(false)}>
      <p className="muted">This action is sensitive. Enter the current code from your authenticator app. It stays confirmed for 5 minutes.</p>
      <form className="stack" onSubmit={submit}>
        <label className="field">
          <span>Authenticator code</span>
          <input className="input" inputMode="numeric" autoComplete="one-time-code" pattern="\d{6}" maxLength={6} value={code} onChange={(e) => setCode(e.target.value.replace(/\D/g, ""))} />
        </label>
        {error && <div className="banner bad" role="alert">{error}</div>}
        <div className="actions">
          <button type="button" className="btn" onClick={() => finish(false)}>Cancel</button>
          <button className="btn primary" disabled={code.length !== 6 || busy}>{busy ? "Checking…" : "Confirm"}</button>
        </div>
      </form>
    </Dialog>
  );
}

/* ---------- sign in ---------- */

function SignIn({ onSignedIn, onInvite, onExit }: { onSignedIn: (s: Session) => void; onInvite: (token: string) => void; onExit?: () => void }) {
  const [inviteOpen, setInviteOpen] = useState(false);
  const [inviteText, setInviteText] = useState("");
  const [inviteError, setInviteError] = useState("");
  const [step, setStep] = useState<"password" | "setup" | "code" | "recover">("password");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [code, setCode] = useState("");
  const [mfaToken, setMfaToken] = useState("");
  const [setup, setSetup] = useState<{ otpauthUri: string; secret: string } | null>(null);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  const attempt = async (fn: () => Promise<void>) => {
    setBusy(true);
    setError("");
    try {
      await fn();
    } catch (err) {
      const e = toApiError(err);
      setError(e.message);
      if (e.status === 401 && step !== "password") {
        setStep("password");
        setPassword("");
      }
    } finally {
      setBusy(false);
    }
  };

  const submitPassword = (e: FormEvent) => {
    e.preventDefault();
    void attempt(async () => {
      const r = await adminApi.login(email.trim(), password);
      setMfaToken(r.mfaToken);
      setPassword("");
      if (r.mfaSetupRequired) {
        setSetup(await adminApi.mfaSetup(r.mfaToken));
        setStep("setup");
      } else setStep("code");
    });
  };

  const submitCode = (e: FormEvent) => {
    e.preventDefault();
    void attempt(async () => {
      const s = step === "recover" ? await adminApi.mfaRecover(mfaToken, code.trim()) : await adminApi.mfaVerify(mfaToken, code);
      onSignedIn(toSession(s));
    });
  };

  return (
    <div className="auth">
      <div className="card">
        <div className="adm-brand" style={{ padding: 0 }}>Orbitly <span style={{ color: "var(--lime-deep)" }}>Admin</span></div>
        {step === "password" && (
          <form className="stack" onSubmit={submitPassword}>
            <h1>Sign in</h1>
            <label className="field"><span>Work email</span><input className="input" type="email" autoComplete="username" required value={email} onChange={(e) => setEmail(e.target.value)} /></label>
            <label className="field"><span>Password</span><input className="input" type="password" autoComplete="current-password" required value={password} onChange={(e) => setPassword(e.target.value)} /></label>
            {error && <div className="banner bad" role="alert">{error}</div>}
            <button className="btn primary" disabled={busy}>{busy ? "Signing in…" : "Continue"}</button>
            <p className="muted small">Admin access is by invitation only. Every sign-in needs an authenticator code.</p>
          </form>
        )}
        {step === "password" && (
          inviteOpen ? (
            <form
              className="stack"
              onSubmit={(e) => {
                e.preventDefault();
                const token = inviteTokenFrom(inviteText);
                if (!token) return setInviteError("That doesn't look like an invitation link. Copy the whole link from the email.");
                onInvite(token);
              }}
            >
              <label className="field">
                <span>Invitation link</span>
                <input className="input" autoComplete="off" autoCapitalize="off" spellCheck={false} placeholder="Paste the link from your invitation" value={inviteText} onChange={(e) => { setInviteText(e.target.value); setInviteError(""); }} />
              </label>
              {inviteError && <div className="banner bad" role="alert">{inviteError}</div>}
              <div className="row">
                <button type="button" className="btn" onClick={() => setInviteOpen(false)}>Cancel</button>
                <button className="btn primary" disabled={!inviteText.trim()}>Continue</button>
              </div>
            </form>
          ) : (
            <button type="button" className="btn link" onClick={() => setInviteOpen(true)}>Got an invitation? Set your password</button>
          )
        )}
        {(step === "setup" || step === "code" || step === "recover") && (
          <form className="stack" onSubmit={submitCode}>
            <h1>{step === "setup" ? "Set up two-factor sign-in" : step === "recover" ? "Use a recovery code" : "Enter your code"}</h1>
            {step === "setup" && setup && (
              <>
                <p className="muted">Add this account to an authenticator app (Google Authenticator, 1Password, Authy…). Enter the key manually, or open the link on the device that has the app.</p>
                <div className="card" style={{ padding: 10 }}>
                  <div className="small muted">Setup key</div>
                  <div className="mono" style={{ fontSize: 14, letterSpacing: 1, wordBreak: "break-all" }}>{setup.secret.replace(/(.{4})/g, "$1 ").trim()}</div>
                  <a className="small" href={setup.otpauthUri}>Open in authenticator app</a>
                </div>
              </>
            )}
            <label className="field">
              <span>{step === "recover" ? "Recovery code" : "6-digit code"}</span>
              {step === "recover" ? (
                <input className="input mono" autoComplete="off" value={code} onChange={(e) => setCode(e.target.value)} />
              ) : (
                <input className="input" inputMode="numeric" autoComplete="one-time-code" maxLength={6} value={code} onChange={(e) => setCode(e.target.value.replace(/\D/g, ""))} />
              )}
            </label>
            {error && <div className="banner bad" role="alert">{error}</div>}
            <button className="btn primary" disabled={busy || (step !== "recover" && code.length !== 6)}>{busy ? "Checking…" : "Verify"}</button>
            {step === "code" && <button type="button" className="btn link" onClick={() => { setCode(""); setStep("recover"); }}>Lost your authenticator? Use a recovery code</button>}
            {step === "recover" && <button type="button" className="btn link" onClick={() => { setCode(""); setStep("code"); }}>Use authenticator code instead</button>}
          </form>
        )}
        {onExit && <button type="button" className="btn link adm-exit" onClick={onExit}>← Back to Orbitly app</button>}
      </div>
    </div>
  );
}

/* ---------- invitation ---------- */

function InviteAccept({ token, onDone }: { token: string; onDone: () => void }) {
  const [info, setInfo] = useState<{ email: string; name: string; reset: boolean } | null>(null);
  const [error, setError] = useState("");
  const [password, setPassword] = useState("");
  const [confirm, setConfirm] = useState("");
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState(false);

  useEffect(() => {
    adminApi.inspectInvite(token).then(setInfo, (e) => setError(toApiError(e).message));
  }, [token]);

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    if (password !== confirm) return setError("The passwords don't match.");
    setBusy(true);
    setError("");
    try {
      await adminApi.acceptInvite(token, password);
      setDone(true);
    } catch (err) {
      setError(toApiError(err).message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="auth">
      <div className="card">
        <div className="adm-brand" style={{ padding: 0 }}>Orbitly <span style={{ color: "var(--lime-deep)" }}>Admin</span></div>
        {done ? (
          <>
            <h1>Password set</h1>
            <p>Sign in with {info?.email}. You'll set up your authenticator app next.</p>
            <button className="btn primary" onClick={onDone}>Go to sign in</button>
          </>
        ) : !info ? (
          error ? <><h1>Invitation can't be used</h1><div className="banner bad">{error}</div><button className="btn" onClick={onDone}>Go to sign in</button></> : <p className="muted">Checking invitation…</p>
        ) : (
          <form className="stack" onSubmit={submit}>
            <h1>{info.reset ? "Reset your admin password" : `Welcome, ${info.name}`}</h1>
            <p className="muted">Set a password for {info.email}. Use at least 12 characters with a mix of letters, numbers or symbols.</p>
            <label className="field"><span>New password</span><input className="input" type="password" autoComplete="new-password" minLength={12} required value={password} onChange={(e) => setPassword(e.target.value)} /></label>
            <label className="field"><span>Confirm password</span><input className="input" type="password" autoComplete="new-password" required value={confirm} onChange={(e) => setConfirm(e.target.value)} /></label>
            {error && <div className="banner bad" role="alert">{error}</div>}
            <button className="btn primary" disabled={busy}>{busy ? "Saving…" : "Set password"}</button>
          </form>
        )}
      </div>
    </div>
  );
}
