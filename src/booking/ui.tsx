import { useEffect, useMemo, useRef, useState } from "react";
import type React from "react";
import { Icon, creators, type Creator, type IconName } from "../shared";
import * as E from "./engine";
import type { Booking, Party } from "./engine";
import * as G from "../location";
import { TileMap, usePlaces, usePlaceSearch, usePreciseLocate } from "./location";
import {
  ago,
  creatorName,
  firstName,
  fmtDate,
  fmtTime,
  isoDay,
  left,
  toBrand,
  toCreator,
  useBookings,
} from "./store";

/* ───────────────────────── shared bits ───────────────────────── */

export type Pkg = { name: string; detail: string; revisions: number; price: number };

const round500 = (n: number) => Math.round(n / 500) * 500;

export function packagesFor(c: Creator): Pkg[] {
  const base = E.parsePrice(c.price);
  return [
    { name: "Instagram Reel", detail: "Up to 60 sec · 1 revision", revisions: 1, price: base },
    { name: "Launch moment", detail: "1 Reel + 3 Stories · 1 revision", revisions: 1, price: round500(base * 1.5) },
    { name: "Brand story", detail: "2 Reels + 5 Stories · 2 revisions", revisions: 2, price: round500(base * 1.7) },
  ];
}

/** Deterministic busy days so availability looks real but stays stable. */
export function isBusy(creatorId: number, iso: string) {
  const day = Number(iso.slice(8, 10));
  return (day * 7 + creatorId * 3) % 5 === 0;
}

const creatorOf = (id: number) => creators.find((c) => c.id === id) ?? creators[0];

export function Sheet({
  eyebrow,
  title,
  onClose,
  children,
  className = "",
  dismissable = true,
}: {
  eyebrow?: string;
  title: string;
  onClose: () => void;
  children: React.ReactNode;
  className?: string;
  dismissable?: boolean;
}) {
  return (
    <div className="sheet-layer bk-sheet-layer" onClick={dismissable ? onClose : undefined}>
      <div
        className={`bottom-sheet bk-sheet ${className}`}
        role="dialog"
        aria-modal="true"
        aria-label={title}
        onClick={(e) => e.stopPropagation()}
      >
        <div className="sheet-handle" />
        <header>
          <div>
            {eyebrow && <span className="bk-eyebrow">{eyebrow}</span>}
            <h2>{title}</h2>
          </div>
          {dismissable && (
            <button onClick={onClose} aria-label="Close">
              <Icon name="close" />
            </button>
          )}
        </header>
        {children}
      </div>
    </div>
  );
}

export function StatusChip({ status }: { status: E.BookingStatus }) {
  const { role } = useBookings();
  const label = role === "creator" && status === "requested" ? "New request" : E.STATUS_LABEL[status];
  return <span className={`bk-chip bk-chip-${status}`}>{label}</span>;
}

function Avatar({ booking, role, size = 44 }: { booking: Booking; role: Party; size?: number }) {
  if (role === "brand") {
    const c = creatorOf(booking.creatorId);
    return <img className="bk-avatar" style={{ width: size, height: size }} src={c.image} alt={c.name} />;
  }
  return (
    <span className="bk-avatar bk-brand-avatar" style={{ width: size, height: size }}>
      {booking.brandName
        .split(" ")
        .map((w) => w[0])
        .join("")
        .slice(0, 2)}
    </span>
  );
}

const counterpart = (b: Booking, role: Party) => (role === "brand" ? creatorName(b.creatorId) : b.brandName);

function Row({ label, value, strong, muted }: { label: string; value: React.ReactNode; strong?: boolean; muted?: boolean }) {
  return (
    <div className={`bk-row ${strong ? "strong" : ""} ${muted ? "muted" : ""}`}>
      <span>{label}</span>
      <b>{value}</b>
    </div>
  );
}

function Stepper({ b }: { b: Booking }) {
  const steps = ["Requested", "Confirmed", "Shoot", "Review", "Paid"];
  const at = E.stageIndex(b.status);
  const closed = E.isClosed(b.status) && b.status !== "completed";
  return (
    <ol className={`bk-stepper ${closed ? "closed" : ""}`}>
      {steps.map((s, i) => (
        <li key={s} className={i < at || b.status === "completed" ? "done" : i === at ? "now" : ""}>
          <i>{i < at || b.status === "completed" ? <Icon name="check" size={10} /> : i + 1}</i>
          <small>{s}</small>
        </li>
      ))}
    </ol>
  );
}

/* ───────────────────────── demo checkout ───────────────────────── */

type PayMethod = "upi" | "card" | "netbanking";

export function DemoCheckout({
  amount,
  title,
  lines,
  onPaid,
  onClose,
}: {
  amount: number;
  title: string;
  lines?: [string, string][];
  onPaid: () => void;
  onClose: () => void;
}) {
  const [method, setMethod] = useState<PayMethod>("upi");
  const [bank, setBank] = useState("HDFC Bank");
  const [phase, setPhase] = useState<"choose" | "processing" | "success" | "failed">("choose");
  const [step, setStep] = useState(0);
  const failNext = useRef(false);

  useEffect(() => {
    if (phase !== "processing") return;
    setStep(0);
    const a = window.setTimeout(() => setStep(1), 650);
    const b = window.setTimeout(() => setStep(2), 1300);
    const c = window.setTimeout(() => {
      if (failNext.current) {
        failNext.current = false;
        setPhase("failed");
      } else setPhase("success");
    }, 1900);
    return () => [a, b, c].forEach(window.clearTimeout);
  }, [phase]);

  useEffect(() => {
    if (phase !== "success") return;
    const t = window.setTimeout(onPaid, 1000);
    return () => window.clearTimeout(t);
  }, [phase, onPaid]);

  const methods: [PayMethod, string, string, IconName][] = [
    ["upi", "UPI", "Pay with any UPI app", "sparkles"],
    ["card", "Card", "Credit or debit card", "wallet"],
    ["netbanking", "Netbanking", "All major banks", "briefcase"],
  ];

  return (
    <div className="sheet-layer bk-sheet-layer bk-checkout-layer" onClick={phase === "choose" ? onClose : undefined}>
      <div className="bottom-sheet bk-sheet bk-checkout" role="dialog" aria-label="Secure checkout" onClick={(e) => e.stopPropagation()}>
        <div className="sheet-handle" />
        {phase === "choose" && (
          <>
            <div className="bk-checkout-head">
              <span className="bk-checkout-logo">
                <Icon name="shield" size={16} />
              </span>
              <div>
                <small>ORBITLY SECURE CHECKOUT</small>
                <strong>{title}</strong>
              </div>
              <span className="bk-demo-badge">DEMO</span>
              <button onClick={onClose} aria-label="Close checkout">
                <Icon name="close" size={16} />
              </button>
            </div>
            <div className="bk-checkout-amount">
              <small>AMOUNT TO PAY</small>
              <strong>{E.formatINR(amount)}</strong>
              {lines && (
                <div>
                  {lines.map(([l, v]) => (
                    <span key={l}>
                      {l} <b>{v}</b>
                    </span>
                  ))}
                </div>
              )}
            </div>
            <div className="bk-methods" role="radiogroup" aria-label="Payment method">
              {methods.map(([id, label, sub, icon]) => (
                <button
                  key={id}
                  role="radio"
                  aria-checked={method === id}
                  className={method === id ? "active" : ""}
                  onClick={() => setMethod(id)}
                >
                  <span>
                    <Icon name={icon} size={16} />
                  </span>
                  <p>
                    <strong>{label}</strong>
                    <small>{sub}</small>
                  </p>
                  <i />
                </button>
              ))}
            </div>
            <div className="bk-method-detail">
              {method === "upi" && (
                <div className="bk-upi">
                  <div className="bk-qr" aria-hidden>
                    {Array.from({ length: 49 }, (_, i) => (
                      <i key={i} className={(i * 37 + 11) % 3 === 0 || [0, 1, 7, 8, 5, 6, 12, 13, 35, 36, 42, 43].includes(i) ? "on" : ""} />
                    ))}
                  </div>
                  <p>
                    <strong>Scan or approve on your UPI app</strong>
                    <small>Demo ID · orbitly.demo@upi</small>
                  </p>
                </div>
              )}
              {method === "card" && (
                <div className="bk-card-preview">
                  <span>TEST CARD</span>
                  <strong>4111 •••• •••• 1111</strong>
                  <small>Demo only — no real card is charged</small>
                </div>
              )}
              {method === "netbanking" && (
                <div className="option-pills">
                  {["HDFC Bank", "ICICI Bank", "SBI", "Axis Bank", "Kotak"].map((x) => (
                    <button key={x} className={bank === x ? "active" : ""} onClick={() => setBank(x)}>
                      {x}
                    </button>
                  ))}
                </div>
              )}
            </div>
            <button className="apply-button bk-pay-button" onClick={() => setPhase("processing")}>
              <Icon name="lock" size={15} /> Pay {E.formatINR(amount)}
            </button>
            <p className="bk-checkout-foot">
              <Icon name="shield" size={12} /> Held by Orbitly · Razorpay will be connected here
              <button
                className="bk-link"
                onClick={() => {
                  failNext.current = true;
                  setPhase("processing");
                }}
              >
                Simulate failure
              </button>
            </p>
          </>
        )}
        {phase === "processing" && (
          <div className="bk-pay-state">
            <div className="bk-spinner" />
            <h3>Processing payment</h3>
            <ul className="bk-pay-steps">
              {["Contacting your bank", "Verifying payment", "Securing funds with Orbitly"].map((s, i) => (
                <li key={s} className={i < step ? "done" : i === step ? "now" : ""}>
                  <i>{i < step ? <Icon name="check" size={9} /> : null}</i>
                  {s}
                </li>
              ))}
            </ul>
          </div>
        )}
        {phase === "success" && (
          <div className="bk-pay-state success">
            <div className="bk-success-ring">
              <Icon name="check" size={30} />
            </div>
            <h3>{E.formatINR(amount)} paid</h3>
            <p>Securely held by Orbitly</p>
          </div>
        )}
        {phase === "failed" && (
          <div className="bk-pay-state failed">
            <div className="bk-fail-ring">
              <Icon name="close" size={28} />
            </div>
            <h3>Payment didn't go through</h3>
            <p>No money was taken. Try again or use another method.</p>
            <button className="apply-button" onClick={() => setPhase("choose")}>
              Try again
            </button>
          </div>
        )}
      </div>
    </div>
  );
}

/* ───────────────────────── booking composer ───────────────────────── */

const TIMES = ["09:00", "11:00", "13:00", "15:00", "17:00"];

