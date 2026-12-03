import { useState } from "react";
import type React from "react";
import { Icon, creators, type Creator, type IconName } from "../shared";
import * as E from "./engine";
import { ago, creatorName, fmtDate, useBookings } from "./store";
import { Sheet, packagesFor } from "./ui";
import { LocationSheet, usePlaces } from "./location";

/* ───────────── notifications ───────────── */

const toneIcon: Record<string, IconName> = { info: "bell", success: "check", warning: "alert", money: "wallet" };

export function NotificationsSheet({ onOpen, onClose }: { onOpen: (bookingId: string) => void; onClose: () => void }) {
  const { state, role, creatorId, markRead, now } = useBookings();
  const mine = state.notices.filter((n) => n.to === role && (role === "brand" || n.creatorId === creatorId));
  const unread = mine.filter((n) => !n.read).length;
  return (
    <Sheet eyebrow={unread ? `${unread} UNREAD` : "ALL CAUGHT UP"} title="Notifications" onClose={onClose} className="bk-notices">
      {mine.length > 0 && (
        <button className="bk-link right" onClick={() => markRead(role)}>
          Mark all as read
        </button>
      )}
      {mine.length === 0 ? (
        <div className="bk-empty">
          <span>
            <Icon name="bell" size={22} />
          </span>
          <strong>No notifications yet</strong>
          <p>{role === "brand" ? "Book a creator and updates will appear here." : "Booking requests from brands will appear here."}</p>
        </div>
      ) : (
        <ul className="bk-notice-list">
          {mine.map((n) => (
            <li key={n.id}>
              <button
                className={n.read ? "" : "unread"}
                onClick={() => {
                  if (n.bookingId) {
                    markRead(role, n.bookingId);
                    onOpen(n.bookingId);
                  }
                }}
              >
                <span className={`bk-notice-icon ${n.tone}`}>
                  <Icon name={toneIcon[n.tone]} size={15} />
                </span>
                <p>
                  <strong>{n.title}</strong>
                  <small>{n.body}</small>
                </p>
                <time>{ago(n.at, now())}</time>
              </button>
            </li>
          ))}
        </ul>
      )}
    </Sheet>
  );
}

export function useUnread() {
  const { state, role, creatorId } = useBookings();
  return state.notices.filter((n) => !n.read && n.to === role && (role === "brand" || n.creatorId === creatorId)).length;
}

export function PushBanner({ onOpen }: { onOpen: (bookingId: string) => void }) {
  const { banner, dismissBanner, markRead, role } = useBookings();
  if (!banner) return null;
  return (
    <button
      key={banner.id}
      className="bk-push"
      onClick={() => {
        dismissBanner();
        if (banner.bookingId) {
          markRead(role, banner.bookingId);
          onOpen(banner.bookingId);
        }
      }}
    >
      <span className={`bk-notice-icon ${banner.tone}`}>
        <Icon name={toneIcon[banner.tone]} size={15} />
      </span>
      <p>
        <small>ORBITLY · now</small>
        <strong>{banner.title}</strong>
        <span>{banner.body}</span>
      </p>
    </button>
  );
}

export function Toasts() {
  const { toasts } = useBookings();
  return (
    <div className="bk-toasts" aria-live="polite">
      {toasts.map((t) => (
        <div key={t.id} className={`bk-toast ${t.tone}`}>
          <Icon name={t.tone === "error" ? "alert" : t.tone === "success" ? "check" : "sparkles"} size={14} />
          {t.text}
        </div>
      ))}
    </div>
  );
}

/* ───────────── demo controls ───────────── */

