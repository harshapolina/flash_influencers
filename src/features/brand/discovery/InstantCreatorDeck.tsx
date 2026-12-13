import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { Icon } from "../../../lib/icons";
import type { Creator } from "../../../types";
import type { MatchedCreator } from "../../../lib/api";
import { StatusBar } from "../../../components/ui/StatusBar";

export function InstantCreatorDeck({
  onClose,
  onBrowseAll,
  onOpenChat,
  onBook,
  creators: liveCreators = [],
  radiusKm,
}: {
  onClose: () => void;
  onBrowseAll: () => void;
  onOpenChat: (creator?: Creator) => void;
  onBook?: (creator: Creator) => void;
  /** Live Instant match results only — never seed/demo profiles. */
  creators?: (Creator & Partial<MatchedCreator>)[];
  radiusKm?: number;
}) {
  const allProfiles = liveCreators.map((creator) => {
    const live = creator as Creator & Partial<MatchedCreator>;
    const distanceKm = typeof live.distanceKm === "number" ? live.distanceKm : null;
    const reply = typeof live.replyMinutes === "number" ? live.replyMinutes : null;
    const eta = typeof live.etaMin === "number" ? live.etaMin : null;
    const roadKm = typeof live.roadKm === "number" ? live.roadKm : null;
    return {
      ...creator,
      distanceKm,
      distance:
        eta !== null && distanceKm !== null && distanceKm >= 0.05
          ? `${live.etaSource === "estimate" ? "~" : ""}${eta} min away · ${roadKm ?? distanceKm} km by road`
          : distanceKm === null
          ? "Distance unknown"
          : distanceKm < 0.05
            ? "Under 50 m away"
            : distanceKm < 1
              ? `${Math.round(distanceKm * 1000)} m away`
              : `${distanceKm} km away`,
      response: reply === null ? "New" : reply < 60 ? `${reply} min` : `${Math.round(reply / 60)} h`,
      reliability: typeof live.reliability === "number" ? `${live.reliability}%` : "New",
    };
  });
  // The radius comes from the brand's search; the deck no longer changes it.
  const radius = radiusKm ?? 25;
  const [index, setIndex] = useState(0);
  const [dragging, setDragging] = useState(false);
  const [requestsSent, setRequestsSent] = useState(0);
  const [toast, setToast] = useState("");
  const [requestProfile, setRequestProfile] = useState<(typeof allProfiles)[number] | null>(null);
  const [requestStatus, setRequestStatus] = useState<"pending" | "accepted">("pending");
  const [requestPopupOpen, setRequestPopupOpen] = useState(false);
  const [demoOtp, setDemoOtp] = useState("");
  const profiles = allProfiles;
  const current = profiles[index];
  const completed = index >= profiles.length;

  // ── Swipe mechanics ────────────────────────────────────────────────────────
  // Transforms are written straight to the DOM while dragging (no re-render per
  // pointer move) so the card follows the finger at full frame rate.
  const stageRef = useRef<HTMLDivElement>(null);
  const sheetRef = useRef<HTMLDivElement>(null);
  const drag = useRef<{
    id: number;
    x: number;
    y: number;
    t: number;
    lastX: number;
    lastT: number;
    axis: "x" | "y" | null;
  } | null>(null);
  const [leaving, setLeaving] = useState(false);
  const reduceMotion =
    typeof window !== "undefined" && window.matchMedia("(prefers-reduced-motion: reduce)").matches;

  const paint = (dx: number, animate: boolean) => {
    const sheet = sheetRef.current;
    const stage = stageRef.current;
    if (!sheet || !stage) return;
    const width = stage.clientWidth || 360;
    sheet.style.transition = animate ? "transform 420ms cubic-bezier(0.2, 0.9, 0.25, 1)" : "none";
    sheet.style.transform = dx ? `translate3d(${dx}px, 0, 0) rotate(${(dx / width) * 9}deg)` : "";
    // The card behind grows into place as this one moves away.
    stage.style.setProperty("--pull", String(Math.min(1, Math.abs(dx) / (width * 0.55))));
    stage.classList.toggle("is-animating", animate);
    // How strongly the swipe intent shows (full at ~35% of the card width).
    stage.style.setProperty("--intent", String(Math.min(1, Math.abs(dx) / (width * 0.35))));
    stage.dataset.lean = dx > 6 ? "right" : dx < -6 ? "left" : "";
  };

  const commit = () => {
    // The next card mounts fresh in place (keyed by creator); the stack behind it
    // shifts back one step without animating, so nothing jumps.
    const stage = stageRef.current;
    if (stage) {
      stage.classList.remove("is-animating");
      stage.classList.add("is-settling");
      stage.style.setProperty("--pull", "0");
      stage.style.setProperty("--intent", "0");
      stage.dataset.lean = "";
      requestAnimationFrame(() => requestAnimationFrame(() => stage.classList.remove("is-settling")));
    }
    setLeaving(false);
    setIndex((value) => value + 1);
  };

  const flyOut = (direction: 1 | -1, velocity = 0) => {
    if (!current || leaving) return;
    setLeaving(true);
    const stage = stageRef.current;
    const width = stage?.clientWidth || 360;
    const distance = width * 1.5 * direction;
    const duration = reduceMotion ? 0 : Math.max(220, 380 - Math.min(160, Math.abs(velocity) * 120));
    if (direction === 1) {
      const base = liveCreators.find((creator) => creator.id === current.id) || current;
      if (onBook) {
        window.setTimeout(() => onBook(base), duration);
      } else {
        setRequestsSent((count) => count + 1);
        setRequestProfile(current);
        setRequestStatus("pending");
        setDemoOtp("");
        setRequestPopupOpen(true);
        setToast(`Request sent to ${current.name.split(" ")[0]}`);
        window.setTimeout(() => setToast(""), 1800);
        window.setTimeout(() => {
          setRequestStatus("accepted");
          setDemoOtp(String(Math.floor(100000 + Math.random() * 900000)));
        }, 3200);
      }
    }
    const sheet = sheetRef.current;
    if (!sheet || !duration) {
      commit();
      return;
    }
    sheet.style.transition = `transform ${duration}ms cubic-bezier(0.3, 0.6, 0.35, 1)`;
    sheet.style.transform = `translate3d(${distance}px, 24px, 0) rotate(${direction * 16}deg)`;
    stage?.classList.add("is-animating");
    stage?.style.setProperty("--pull", "1");
    stage?.style.setProperty("--intent", "1");
    if (stage) stage.dataset.lean = direction === 1 ? "right" : "left";
    window.setTimeout(commit, duration);
  };

  const showProfile = () => {
    const sheet = sheetRef.current;
    if (!sheet) return;
    const card = sheet.querySelector<HTMLElement>(".deck3-card");
    sheet.scrollTo({ top: (card?.offsetHeight ?? 400) - 96, behavior: reduceMotion ? "auto" : "smooth" });
  };

  const act = (action: "skip" | "request" | "details") => {
    if (action === "details") showProfile();
    else flyOut(action === "request" ? 1 : -1);
  };

  const onPointerDown = (event: React.PointerEvent<HTMLDivElement>) => {
    if (leaving || event.button > 0) return;
    if ((event.target as HTMLElement).closest("button, a")) return;
    const now = performance.now();
    drag.current = {
      id: event.pointerId,
      x: event.clientX,
      y: event.clientY,
      t: now,
      lastX: event.clientX,
      lastT: now,
      axis: null,
    };
  };

  const onPointerMove = (event: React.PointerEvent<HTMLDivElement>) => {
    const d = drag.current;
    if (!d || d.id !== event.pointerId) return;
    const dx = event.clientX - d.x;
    const dy = event.clientY - d.y;
    if (!d.axis) {
      if (Math.hypot(dx, dy) < 8) return;
      // Lock to one direction so a vertical scroll never tilts the card.
      d.axis = Math.abs(dx) > Math.abs(dy) * 1.2 ? "x" : "y";
      if (d.axis === "x") {
        event.currentTarget.setPointerCapture(event.pointerId);
        setDragging(true);
      }
    }
    if (d.axis !== "x") return;
    event.preventDefault();
    d.lastX = event.clientX;
    d.lastT = performance.now();
    paint(dx, false);
  };

  const onPointerEnd = (event: React.PointerEvent<HTMLDivElement>) => {
    const d = drag.current;
    drag.current = null;
    if (!d || d.id !== event.pointerId || d.axis !== "x") return;
    setDragging(false);
    const dx = event.clientX - d.x;
    const dt = Math.max(1, performance.now() - d.t);
    const velocity = dx / dt; // px per ms over the whole gesture
    const width = stageRef.current?.clientWidth || 360;
    const flung = Math.abs(velocity) > 0.55 && Math.abs(dx) > 40;
    if (Math.abs(dx) > width * 0.3 || flung) flyOut(dx > 0 ? 1 : -1, velocity);
    else paint(0, true); // spring back
  };

  useEffect(() => {
    document.body.classList.add("orbit-overlay-open");
    return () => document.body.classList.remove("orbit-overlay-open");
  }, []);

  const remaining = Math.max(0, profiles.length - index);
  const next = profiles[index + 1];
  const live = current as (typeof current & Partial<MatchedCreator>) | undefined;
  const tags = current ? current.niche.split(" · ").filter(Boolean) : [];

  const deck = (
    <div className="instant-deck-layer deck3-layer">
      <div className="deck3">
        <header className="deck3-head">
          <StatusBar />
          <div className="deck3-bar">
            <button type="button" className="deck3-round back" onClick={onClose} aria-label="Close">
              <Icon name="chevron" size={18} />
            </button>
            <div className="deck3-title">
              <strong>Nearby creators</strong>
              <small>
                Within {radius} km · {remaining} {remaining === 1 ? "match" : "matches"}
              </small>
            </div>
            <button type="button" className="deck3-round" onClick={onBrowseAll} aria-label="Browse all creators">
              <Icon name="search" size={17} />
            </button>
            <button
              type="button"
              className="deck3-round requests"
              onClick={() => (requestProfile ? setRequestPopupOpen(true) : onBrowseAll())}
              aria-label={`Requests${requestsSent ? `: ${requestsSent} sent` : ""}`}
            >
              <Icon name="message" size={17} />
              {requestsSent > 0 && <b>{requestsSent}</b>}
            </button>
          </div>
        </header>

        {toast && (
          <div className="deck-toast deck3-toast" role="status">
            <span>
              <Icon name="check" size={12} />
            </span>
            {toast}
          </div>
        )}

        {!completed && current ? (
          <>
            <div
              className={`deck3-stage ${dragging ? "is-dragging" : ""}`}
              ref={stageRef}
              data-lean=""
            >
              {profiles[index + 2] && <div className="deck3-back two" aria-hidden="true" />}
              {next && (
                <div className="deck3-back one" aria-hidden="true">
                  <img src={next.image} alt="" />
                </div>
              )}

              <div
                key={current.id}
                className="deck3-sheet"
                ref={sheetRef}
                onPointerDown={onPointerDown}
                onPointerMove={onPointerMove}
                onPointerUp={onPointerEnd}
                onPointerCancel={onPointerEnd}
              >
                <article className="deck3-card" aria-label={`${current.name}, ${current.match}% match`}>
                  <img src={current.image} alt="" draggable={false} />
                  <div className="deck3-shade" />
                  <div className="deck3-chips">
                    <span className="deck3-chip strong">
                      <Icon name="sparkles" size={12} /> {current.match}% match
                    </span>
                    <span className="deck3-chip">
                      <i /> Available now
                    </span>
                  </div>
                  {/* Swipe intent: a soft tint from the side plus a badge, both following the drag */}
                  <span className="deck3-tint yes" aria-hidden="true" />
                  <span className="deck3-tint no" aria-hidden="true" />
                  <span className="deck3-intent yes" aria-hidden="true">
                    <i>
                      <Icon name="check" size={26} />
                    </i>
                    <b>Send request</b>
                  </span>
                  <span className="deck3-intent no" aria-hidden="true">
                    <i>
                      <Icon name="close" size={24} />
                    </i>
                    <b>Skip</b>
                  </span>
                  <div className="deck3-info">
                    <span className="deck3-chip">
                      <Icon name="pin" size={12} /> {current.city} · {current.distance}
                    </span>
                    <h2>
                      {current.name}
                      {live?.verified !== false && (
                        <b aria-label="Verified">
                          <Icon name="check" size={11} />
                        </b>
                      )}
                    </h2>
                    <p>
                      {current.handle ? `${current.handle} · ` : ""}
                      {current.followers} {current.followers === "1" ? "follower" : "followers"}
                      {current.engagement && current.engagement !== "—" ? ` · ${current.engagement} engagement` : ""}
                    </p>
                    <div className="deck3-tags">
                      {tags.map((tag) => (
                        <span key={tag}>{tag}</span>
                      ))}
                      <span>{current.price}</span>
                    </div>
                    <button type="button" className="deck3-more" onClick={showProfile}>
                      Full profile <Icon name="chevron" size={13} />
                    </button>
                  </div>
                </article>

                {/* Attached to the card: scrolls up together with it. */}
                <section className="deck3-details" aria-label={`${current.name} profile`}>
                  <i className="deck3-grip" aria-hidden="true" />
                  <div className="deck3-stats">
                    <div>
                      <strong>{current.followers}</strong>
                      <span>Followers</span>
                    </div>
                    <div>
                      <strong>{current.views}</strong>
                      <span>Avg. views</span>
                    </div>
                    <div>
                      <strong>{current.engagement}</strong>
                      <span>Engagement</span>
                    </div>
                    <div>
                      <strong>{current.reliability}</strong>
                      <span>Reliability</span>
                    </div>
                  </div>

                  {live?.matchReasons && live.matchReasons.length > 0 && (
                    <div className="deck3-block">
                      <h3>Why {current.name.split(" ")[0]} matches</h3>
                      <div className="deck3-reasons">
                        {live.matchReasons.map((reason) => (
                          <span key={reason}>
                            <Icon name="check" size={11} /> {reason}
                          </span>
                        ))}
                      </div>
                    </div>
                  )}

                  <div className="deck3-facts">
                    <div>
                      <small>Starting from</small>
                      <strong>{current.price}</strong>
                    </div>
                    <div>
                      <small>Avg. reply</small>
                      <strong>{current.response}</strong>
                    </div>
                    <div>
                      <small>Distance</small>
                      <strong>{current.distance.replace(" away", "")}</strong>
                    </div>
                    <div>
                      <small>Platforms</small>
                      <strong>
                        {live?.platforms && live.platforms.length
                          ? live.platforms.map((p) => (p === "youtube" ? "YouTube" : "Instagram")).join(", ")
                          : "Not linked"}
                      </strong>
                    </div>
                  </div>

                  {tags.length > 0 && (
                    <div className="deck3-block">
                      <h3>Creates</h3>
                      <div className="deck3-tags light">
                        {tags.map((tag) => (
                          <span key={tag}>{tag}</span>
                        ))}
                      </div>
                    </div>
                  )}

                  <button type="button" className="deck3-primary" onClick={() => flyOut(1)}>
                    Send collaboration request <Icon name="arrow" size={15} />
                  </button>
                  <button type="button" className="deck3-ghost" onClick={() => flyOut(-1)}>
                    Skip {current.name.split(" ")[0]}
                  </button>
                </section>
              </div>
            </div>

            <div className="deck3-actions" role="group" aria-label="Creator actions">
              <button type="button" className="skip" onClick={() => act("skip")} aria-label={`Skip ${current.name}`}>
                <Icon name="close" size={20} />
              </button>
              <button type="button" className="details" onClick={() => act("details")}>
                View profile
              </button>
              <button
                type="button"
                className="request"
                onClick={() => act("request")}
                aria-label={`Send request to ${current.name}`}
              >
                <Icon name="check" size={20} />
              </button>
            </div>
          </>
        ) : (
          <div className="deck-complete deck3-complete">
            <div className="deck-complete-visual">
              <span>
                <Icon name="check" size={27} />
              </span>
              <i />
              <i />
            </div>
            <small>YOU’RE ALL CAUGHT UP</small>
            <h2>
              You viewed everyone
              <br />
              within {radius} km.
            </h2>
            <p>
              {requestsSent} collaboration {requestsSent === 1 ? "request was" : "requests were"} sent.
            </p>
            <button className="load-more-profiles" onClick={() => setIndex(0)}>
              Review again <Icon name="arrow" size={15} />
            </button>
            <button className="browse-all-creators" onClick={onBrowseAll}>
              Browse all creators
            </button>
          </div>
        )}
      </div>
    </div>
  );

  const requestSheet =
    requestProfile && requestPopupOpen ? (
      <div className="request-status-layer">
        <section className={`request-status-popup ${requestStatus}`}>
          <button className="request-popup-close" onClick={() => setRequestPopupOpen(false)}>
            <Icon name="close" size={15} />
          </button>
          <div className="request-popup-person">
            <img src={requestProfile.image} alt={requestProfile.name} />
            <span>
              <Icon name={requestStatus === "accepted" ? "check" : "clock"} size={18} />
            </span>
          </div>
          <small>{requestStatus === "accepted" ? "REQUEST ACCEPTED" : "REQUEST SENT"}</small>
          <h2>
            {requestStatus === "accepted"
              ? `${requestProfile.name.split(" ")[0]} accepted your request.`
              : `Your request is with ${requestProfile.name.split(" ")[0]}.`}
          </h2>
          <p>
            {requestStatus === "accepted"
              ? "Generate a start OTP for the shoot, then chat to align on the brief."
              : "We’ll notify you when they respond. Chat stays private and locked until they accept."}
          </p>
          <div className="request-progress">
            <div className="done">
              <span>
                <Icon name="check" size={10} />
              </span>
              <small>Sent</small>
            </div>
            <i className={requestStatus === "accepted" ? "done" : ""} />
            <div className={requestStatus === "accepted" ? "done" : "waiting"}>
              <span>
                <Icon name={requestStatus === "accepted" ? "check" : "clock"} size={10} />
              </span>
              <small>{requestStatus === "accepted" ? "Accepted" : "Waiting"}</small>
            </div>
            <i className={requestStatus === "accepted" ? "done" : ""} />
            <div className={requestStatus === "accepted" ? "done" : "locked"}>
              <span>
                <Icon name="message" size={10} />
              </span>
              <small>Chat</small>
            </div>
          </div>
          {requestStatus === "accepted" ? (
            <div className="ibp-otp-card">
              <label>Start OTP for creator</label>
              {demoOtp ? (
                <div className="brand-otp-display">
                  <strong>{demoOtp}</strong>
                  <small>Share this code with {requestProfile.name.split(" ")[0]} on-site</small>
                </div>
              ) : (
                <button
                  type="button"
                  className="incoming-accept brand-otp-generate"
                  onClick={() =>
                    setDemoOtp(String(Math.floor(100000 + Math.random() * 900000)))
                  }
                >
                  Generate start OTP
                </button>
              )}
              {demoOtp ? (
                <button
                  type="button"
                  className="request-keep-swiping brand-otp-regen"
                  onClick={() =>
                    setDemoOtp(String(Math.floor(100000 + Math.random() * 900000)))
                  }
                >
                  Generate new OTP
                </button>
              ) : null}
            </div>
          ) : null}
          <button
            type="button"
            className="request-chat-button"
            disabled={requestStatus !== "accepted"}
            onClick={() => {
              if (requestStatus !== "accepted") return;
              onOpenChat(requestProfile || undefined);
              setRequestPopupOpen(false);
            }}
          >
            <Icon name={requestStatus === "accepted" ? "message" : "shield"} size={15} />
            {requestStatus === "accepted" ? "Start chatting" : "Chat unlocks after acceptance"}
          </button>
          <button className="request-keep-swiping" onClick={() => setRequestPopupOpen(false)}>
            Keep swiping
          </button>
          {requestStatus === "pending" && (
            <small className="request-demo-note">Creator response preview updates shortly</small>
          )}
        </section>
      </div>
    ) : null;

  return (
    <>
      {createPortal(deck, document.body)}
      {requestSheet ? createPortal(requestSheet, document.body) : null}
    </>
  );
}