export function BookingComposer({
  creator,
  initialPackage = 0,
  replacing,
  onClose,
  onTrack,
}: {
  creator: Creator;
  initialPackage?: number;
  replacing?: Booking;
  onClose: () => void;
  onTrack: (id: string) => void;
}) {
  const { state, create, replace, completedTogether, now, toast } = useBookings();
  const pkgs = packagesFor(creator);
  const [step, setStep] = useState(0);
  const [pkgIndex, setPkgIndex] = useState(initialPackage);
  const [offerMode, setOfferMode] = useState(false);
  const [offer, setOffer] = useState("");
  const [mode, setMode] = useState<E.ShootMode>(replacing?.mode ?? "onsite");
  const days = useMemo(() => Array.from({ length: 14 }, (_, i) => isoDay(i, now())), [now]);
  const [date, setDate] = useState(() => replacing?.shootDate ?? days.find((d, i) => i >= 2 && !isBusy(creator.id, d)) ?? days[2]);
  const [time, setTime] = useState(replacing?.shootTime ?? "11:00");
  const places = usePlaces();
  const [geo, setGeo] = useState<{ lat: number; lng: number }>(() => replacing?.geo ?? places.brandPlace);
  const [area, setArea] = useState(replacing?.area ?? places.brandPlace.area ?? creator.city);
  const [areaQuery, setAreaQuery] = useState("");
  const areaSearch = usePlaceSearch(areaQuery, places.brandPlace);
  const gps = usePreciseLocate();
  const creatorBase = places.creatorPlace(creator.id);
  const shootKm = G.distanceKm(geo, creatorBase);
  const [address, setAddress] = useState(replacing?.address ?? "The Loom Studio, 2nd floor, 14 Hill Road, Bandra West");
  const [brief, setBrief] = useState(replacing?.brief ?? "Summer collection try-on. Natural light, 2–3 outfits, upbeat edit.");
  const [paying, setPaying] = useState(false);
  const [done, setDone] = useState<Booking | null>(null);

  const pkg = pkgs[pkgIndex];
  const offerAmount = offerMode ? Number(offer.replace(/[^\d]/g, "")) || 0 : null;
  const together = completedTogether(creator.id);
  const q = E.quote({
    listPrice: pkg.price,
    offerAmount: offerMode ? offerAmount : null,
    completedTogether: together,
    welcomeOffer: replacing ? replacing.welcomeOfferApplied : state.brand.welcomeOffer,
    credit: replacing ? 0 : state.brand.credit,
    planFeeCap: E.PLAN_FEE_CAP[state.brand.subscription],
  });
  const held = replacing ? E.heldInEscrow(replacing) : 0;
  const payNow = replacing ? Math.max(0, q.token - held) : q.token;
  const minOffer = Math.round(pkg.price * 0.5);
  const offerError =
    offerMode && (offerAmount ?? 0) < minOffer ? `Minimum offer is ${E.formatINR(minOffer)} (50% of listed price)` : "";
  const travel = mode === "onsite" && shootKm > creatorBase.radiusKm;
  const pickSpot = (p: G.Place) => {
    setGeo({ lat: p.lat, lng: p.lng });
    setArea(p.area || p.city);
    if (p.label && p.label !== p.area) setAddress((a) => (a.trim() ? a : p.label));
    setAreaQuery("");
  };

  const input: E.NewBookingInput = {
    creatorId: creator.id,
    brandName: state.brand.name,
    packageName: pkg.name,
    packageDetail: pkg.detail,
    revisionsIncluded: pkg.revisions,
    listPrice: pkg.price,
    offerAmount: offerMode ? offerAmount : null,
    mode,
    shootDate: date,
    shootTime: time,
    area: area.trim() || creator.city,
    address: mode === "onsite" ? address : "Product shipped to creator",
    geo: mode === "onsite" ? geo : undefined,
    brief,
    completedTogether: together,
    welcomeOffer: replacing ? replacing.welcomeOfferApplied : state.brand.welcomeOffer,
    credit: replacing ? 0 : state.brand.credit,
    planFeeCap: E.PLAN_FEE_CAP[state.brand.subscription],
  };

  const finish = () => {
    setPaying(false);
    if (replacing) {
      const r = replace(replacing.id, input);
      if (r) setDone(r.booking);
      return;
    }
    const b = create(input);
    if (b) setDone(b);
  };

  const next = () => {
    if (step === 0 && offerError) return toast(offerError, "error");
    if (step === 1) {
      if (mode === "onsite" && !address.trim()) return toast("Add the shoot address", "error");
      if (isBusy(creator.id, date)) return toast(`${creator.name.split(" ")[0]} is busy that day`, "error");
    }
    if (step < 2) return setStep(step + 1);
    if (payNow === 0) return finish();
    setPaying(true);
  };

  if (done) {
    return (
      <div className="sheet-layer bk-sheet-layer">
        <div className="bottom-sheet bk-sheet bk-request-sent">
          <div className="bk-success-ring big">
            <Icon name="check" size={32} />
          </div>
          <span className="bk-eyebrow">REQUEST SENT · {done.id}</span>
          <h2>{creator.name.split(" ")[0]} has 24 hours to respond</h2>
          <p>
            We've notified {creator.name.split(" ")[0]}. Your {E.formatINR(done.tokenPaid)} token is held by Orbitly — if the creator declines or
            doesn't reply, switch creators in one tap or get a full refund.
          </p>
          <div className="bk-sent-steps">
            {[
              ["send", "Request sent", "Now"],
              ["message", "Chat & confirm price", "After they accept"],
              ["key", "Start code on shoot day", fmtDate(done.shootDate)],
              ["wallet", "Pay the rest after approval", E.formatINR(E.balanceDue(done))],
            ].map(([icon, t, s], i) => (
              <div key={t} className={i === 0 ? "done" : ""}>
                <span>
                  <Icon name={icon as IconName} size={13} />
                </span>
                <p>
                  <strong>{t}</strong>
                  <small>{s}</small>
                </p>
              </div>
            ))}
          </div>
          <button className="apply-button" onClick={() => onTrack(done.id)}>
            Track booking <Icon name="arrow" size={15} />
          </button>
          <button className="bk-ghost" onClick={onClose}>
            Done
          </button>
        </div>
      </div>
    );
  }

  return (
    <>
      <Sheet
        eyebrow={`${replacing ? "REPLACEMENT" : "BOOK CREATOR"} · ${step + 1} OF 3`}
        title={["Choose a package", "When & where", "Review & reserve"][step]}
        onClose={onClose}
        className="bk-composer"
      >
        <div className="book-person">
          <img src={creator.image} alt="" />
          <p>
            <strong>{creator.name}</strong>
            <small>
              {creator.handle} · {creator.city}
            </small>
          </p>
          <span>
            <Icon name="star" fill size={12} />
            4.9
          </span>
        </div>
        <div className="bk-progress" aria-hidden>
          {[0, 1, 2].map((i) => (
            <i key={i} className={i <= step ? "on" : ""} />
          ))}
        </div>

        {step === 0 && (
          <div className="bk-step" key="s0">
            <label className="bk-label">PACKAGE</label>
            {pkgs.map((p, i) => (
              <button
                key={p.name}
                className={`deliverable ${pkgIndex === i ? "active" : ""}`}
                onClick={() => setPkgIndex(i)}
                aria-pressed={pkgIndex === i}
              >
                <i />
                <p>
                  <strong>{p.name}</strong>
                  <small>{p.detail}</small>
                </p>
                <b>{E.formatINR(p.price)}</b>
              </button>
            ))}
            <button className={`bk-offer-toggle ${offerMode ? "on" : ""}`} onClick={() => setOfferMode(!offerMode)}>
              <span>
                <Icon name="message" size={15} />
              </span>
              <p>
                <strong>Make an offer instead</strong>
                <small>Propose your price — {creator.name.split(" ")[0]} can accept or counter in chat</small>
              </p>
              <i className={`toggle ${offerMode ? "active" : ""}`}>
                <b />
              </i>
            </button>
            {offerMode && (
              <div className="bk-offer-box">
                <div className={`bk-amount-input ${offerError ? "error" : ""}`}>
                  <span>₹</span>
                  <input
                    inputMode="numeric"
                    autoFocus
                    aria-label="Your offer"
                    placeholder={String(Math.round(pkg.price * 0.9))}
                    value={offer}
                    onChange={(e) => setOffer(e.target.value.replace(/[^\d]/g, "").slice(0, 7))}
                  />
                </div>
                <div className="option-pills">
                  {[0.85, 0.9, 0.95].map((f) => (
                    <button key={f} onClick={() => setOffer(String(round500(pkg.price * f)))}>
                      {E.formatINR(round500(pkg.price * f))}
                    </button>
                  ))}
                </div>
                {offerError && <small className="bk-error">{offerError}</small>}
              </div>
            )}
          </div>
        )}

        {step === 1 && (
          <div className="bk-step" key="s1">
            <div className="bk-segment" role="tablist">
              <button role="tab" aria-selected={mode === "onsite"} className={mode === "onsite" ? "active" : ""} onClick={() => setMode("onsite")}>
                <Icon name="pin" size={14} /> On-site shoot
              </button>
              <button role="tab" aria-selected={mode === "remote"} className={mode === "remote" ? "active" : ""} onClick={() => setMode("remote")}>
                <Icon name="truck" size={14} /> Remote · ship product
              </button>
            </div>
            <label className="bk-label">{mode === "onsite" ? "SHOOT DATE" : "CONTENT DUE"}</label>
            <div className="bk-dates">
              {days.map((d, i) => {
                const busy = isBusy(creator.id, d);
                const dt = new Date(`${d}T00:00:00`);
                return (
                  <button key={d} disabled={busy} className={date === d ? "active" : ""} onClick={() => setDate(d)}>
                    <small>{i === 0 ? "Today" : dt.toLocaleDateString("en-IN", { weekday: "short" })}</small>
                    <strong>{dt.getDate()}</strong>
                    <span>{busy ? "Busy" : dt.toLocaleDateString("en-IN", { month: "short" })}</span>
                  </button>
                );
              })}
            </div>
            {mode === "onsite" && (
              <>
                <label className="bk-label">START TIME</label>
                <div className="option-pills">
                  {TIMES.map((t) => (
                    <button key={t} className={time === t ? "active" : ""} onClick={() => setTime(t)}>
                      {fmtTime(t)}
                    </button>
                  ))}
                </div>
                <label className="bk-label" htmlFor="bk-area">
                  SHOOT LOCATION
                </label>
                <div className="location-input">
                  <Icon name="pin" />
                  <input
                    id="bk-area"
                    value={areaQuery || area}
                    onChange={(e) => {
                      setAreaQuery(e.target.value);
                      setArea(e.target.value);
                    }}
                    placeholder="Search area, street or landmark"
                    autoComplete="off"
                  />
                  {areaSearch.loading && <i className="bk-spin dark" />}
                </div>
                {areaQuery.trim() && areaSearch.results.length > 0 && (
                  <div className="bk-loc-results">
                    {areaSearch.results.map((r) => (
                      <button key={`${r.lat},${r.lng},${r.label}`} onClick={() => pickSpot(r)}>
                        <Icon name="pin" size={14} />
                        <p>
                          <strong>{r.label}</strong>
                          <small>
                            {r.area !== r.label ? `${r.area}, ` : ""}
                            {r.city} · {G.formatDistance(G.distanceKm(r, creatorBase))} from {creator.name.split(" ")[0]}
                          </small>
                        </p>
                      </button>
                    ))}
                  </div>
                )}
                <button
                  className="bk-loc-inline"
                  disabled={gps.busy}
                  onClick={async () => {
                    const p = await gps.locate();
                    if (p) {
                      pickSpot(p);
                      setAddress(p.label);
                      toast(`Shoot spot set${p.accuracy ? ` · ${G.formatAccuracy(p.accuracy)}` : ""}`, "success");
                    }
                  }}
                >
                  {gps.busy ? <i className="bk-spin dark" /> : <Icon name="send" size={13} />}
                  {gps.busy
                    ? `Locating${gps.fix ? ` · ${G.formatAccuracy(gps.fix.accuracy)}` : "…"}`
                    : "Use my current location as the shoot spot"}
                </button>
                {gps.error && <small className="bk-error">{gps.error}</small>}
                <small className={`bk-hint ${travel ? "warn" : ""}`}>
                  <Icon name={travel ? "alert" : "pin"} size={12} />
                  {G.formatDistance(shootKm)} from {creator.name.split(" ")[0]}'s base ({creatorBase.area})
                  {travel ? ` — beyond their ${creatorBase.radiusKm} km radius, they may ask for travel costs in chat.` : ` · within their ${creatorBase.radiusKm} km radius`}
                </small>
                <label className="bk-label" htmlFor="bk-address">
                  FULL ADDRESS
                </label>
                <textarea id="bk-address" className="bk-textarea" rows={2} value={address} onChange={(e) => setAddress(e.target.value)} />
                <small className="bk-hint">
                  <Icon name="lock" size={12} /> Shared with the creator only after the booking is confirmed.
                </small>
              </>
            )}
            <label className="bk-label" htmlFor="bk-brief">
              BRIEF
            </label>
            <textarea id="bk-brief" className="bk-textarea" rows={3} value={brief} onChange={(e) => setBrief(e.target.value)} />
          </div>
        )}

        {step === 2 && (
          <div className="bk-step" key="s2">
            <div className="bk-review-card">
              <Row label="Package" value={pkg.name} />
              <Row label={mode === "onsite" ? "Shoot" : "Due"} value={`${fmtDate(date)}${mode === "onsite" ? ` · ${fmtTime(time)}` : ""}`} />
              <Row label="Where" value={mode === "onsite" ? area : "Remote · product shipped"} />
            </div>
            <div className="bk-price-card">
              <Row label={offerMode ? "Your offer" : "Creator fee"} value={E.formatINR(q.creatorFee)} />
              <Row
                label={`Platform fee · ${Math.round(q.brandFeeRate * 100)}%`}
                value={
                  input.welcomeOffer ? (
                    <>
                      <s>{E.formatINR(Math.round(q.creatorFee * q.brandFeeRate))}</s> Free
                    </>
                  ) : (
                    E.formatINR(q.fee)
                  )
                }
              />
              {q.credit > 0 && <Row label="Orbitly credit" value={`−${E.formatINR(q.credit)}`} />}
              <Row label="Total" value={E.formatINR(q.total)} strong />
              <div className="bk-split">
                <div className="now">
                  <small>PAY NOW · 20%</small>
                  <strong>{E.formatINR(payNow)}</strong>
                  {replacing && held > 0 && <span>{E.formatINR(Math.min(held, q.token))} moved from your last booking</span>}
                </div>
                <div>
                  <small>AFTER YOU APPROVE</small>
                  <strong>{E.formatINR(q.balance)}</strong>
                </div>
              </div>
              {input.welcomeOffer && (
                <span className="bk-perk">
                  <Icon name="sparkles" size={12} /> Welcome offer · no platform fee on your first booking
                </span>
              )}
              {together > 0 && (
                <span className="bk-perk">
                  <Icon name="refresh" size={12} /> {q.label} · lower fees for both of you
                </span>
              )}
            </div>
            <ul className="bk-promise">
              <li>
                <Icon name="shield" size={14} /> Declines or no reply in 24h → switch creator or full refund
              </li>
              <li>
                <Icon name="key" size={14} /> Shoot starts only when you share your start code
              </li>
              <li>
                <Icon name="check" size={14} /> Pay the remaining 80% only after you approve the content
              </li>
            </ul>
          </div>
        )}

        <div className="bk-actions">
          {step > 0 && (
            <button className="bk-ghost" onClick={() => setStep(step - 1)}>
              Back
            </button>
          )}
          <button className="apply-button" onClick={next}>
            {step < 2 ? (
              <>
                Continue <Icon name="arrow" size={15} />
              </>
            ) : payNow === 0 ? (
              <>Send request</>
            ) : (
              <>
                <Icon name="lock" size={14} /> Reserve · pay {E.formatINR(payNow)}
              </>
            )}
          </button>
        </div>
      </Sheet>
      {paying && (
        <DemoCheckout
          amount={payNow}
          title={`Booking token · ${creator.name}`}
          lines={[
            ["Token (20%)", E.formatINR(q.token)],
            ...(replacing && held ? ([["Moved from last booking", `−${E.formatINR(Math.min(held, q.token))}`]] as [string, string][]) : []),
          ]}
          onPaid={finish}
          onClose={() => setPaying(false)}
        />
      )}
    </>
  );
}