export function DemoPanel() {
  const { role, setRole, creatorId, setCreatorId, fastForward, reset, state, toast } = useBookings();
  const [open, setOpen] = useState(false);
  const other = role === "brand" ? `?as=creator&creator=${creatorId}` : "?as=brand";
  const offsetH = Math.round(state.clockOffset / 3600000);
  return (
    <aside className={`bk-demo ${open ? "open" : ""}`} aria-label="Demo controls">
      <button className="bk-demo-fab" onClick={() => setOpen(!open)} aria-expanded={open}>
        <Icon name={open ? "close" : "sparkles"} size={15} /> Demo
      </button>
      <div className="bk-demo-body">
        <small>VIEWING AS</small>
        <div className="bk-segment">
          <button className={role === "brand" ? "active" : ""} onClick={() => setRole("brand")}>
            Brand
          </button>
          <button className={role === "creator" ? "active" : ""} onClick={() => setRole("creator")}>
            Creator
          </button>
        </div>
        <small>CREATOR ACCOUNT</small>
        <div className="bk-demo-creators">
          {creators.map((c) => (
            <button
              key={c.id}
              className={creatorId === c.id ? "active" : ""}
              onClick={() => setCreatorId(c.id)}
              title={c.name}
              aria-label={`Use ${c.name}'s account`}
            >
              <img src={c.image} alt="" />
            </button>
          ))}
        </div>
        <a className="bk-demo-link" href={other} target="_blank" rel="noreferrer">
          <Icon name="link" size={13} /> Open {role === "brand" ? "creator" : "brand"} app in new tab
        </a>
        <small>TIME TRAVEL {offsetH ? `· +${offsetH >= 24 ? `${Math.round(offsetH / 24)}d` : `${offsetH}h`}` : ""}</small>
        <div className="bk-demo-row">
          {[
            ["+1h", 3600000],
            ["+1 day", 86400000],
            ["+3 days", 3 * 86400000],
          ].map(([l, ms]) => (
            <button key={l as string} onClick={() => fastForward(ms as number)}>
              {l}
            </button>
          ))}
        </div>
        <button
          className="bk-demo-reset"
          onClick={() => {
            reset();
            toast("Demo data reset", "success");
          }}
        >
          <Icon name="refresh" size={13} /> Reset demo data
        </button>
        <p>Payments are simulated. Brand and creator tabs sync live.</p>
      </div>
    </aside>
  );
}

/* ───────────── generic info sheets for menu buttons ───────────── */

function ListRows({ rows }: { rows: [string, React.ReactNode][] }) {
  return (
    <div className="bk-card flat">
      {rows.map(([l, v]) => (
        <div className="bk-row" key={l}>
          <span>{l}</span>
          <b>{v}</b>
        </div>
      ))}
    </div>
  );
}

function Toggles({ keys }: { keys: string[] }) {
  const { state, update } = useBookings();
  return (
    <div className="bk-card flat">
      {keys.map((k) => {
        const on = state.settings[k] !== false;
        return (
          <button
            key={k}
            className="toggle-row bk-toggle-row"
            role="switch"
            aria-checked={on}
            onClick={() => update((s) => ({ ...s, settings: { ...s.settings, [k]: !on } }))}
          >
            <span>
              <strong>{k}</strong>
            </span>
            <i className={`toggle ${on ? "active" : ""}`}>
              <b />
            </i>
          </button>
        );
      })}
    </div>
  );
}

const FAQ: [string, string][] = [
  ["When am I charged?", "Brands pay a 20% token to reserve a creator. The remaining 80% is paid only after approving the content."],
  ["What if the creator declines?", "Switch to another available creator in one tap — your token moves with you — or take a full refund. Unclaimed tokens auto-refund in 24 hours."],
  ["What if the creator doesn't show up?", "Report a no-show from the booking. You get a full refund plus ₹500 credit."],
  ["How does the start code work?", "When the creator checks in at your location, you get a 4-digit code. The shoot officially starts when the creator enters it."],
  ["When do creators get paid?", "Right after the brand approves the content, or automatically 72 hours after delivery."],
];

