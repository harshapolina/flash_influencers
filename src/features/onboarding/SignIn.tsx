import { useEffect, useRef, useState } from "react";
import { AnimatePresence, motion } from "motion/react";
import { api } from "../../lib/api";
import { getGoogleClientId, requestGoogleIdToken } from "../../lib/googleAuth";
import { Icon } from "../../lib/icons";
import { openAdminConsole } from "../../lib/appMode";
import { useAppStore } from "../../store/AppStore";
import type { OnboardingRole } from "../../types";
import "./signIn.css";

type Step = "role" | "email" | "code";

const maskEmail = (value: string) => {
  const [name, domain] = value.split("@");
  if (!domain) return value;
  return `${name.slice(0, 2)}${"•".repeat(Math.max(1, name.length - 2))}@${domain}`;
};

/**
 * Sign in and sign up in one place, with as little typing as possible:
 * pick Creator or Brand → Google, or your email → the 6-digit code we send. No password needed;
 * a new email simply becomes a new account and goes on to onboarding and review.
 */
export function SignIn() {
  const { login, codeLogin, googleLogin, demoEnter } = useAppStore();
  const [step, setStep] = useState<Step>("role");
  const [role, setRole] = useState<OnboardingRole>("creator");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [usePassword, setUsePassword] = useState(false);
  const [code, setCode] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [note, setNote] = useState("");
  const [resendIn, setResendIn] = useState(0);
  const codeRef = useRef<HTMLInputElement>(null);
  // Typing, paste, autofill and the button can all fire within one render: check each code once.
  const checking = useRef(false);
  const googleReady = Boolean(getGoogleClientId());
  const validEmail = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email.trim());

  useEffect(() => {
    if (resendIn <= 0) return;
    const t = window.setTimeout(() => setResendIn((s) => s - 1), 1000);
    return () => window.clearTimeout(t);
  }, [resendIn]);

  useEffect(() => {
    if (step === "code") window.setTimeout(() => codeRef.current?.focus(), 250);
  }, [step]);

  const pick = (next: OnboardingRole) => {
    setRole(next);
    setError("");
    setStep("email");
  };

  const sendCode = async () => {
    if (!validEmail || busy) return;
    setBusy(true);
    setError("");
    try {
      const res = await api.sendOtp(email.trim(), "login");
      setCode(res.devCode || "");
      setNote(res.devCode ? "Test mode: the code is filled in for you." : "");
      setResendIn(30);
      setStep("code");
    } catch (e) {
      setError(e instanceof Error ? e.message : "Couldn't send the code. Try again.");
    } finally {
      setBusy(false);
    }
  };

  const verify = async (value = code) => {
    if (value.length !== 6 || busy || checking.current) return;
    checking.current = true;
    setBusy(true);
    setError("");
    try {
      await codeLogin(email.trim(), value, role);
    } catch (e) {
      setError(e instanceof Error ? e.message : "That code didn't work. Try again.");
      setCode("");
      codeRef.current?.focus();
      setBusy(false);
    } finally {
      checking.current = false;
    }
  };

  const passwordLogin = async () => {
    if (!validEmail || !password || busy) return;
    setBusy(true);
    setError("");
    try {
      await login(email.trim(), password, role);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Wrong email or password.");
      setBusy(false);
    }
  };

  const google = async () => {
    setBusy(true);
    setError("");
    try {
      const idToken = await requestGoogleIdToken();
      await googleLogin(idToken, role);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Google sign-in didn't finish.");
      setBusy(false);
    }
  };

  const demo = async (next: OnboardingRole) => {
    setBusy(true);
    setError("");
    try {
      await demoEnter(next);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Demo isn't available.");
      setBusy(false);
    }
  };

  const back = () => {
    setError("");
    setNote("");
    if (step === "code") setStep("email");
    else setStep("role");
  };

  const slide = {
    initial: { opacity: 0, x: 24 },
    animate: { opacity: 1, x: 0 },
    exit: { opacity: 0, x: -24 },
    transition: { type: "spring" as const, duration: 0.4, bounce: 0 },
  };

  return (
    <div className="flow-screen si-screen">
      <div className="si-glow" aria-hidden />
      <AnimatePresence mode="wait" initial={false}>
        {step === "role" && (
          <motion.main key="role" className="si-body si-role" {...slide}>
            <div className="si-brand">
              <span className="si-mark" aria-hidden>
                <i />
              </span>
              TheHype
            </div>
            <h1>
              Book creators.
              <br />
              Get booked.
            </h1>
            <p className="si-lead">Pick how you'll use TheHype. You can sign in or join on the next step.</p>

            <button type="button" className="si-choice is-creator" onClick={() => pick("creator")}>
              <span className="si-choice-icon">
                <Icon name="sparkles" size={22} />
              </span>
              <span>
                <strong>I'm a creator</strong>
                <small>Get booked by brands near you</small>
              </span>
              <Icon name="chevron" size={18} />
            </button>
            <button type="button" className="si-choice is-brand" onClick={() => pick("brand")}>
              <span className="si-choice-icon">
                <Icon name="briefcase" size={22} />
              </span>
              <span>
                <strong>I'm a brand</strong>
                <small>Find and book creators in minutes</small>
              </span>
              <Icon name="chevron" size={18} />
            </button>

            <div className="si-foot">
              <p>Just looking? Try a demo</p>
              <div className="si-demo">
                <button type="button" disabled={busy} onClick={() => void demo("creator")}>
                  Creator demo
                </button>
                <button type="button" disabled={busy} onClick={() => void demo("brand")}>
                  Brand demo
                </button>
              </div>
              {error && <p className="si-error">{error}</p>}
              <button type="button" className="si-team" onClick={openAdminConsole}>
                <Icon name="shield" size={13} /> TheHype team
              </button>
            </div>
          </motion.main>
        )}

        {step === "email" && (
          <motion.main key="email" className="si-body" {...slide}>
            <button type="button" className="si-back" onClick={back} aria-label="Back">
              <Icon name="back" size={18} />
            </button>
            <span className="si-tag">{role === "creator" ? "Creator" : "Brand"}</span>
            <h2>What's your email?</h2>
            <p className="si-lead">New here or coming back, it's the same step.</p>

            {googleReady && (
              <>
                <button type="button" className="si-google" disabled={busy} onClick={() => void google()}>
                  <span className="si-g" aria-hidden>
                    G
                  </span>
                  Continue with Google
                </button>
                <div className="si-or">
                  <i />
                  <span>or</span>
                  <i />
                </div>
              </>
            )}

            <form
              onSubmit={(e) => {
                e.preventDefault();
                void (usePassword ? passwordLogin() : sendCode());
              }}
            >
              <label className="si-field">
                <Icon name="message" size={18} />
                <input
                  type="email"
                  inputMode="email"
                  autoComplete="email"
                  autoCapitalize="off"
                  spellCheck={false}
                  placeholder="you@example.com"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  autoFocus
                />
              </label>
              {usePassword && (
                <label className="si-field">
                  <Icon name="lock" size={18} />
                  <input
                    type="password"
                    autoComplete="current-password"
                    placeholder="Password"
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                  />
                </label>
              )}
              {error && <p className="si-error">{error}</p>}
              <button type="submit" className="si-primary" disabled={busy || !validEmail || (usePassword && !password)}>
                {busy ? "One moment…" : usePassword ? "Log in" : "Email me a code"}
                {!busy && <Icon name="arrow" size={17} />}
              </button>
            </form>
            <p className="si-hint">
              {usePassword ? (
                <>Forgot it? Use a code instead.</>
              ) : (
                <>
                  <Icon name="lock" size={12} /> No password needed. We'll email you a 6-digit code.
                </>
              )}
            </p>
            <button type="button" className="si-link" onClick={() => (setUsePassword((v) => !v), setError(""))}>
              {usePassword ? "Email me a code instead" : "Use a password instead"}
            </button>
          </motion.main>
        )}

        {step === "code" && (
          <motion.main key="code" className="si-body" {...slide}>
            <button type="button" className="si-back" onClick={back} aria-label="Back">
              <Icon name="back" size={18} />
            </button>
            <span className="si-tag">Check your email</span>
            <h2>Enter the code</h2>
            <p className="si-lead">
              Sent to <b>{maskEmail(email.trim())}</b>
            </p>

            <label className="si-code" onClick={() => codeRef.current?.focus()}>
              <input
                ref={codeRef}
                value={code}
                inputMode="numeric"
                autoComplete="one-time-code"
                aria-label="6-digit code"
                maxLength={6}
                onChange={(e) => {
                  const v = e.target.value.replace(/\D/g, "").slice(0, 6);
                  setCode(v);
                  if (v.length === 6) void verify(v);
                }}
              />
              {Array.from({ length: 6 }, (_, i) => (
                <span key={i} className={`${code[i] ? "filled" : ""}${i === code.length ? " now" : ""}`} aria-hidden>
                  {code[i] || ""}
                </span>
              ))}
            </label>
            {note && <p className="si-note">{note}</p>}
            {error && <p className="si-error">{error}</p>}
            <button type="button" className="si-primary" disabled={busy || code.length !== 6} onClick={() => void verify()}>
              {busy ? "Signing you in…" : "Continue"}
              {!busy && <Icon name="arrow" size={17} />}
            </button>
            <div className="si-code-actions">
              <button type="button" className="si-link" disabled={resendIn > 0 || busy} onClick={() => void sendCode()}>
                {resendIn > 0 ? `Resend in ${resendIn}s` : "Resend code"}
              </button>
              <button type="button" className="si-link" onClick={back}>
                Change email
              </button>
            </div>
          </motion.main>
        )}
      </AnimatePresence>
    </div>
  );
}
