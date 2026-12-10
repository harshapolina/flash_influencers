import { useEffect, useRef, useState } from "react";
import "./splashVideo.css";

const SEEN_KEY = "orbitly.splashSeen";
/** Longest the splash may stay up if the video stalls (it runs 6.3 s). */
const MAX_MS = 9000;
const FADE_MS = 400;
/** A blank white poster: without it Android WebView shows its grey play-button placeholder before the first frame. */
const BLANK_POSTER =
  "data:image/svg+xml;charset=utf-8," + encodeURIComponent("<svg xmlns=\"http://www.w3.org/2000/svg\" width=\"1\" height=\"1\"><rect width=\"1\" height=\"1\" fill=\"#fff\"/></svg>");

const alreadySeen = () => {
  try {
    return sessionStorage.getItem(SEEN_KEY) === "1";
  } catch {
    return false;
  }
};

/**
 * The opening video, played once each time the app starts, over the app as it loads underneath.
 * Tap to skip. If the video can't play, it gets out of the way at once.
 */
export function SplashVideo() {
  const [phase, setPhase] = useState<"on" | "leaving" | "gone">(() => (alreadySeen() ? "gone" : "on"));
  const video = useRef<HTMLVideoElement>(null);
  const [started, setStarted] = useState(false);

  const finish = () => setPhase((p) => (p === "on" ? "leaving" : p));

  useEffect(() => {
    if (phase !== "on") return;
    try {
      sessionStorage.setItem(SEEN_KEY, "1");
    } catch {
      /* private mode: plays again next load, that's fine */
    }
    const v = video.current;
    v?.play()?.catch(() => setPhase("gone"));
    const t = window.setTimeout(finish, MAX_MS);
    return () => window.clearTimeout(t);
  }, [phase]);

  useEffect(() => {
    if (phase !== "leaving") return;
    const t = window.setTimeout(() => setPhase("gone"), FADE_MS);
    return () => window.clearTimeout(t);
  }, [phase]);

  if (phase === "gone") return null;

  return (
    <div className={`splash-video ${phase === "leaving" ? "leaving" : ""}`} onClick={finish} role="presentation">
      <video
        ref={video}
        src="/splash.mp4"
        poster={BLANK_POSTER}
        className={started ? "started" : ""}
        onPlaying={() => setStarted(true)}
        muted
        autoPlay
        playsInline
        preload="auto"
        disablePictureInPicture
        onEnded={finish}
        onError={() => setPhase("gone")}
      />
    </div>
  );
}