export function MenuSheet({ item, onClose }: { item: string; onClose: () => void }) {
  const { state, update, toast, role, creatorId, creatorBalance } = useBookings();
  const me = creators.find((c) => c.id === creatorId) ?? creators[0];
  const [invite, setInvite] = useState("");
  const [faq, setFaq] = useState<number | null>(0);
  const [locOpen, setLocOpen] = useState(false);
  const places = usePlaces();
  const myPlace = places.placeFor(role, creatorId);
  const placeText = `${myPlace.label}${myPlace.label.includes(myPlace.area) ? "" : `, ${myPlace.area}`} · ${myPlace.radiusKm} km`;
  if (locOpen) return <LocationSheet onClose={() => setLocOpen(false)} />;

  switch (item) {
    case "Location & radius":
      return <LocationSheet onClose={onClose} />;
    case "Business profile":
      return (
        <Sheet eyebrow="BRAND ACCOUNT" title="Business profile" onClose={onClose}>
          <ListRows
            rows={[
              ["Business name", state.brand.name],
              ["Industry", "Fashion & apparel"],
              ["Headquarters", "Mumbai, Maharashtra"],
              ["Exact location", placeText],
              ["Website", "theloom.in"],
              ["Verification", "Business verified ✓"],
            ]}
          />
          <button className="bk-ghost" onClick={() => setLocOpen(true)}>
            <Icon name="pin" size={13} /> Set exact location
          </button>
          <button className="apply-button" onClick={() => (toast("Profile saved", "success"), onClose())}>
            Save changes
          </button>
        </Sheet>
      );
    case "Payments & billing": {
      const txs = state.bookings
        .flatMap((b) => b.payments.map((p) => ({ ...p, b })))
        .filter((p) => p.kind !== "payout")
        .sort((a, z) => z.at - a.at);
      return (
        <Sheet eyebrow="BILLING" title="Payments & billing" onClose={onClose} className="bk-tall">
          <div className="bk-split solo">
            <div className="now">
              <small>ORBITLY CREDIT</small>
              <strong>{E.formatINR(state.brand.credit)}</strong>
            </div>
            <div>
              <small>HELD IN ESCROW</small>
              <strong>{E.formatINR(state.bookings.reduce((t, b) => t + E.heldInEscrow(b), 0))}</strong>
            </div>
          </div>
          <label className="bk-label">TRANSACTIONS</label>
          {txs.length === 0 ? (
            <p className="bk-small">No payments yet — your booking tokens and refunds will show here.</p>
          ) : (
            <div className="bk-card flat">
              {txs.map((p) => (
                <div className="bk-row" key={p.id}>
                  <span>
                    {p.label}
                    <small>
                      #{p.b.id} · {creatorName(p.b.creatorId)}
                    </small>
                  </span>
                  <b className={p.kind === "refund" || p.kind === "credit" ? "pos" : ""}>
                    {p.kind === "refund" || p.kind === "credit" ? "+" : p.kind === "transfer_out" || p.kind === "cancellation_fee" ? "" : "−"}
                    {E.formatINR(p.amount)}
                  </b>
                </div>
              ))}
            </div>
          )}
          <p className="bk-small">
            <Icon name="shield" size={11} /> Razorpay will power live payments. Saved methods & UPI mandates appear here.
          </p>
        </Sheet>
      );
    }
    case "Team management":
      return (
        <Sheet eyebrow="TEAM" title="Team management" onClose={onClose}>
          <ListRows
            rows={[
              ["Neha Kapoor", "Owner"],
              ["Arjun Shah", "Campaign manager"],
              ["Priya Nair", "Finance"],
            ]}
          />
          <label className="bk-label">INVITE A TEAMMATE</label>
          <div className="location-input">
            <Icon name="user" />
            <input placeholder="name@company.com" value={invite} onChange={(e) => setInvite(e.target.value)} />
          </div>
          <button
            className="apply-button"
            onClick={() => {
              if (!/^\S+@\S+\.\S+$/.test(invite)) return toast("Enter a valid email", "error");
              toast(`Invite sent to ${invite}`, "success");
              setInvite("");
            }}
          >
            Send invite
          </button>
        </Sheet>
      );
    case "Subscription":
      return (
        <Sheet eyebrow="PLAN" title="Subscription" onClose={onClose} className="bk-tall">
          {(
            [
              ["Starter", "Free", "Pay per booking · up to 8% platform fee"],
              ["Growth", "₹2,999/mo", "Platform fee capped at 5% · AI matching · 5 seats"],
              ["Scale", "₹9,999/mo", "0% platform fee · unlimited bookings · account manager"],
            ] as const
          ).map(([name, price, desc]) => (
            <button
              key={name}
              className={`deliverable ${state.brand.subscription === name ? "active" : ""}`}
              onClick={() => {
                update((s) => ({ ...s, brand: { ...s.brand, subscription: name } }));
                toast(`Switched to ${name} (demo)`, "success");
              }}
            >
              <i />
              <p>
                <strong>{name}</strong>
                <small>{desc}</small>
              </p>
              <b>{price}</b>
            </button>
          ))}
          <p className="bk-small">Subscribed brands book on-platform at little or no fee — the cheapest way to work with creators.</p>
        </Sheet>
      );
    case "Notifications":
      return (
        <Sheet eyebrow="SETTINGS" title="Notifications" onClose={onClose}>
          <Toggles keys={["Booking updates", "Chat messages", "Payment receipts", "Weekly creator picks"]} />
        </Sheet>
      );
    case "Settings & privacy":
      return (
        <Sheet eyebrow="SETTINGS" title="Settings & privacy" onClose={onClose}>
          <Toggles keys={["Booking updates", "Chat messages", "Payment receipts", "Show profile in search"]} />
        </Sheet>
      );
    case "Help & support":
    case "Creator support":
      return (
        <Sheet eyebrow="HELP CENTRE" title={item} onClose={onClose} className="bk-tall">
          <div className="bk-faq">
            {FAQ.map(([q, a], i) => (
              <div key={q} className={faq === i ? "open" : ""}>
                <button onClick={() => setFaq(faq === i ? null : i)} aria-expanded={faq === i}>
                  {q}
                  <Icon name="chevron" size={14} />
                </button>
                {faq === i && <p>{a}</p>}
              </div>
            ))}
          </div>
          <button className="apply-button" onClick={() => toast("Support will reply in chat within 2 hours", "success")}>
            <Icon name="message" size={14} /> Chat with support
          </button>
        </Sheet>
      );
    case "Pricing & packages":
      return (
        <Sheet eyebrow="YOUR RATES" title="Pricing & packages" onClose={onClose}>
          {packagesFor(me).map((p) => (
            <div className="deliverable active" key={p.name}>
              <i />
              <p>
                <strong>{p.name}</strong>
                <small>{p.detail}</small>
              </p>
              <b>{E.formatINR(p.price)}</b>
            </div>
          ))}
          <p className="bk-small">Fixed packages get booked faster — brands skip negotiation and pay a token instantly.</p>
        </Sheet>
      );
    case "Availability":
    case "Schedule": {
      const upcoming = state.bookings
        .filter((b) => b.creatorId === me.id && E.isActive(b.status))
        .sort((a, z) => a.shootDate.localeCompare(z.shootDate));
      return (
        <Sheet eyebrow="CALENDAR" title={item === "Schedule" ? "Upcoming schedule" : "Availability"} onClose={onClose}>
          {upcoming.length ? (
            <ListRows rows={upcoming.map((b) => [`${fmtDate(b.shootDate)} · ${b.brandName}`, E.STATUS_LABEL[b.status]] as [string, string])} />
          ) : (
            <p className="bk-small">No confirmed shoots yet. Brands only see days you're free.</p>
          )}
          <ListRows
            rows={[
              ["Working days", "Mon – Fri"],
              ["Hours", "9:00 AM – 6:00 PM"],
              ["Booking notice", "3 days"],
            ]}
          />
        </Sheet>
      );
    }
    case "Verification":
      return (
        <Sheet eyebrow="TRUST" title="Verification" onClose={onClose}>
          <ListRows
            rows={[
              ["Face verification", "Verified ✓"],
              ["Instagram", "Connected ✓"],
              ["Bank account", "Verified ✓"],
              ["PAN", "Verified ✓"],
            ]}
          />
        </Sheet>
      );
    case "Public profile":
    case "Edit profile":
      return (
        <Sheet eyebrow="PROFILE" title={item} onClose={onClose}>
          <ListRows
            rows={[
              ["Name", me.name],
              ["Handle", me.handle],
              ["City", me.city],
              ["Exact location", placeText],
              ["Niche", me.niche],
              ["Followers", me.followers],
            ]}
          />
          <button className="bk-ghost" onClick={() => setLocOpen(true)}>
            <Icon name="pin" size={13} /> Set exact location
          </button>
          <button className="apply-button" onClick={() => (toast("Profile updated", "success"), onClose())}>
            Save
          </button>
        </Sheet>
      );
    case "Portfolio":
      return (
        <Sheet eyebrow="YOUR WORK" title="Portfolio" onClose={onClose}>
          <div className="bk-upload-grid">
            {creators.map((c) => (
              <button key={c.id} className="on">
                <img src={c.image} alt="Portfolio" />
              </button>
            ))}
          </div>
          <button className="apply-button" onClick={() => toast("Portfolio sample added", "success")}>
            <Icon name="upload" size={14} /> Add sample
          </button>
        </Sheet>
      );
    case "Social accounts":
      return (
        <Sheet eyebrow="CONNECTED" title="Social accounts" onClose={onClose}>
          <ListRows
            rows={[
              ["Instagram", `${me.handle} · ${me.followers}`],
              ["YouTube", "Not connected"],
              ["Facebook", "Not connected"],
            ]}
          />
          <button className="apply-button" onClick={() => toast("YouTube connection is coming soon", "info")}>
            Connect another account
          </button>
        </Sheet>
      );
    case "Analytics":
      return (
        <Sheet eyebrow="THIS MONTH" title="Analytics" onClose={onClose}>
          <ListRows
            rows={[
              ["Content reach", "1.84M"],
              ["Profile views", "12,480"],
              ["Brand enquiries", String(state.bookings.filter((b) => b.creatorId === me.id).length + 9)],
              ["Avg. engagement", me.engagement],
            ]}
          />
        </Sheet>
      );
    case "Withdraw":
      return <WithdrawSheet onClose={onClose} />;
    default:
      // Existing campaign cards (pre-booking era) open a read-only campaign summary.
      return (
        <Sheet eyebrow={role === "brand" ? "CAMPAIGN" : "YOUR CAMPAIGN"} title={item} onClose={onClose}>
          <ListRows
            rows={[
              ["Status", "In progress"],
              ["Brand", role === "brand" ? state.brand.name : item === "Summer Edit 2025" ? "The Loom" : "Partner brand"],
              ["Deliverables", role === "brand" ? "12 across 8 creators" : "1 Reel + 3 Stories"],
              ["Due", "28 Jun"],
              [role === "brand" ? "Spend so far" : "Your balance", role === "brand" ? "₹1.86L" : E.formatINR(creatorBalance(me.id))],
            ]}
          />
          <button className="apply-button" onClick={() => (toast("Campaign update shared with everyone", "success"), onClose())}>
            <Icon name="message" size={14} /> Post an update
          </button>
        </Sheet>
      );
  }
}