/* ───────────────────────── small action sheets ───────────────────────── */

function TextSheet({
  title,
  eyebrow,
  label,
  placeholder,
  cta,
  quick = [],
  danger,
  note,
  onSubmit,
  onClose,
}: {
  title: string;
  eyebrow?: string;
  label: string;
  placeholder: string;
  cta: string;
  quick?: string[];
  danger?: boolean;
  note?: React.ReactNode;
  onSubmit: (text: string) => boolean | void;
  onClose: () => void;
}) {
  const [text, setText] = useState("");
  return (
    <Sheet title={title} eyebrow={eyebrow} onClose={onClose}>
      {note && <div className="bk-note">{note}</div>}
      <label className="bk-label">{label}</label>
      {quick.length > 0 && (
        <div className="option-pills bk-quick">
          {quick.map((q) => (
            <button key={q} className={text === q ? "active" : ""} onClick={() => setText(q)}>
              {q}
            </button>
          ))}
        </div>
      )}
      <textarea className="bk-textarea" rows={3} placeholder={placeholder} value={text} onChange={(e) => setText(e.target.value)} />
      <button
        className={`apply-button ${danger ? "bk-danger" : ""}`}
        onClick={() => {
          if (onSubmit(text) !== false) onClose();
        }}
      >
        {cta}
      </button>
    </Sheet>
  );
}

function OfferSheet({ b, role, onClose }: { b: Booking; role: Party; onClose: () => void }) {
  const { act } = useBookings();
  const current = E.openOffer(b)?.amount ?? b.creatorFee;
  // Start from a sensible counter: creators nudge up, brands nudge down.
  const [amount, setAmount] = useState(String(round500(current * (role === "creator" ? 1.1 : 0.95))));
  const [note, setNote] = useState("");
  const value = Number(amount) || 0;
  const payout = E.creatorPayout({ creatorFee: value, commissionRate: b.commissionRate });
  return (
    <Sheet eyebrow="NEGOTIATE" title={role === "creator" ? "Counter offer" : "Send a new offer"} onClose={onClose}>
      <div className="bk-note">
        Listed at <b>{E.formatINR(b.listPrice)}</b> · current offer <b>{E.formatINR(current)}</b>
      </div>
      <label className="bk-label">YOUR PRICE</label>
      <div className="bk-amount-input">
        <span>₹</span>
        <input inputMode="numeric" aria-label="Offer amount" value={amount} onChange={(e) => setAmount(e.target.value.replace(/[^\d]/g, "").slice(0, 7))} />
      </div>
      <div className="option-pills">
        {[0.9, 1, 1.1, 1.2].map((f) => {
          const v = round500(b.listPrice * f);
          return (
            <button key={f} className={value === v ? "active" : ""} onClick={() => setAmount(String(v))}>
              {E.formatINR(v)}
            </button>
          );
        })}
      </div>
      {role === "creator" && value > 0 && (
        <small className="bk-hint">
          <Icon name="wallet" size={12} /> You'll receive {E.formatINR(payout)} after Orbitly's {Math.round(b.commissionRate * 100)}% commission
        </small>
      )}
      <label className="bk-label">MESSAGE (OPTIONAL)</label>
      <textarea className="bk-textarea" rows={2} placeholder="e.g. Includes travel and one extra story" value={note} onChange={(e) => setNote(e.target.value)} />
      <button
        className="apply-button"
        onClick={() => {
          const ok = act(
            b.id,
            (x, now) => E.makeOffer(x, role, value, note, now),
            () =>
              role === "creator"
                ? [toBrand(`${firstName(b.creatorId)} sent a counter-offer`, `${E.formatINR(value)} for ${b.packageName}. Accept or reply in chat.`, b.id, "money")]
                : [toCreator(b.creatorId, `${b.brandName} sent a new offer`, `${E.formatINR(value)} for ${b.packageName}.`, b.id, "money")],
          );
          if (ok) onClose();
        }}
      >
        Send offer · {E.formatINR(value)}
      </button>
    </Sheet>
  );
}

