/* Influencer-side vector art and motion helpers: hand-drawn shapes, header
   compositions, empty-state illustrations and an animated number. Palette:
   lavender #b5a6f8 · orange #fdbc5e · sky #a8c7fa · pink #f6a1ee · ink #0d0e13. */
import { useEffect, useId, useRef, useState } from "react";
import { animate, useReducedMotion } from "motion/react";
import "./creatorMotion.css";
import "./creatorCraft.css";

const C = {
  ink: "#0d0e13",
  lav: "#b5a6f8",
  lavDeep: "#7b68e6",
  orange: "#fdbc5e",
  orangeDeep: "#f08a0f",
  sky: "#a8c7fa",
  pink: "#f6a1ee",
  yellow: "#ffe03d",
};

/** Counts from 0 (or the last value) up to `value` the first time it shows and whenever it changes. */
export function CountUp({
  value,
  format = (n) => Math.round(n).toLocaleString("en-IN"),
  duration = 0.9,
}: {
  value: number;
  format?: (n: number) => string;
  duration?: number;
}) {
  const reduce = useReducedMotion();
  const ref = useRef<HTMLSpanElement>(null);
  const from = useRef(0);
  useEffect(() => {
    const node = ref.current;
    if (!node) return;
    if (reduce || !Number.isFinite(value)) {
      node.textContent = format(value);
      from.current = value;
      return;
    }
    const controls = animate(from.current, value, {
      duration,
      ease: [0.23, 1, 0.32, 1],
      onUpdate: (n) => {
        node.textContent = format(n);
      },
    });
    from.current = value;
    return () => controls.stop();
    // format is a render-time helper; re-running on identity change would restart the count.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [value, reduce, duration]);
  return (
    <span ref={ref} className="cfx-num">
      {format(reduce ? value : from.current)}
    </span>
  );
}

/* ---------- primitives ---------- */

export function Sparkle({ size = 18, color = C.ink, className = "" }: { size?: number; color?: string; className?: string }) {
  return (
    <svg className={`cfx-sparkle ${className}`} width={size} height={size} viewBox="0 0 24 24" aria-hidden="true">
      <path d="M12 0c.8 6.2 3.6 10.4 12 12-8.4 1.6-11.2 5.8-12 12-.8-6.2-3.6-10.4-12-12C8.4 10.4 11.2 6.2 12 0Z" fill={color} />
    </svg>
  );
}

export function Squiggle({ width = 90, color = C.ink, className = "", stroke = 3 }: { width?: number; color?: string; className?: string; stroke?: number }) {
  return (
    <svg className={`cfx-squiggle ${className}`} width={width} height={width * 0.22} viewBox="0 0 100 22" fill="none" aria-hidden="true">
      <path
        pathLength={1}
        d="M2 14c8-10 14-10 20 0s12 10 20 0 14-10 20 0 12 10 20 0 10-9 16-4"
        stroke={color}
        strokeWidth={stroke}
        strokeLinecap="round"
      />
    </svg>
  );
}

/** Soft gradient sphere. */
function Orb({ cx, cy, r, from, to, id }: { cx: number; cy: number; r: number; from: string; to: string; id: string }) {
  return (
    <>
      <defs>
        <radialGradient id={id} cx="35%" cy="30%" r="75%">
          <stop offset="0" stopColor="#fff" stopOpacity="0.95" />
          <stop offset="0.35" stopColor={from} />
          <stop offset="1" stopColor={to} />
        </radialGradient>
      </defs>
      <circle cx={cx} cy={cy} r={r} fill={`url(#${id})`} />
    </>
  );
}

/* ---------- header compositions (sit inside the lavender header bubble) ---------- */

export type HeaderArtVariant = "discover" | "work" | "earn" | "notifications" | "inbox" | "profile";

export function HeaderArt({ variant }: { variant: HeaderArtVariant }) {
  const uid = useId().replace(/:/g, "");
  return (
    <div className={`cfx-head-art cfx-head-${variant}`} aria-hidden="true">
      <svg viewBox="0 0 180 130" width="180" height="130" fill="none">
        {variant === "discover" && (
          <>
            {/* compass-y orbit with a planet and a satellite */}
            <g className="cfx-spin-slow" style={{ transformOrigin: "100px 64px" }}>
              <ellipse cx="100" cy="64" rx="56" ry="22" stroke={C.ink} strokeOpacity=".18" strokeWidth="2" strokeDasharray="3 7" strokeLinecap="round" />
              <circle cx="156" cy="64" r="7" fill={C.orange} stroke={C.ink} strokeWidth="2" />
            </g>
            <g className="cfx-float-a">
              <Orb id={`${uid}d1`} cx={100} cy={64} r={30} from={C.pink} to="#c66bc0" />
            </g>
            <g className="cfx-float-b">
              <circle cx="42" cy="34" r="12" fill={C.sky} stroke={C.ink} strokeWidth="2" />
            </g>
          </>
        )}
        {variant === "work" && (
          <>
            {/* clapper board + film ring */}
            <g className="cfx-float-a">
              <rect x="74" y="44" width="62" height="46" rx="10" fill={C.ink} />
              <g className="cfx-clap" style={{ transformOrigin: "76px 40px" }}>
                <rect x="72" y="26" width="66" height="16" rx="5" fill={C.orange} stroke={C.ink} strokeWidth="2.5" />
                <path d="M86 27l-6 14M102 27l-6 14M118 27l-6 14M134 27l-6 14" stroke={C.ink} strokeWidth="3" strokeLinecap="round" />
              </g>
              <circle cx="96" cy="67" r="7" fill={C.pink} />
              <rect x="108" y="61" width="18" height="4" rx="2" fill="#fff" fillOpacity=".7" />
              <rect x="108" y="70" width="12" height="4" rx="2" fill="#fff" fillOpacity=".4" />
            </g>
            <g className="cfx-spin" style={{ transformOrigin: "40px 76px" }}>
              <circle cx="40" cy="76" r="17" stroke={C.ink} strokeWidth="2" fill={C.sky} />
              <circle cx="40" cy="76" r="4" fill={C.ink} />
              {[0, 72, 144, 216, 288].map((a) => (
                <circle key={a} cx={40 + 10 * Math.cos((a * Math.PI) / 180)} cy={76 + 10 * Math.sin((a * Math.PI) / 180)} r="3" fill="#fff" />
              ))}
            </g>
          </>
        )}
        {variant === "earn" && (
          <>
            {/* stacked coins with a rising arrow */}
            <g className="cfx-float-b">
              {[0, 1, 2].map((i) => (
                <g key={i} transform={`translate(0 ${-i * 11})`}>
                  <ellipse cx="62" cy="96" rx="26" ry="9" fill={C.orangeDeep} />
                  <ellipse cx="62" cy="92" rx="26" ry="9" fill={C.orange} stroke={C.ink} strokeWidth="2" />
                </g>
              ))}
              <text x="62" y="73" textAnchor="middle" fontFamily="Inter, sans-serif" fontWeight="800" fontSize="11" fill={C.ink}>₹</text>
            </g>
            <path className="cfx-draw" pathLength={1} d="M96 98c14-6 20-22 34-26s18-24 30-40" stroke={C.ink} strokeWidth="3.5" strokeLinecap="round" />
            <path className="cfx-pop" d="M150 30l12 2-3 12" stroke={C.ink} strokeWidth="3.5" strokeLinecap="round" strokeLinejoin="round" />
            <g className="cfx-float-a">
              <Orb id={`${uid}e1`} cx={140} cy={92} r={13} from={C.pink} to="#c66bc0" />
            </g>
          </>
        )}
        {variant === "notifications" && (
          <>
            <g className="cfx-ring-bell" style={{ transformOrigin: "100px 34px" }}>
              <path d="M78 82c4-6 4-14 4-24a18 18 0 0136 0c0 10 0 18 4 24z" fill={C.orange} stroke={C.ink} strokeWidth="2.5" strokeLinejoin="round" />
              <circle cx="100" cy="90" r="6" fill={C.ink} />
            </g>
            <path className="cfx-wave" d="M136 46c5 6 5 16 0 22M146 40c8 10 8 24 0 34" stroke={C.ink} strokeWidth="2.5" strokeLinecap="round" />
            <circle className="cfx-float-b" cx="52" cy="52" r="10" fill={C.pink} stroke={C.ink} strokeWidth="2" />
          </>
        )}
        {variant === "inbox" && (
          <>
            <g className="cfx-float-a">
              <path d="M70 30h62a14 14 0 0114 14v24a14 14 0 01-14 14h-34l-16 14v-14h-12a14 14 0 01-14-14V44a14 14 0 0114-14z" fill="#fff" stroke={C.ink} strokeWidth="2.5" strokeLinejoin="round" />
              <circle className="cfx-dot d1" cx="84" cy="56" r="5" fill={C.ink} />
              <circle className="cfx-dot d2" cx="101" cy="56" r="5" fill={C.ink} />
              <circle className="cfx-dot d3" cx="118" cy="56" r="5" fill={C.ink} />
            </g>
            <g className="cfx-float-b">
              <path d="M28 64h30a10 10 0 0110 10v10a10 10 0 01-10 10h-4v10l-10-10H28a10 10 0 01-10-10V74a10 10 0 0110-10z" fill={C.orange} stroke={C.ink} strokeWidth="2.5" strokeLinejoin="round" />
            </g>
          </>
        )}
        {variant === "profile" && (
          <>
            <g className="cfx-spin-slow" style={{ transformOrigin: "90px 65px" }}>
              <circle cx="90" cy="65" r="56" stroke={C.ink} strokeOpacity=".14" strokeWidth="2" strokeDasharray="2 8" strokeLinecap="round" />
              <circle cx="146" cy="65" r="6" fill={C.orange} stroke={C.ink} strokeWidth="2" />
              <circle cx="34" cy="65" r="5" fill={C.pink} stroke={C.ink} strokeWidth="2" />
            </g>
          </>
        )}
      </svg>
      <Sparkle size={14} className="cfx-twinkle s1" />
      <Sparkle size={10} className="cfx-twinkle s2" color="#fff" />
    </div>
  );
}

/* ---------- empty-state illustrations ---------- */

export type EmptyArtKind = "calendar" | "chat" | "wallet" | "bell" | "briefcase" | "search" | "check" | "clock";

export function EmptyArt({ kind, size = 132 }: { kind: EmptyArtKind; size?: number }) {
  const uid = useId().replace(/:/g, "");
  return (
    <div className="cfx-empty-art" style={{ width: size, height: size * 0.82 }} aria-hidden="true">
      <svg viewBox="0 0 160 130" width="100%" height="100%" fill="none">
        {/* soft blob backdrop */}
        <path
          className="cfx-blob"
          d="M80 12c26 0 52 10 60 34s-4 50-26 62-52 12-74 0S6 70 14 46 54 12 80 12Z"
          fill={kind === "wallet" || kind === "check" ? "#fff1dc" : kind === "chat" || kind === "bell" ? "#fde4fa" : "#ece8ff"}
        />
        {kind === "calendar" && (
          <g className="cfx-float-a">
            <rect x="46" y="34" width="68" height="62" rx="12" fill="#fff" stroke={C.ink} strokeWidth="2.5" />
            <path d="M46 52h68" stroke={C.ink} strokeWidth="2.5" />
            <rect x="46" y="34" width="68" height="18" rx="12" fill={C.lav} stroke={C.ink} strokeWidth="2.5" />
            <path d="M62 28v12M98 28v12" stroke={C.ink} strokeWidth="3" strokeLinecap="round" />
            {[0, 1, 2].map((c) => [0, 1].map((r) => <rect key={`${c}${r}`} x={56 + c * 18} y={60 + r * 16} width="11" height="9" rx="3" fill={c === 1 && r === 0 ? C.orange : "#ece8ff"} />))}
          </g>
        )}
        {(kind === "briefcase" || kind === "search") && (
          <g className="cfx-float-a">
            <rect x="42" y="46" width="76" height="52" rx="12" fill={C.orange} stroke={C.ink} strokeWidth="2.5" />
            <path d="M66 46v-6a6 6 0 016-6h16a6 6 0 016 6v6" stroke={C.ink} strokeWidth="2.5" />
            <path d="M42 66h76" stroke={C.ink} strokeWidth="2.5" />
            <rect x="72" y="60" width="16" height="12" rx="4" fill="#fff" stroke={C.ink} strokeWidth="2.5" />
          </g>
        )}
        {kind === "search" && (
          <g className="cfx-float-b">
            <circle cx="112" cy="40" r="15" fill={C.sky} fillOpacity=".7" stroke={C.ink} strokeWidth="2.5" />
            <path d="M123 51l10 10" stroke={C.ink} strokeWidth="4" strokeLinecap="round" />
          </g>
        )}
        {kind === "chat" && (
          <>
            <g className="cfx-float-a">
              <path d="M44 36h58a12 12 0 0112 12v22a12 12 0 01-12 12H72l-14 12V82H44a12 12 0 01-12-12V48a12 12 0 0112-12z" fill="#fff" stroke={C.ink} strokeWidth="2.5" strokeLinejoin="round" />
              <circle className="cfx-dot d1" cx="56" cy="59" r="4.5" fill={C.ink} />
              <circle className="cfx-dot d2" cx="73" cy="59" r="4.5" fill={C.ink} />
              <circle className="cfx-dot d3" cx="90" cy="59" r="4.5" fill={C.ink} />
            </g>
            <g className="cfx-float-b">
              <path d="M104 74h26a10 10 0 0110 10v8a10 10 0 01-10 10h-2v9l-10-9h-14a10 10 0 01-10-10v-8a10 10 0 0110-10z" fill={C.pink} stroke={C.ink} strokeWidth="2.5" strokeLinejoin="round" />
            </g>
          </>
        )}
        {kind === "wallet" && (
          <>
            <g className="cfx-float-a">
              <rect x="38" y="44" width="80" height="54" rx="12" fill={C.ink} />
              <rect x="92" y="62" width="30" height="18" rx="9" fill={C.lav} />
              <circle cx="102" cy="71" r="4" fill={C.ink} />
            </g>
            <g className="cfx-coin">
              <Orb id={`${uid}c1`} cx={66} cy={34} r={14} from={C.yellow} to={C.orangeDeep} />
              <text x="66" y="39" textAnchor="middle" fontFamily="Inter, sans-serif" fontWeight="800" fontSize="13" fill={C.ink}>₹</text>
            </g>
          </>
        )}
        {kind === "bell" && (
          <g className="cfx-ring-bell" style={{ transformOrigin: "80px 30px" }}>
            <path d="M56 88c5-8 5-18 5-30a19 19 0 0138 0c0 12 0 22 5 30z" fill={C.orange} stroke={C.ink} strokeWidth="2.5" strokeLinejoin="round" />
            <circle cx="80" cy="96" r="7" fill={C.ink} />
          </g>
        )}
        {kind === "check" && (
          <g className="cfx-float-a">
            <circle cx="80" cy="66" r="32" fill={C.lav} stroke={C.ink} strokeWidth="2.5" />
            <path className="cfx-draw" pathLength={1} d="M66 66l10 10 20-22" stroke={C.ink} strokeWidth="5" strokeLinecap="round" strokeLinejoin="round" />
          </g>
        )}
        {kind === "clock" && (
          <g className="cfx-float-a">
            <circle cx="80" cy="66" r="32" fill="#fff" stroke={C.ink} strokeWidth="2.5" />
            <circle cx="80" cy="66" r="24" fill={C.sky} fillOpacity=".55" />
            <path className="cfx-hand" style={{ transformOrigin: "80px 66px" }} d="M80 66V48" stroke={C.ink} strokeWidth="3.5" strokeLinecap="round" />
            <path d="M80 66h12" stroke={C.ink} strokeWidth="3.5" strokeLinecap="round" />
            <circle cx="80" cy="66" r="3.5" fill={C.ink} />
          </g>
        )}
        {/* shared confetti */}
        <circle className="cfx-float-b" cx="26" cy="30" r="6" fill={C.sky} stroke={C.ink} strokeWidth="2" />
        <path className="cfx-float-a" d="M128 20l4 8 8 4-8 4-4 8-4-8-8-4 8-4z" fill={C.ink} />
        <path d="M18 108c6-6 10-6 16 0s10 6 16 0" stroke={C.ink} strokeWidth="2.5" strokeLinecap="round" strokeOpacity=".5" />
      </svg>
    </div>
  );
}

/** Mini bar chart: one bar per day, grows in on mount. */
export function MiniBars({ values, labels, highlight }: { values: number[]; labels: string[]; highlight: number }) {
  const max = Math.max(1, ...values);
  return (
    <div className="cfx-bars" role="img" aria-label={`Booking requests: ${values.join(", ")}`}>
      {values.map((v, i) => (
        <span key={i} className={i === highlight ? "is-today" : ""}>
          <i style={{ height: `${Math.max(10, (v / max) * 100)}%`, animationDelay: `${120 + i * 45}ms` }} className={v ? "has" : ""} />
          <small>{labels[i]}</small>
        </span>
      ))}
    </div>
  );
}

/** Ticks once a minute so countdowns stay fresh. */
export function useNow(intervalMs = 30_000) {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const t = window.setInterval(() => setNow(Date.now()), intervalMs);
    return () => window.clearInterval(t);
  }, [intervalMs]);
  return now;
}