export function WithdrawSheet({ onClose }: { onClose: () => void }) {
  const { creatorId, creatorBalance, update, toast, now } = useBookings();
  const bal = creatorBalance(creatorId);
  const [amount, setAmount] = useState(String(bal));
  const [busy, setBusy] = useState(false);
  const v = Number(amount) || 0;
  return (
    <Sheet eyebrow="PAYOUT" title="Withdraw earnings" onClose={onClose}>
      <div className="bk-note">
        Available <b>{E.formatINR(bal)}</b> · to HDFC Bank ••4821
      </div>
      <label className="bk-label">AMOUNT</label>
      <div className={`bk-amount-input ${v > bal ? "error" : ""}`}>
        <span>₹</span>
        <input inputMode="numeric" aria-label="Withdraw amount" value={amount} onChange={(e) => setAmount(e.target.value.replace(/\D/g, ""))} />
      </div>
      <div className="option-pills">
        {[0.25, 0.5, 1].map((f) => (
          <button key={f} onClick={() => setAmount(String(Math.floor(bal * f)))}>
            {f === 1 ? "All" : `${f * 100}%`}
          </button>
        ))}
      </div>
      <button
        className="apply-button"
        disabled={busy}
        onClick={() => {
          if (v <= 0 || v > bal) return toast(v > bal ? "That's more than your balance" : "Enter an amount", "error");
          setBusy(true);
          window.setTimeout(() => {
            update((s) => ({ ...s, withdrawals: [{ id: E.uid("w"), creatorId, amount: v, at: now() }, ...s.withdrawals] }));
            toast(`${E.formatINR(v)} sent to your bank · arrives in minutes (demo)`, "success");
            onClose();
          }, 900);
        }}
      >
        {busy ? (
          <>
            <span className="bk-mini-spin" /> Processing…
          </>
        ) : (
          <>Withdraw {E.formatINR(v)}</>
        )}
      </button>
    </Sheet>
  );
}

