"use client";

import { useEffect, useRef } from "react";

let activeModalLocks = 0;
let previousBodyOverflow = "";

/**
 * Handles Escape key closing and body scroll lock for modals/drawers.
 * Safe with nested modals via reference counting.
 */
export function useModalBehavior(
  open: boolean,
  onClose: () => void,
  options?: { disabled?: boolean; lockScroll?: boolean }
) {
  const onCloseRef = useRef(onClose);
  onCloseRef.current = onClose;
  const disabled = Boolean(options?.disabled);
  const lockScroll = options?.lockScroll !== false;

  useEffect(() => {
    if (!open || !lockScroll) return;
    if (activeModalLocks === 0) {
      previousBodyOverflow = document.body.style.overflow;
      document.body.style.overflow = "hidden";
    }
    activeModalLocks += 1;

    return () => {
      activeModalLocks = Math.max(0, activeModalLocks - 1);
      if (activeModalLocks === 0) {
        document.body.style.overflow = previousBodyOverflow;
      }
    };
  }, [open, lockScroll]);

  useEffect(() => {
    if (!open || disabled) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.preventDefault();
        onCloseRef.current();
      }
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [open, disabled]);
}