function DeliverSheet({ b, onClose }: { b: Booking; onClose: () => void }) {
  const { act } = useBookings();
  const samples = creators.map((c) => c.image);
  const [picked, setPicked] = useState<string[]>([]);
  const [link, setLink] = useState("");
  const [note, setNote] = useState("");
  const [uploading, setUploading] = useState(false);
  const toggle = (src: string) => setPicked((p) => (p.includes(src) ? p.filter((x) => x !== src) : [...p, src]));
  return (
    <Sheet eyebrow={b.status === "revision_requested" ? "REVISION" : "DELIVER"} title="Submit content" onClose={onClose}>
      {b.status === "revision_requested" && (
        <div className="bk-note warn">
          <b>Brand asked:</b> {b.revisionNote}
        </div>
      )}
      <label className="bk-label">FILES · TAP TO SELECT</label>
      <div className="bk-upload-grid">
        {samples.map((src) => (
          <button key={src} className={picked.includes(src) ? "on" : ""} onClick={() => toggle(src)} aria-pressed={picked.includes(src)}>
            <img src={src} alt="Content file" />
            <i>{picked.includes(src) ? <Icon name="check" size={11} /> : null}</i>
          </button>
        ))}
      </div>
      <label className="bk-label" htmlFor="bk-link">
        POST OR DRIVE LINK
      </label>
      <div className="location-input">
        <Icon name="link" />
        <input id="bk-link" placeholder="https://instagram.com/reel/…" value={link} onChange={(e) => setLink(e.target.value)} />
      </div>
      <label className="bk-label">NOTE FOR THE BRAND</label>
      <textarea className="bk-textarea" rows={2} placeholder="Caption, hashtags, posting time…" value={note} onChange={(e) => setNote(e.target.value)} />
      <button
        className="apply-button"
        disabled={uploading}
        onClick={() => {
          setUploading(true);
          window.setTimeout(() => {
            const ok = act(
              b.id,
              (x, now) => E.deliver(x, { images: picked, link, note }, now),
              (x) => [
                toBrand(
                  `${firstName(x.creatorId)} delivered your content`,
                  `Review and approve — balance ${E.formatINR(E.balanceDue(x))} is due on approval.`,
                  x.id,
                  "success",
                ),
              ],
            );
            setUploading(false);
            if (ok) onClose();
          }, 900);
        }}
      >
        {uploading ? (
          <>
            <span className="bk-mini-spin" /> Uploading…
          </>
        ) : (
          <>
            <Icon name="upload" size={15} /> Submit for approval
          </>
        )}
      </button>
    </Sheet>
  );
}

export function CallSheet({ name, onClose }: { name: string; onClose: () => void }) {
  const [phase, setPhase] = useState<"ringing" | "live">("ringing");
  const [secs, setSecs] = useState(0);
  const [muted, setMuted] = useState(false);
  useEffect(() => {
    const t = window.setTimeout(() => setPhase("live"), 1800);
    return () => window.clearTimeout(t);
  }, []);
  useEffect(() => {
    if (phase !== "live") return;
    const t = window.setInterval(() => setSecs((s) => s + 1), 1000);
    return () => window.clearInterval(t);
  }, [phase]);
  return (
    <div className="bk-call-layer" role="dialog" aria-label={`Call with ${name}`}>
      <div className="bk-call">
        <span className="bk-demo-badge">DEMO CALL</span>
        <div className={`bk-call-orb ${phase}`}>
          <span>{name.slice(0, 1)}</span>
        </div>
        <h2>{name}</h2>
        <p>{phase === "ringing" ? "Calling via Orbitly secure line…" : `${Math.floor(secs / 60)}:${String(secs % 60).padStart(2, "0")}`}</p>
        <small>
          <Icon name="shield" size={12} /> Numbers stay private on both sides
        </small>
        <div className="bk-call-actions">
          <button className={muted ? "on" : ""} onClick={() => setMuted(!muted)} aria-pressed={muted}>
            <Icon name="message" size={18} />
            <small>{muted ? "Unmute" : "Mute"}</small>
          </button>
          <button className="end" onClick={onClose} aria-label="End call">
            <Icon name="phone" size={20} />
          </button>
        </div>
      </div>
    </div>
  );
}

/* ───────────────────────── chat ───────────────────────── */

export function ChatScreen({ bookingId, onClose, onOpenBooking }: { bookingId: string; onClose: () => void; onOpenBooking?: () => void }) {
  const { state, role, act, toast, markRead, now } = useBookings();
  const b = state.bookings.find((x) => x.id === bookingId);
  const [text, setText] = useState("");
  const [offerOpen, setOfferOpen] = useState(false);
  const [call, setCall] = useState(false);
  const endRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    endRef.current?.scrollIntoView({ block: "end" });
  }, [b?.messages.length]);
  useEffect(() => {
    markRead(role, bookingId);
  }, [bookingId, role, markRead, b?.messages.length]);

  if (!b) return null;
  const closed = E.isClosed(b.status);
  const canNegotiate = b.status === "requested" || b.status === "negotiating";
  const other = counterpart(b, role);

  const send = () => {
    if (!text.trim()) return;
    let masked = false;
    const ok = act(
      b.id,
      (x, t) => {
        const r = E.sendMessage(x, role, text, t);
        masked = r.masked;
        return r.booking;
      },
      () =>
        role === "brand"
          ? [toCreator(b.creatorId, `${b.brandName}`, E.maskContactInfo(text).text.slice(0, 80), b.id)]
          : [toBrand(firstName(b.creatorId), E.maskContactInfo(text).text.slice(0, 80), b.id)],
    );
    if (ok) {
      setText("");
      if (masked) toast("Contact details are hidden — calls go through Orbitly's secure line", "warning");
    }
  };

  return (
    <div className="bk-layer" role="dialog" aria-label={`Chat with ${other}`}>
      <div className="bk-screen bk-chat">
        <header className="bk-chat-head">
          <button className="bk-back" onClick={onClose} aria-label="Back">
            <Icon name="chevron" size={18} />
          </button>
          <Avatar booking={b} role={role} size={38} />
          <button className="bk-chat-title" onClick={onOpenBooking}>
            <strong>{other}</strong>
            <small>
              {b.packageName} · <StatusChip status={b.status} />
            </small>
          </button>
          <button className="round-button" onClick={() => setCall(true)} aria-label="Call" disabled={closed}>
            <Icon name="phone" size={17} />
          </button>
        </header>
        <div className="bk-secure-banner">
          <Icon name="lock" size={12} /> Numbers, emails and UPI IDs are hidden. Keep payments on Orbitly to stay protected.
        </div>
        <div className="bk-messages">
          {b.messages.map((m) => {
            if (m.from === "system") {
              return (
                <div className="bk-sys" key={m.id}>
                  <span>{m.text}</span>
                </div>
              );
            }
            const mine = m.from === role;
            const offer = m.offerId ? b.offers.find((o) => o.id === m.offerId) : null;
            return (
              <div className={`bk-msg ${mine ? "mine" : ""}`} key={m.id}>
                {offer ? (
                  <div className={`bk-offer-card ${offer.status}`}>
                    <small>{mine ? "YOUR OFFER" : "OFFER"}</small>
                    <strong>{E.formatINR(offer.amount)}</strong>
                    <span>{b.packageName}</span>
                    {offer.note && <p>{offer.note}</p>}
                    {offer.status === "open" && !mine && (
                      <div>
                        <button
                          onClick={() =>
                            act(
                              b.id,
                              (x, t) => E.acceptOffer(x, role, t),
                              (x) =>
                                role === "brand"
                                  ? [toCreator(x.creatorId, "Booking confirmed 🎉", `${x.brandName} accepted ${E.formatINR(x.creatorFee)}. Address is now visible.`, x.id, "success")]
                                  : [toBrand(`${firstName(x.creatorId)} accepted your offer`, `Booking confirmed at ${E.formatINR(x.creatorFee)}.`, x.id, "success")],
                            )
                          }
                        >
                          Accept
                        </button>
                        <button className="ghost" onClick={() => setOfferOpen(true)}>
                          Counter
                        </button>
                      </div>
                    )}
                    {offer.status !== "open" && <em>{offer.status === "accepted" ? "Accepted" : offer.status === "rejected" ? "Declined" : "Replaced by a newer offer"}</em>}
                    {offer.status === "open" && mine && <em>Waiting for reply</em>}
                  </div>
                ) : (
                  <p>{m.text}</p>
                )}
                <time>
                  {ago(m.at, now())}
                  {m.masked && " · details hidden"}
                </time>
              </div>
            );
          })}
          <div ref={endRef} />
        </div>
        <footer className="bk-composer-bar">
          {closed ? (
            <p className="bk-closed-note">This booking is {E.STATUS_LABEL[b.status].toLowerCase()} — chat is read-only.</p>
          ) : (
            <>
              {canNegotiate && (
                <button className="bk-offer-btn" onClick={() => setOfferOpen(true)} aria-label="Make an offer">
                  ₹
                </button>
              )}
              <input
                value={text}
                aria-label="Message"
                placeholder="Message…"
                onChange={(e) => setText(e.target.value)}
                onKeyDown={(e) => e.key === "Enter" && send()}
              />
              <button className="bk-send" onClick={send} disabled={!text.trim()} aria-label="Send">
                <Icon name="send" size={16} />
              </button>
            </>
          )}
        </footer>
      </div>
      {offerOpen && <OfferSheet b={b} role={role} onClose={() => setOfferOpen(false)} />}
      {call && <CallSheet name={other} onClose={() => setCall(false)} />}
    </div>
  );
}

/* ───────────────────────── booking tracker ───────────────────────── */

function OtpInput({ onSubmit, left: attemptsLeft }: { onSubmit: (code: string) => void; left: number }) {
  const [digits, setDigits] = useState(["", "", "", ""]);
  const refs = useRef<(HTMLInputElement | null)[]>([]);
  const set = (i: number, v: string) => {
    const d = v.replace(/\D/g, "");
    if (d.length > 1) {
      const all = d.slice(0, 4).split("");
      setDigits([0, 1, 2, 3].map((k) => all[k] ?? ""));
      refs.current[Math.min(3, all.length)]?.focus();
      return;
    }
    const next = [...digits];
    next[i] = d;
    setDigits(next);
    if (d && i < 3) refs.current[i + 1]?.focus();
  };
  const code = digits.join("");
  return (
    <div className="bk-otp-entry">
      <div className="bk-otp-boxes">
        {digits.map((d, i) => (
          <input
            key={i}
            ref={(el) => {
              refs.current[i] = el;
            }}
            value={d}
            inputMode="numeric"
            aria-label={`Digit ${i + 1}`}
            maxLength={4}
            onChange={(e) => set(i, e.target.value)}
            onKeyDown={(e) => e.key === "Backspace" && !d && i > 0 && refs.current[i - 1]?.focus()}
          />
        ))}
      </div>
      <button
        className="apply-button"
        disabled={code.length < 4}
        onClick={() => {
          onSubmit(code);
          setDigits(["", "", "", ""]);
          refs.current[0]?.focus();
        }}
      >
        <Icon name="play" size={14} /> Start shoot
      </button>
      <small className="bk-hint center">
        Ask the brand for the 4-digit start code · {attemptsLeft} attempts left
      </small>
    </div>
  );
}