/* ───────────── campaign brief (creator opportunities) ───────────── */

export type Campaign = { title: string; area?: string; brand: string; pay: string; type: string; color: string; icon: string };

export function BriefSheet({ campaign, onClose }: { campaign: Campaign; onClose: () => void }) {
  const { state, update, creatorId, toast, now } = useBookings();
  const applied = state.applications.some((a) => a.creatorId === creatorId && a.campaign === campaign.title);
  return (
    <Sheet eyebrow={`${campaign.brand.toUpperCase()} · VERIFIED`} title={campaign.title} onClose={onClose}>
      <div className="bk-brief-hero" style={{ background: campaign.color }}>
        <span>{campaign.icon}</span>
        <strong>{campaign.pay}</strong>
        <small>{campaign.type}</small>
      </div>
      <ListRows
        rows={[
          ["Deliverables", campaign.type],
          ["Usage rights", "3 months, organic only"],
          ["Format", "Remote · product shipped"],
          ["Apply by", "in 5 days"],
          ["Payment", "Held by Orbitly · paid on approval"],
        ]}
      />
      <p className="bk-brief">
        Show how {campaign.brand} fits into your everyday routine. Natural light, honest voiceover, one clear call-to-action.
      </p>
      <button
        className={`apply-button ${applied ? "bk-applied" : ""}`}
        onClick={() => {
          if (applied) {
            update((s) => ({ ...s, applications: s.applications.filter((a) => !(a.creatorId === creatorId && a.campaign === campaign.title)) }));
            toast("Application withdrawn", "info");
            return;
          }
          update((s) => ({ ...s, applications: [{ creatorId, campaign: campaign.title, at: now() }, ...s.applications] }));
          toast(`Applied to ${campaign.title}`, "success");
          onClose();
        }}
      >
        {applied ? (
          <>
            <Icon name="check" size={14} /> Applied · tap to withdraw
          </>
        ) : (
          <>
            Apply now <Icon name="arrow" size={14} />
          </>
        )}
      </button>
    </Sheet>
  );
}

/* ───────────── archived conversation (pre-existing inbox rows) ───────────── */

export function ArchivedThread({ creator, text, campaign, onClose }: { creator: Creator; text: string; campaign: string; onClose: () => void }) {
  return (
    <Sheet eyebrow={campaign.toUpperCase()} title={creator.name} onClose={onClose}>
      <div className="bk-messages compact">
        <div className="bk-msg">
          <p>{text}</p>
          <time>earlier</time>
        </div>
        <div className="bk-sys">
          <span>This campaign was completed before bookings moved to Orbitly Secure Booking.</span>
        </div>
      </div>
    </Sheet>
  );
}
