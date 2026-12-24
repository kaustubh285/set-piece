import { useEffect, useRef } from "react";

const typing = (t: EventTarget | null) => {
  const el = t as HTMLElement | null;
  return !!el && (el.tagName === "INPUT" || el.tagName === "TEXTAREA" || el.tagName === "SELECT" || el.isContentEditable);
};

/**
 * The one action key. Space runs `fn`, so there is a single "go on" button on every screen.
 * It ignores key repeat and text fields, and waits `delay` ms after it appears so a double tap
 * cannot skip a screen the player has not read. A focused button is blurred first, because a
 * browser would otherwise also click it.
 */
export function useSpace(fn: () => void, enabled = true, delay = 0) {
  const ref = useRef(fn);
  ref.current = fn;
  useEffect(() => {
    if (!enabled) return;
    let armed = delay === 0;
    const timer = delay > 0 ? setTimeout(() => { armed = true; }, delay) : undefined;
    const down = (e: KeyboardEvent) => {
      if (e.code !== "Space" || typing(e.target)) return;
      e.preventDefault();
      if (e.repeat || !armed) return;
      (document.activeElement as HTMLElement | null)?.blur?.();
      ref.current();
    };
    const up = (e: KeyboardEvent) => {
      if (e.code === "Space" && !typing(e.target)) e.preventDefault();
    };
    window.addEventListener("keydown", down);
    window.addEventListener("keyup", up);
    return () => {
      if (timer) clearTimeout(timer);
      window.removeEventListener("keydown", down);
      window.removeEventListener("keyup", up);
    };
  }, [enabled, delay]);
}
