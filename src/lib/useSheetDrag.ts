import { useEffect, useRef, useState } from "react";

const EXPAND_AT = 40; // px up to go full screen
const SHRINK_AT = 70; // px down (from full screen, at the top of the content) to go back to a sheet
const CLOSE_AT = 120; // px down (as a sheet) to dismiss

/**
 * Bottom-sheet gestures: swipe up → full screen, swipe down at the top → back to a sheet,
 * swipe down again → close. Content scrolls normally once the sheet is full screen.
 * Uses native non-passive touch listeners so the drag can stop the page from scrolling.
 */
export function useSheetDrag<T extends HTMLElement>(onClose: () => void) {
  // A callback ref, so the gestures attach even when the sheet mounts after the hook (it often renders later).
  const [el, ref] = useState<T | null>(null);
  const [expanded, setExpanded] = useState(false);
  const expandedRef = useRef(expanded);
  expandedRef.current = expanded;
  const closeRef = useRef(onClose);
  closeRef.current = onClose;

  useEffect(() => {
    if (!el) {
      setExpanded(false); // next time it opens, it opens as a sheet
      return;
    }
    let y0 = 0;
    let dy = 0;
    let startH = 0;
    let mode: "" | "expand" | "down" | "scroll" = "";

    const reset = () => {
      el.style.transition = "";
      el.style.translate = "";
      el.style.height = "";
      el.style.maxHeight = "";
    };
    const start = (e: TouchEvent) => {
      y0 = e.touches[0].clientY;
      dy = 0;
      mode = "";
      startH = el.getBoundingClientRect().height;
    };
    const move = (e: TouchEvent) => {
      dy = e.touches[0].clientY - y0;
      if (!mode) {
        if (Math.abs(dy) < 6) return;
        if (!expandedRef.current && dy < 0) mode = "expand";
        else if (dy > 0 && el.scrollTop <= 0) mode = "down";
        else mode = "scroll";
      }
      if (mode === "scroll") return;
      e.preventDefault();
      el.style.transition = "none";
      if (mode === "expand") {
        const h = Math.min(window.innerHeight, startH - dy);
        el.style.maxHeight = "none";
        el.style.height = `${h}px`;
      } else {
        el.style.translate = `0 ${Math.max(0, dy)}px`;
      }
    };
    const end = () => {
      const m = mode;
      mode = "";
      reset();
      if (m === "expand" && dy <= -EXPAND_AT) setExpanded(true);
      else if (m === "down") {
        if (expandedRef.current && dy >= SHRINK_AT) setExpanded(false);
        else if (!expandedRef.current && dy >= CLOSE_AT) closeRef.current();
      }
    };

    el.addEventListener("touchstart", start, { passive: true });
    el.addEventListener("touchmove", move, { passive: false });
    el.addEventListener("touchend", end);
    el.addEventListener("touchcancel", end);
    return () => {
      el.removeEventListener("touchstart", start);
      el.removeEventListener("touchmove", move);
      el.removeEventListener("touchend", end);
      el.removeEventListener("touchcancel", end);
    };
  }, [el]);

  return { ref, expanded, setExpanded };
}