/** Home hero sculpture piece: a camera on a tripod, shaded like the clay rings and blocks. */
export function ClayTripodCamera() {
  const uid = useId().replace(/:/g, "");
  return (
    <svg className="cx-tripod" viewBox="0 0 110 150" width="110" height="150" aria-hidden="true">
      <defs>
        <linearGradient id={`${uid}body`} x1="0" y1="0" x2="0.9" y2="1">
          <stop offset="0" stopColor="#737981" />
          <stop offset="0.55" stopColor="#3c4148" />
          <stop offset="1" stopColor="#24282d" />
        </linearGradient>
        <linearGradient id={`${uid}leg`} x1="0" y1="0" x2="1" y2="0">
          <stop offset="0" stopColor="#5a5f66" />
          <stop offset="0.5" stopColor="#9aa0a7" />
          <stop offset="1" stopColor="#3a3e44" />
        </linearGradient>
        <radialGradient id={`${uid}ring`} cx="40%" cy="35%" r="70%">
          <stop offset="0" stopColor="#6d737b" />
          <stop offset="1" stopColor="#1c1f24" />
        </radialGradient>
        <radialGradient id={`${uid}glass`} cx="38%" cy="34%" r="70%">
          <stop offset="0" stopColor="#5a6fae" />
          <stop offset="0.45" stopColor="#1d2742" />
          <stop offset="1" stopColor="#07090e" />
        </radialGradient>
        <clipPath id={`${uid}lens`}>
          <circle cx="52" cy="41" r="12" />
        </clipPath>
      </defs>
      {/* tripod */}
      <g strokeLinecap="round">
        <path d="M50 76L18 146" stroke={`url(#${uid}leg)`} strokeWidth="6" />
        <path d="M50 76L84 146" stroke={`url(#${uid}leg)`} strokeWidth="6" />
        <path d="M50 76L50 148" stroke="#4a4f56" strokeWidth="5" />
        <path d="M33 112h35" stroke="#5a5f66" strokeWidth="3" />
      </g>
      <rect x="39" y="64" width="22" height="13" rx="4" fill={`url(#${uid}body)`} />
      {/* camera body */}
      <g className="cx-cam-body">
        <rect x="22" y="3" width="30" height="16" rx="7" fill={`url(#${uid}body)`} />
        <rect x="8" y="12" width="84" height="54" rx="17" fill={`url(#${uid}body)`} />
        <rect x="12" y="15" width="76" height="20" rx="12" fill="#fff" fillOpacity=".12" />
        <circle cx="52" cy="41" r="20" fill={`url(#${uid}ring)`} />
        <circle cx="52" cy="41" r="15.5" fill="#121418" />
        <circle cx="52" cy="41" r="12" fill={`url(#${uid}glass)`} />
        <g clipPath={`url(#${uid}lens)`}>
          <rect className="cx-glint" x="30" y="20" width="8" height="44" fill="#fff" fillOpacity=".55" transform="rotate(28 52 41)" />
        </g>
        <ellipse cx="47" cy="36" rx="4" ry="2.6" fill="#fff" fillOpacity=".75" transform="rotate(-30 47 36)" />
        <circle className="cx-tally" cx="80" cy="23" r="3.6" fill="#ff3b30" />
      </g>
    </svg>
  );
}