function LiveTimer({ since }: { since: number }) {
  const { now } = useBookings();
  const [, force] = useState(0);
  useEffect(() => {
    const t = window.setInterval(() => force((x) => x + 1), 1000);
    return () => window.clearInterval(t);
  }, []);
  const s = Math.max(0, Math.floor((now() - since) / 1000));
  const hh = Math.floor(s / 3600);
  const mm = Math.floor((s % 3600) / 60);
  const ss = s % 60;
  return (
    <strong className="bk-timer">
      {hh > 0 && `${hh}:`}
      {String(mm).padStart(2, "0")}:{String(ss).padStart(2, "0")}
    </strong>
  );
}

function Watermarked({ src }: { src: string }) {
  return (
    <div className="bk-watermark">
      <img src={src} alt="Delivered content preview" />
      <span>PREVIEW · ORBITLY</span>
    </div>
  );
}

/** Max distance (metres, before GPS error) at which the creator counts as "at the shoot". */
const CHECKIN_RADIUS_M = 150;

function ArrivalCheck({
  target,
  onDone,
  onCancel,
}: {
  target?: { lat: number; lng: number };
  onDone: () => void;
  onCancel: () => void;
}) {
  const [phase, setPhase] = useState<"checking" | "ok" | "far" | "error">("checking");
  const [fix, setFix] = useState<G.Fix | null>(null);
  const [error, setError] = useState("");
  const [attempt, setAttempt] = useState(0);
  const away = fix && target ? G.distanceKm(fix, target) * 1000 : null;

  useEffect(() => {
    setPhase("checking");
    setError("");
    setFix(null);
    if (!target) {
      const a = window.setTimeout(() => setPhase("ok"), 1500);
      return () => window.clearTimeout(a);
    }
    const job = G.locatePrecisely(setFix, { targetM: 25, maxWaitMs: 12000 });
    job.promise.then(
      (f) => {
        const d = G.distanceKm(f, target) * 1000;
        setFix(f);
        setPhase(d <= CHECKIN_RADIUS_M + Math.min(f.accuracy, 500) ? "ok" : "far");
      },
      (e: Error) => {
        if (e.message === "cancelled") return;
        setError(e.message);
        setPhase("error");
      },
    );
    return job.cancel;
  }, [target?.lat, target?.lng, attempt]);

  useEffect(() => {
    if (phase !== "ok") return;
    const t = window.setTimeout(onDone, 900);
    return () => window.clearTimeout(t);
  }, [phase, onDone]);

  const ok = phase === "ok";
  const title = ok ? "You're at the location" : phase === "far" ? "You're not at the shoot spot yet" : phase === "error" ? "Couldn't confirm your location" : "Checking your location";
  return (
    <Sheet title={title} eyebrow="CHECK-IN" onClose={onCancel} dismissable={!ok}>
      <div className="bk-geo">
        {target && fix && phase !== "checking" ? (
          <TileMap center={target} radiusKm={Math.max(0.2, Math.min(5, ((away ?? 0) / 1000) * 1.3))} accuracy={null} dots={[{ ...fix, label: "You" }]} height={170} />
        ) : (
          <div className={`bk-geo-map ${ok ? "ok" : ""}`}>
            <i />
            <i />
            <span>
              <Icon name={ok ? "check" : "pin"} size={20} />
            </span>
          </div>
        )}
        <p>
          {ok
            ? `Location matched${away != null ? ` · ${G.formatDistance(away / 1000)} from the pin` : ""}. Generating the brand's start code…`
            : phase === "far"
              ? `GPS puts you ${G.formatDistance((away ?? 0) / 1000)} from the shoot address (±${Math.round(fix?.accuracy ?? 0)} m). Check-in opens within ${CHECKIN_RADIUS_M} m.`
              : phase === "error"
                ? error
                : target
                  ? `Matching your GPS with the shoot pin${fix ? ` · ${G.formatAccuracy(fix.accuracy)}` : "…"}`
                  : "Matching your GPS with the shoot address (demo)…"}
        </p>
        {(phase === "far" || phase === "error") && (
          <>
            <button className="apply-button" onClick={() => setAttempt((n) => n + 1)}>
              <Icon name="refresh" size={14} /> Check again
            </button>
            {target && (
              <a className="bk-ghost bk-ghost-link" href={`https://www.google.com/maps/dir/?api=1&destination=${target.lat},${target.lng}`} target="_blank" rel="noreferrer">
                Get directions
              </a>
            )}
            <button className="bk-ghost" onClick={() => setPhase("ok")}>
              Check in anyway (demo only)
            </button>
          </>
        )}
      </div>
    </Sheet>
  );
}

type Overlay =
  | { kind: "offer" }
  | { kind: "decline" }
  | { kind: "cancel" }
  | { kind: "deliver" }
  | { kind: "revision" }
  | { kind: "dispute" }
  | { kind: "pay-balance" }
  | { kind: "call" }
  | { kind: "arrive" }
  | { kind: "noshow" }
  | { kind: "invoice" }
  | null;

