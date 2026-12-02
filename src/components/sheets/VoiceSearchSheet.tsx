import { useEffect, useState } from "react";
import { createPortal } from "react-dom";
import { Icon } from "../../lib/icons";
import { useOrbitOverlay } from "../../lib/useOrbitOverlay";

type VoicePhase = "idle" | "listening" | "transcribing" | "done";

const SAMPLE_LINES = [
  "Find fashion creators in Mumbai available this week",
  "Show UGC creators under ₹20K",
  "Book a reel with Aarohi for Summer Edit",
];

export function VoiceSearchSheet({
  onClose,
  onApply,
}: {
  onClose: () => void;
  onApply?: (transcript: string) => void;
}) {
  useOrbitOverlay();
  const [phase, setPhase] = useState<VoicePhase>("idle");
  const [transcript, setTranscript] = useState("");
  const [level, setLevel] = useState(0);

  useEffect(() => {
    if (phase !== "listening") return;
    const pulse = window.setInterval(() => {
      setLevel(0.25 + Math.random() * 0.75);
    }, 120);
    const stop = window.setTimeout(() => {
      setPhase("transcribing");
      setLevel(0);
    }, 2400);
    return () => {
      window.clearInterval(pulse);
      window.clearTimeout(stop);
    };
  }, [phase]);

  useEffect(() => {
    if (phase !== "transcribing") return;
    const timer = window.setTimeout(() => {
      setTranscript(SAMPLE_LINES[Math.floor(Math.random() * SAMPLE_LINES.length)]);
      setPhase("done");
    }, 1100);
    return () => window.clearTimeout(timer);
  }, [phase]);

  const startListening = () => {
    setTranscript("");
    setPhase("listening");
  };

  return createPortal(
    <div className="sheet-layer voice-search-layer" onClick={onClose}>
      <div className="bottom-sheet voice-search-sheet" onClick={(e) => e.stopPropagation()}>
        <div className="sheet-handle" />
        <header>
          <div>
            <span>VOICE SEARCH</span>
            <h2>Speak your search</h2>
          </div>
          <button type="button" onClick={onClose} aria-label="Close voice search">
            <Icon name="close" size={16} />
          </button>
        </header>

        <div className="voice-search-body">
          <p className="voice-search-hint">
            {phase === "idle" && "Tap the mic and describe the creators you need."}
            {phase === "listening" && "Listening… keep speaking."}
            {phase === "transcribing" && "Transcribing your voice…"}
            {phase === "done" && "Here’s what we heard. Edit or search."}
          </p>

          <div className={`voice-orb ${phase}`}>
            <button
              type="button"
              className="voice-orb-btn"
              onClick={startListening}
              aria-label={phase === "listening" ? "Listening" : "Start voice search"}
              disabled={phase === "listening" || phase === "transcribing"}
            >
              <Icon name="mic" size={28} />
            </button>
            <div className="voice-waves" aria-hidden>
              {[0, 1, 2, 3, 4].map((i) => (
                <i
                  key={i}
                  style={{
                    height: phase === "listening" ? `${18 + level * (10 + i * 8)}px` : "10px",
                  }}
                />
              ))}
            </div>
          </div>

          <label>TRANSCRIPT</label>
          <textarea
            value={transcript}
            onChange={(e) => setTranscript(e.target.value)}
            placeholder="Your spoken search will appear here…"
            rows={3}
            readOnly={phase === "listening" || phase === "transcribing"}
          />

          <div className="voice-search-suggestions">
            {SAMPLE_LINES.map((line) => (
              <button
                type="button"
                key={line}
                onClick={() => {
                  setTranscript(line);
                  setPhase("done");
                }}
              >
                {line}
              </button>
            ))}
          </div>
        </div>

        <div className="voice-search-actions">
          <button type="button" onClick={onClose}>
            Cancel
          </button>
          <button
            type="button"
            className="primary"
            disabled={!transcript.trim()}
            onClick={() => {
              onApply?.(transcript.trim());
              onClose();
            }}
          >
            Search
          </button>
        </div>
      </div>
    </div>,
    document.body,
  );
}