/** Hero sculpture piece: a script on a clipboard, clay-shaded, a highlighter swiping a line. */
export function ClayScriptPad() {
  const uid = useId().replace(/:/g, "");
  return (
    <svg className="cx-script" viewBox="0 0 86 104" width="86" height="104" aria-hidden="true">
      <defs>
        <linearGradient id={`${uid}board`} x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stopColor="#d8cfd6" />
          <stop offset="0.55" stopColor="#a99ca6" />
          <stop offset="1" stopColor="#85787f" />
        </linearGradient>
        <linearGradient id={`${uid}paper`} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#ffffff" />
          <stop offset="1" stopColor="#ece8f2" />
        </linearGradient>
        <linearGradient id={`${uid}clip`} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#d9dde2" />
          <stop offset="0.5" stopColor="#8d939b" />
          <stop offset="1" stopColor="#5d636b" />
        </linearGradient>
      </defs>
      <rect x="4" y="10" width="78" height="92" rx="16" fill={`url(#${uid}board)`} />
      <rect x="8" y="12" width="70" height="26" rx="12" fill="#fff" fillOpacity=".25" />
      <rect x="14" y="22" width="58" height="72" rx="7" fill={`url(#${uid}paper)`} />
      <rect className="cx-hilite" x="19" y="44" width="40" height="7" rx="3" fill="#ffe03d" fillOpacity=".85" />
      <g stroke="#2b2f35" strokeLinecap="round" strokeOpacity=".55">
        <path d="M21 34h22" strokeWidth="3" strokeOpacity=".85" />
        <path d="M21 47.5h34M21 58h40M21 68h28M21 78h36" strokeWidth="2.2" />
      </g>
      <rect x="28" y="3" width="30" height="16" rx="6" fill={`url(#${uid}clip)`} />
      <rect x="36" y="6" width="14" height="5" rx="2.5" fill="#4a4f56" />
    </svg>
  );
}