export function BookingDetail({
  bookingId,
  onClose,
  onChat,
  onRebook,
  onReplace,
}: {
  bookingId: string;
  onClose: () => void;
  onChat: (id: string) => void;
  onRebook?: (creatorId: number) => void;
  onReplace?: (b: Booking, creatorId: number) => void;
}) {
  const { state, role, act, now, toast } = useBookings();
  const b = state.bookings.find((x) => x.id === bookingId);
  const [overlay, setOverlay] = useState<Overlay>(null);
  const [, tick] = useState(0);
  useEffect(() => {
    const t = window.setInterval(() => tick((x) => x + 1), 30000);
    return () => window.clearInterval(t);
  }, []);
  if (!b) return null;

  const creator = creatorOf(b.creatorId);
  const t = now();
  const unread = state.notices.filter((n) => n.bookingId === b.id && n.to === role && !n.read).length;
  const shootDay = E.isShootDay(b, t);
  const afterStart = t >= E.shootStart(b);
  const offer = E.openOffer(b);
  const payout = E.creatorPayout(b);
  const close = () => setOverlay(null);

  const accept = () =>
    act(
      b.id,
      (x, n) => E.acceptRequest(x, n),
      (x) => [toBrand(`${firstName(x.creatorId)} accepted your booking 🎉`, `Confirmed at ${E.formatINR(x.creatorFee)} for ${fmtDate(x.shootDate)}. Chat is open.`, x.id, "success")],
    );

  /* ── the one card that tells each side what to do next ── */
  const next = (() => {
    const s = b.status;
    if (role === "brand") {
      switch (s) {
        case "requested":
          return (
            <div className="bk-next">
              <span className="bk-next-icon wait">
                <Icon name="clock" size={18} />
              </span>
              <h3>Waiting for {creator.name.split(" ")[0]}</h3>
              <p>
                {creator.name.split(" ")[0]} has <b>{left(b.respondBy - t)}</b> to accept, counter or decline. Your token stays protected.
              </p>
              <div className="bk-btn-row">
                <button className="bk-btn dark" onClick={() => onChat(b.id)}>
                  <Icon name="message" size={14} /> Message
                </button>
                <button className="bk-btn" onClick={() => setOverlay({ kind: "cancel" })}>
                  Cancel · full refund
                </button>
              </div>
            </div>
          );
        case "negotiating":
          return offer?.from === "creator" ? (
            <div className="bk-next highlight">
              <span className="bk-next-icon money">
                <Icon name="wallet" size={18} />
              </span>
              <h3>{creator.name.split(" ")[0]} countered at {E.formatINR(offer.amount)}</h3>
              <p>{offer.note}</p>
              <div className="bk-btn-row">
                <button
                  className="bk-btn lime"
                  onClick={() =>
                    act(
                      b.id,
                      (x, n) => E.acceptOffer(x, "brand", n),
                      (x) => [toCreator(x.creatorId, "Booking confirmed 🎉", `${x.brandName} accepted ${E.formatINR(x.creatorFee)}. The shoot address is now visible.`, x.id, "success")],
                    )
                  }
                >
                  Accept {E.formatINR(offer.amount)}
                </button>
                <button className="bk-btn" onClick={() => setOverlay({ kind: "offer" })}>
                  Counter
                </button>
              </div>
            </div>
          ) : (
            <div className="bk-next">
              <span className="bk-next-icon wait">
                <Icon name="message" size={18} />
              </span>
              <h3>Offer sent · {E.formatINR(offer?.amount ?? b.creatorFee)}</h3>
              <p>Waiting for {creator.name.split(" ")[0]} to reply · {left(b.respondBy - t)} left</p>
              <button className="bk-btn dark full" onClick={() => onChat(b.id)}>
                Open chat
              </button>
            </div>
          );
        case "confirmed":
          if (b.mode === "remote") {
            return b.shippedAt ? (
              <div className="bk-next">
                <span className="bk-next-icon ok">
                  <Icon name="truck" size={18} />
                </span>
                <h3>Product shipped</h3>
                <p>{creator.name.split(" ")[0]} starts once it arrives. Content due {fmtDate(b.shootDate)}.</p>
              </div>
            ) : (
              <div className="bk-next highlight">
                <span className="bk-next-icon">
                  <Icon name="truck" size={18} />
                </span>
                <h3>Ship the product</h3>
                <p>Ship to {creator.name.split(" ")[0]}'s verified delivery address ({creator.city}). Content is due {fmtDate(b.shootDate)}.</p>
                <button
                  className="bk-btn lime full"
                  onClick={() =>
                    act(
                      b.id,
                      (x, n) => E.markShipped(x, n),
                      (x) => [toCreator(x.creatorId, "Product shipped 📦", `${x.brandName} shipped your product. Start once it arrives.`, x.id)],
                    )
                  }
                >
                  Mark as shipped
                </button>
              </div>
            );
          }
          return (
            <div className="bk-next">
              <span className="bk-next-icon ok">
                <Icon name="calendar" size={18} />
              </span>
              <h3>
                Shoot {shootDay ? "today" : `on ${fmtDate(b.shootDate)}`} · {fmtTime(b.shootTime)}
              </h3>
              <p>When {creator.name.split(" ")[0]} checks in, you'll get a 4-digit start code here. The shoot starts only when you share it.</p>
              <div className="bk-btn-row">
                <button className="bk-btn dark" onClick={() => onChat(b.id)}>
                  <Icon name="message" size={14} /> Chat
                </button>
                {shootDay && afterStart ? (
                  <button className="bk-btn" onClick={() => setOverlay({ kind: "noshow" })}>
                    Creator not here?
                  </button>
                ) : (
                  <button className="bk-btn" onClick={() => setOverlay({ kind: "cancel" })}>
                    Cancel booking
                  </button>
                )}
              </div>
            </div>
          );
        case "checked_in":
          return (
            <div className="bk-next otp">
              <span className="bk-eyebrow light">{creator.name.split(" ")[0].toUpperCase()} HAS ARRIVED</span>
              <h3>Share this start code</h3>
              <div className="bk-otp-display" aria-label={`Start code ${b.otp}`}>
                {(b.otp ?? "----").split("").map((d, i) => (
                  <span key={i}>{d}</span>
                ))}
              </div>
              <p>Only share it in person, once the creator is at your location.</p>
              <button
                className="bk-btn ghost-light"
                onClick={() => {
                  if (act(b.id, (x, n) => E.regenerateOtp(x, n))) toast("New start code generated", "success");
                }}
              >
                <Icon name="refresh" size={13} /> New code
              </button>
            </div>
          );
        case "in_progress":
          return (
            <div className="bk-next live">
              <span className="bk-live-dot">LIVE</span>
              <h3>{b.mode === "remote" ? "Creator is working on it" : "Shoot in progress"}</h3>
              {b.startedAt && <LiveTimer since={b.startedAt} />}
              <p>{creator.name.split(" ")[0]} will upload the content here. You'll review it before paying the rest.</p>
              <button className="bk-btn full" onClick={() => setOverlay({ kind: "dispute" })}>
                Report a problem
              </button>
            </div>
          );
        case "delivered":
          return (
            <div className="bk-next highlight">
              <span className="bk-eyebrow">CONTENT READY FOR REVIEW</span>
              <div className="bk-delivery-grid">
                {(b.delivery?.images.length ? b.delivery.images : [creator.image]).map((src) => (
                  <Watermarked key={src} src={src} />
                ))}
              </div>
              {b.delivery?.link && (
                <a className="bk-link-row" href={b.delivery.link} target="_blank" rel="noreferrer">
                  <Icon name="link" size={13} /> {b.delivery.link}
                </a>
              )}
              {b.delivery?.note && <p className="bk-quote">“{b.delivery.note}”</p>}
              <p className="bk-small">
                Auto-approves in {left((b.deliveredAt ?? t) + E.AUTO_APPROVE_MS - t)} · {b.revisionsIncluded - b.revisionsUsed} revision
                {b.revisionsIncluded - b.revisionsUsed === 1 ? "" : "s"} left
              </p>
              <button className="bk-btn lime full" onClick={() => setOverlay({ kind: "pay-balance" })}>
                <Icon name="check" size={14} /> Approve & pay {E.formatINR(E.balanceDue(b))}
              </button>
              <div className="bk-btn-row">
                <button className="bk-btn" disabled={b.revisionsUsed >= b.revisionsIncluded} onClick={() => setOverlay({ kind: "revision" })}>
                  Request changes
                </button>
                <button className="bk-btn" onClick={() => setOverlay({ kind: "dispute" })}>
                  Report problem
                </button>
              </div>
            </div>
          );
        case "revision_requested":
          return (
            <div className="bk-next">
              <span className="bk-next-icon wait">
                <Icon name="refresh" size={18} />
              </span>
              <h3>Changes requested</h3>
              <p className="bk-quote">“{b.revisionNote}”</p>
              <p>{creator.name.split(" ")[0]} will resubmit. Nothing more to pay until you approve.</p>
            </div>
          );
        case "completed":
          return (
            <div className="bk-next done">
              <span className="bk-next-icon ok">
                <Icon name="check" size={18} />
              </span>
              <h3>Completed · {E.formatINR(E.brandTotal(b))} paid</h3>
              <p>Rate {creator.name.split(" ")[0]} — ratings only count for bookings made on Orbitly.</p>
              <Stars value={b.rating.brand ?? 0} onRate={(v) => act(b.id, (x) => E.rate(x, "brand", v)) && toast("Thanks for rating!", "success")} />
              <div className="bk-btn-row">
                <button className="bk-btn dark" onClick={() => onRebook?.(b.creatorId)}>
                  <Icon name="refresh" size={14} /> Rebook · lower fee
                </button>
                <button className="bk-btn" onClick={() => setOverlay({ kind: "invoice" })}>
                  <Icon name="receipt" size={14} /> Invoice
                </button>
              </div>
            </div>
          );
        case "declined":
        case "expired":
          return E.awaitingReplacement(b) ? (
            <ReplacementCard b={b} onPick={(id) => onReplace?.(b, id)} />
          ) : (
            <ClosedCard b={b} role={role} />
          );
        case "disputed":
          return <DisputeCard b={b} />;
        default:
          return <ClosedCard b={b} role={role} />;
      }
    }
    // creator
    switch (s) {
      case "requested":
        return (
          <div className="bk-next highlight">
            <span className="bk-eyebrow">NEW REQUEST · {left(b.respondBy - t)} TO RESPOND</span>
            <h3>
              {b.brandName} offers {E.formatINR(offer?.amount ?? b.creatorFee)}
            </h3>
            <p>
              You'll receive <b>{E.formatINR(E.creatorPayout({ creatorFee: offer?.amount ?? b.creatorFee, commissionRate: b.commissionRate }))}</b> after Orbitly's{" "}
              {Math.round(b.commissionRate * 100)}% fee. The brand has already paid a token — you're protected.
            </p>
            <button className="bk-btn lime full" onClick={accept}>
              <Icon name="check" size={14} /> Accept booking
            </button>
            <div className="bk-btn-row">
              <button className="bk-btn" onClick={() => setOverlay({ kind: "offer" })}>
                Counter offer
              </button>
              <button className="bk-btn" onClick={() => setOverlay({ kind: "decline" })}>
                Decline
              </button>
            </div>
          </div>
        );
      case "negotiating":
        return offer?.from === "brand" ? (
          <div className="bk-next highlight">
            <span className="bk-next-icon money">
              <Icon name="wallet" size={18} />
            </span>
            <h3>New offer · {E.formatINR(offer.amount)}</h3>
            <p>{offer.note}</p>
            <button className="bk-btn lime full" onClick={accept}>
              Accept {E.formatINR(offer.amount)}
            </button>
            <div className="bk-btn-row">
              <button className="bk-btn" onClick={() => setOverlay({ kind: "offer" })}>
                Counter
              </button>
              <button className="bk-btn" onClick={() => setOverlay({ kind: "decline" })}>
                Decline
              </button>
            </div>
          </div>
        ) : (
          <div className="bk-next">
            <span className="bk-next-icon wait">
              <Icon name="clock" size={18} />
            </span>
            <h3>Counter sent · {E.formatINR(offer?.amount ?? b.creatorFee)}</h3>
            <p>Waiting for {b.brandName} to respond.</p>
            <button className="bk-btn dark full" onClick={() => onChat(b.id)}>
              Open chat
            </button>
          </div>
        );
      case "confirmed":
        if (b.mode === "remote") {
          return (
            <div className={`bk-next ${b.shippedAt ? "highlight" : ""}`}>
              <span className="bk-next-icon">
                <Icon name="truck" size={18} />
              </span>
              <h3>{b.shippedAt ? "Product is on its way" : "Waiting for the brand to ship"}</h3>
              <p>Content due {fmtDate(b.shootDate)}. You'll earn {E.formatINR(payout)}.</p>
              <button
                className="bk-btn lime full"
                disabled={!b.shippedAt}
                onClick={() =>
                  act(
                    b.id,
                    (x, n) => E.startRemote(x, n),
                    (x) => [toBrand(`${firstName(x.creatorId)} started work`, "Product received. Content is being created.", x.id)],
                  )
                }
              >
                <Icon name="play" size={14} /> Product received · start work
              </button>
            </div>
          );
        }
        return (
          <div className="bk-next highlight">
            <span className="bk-eyebrow">SHOOT {shootDay ? "TODAY" : fmtDate(b.shootDate).toUpperCase()} · {fmtTime(b.shootTime)}</span>
            <h3>{b.area}</h3>
            <p className="bk-address">
              <Icon name="pin" size={13} /> {b.address}
            </p>
            <div className="bk-btn-row">
              <a className="bk-btn" href={b.geo ? `https://www.google.com/maps/dir/?api=1&destination=${b.geo.lat},${b.geo.lng}` : `https://www.google.com/maps/search/${encodeURIComponent(`${b.address}, ${b.area}`)}`} target="_blank" rel="noreferrer">
                <Icon name="pin" size={13} /> Directions
              </a>
              <button className="bk-btn dark" onClick={() => onChat(b.id)}>
                <Icon name="message" size={13} /> Chat
              </button>
            </div>
            <button className="bk-btn lime full" disabled={!shootDay} onClick={() => setOverlay({ kind: "arrive" })}>
              <Icon name="pin" size={14} /> {shootDay ? "I've arrived" : `Check-in opens ${fmtDate(b.shootDate)}`}
            </button>
            <button className="bk-link" onClick={() => setOverlay({ kind: "cancel" })}>
              Can't make it? Cancel booking
            </button>
          </div>
        );
      case "checked_in":
        return (
          <div className="bk-next highlight">
            <span className="bk-eyebrow">CHECKED IN</span>
            <h3>Enter the brand's start code</h3>
            <OtpInput
              left={E.MAX_OTP_ATTEMPTS - b.otpAttempts}
              onSubmit={(code) => {
                const s = state.bookings.find((x) => x.id === b.id);
                if (!s) return;
                let ok = false;
                let leftTries = 0;
                const done = act(
                  b.id,
                  (x, n) => {
                    const r = E.verifyOtp(x, code, n);
                    ok = r.ok;
                    leftTries = r.left;
                    return r.booking;
                  },
                  (x) => (x.status === "in_progress" ? [toBrand("Shoot started ▶", `${firstName(x.creatorId)} verified your start code.`, x.id, "success")] : []),
                );
                if (done && !ok) toast(`Wrong code — ${leftTries} attempts left`, "error");
                if (done && ok) toast("Shoot started", "success");
              }}
            />
          </div>
        );
      case "in_progress":
        return (
          <div className="bk-next live">
            <span className="bk-live-dot">LIVE</span>
            <h3>{b.mode === "remote" ? "Working on it" : "Shoot in progress"}</h3>
            {b.startedAt && <LiveTimer since={b.startedAt} />}
            <p>When you're done editing, submit the content here. You'll be paid {E.formatINR(payout)} once it's approved.</p>
            <button className="bk-btn lime full" onClick={() => setOverlay({ kind: "deliver" })}>
              <Icon name="upload" size={14} /> Submit content
            </button>
          </div>
        );
      case "delivered":
        return (
          <div className="bk-next">
            <span className="bk-next-icon wait">
              <Icon name="clock" size={18} />
            </span>
            <h3>Waiting for approval</h3>
            <p>
              Auto-approves in <b>{left((b.deliveredAt ?? t) + E.AUTO_APPROVE_MS - t)}</b> if {b.brandName} doesn't respond — you'll still get paid.
            </p>
          </div>
        );
      case "revision_requested":
        return (
          <div className="bk-next highlight">
            <span className="bk-next-icon">
              <Icon name="refresh" size={18} />
            </span>
            <h3>Changes requested</h3>
            <p className="bk-quote">“{b.revisionNote}”</p>
            <button className="bk-btn lime full" onClick={() => setOverlay({ kind: "deliver" })}>
              <Icon name="upload" size={14} /> Submit revision
            </button>
          </div>
        );
      case "completed":
        return (
          <div className="bk-next done">
            <span className="bk-next-icon ok">
              <Icon name="wallet" size={18} />
            </span>
            <h3>{E.formatINR(payout)} paid to your bank</h3>
            <p>Rate {b.brandName}. Bookings on Orbitly build your rank and badge.</p>
            <Stars value={b.rating.creator ?? 0} onRate={(v) => act(b.id, (x) => E.rate(x, "creator", v)) && toast("Thanks for rating!", "success")} />
          </div>
        );
      case "disputed":
        return <DisputeCard b={b} />;
      default:
        return <ClosedCard b={b} role={role} />;
    }
  })();

  return (
    <div className="bk-layer" role="dialog" aria-label={`Booking ${b.id}`}>
      <div className="bk-screen">
        <header className="bk-top">
          <button className="bk-back" onClick={onClose} aria-label="Back">
            <Icon name="chevron" size={18} />
          </button>
          <div>
            <small>BOOKING</small>
            <strong>#{b.id}</strong>
          </div>
          <button className="round-button" onClick={() => setOverlay({ kind: "call" })} aria-label="Call" disabled={E.isClosed(b.status)}>
            <Icon name="phone" size={17} />
          </button>
          <button className="round-button" onClick={() => onChat(b.id)} aria-label="Chat">
            <Icon name="message" size={17} />
            {unread > 0 && <i />}
          </button>
        </header>

        <section className="bk-hero">
          <div className="bk-hero-who">
            <Avatar booking={b} role={role} size={52} />
            <div>
              <strong>{counterpart(b, role)}</strong>
              <span>
                {b.packageName} · {b.mode === "onsite" ? "On-site" : "Remote"}
              </span>
            </div>
            <StatusChip status={b.status} />
          </div>
          <Stepper b={b} />
        </section>

        <div className="bk-body">
          {next}

          <section className="bk-card">
            <h4>
              <Icon name="shield" size={14} /> Payment protection
            </h4>
            {role === "brand" ? (
              <>
                <Row label="Creator fee" value={E.formatINR(b.creatorFee)} />
                <Row label={`Platform fee${b.welcomeOfferApplied ? " · welcome offer" : ""}`} value={b.welcomeOfferApplied ? "Free" : E.formatINR(E.brandFee(b))} />
                {b.creditApplied > 0 && <Row label="Credit used" value={`−${E.formatINR(b.creditApplied)}`} />}
                <Row label="Token paid" value={E.formatINR(E.sum(b, "token"))} />
                <Row label={b.status === "completed" ? "Balance paid" : "Balance · after approval"} value={E.formatINR(b.status === "completed" ? b.balancePaid : E.balanceDue(b))} />
                {E.sum(b, "refund") > 0 && <Row label="Refunded to you" value={E.formatINR(E.sum(b, "refund"))} />}
                {E.sum(b, "credit") > 0 && <Row label="Credit added" value={E.formatINR(E.sum(b, "credit"))} />}
                <Row label="Held by Orbitly now" value={E.formatINR(E.heldInEscrow(b))} strong />
              </>
            ) : (
              <>
                <Row label="Agreed fee" value={E.formatINR(b.creatorFee)} />
                <Row label={`Orbitly fee · ${Math.round(b.commissionRate * 100)}%`} value={`−${E.formatINR(b.creatorFee - payout)}`} />
                <Row label="You receive" value={E.formatINR(payout)} strong />
                <Row label="Brand has paid into escrow" value={E.formatINR(E.heldInEscrow(b) + E.sum(b, "payout"))} muted />
                {E.sum(b, "cancellation_fee") > 0 && <Row label="Late-cancellation fee to you" value={E.formatINR(E.sum(b, "cancellation_fee"))} />}
              </>
            )}
          </section>

          <section className="bk-card">
            <h4>
              <Icon name="briefcase" size={14} /> Details
            </h4>
            <Row label="Package" value={b.packageDetail} />
            <Row label={b.mode === "onsite" ? "Shoot" : "Due"} value={`${fmtDate(b.shootDate)}${b.mode === "onsite" ? ` · ${fmtTime(b.shootTime)}` : ""}`} />
            <Row label="Area" value={b.area} />
            <Row
              label="Address"
              value={
                role === "creator" && !["confirmed", "checked_in", "in_progress", "delivered", "revision_requested", "completed"].includes(b.status) ? (
                  <span className="bk-locked">
                    <Icon name="lock" size={11} /> Shown after you accept
                  </span>
                ) : (
                  b.address
                )
              }
            />
            {b.brief && <p className="bk-brief">{b.brief}</p>}
          </section>

          <section className="bk-card">
            <h4>
              <Icon name="clock" size={14} /> Activity
            </h4>
            <ul className="bk-timeline">
              {[...b.messages.filter((m) => m.from === "system").map((m) => ({ id: m.id, at: m.at, text: m.text, money: false })),
                ...b.payments.map((p) => ({ id: p.id, at: p.at + 1, text: `${p.label} · ${p.kind === "refund" || p.kind === "transfer_out" ? "−" : ""}${E.formatINR(p.amount)}`, money: true }))]
                .sort((x, y) => y.at - x.at)
                .map((e) => (
                  <li key={e.id} className={e.money ? "money" : ""}>
                    <i />
                    <p>{e.text}</p>
                    <time>{ago(e.at, t)}</time>
                  </li>
                ))}
            </ul>
          </section>
        </div>
      </div>

      {overlay?.kind === "offer" && <OfferSheet b={b} role={role} onClose={close} />}
      {overlay?.kind === "deliver" && <DeliverSheet b={b} onClose={close} />}
      {overlay?.kind === "call" && <CallSheet name={counterpart(b, role)} onClose={close} />}
      {overlay?.kind === "arrive" && (
        <ArrivalCheck
          target={b.geo}
          onCancel={close}
          onDone={() => {
            close();
            act(
              b.id,
              (x, n) => E.checkIn(x, n),
              (x) => [toBrand(`${firstName(x.creatorId)} has arrived 📍`, "Open the booking and share your 4-digit start code.", x.id, "warning")],
            );
          }}
        />
      )}
      {overlay?.kind === "decline" && (
        <TextSheet
          title="Decline request"
          eyebrow={b.brandName}
          label="REASON"
          placeholder="Let the brand know why"
          quick={["Not available that day", "Budget too low", "Not a fit for my audience"]}
          cta="Decline request"
          danger
          note={<>The brand can switch to another creator instantly. Declining doesn't affect your rating.</>}
          onSubmit={(r) =>
            act(
              b.id,
              (x, n) => E.declineRequest(x, r, n),
              (x) => [toBrand(`${firstName(x.creatorId)} can't take this booking`, "Pick a replacement in one tap or get a full refund.", x.id, "warning")],
            )
          }
          onClose={close}
        />
      )}
      {overlay?.kind === "cancel" && (
        <TextSheet
          title="Cancel booking"
          eyebrow={`#${b.id}`}
          label="REASON"
          placeholder="Optional"
          quick={role === "brand" ? ["Plans changed", "Found another creator", "Budget changed"] : ["Health issue", "Schedule clash", "Emergency"]}
          cta="Cancel booking"
          danger
          note={cancelPolicy(b, role, t)}
          onSubmit={(r) =>
            act(
              b.id,
              (x, n) => E.cancelBooking(x, role, r, n),
              (x) =>
                role === "brand"
                  ? [toCreator(x.creatorId, "Booking cancelled", `${x.brandName} cancelled ${x.packageName}.${E.sum(x, "cancellation_fee") ? ` You receive ${E.formatINR(E.sum(x, "cancellation_fee"))}.` : ""}`, x.id, "warning")]
                  : [toBrand(`${firstName(x.creatorId)} cancelled`, `Full refund + ${E.formatINR(E.NO_SHOW_CREDIT)} credit added to your account.`, x.id, "warning")],
            )
          }
          onClose={close}
        />
      )}
      {overlay?.kind === "noshow" && (
        <TextSheet
          title="Creator didn't arrive?"
          eyebrow="NO-SHOW"
          label="WHAT HAPPENED"
          placeholder="e.g. Not reachable, 45 mins late"
          quick={["Not reachable", "More than 30 mins late"]}
          cta={`Report no-show · refund ${E.formatINR(b.tokenPaid)}`}
          danger
          note={<>You'll get a full refund plus {E.formatINR(E.NO_SHOW_CREDIT)} credit. We'll review the creator's account.</>}
          onSubmit={() =>
            act(
              b.id,
              (x, n) => E.reportNoShow(x, n),
              (x) => [toCreator(x.creatorId, "Marked as no-show", `${x.brandName} reported you didn't arrive. Contact support if this is wrong.`, x.id, "warning")],
            )
          }
          onClose={close}
        />
      )}
      {overlay?.kind === "revision" && (
        <TextSheet
          title="Request changes"
          eyebrow={`${b.revisionsIncluded - b.revisionsUsed} REVISION LEFT`}
          label="WHAT SHOULD CHANGE"
          placeholder="Be specific — e.g. brighter colour grade, show the label at 0:12"
          quick={["Brighter colour grade", "Shorter intro", "Show product closer"]}
          cta="Send revision request"
          onSubmit={(r) =>
            act(
              b.id,
              (x, n) => E.requestRevision(x, r, n),
              (x) => [toCreator(x.creatorId, "Changes requested", x.revisionNote, x.id, "warning")],
            )
          }
          onClose={close}
        />
      )}
      {overlay?.kind === "dispute" && (
        <TextSheet
          title="Report a problem"
          eyebrow="ORBITLY SUPPORT"
          label="WHAT WENT WRONG"
          placeholder="Tell us what happened"
          quick={role === "brand" ? ["Content doesn't match brief", "Creator left early"] : ["Brand asking for extra work", "Unsafe location"]}
          cta="Send to support"
          danger
          note={<>Money stays safely held until our team reviews (usually within 24 hours).</>}
          onSubmit={(r) =>
            act(
              b.id,
              (x, n) => E.openDispute(x, r, n),
              (x) =>
                role === "brand"
                  ? [toCreator(x.creatorId, "A problem was reported", "Orbitly support will contact you within 24 hours.", x.id, "warning")]
                  : [toBrand("A problem was reported", "Orbitly support will contact you within 24 hours.", x.id, "warning")],
            )
          }
          onClose={close}
        />
      )}
      {overlay?.kind === "pay-balance" && (
        <DemoCheckout
          amount={E.balanceDue(b)}
          title={`Balance · ${creator.name}`}
          lines={[
            ["Total", E.formatINR(E.brandTotal(b))],
            ["Token already paid", `−${E.formatINR(b.tokenPaid)}`],
          ]}
          onClose={close}
          onPaid={() => {
            close();
            act(
              b.id,
              (x, n) => E.approve(x, n),
              (x) => [toCreator(x.creatorId, "Approved & paid 💸", `${E.formatINR(E.creatorPayout(x))} is on its way to your bank.`, x.id, "money")],
            );
          }}
        />
      )}
      {overlay?.kind === "invoice" && <InvoiceSheet b={b} onClose={close} />}
    </div>
  );
}

function cancelPolicy(b: Booking, role: Party, now: number): React.ReactNode {
  if (b.status !== "confirmed") return <>Not confirmed yet — the full token of {E.formatINR(b.tokenPaid)} is refunded.</>;
  if (role === "creator")
    return <>The brand gets a full refund plus {E.formatINR(E.NO_SHOW_CREDIT)} credit. Late cancellations add a strike to your profile.</>;
  return E.shootStart(b) - now < E.LATE_CANCEL_WINDOW_MS ? (
    <>
      Less than 24h before the shoot: 50% of your token ({E.formatINR(Math.round(b.tokenPaid / 2))}) goes to the creator for blocking the day. The rest is refunded.
    </>
  ) : (
    <>More than 24h before the shoot — full refund of {E.formatINR(b.tokenPaid)}.</>
  );
}

function Stars({ value, onRate }: { value: number; onRate: (v: number) => void }) {
  return (
    <div className="bk-stars" role="radiogroup" aria-label="Rating">
      {[1, 2, 3, 4, 5].map((v) => (
        <button key={v} role="radio" aria-checked={value === v} aria-label={`${v} star${v > 1 ? "s" : ""}`} className={v <= value ? "on" : ""} onClick={() => onRate(v)}>
          <Icon name="star" size={22} fill={v <= value} />
        </button>
      ))}
    </div>
  );
}

function ClosedCard({ b, role }: { b: Booking; role: Party }) {
  const refunded = E.sum(b, "refund");
  const credit = E.sum(b, "credit");
  const fee = E.sum(b, "cancellation_fee");
  return (
    <div className="bk-next muted">
      <span className="bk-next-icon">
        <Icon name="close" size={18} />
      </span>
      <h3>{E.STATUS_LABEL[b.status]}</h3>
      <p>{b.closedReason}</p>
      {b.replacedBy && <p className="bk-small">Token moved to booking #{b.replacedBy}.</p>}
      <div className="bk-mini-rows">
        {role === "brand" && refunded > 0 && <Row label="Refunded to you" value={E.formatINR(refunded)} />}
        {role === "brand" && credit > 0 && <Row label="Credit added" value={E.formatINR(credit)} />}
        {fee > 0 && <Row label={role === "brand" ? "Paid to creator" : "Paid to you"} value={E.formatINR(fee)} />}
      </div>
    </div>
  );
}

function DisputeCard({ b }: { b: Booking }) {
  const { act, role } = useBookings();
  return (
    <div className="bk-next">
      <span className="bk-next-icon wait">
        <Icon name="shield" size={18} />
      </span>
      <h3>Orbitly support is reviewing</h3>
      <p className="bk-quote">“{b.closedReason}”</p>
      <p>{E.formatINR(E.heldInEscrow(b))} stays held until a decision. Typical response: within 24 hours.</p>
      <div className="bk-demo-box">
        <small>DEMO · SUPPORT DECISION</small>
        <div className="bk-btn-row">
          <button
            className="bk-btn"
            disabled={!b.delivery}
            onClick={() =>
              act(
                b.id,
                (x, n) => E.resolveDispute(x, "release", n),
                (x) => [
                  toBrand("Support decision", "Payment released to the creator.", x.id),
                  toCreator(x.creatorId, "Support decision", `${E.formatINR(E.creatorPayout(x))} released to you.`, x.id, "money"),
                ],
              )
            }
          >
            Release to creator
          </button>
          <button
            className="bk-btn"
            onClick={() =>
              act(
                b.id,
                (x, n) => E.resolveDispute(x, "refund", n),
                (x) => [toBrand("Support decision", "Your payment was refunded.", x.id, "money"), toCreator(x.creatorId, "Support decision", "The brand was refunded.", x.id)],
              )
            }
          >
            Refund brand
          </button>
        </div>
        {role === "creator" && <small>Only Orbitly staff can do this in the real app.</small>}
      </div>
    </div>
  );
}

function ReplacementCard({ b, onPick }: { b: Booking; onPick: (creatorId: number) => void }) {
  const { act, toast } = useBookings();
  const options = creators.filter((c) => c.id !== b.creatorId && !isBusy(c.id, b.shootDate)).slice(0, 3);
  const held = E.heldInEscrow(b);
  return (
    <div className="bk-next highlight">
      <span className="bk-eyebrow">{b.status === "expired" ? "NO RESPONSE IN 24H" : "CREATOR DECLINED"}</span>
      <h3>Switch creator in one tap</h3>
      <p>
        {b.closedReason}. Your {E.formatINR(held)} is safe — move it to someone free on {fmtDate(b.shootDate)}, or take a full refund.
      </p>
      <div className="bk-replace-list">
        {options.map((c) => (
          <button key={c.id} onClick={() => onPick(c.id)}>
            <img src={c.image} alt="" />
            <p>
              <strong>{c.name}</strong>
              <small>
                {c.niche} · {c.city}
              </small>
            </p>
            <span>
              <small>{c.match}% match</small>
              <b>{c.price}</b>
            </span>
            <Icon name="arrow" size={14} />
          </button>
        ))}
      </div>
      <button
        className="bk-btn full"
        onClick={() => {
          if (act(b.id, (x, n) => E.refundHeldToken(x, n))) toast(`${E.formatINR(held)} refunded`, "success");
        }}
      >
        Refund {E.formatINR(held)} instead
      </button>
      <small className="bk-hint center">Auto-refunds in 24 hours if you don't choose.</small>
    </div>
  );
}

export function InvoiceSheet({ b, onClose }: { b: Booking; onClose: () => void }) {
  const fee = E.brandFee(b);
  const gst = Math.round(fee * 0.18);
  return (
    <Sheet eyebrow={`TAX INVOICE · INV-${b.id.slice(4)}`} title="Invoice" onClose={onClose}>
      <div className="bk-invoice">
        <div className="bk-invoice-head">
          <div>
            <small>BILLED TO</small>
            <strong>{b.brandName}</strong>
            <span>GSTIN 27AAACT0000Z1Z5 (demo)</span>
          </div>
          <div>
            <small>CREATOR</small>
            <strong>{creatorName(b.creatorId)}</strong>
            <span>{fmtDate(b.shootDate)}</span>
          </div>
        </div>
        <Row label={b.packageName} value={E.formatINR(b.creatorFee)} />
        <Row label="Orbitly platform fee" value={E.formatINR(fee)} />
        <Row label="GST on platform fee (18%, incl.)" value={E.formatINR(gst)} muted />
        {b.creditApplied > 0 && <Row label="Credit" value={`−${E.formatINR(b.creditApplied)}`} />}
        <Row label="Total paid" value={E.formatINR(E.brandTotal(b))} strong />
      </div>
      <button className="apply-button" onClick={() => window.print()}>
        <Icon name="receipt" size={14} /> Download PDF
      </button>
    </Sheet>
  );
}

/* ───────────────────────── list card ───────────────────────── */

export function BookingCard({ b, onOpen }: { b: Booking; onOpen: () => void }) {
  const { role, state, now } = useBookings();
  const unread = state.notices.filter((n) => n.bookingId === b.id && n.to === role && !n.read).length;
  const t = now();
  const needsYou = needsAction(b, role, t);
  return (
    <button className={`bk-list-card ${needsYou ? "attention" : ""}`} onClick={onOpen}>
      <Avatar booking={b} role={role} size={46} />
      <div>
        <span>
          #{b.id} · {fmtDate(b.shootDate)}
        </span>
        <strong>{counterpart(b, role)}</strong>
        <small>
          {needsYou ??
            (E.isClosed(b.status) && b.status !== "completed"
              ? `${b.packageName} · ${b.closedReason}`
              : `${b.packageName} · ${E.formatINR(role === "creator" ? E.creatorPayout(b) : b.creatorFee)}`)}
        </small>
      </div>
      <aside>
        <StatusChip status={b.status} />
        {unread > 0 && <b>{unread}</b>}
      </aside>
    </button>
  );
}

/** Short call-to-action when it's this party's turn, else null. */
export function needsAction(b: Booking, role: Party, now: number): string | null {
  const offer = E.openOffer(b);
  if (role === "brand") {
    if (b.status === "negotiating" && offer?.from === "creator") return `Counter-offer ${E.formatINR(offer.amount)} · respond`;
    if (b.status === "checked_in") return `Creator arrived · share code ${b.otp}`;
    if (b.status === "delivered") return "Content ready · review & approve";
    if (b.status === "confirmed" && b.mode === "remote" && !b.shippedAt) return "Ship the product";
    if (E.awaitingReplacement(b)) return "Pick a replacement or refund";
    return null;
  }
  if (b.status === "requested") return `New request · ${left(b.respondBy - now)} left`;
  if (b.status === "negotiating" && offer?.from === "brand") return `New offer ${E.formatINR(offer.amount)} · respond`;
  if (b.status === "confirmed" && b.mode === "onsite" && E.isShootDay(b, now)) return "Shoot today · check in on arrival";
  if (b.status === "confirmed" && b.mode === "remote" && b.shippedAt) return "Product shipped · start work";
  if (b.status === "checked_in") return "Enter the start code";
  if (b.status === "in_progress") return "Submit your content";
  if (b.status === "revision_requested") return "Changes requested";
  return null;
}