/** Hero sculpture piece: a clip-on shirt mic (lavalier) with a curled cable. */
export function ClayLavMic() {
  const uid = useId().replace(/:/g, "");
  return (
    <svg className="cx-lav" viewBox="0 0 80 84" width="80" height="84" aria-hidden="true">
      <defs>
        <radialGradient id={`${uid}head`} cx="36%" cy="30%" r="75%">
          <stop offset="0" stopColor="#6b7178" />
          <stop offset="0.6" stopColor="#2b2f35" />
          <stop offset="1" stopColor="#15171b" />
        </radialGradient>
        <linearGradient id={`${uid}clip`} x1="0" y1="0" x2="1" y2="0">
          <stop offset="0" stopColor="#6c727a" />
          <stop offset="0.5" stopColor="#dfe3e8" />
          <stop offset="1" stopColor="#7d838b" />
        </linearGradient>
        <pattern id={`${uid}mesh`} width="3.4" height="3.4" patternUnits="userSpaceOnUse">
          <circle cx="1.7" cy="1.7" r="0.75" fill="#fff" fillOpacity=".18" />
        </pattern>
      </defs>
      {/* cable */}
      <path d="M40 50c0 10-14 8-14 18s16 10 22 4 6-14 16-12 10 14 10 22" fill="none" stroke="#1d2025" strokeWidth="4" strokeLinecap="round" />
      <path d="M40 50c0 10-14 8-14 18s16 10 22 4 6-14 16-12 10 14 10 22" fill="none" stroke="#fff" strokeOpacity=".18" strokeWidth="1.4" strokeLinecap="round" transform="translate(-1 -1)" />
      {/* clip */}
      <rect x="31" y="34" width="18" height="18" rx="4" fill={`url(#${uid}clip)`} />
      <path d="M34 40h12" stroke="#4a4f56" strokeWidth="1.6" strokeLinecap="round" />
      {/* capsule */}
      <rect x="27" y="6" width="26" height="32" rx="13" fill={`url(#${uid}head)`} />
      <rect x="27" y="6" width="26" height="32" rx="13" fill={`url(#${uid}mesh)`} />
      <ellipse cx="34" cy="13" rx="3.5" ry="5.5" fill="#fff" fillOpacity=".35" transform="rotate(-18 34 13)" />
      {/* voice */}
      <g className="cx-voice" fill="none" stroke="#fff" strokeWidth="2.2" strokeLinecap="round">
        <path d="M60 14c3 3 3 9 0 12" />
        <path d="M66 10c5 5 5 15 0 20" />
      </g>
    </svg>
  );
}
