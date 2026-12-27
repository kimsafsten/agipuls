"use client";

import { useEffect, useId, useRef, useState, type FocusEvent, type ReactNode } from "react";
import { useMediaQuery } from "@/lib/useMediaQuery";

// A small "i" button that explains something that is not worth room on the screen all the time. With a mouse
// the text shows on hover and focus, like a tooltip. On a tablet or a phone it is a box that a tap opens and
// closes. It is decided by the input type and not by the width of the screen: a small laptop has a mouse, and a
// big tablet doesn't.
export default function InfoHint({
  label,
  children,
  id,
  align = "left",
  className = "",
}: {
  label: string; // names the button, e.g. "Förklaring: flytta hundar"
  children: ReactNode; // the explanation
  id?: string; // lets another control point at the text with aria-describedby
  align?: "left" | "right"; // the side of the button that the box lines up with, so it stays on the screen
  className?: string;
}) {
  const generatedId = useId();
  const textId = id ?? generatedId;
  const canHover = useMediaQuery("(hover: hover)");
  const [open, setOpen] = useState(false);
  const wrapperRef = useRef<HTMLSpanElement>(null);

  // Escape and a tap outside close it, wherever the focus is.
  useEffect(() => {
    if (!open) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") setOpen(false);
    };
    const onPointerDown = (event: PointerEvent) => {
      if (!wrapperRef.current?.contains(event.target as Node)) setOpen(false);
    };
    document.addEventListener("keydown", onKeyDown);
    document.addEventListener("pointerdown", onPointerDown);
    return () => {
      document.removeEventListener("keydown", onKeyDown);
      document.removeEventListener("pointerdown", onPointerDown);
    };
  }, [open]);

  // Hover and focus only open it with a mouse. On a touch screen a tap focuses the button too, which would
  // open it just before the click closes it again.
  const hoverHandlers = canHover
    ? {
        onPointerEnter: () => setOpen(true),
        onPointerLeave: () => setOpen(false),
        onFocus: () => setOpen(true),
        // Not while the focus moves within it, from the button to the text.
        onBlur: (event: FocusEvent) => {
          if (!event.currentTarget.contains(event.relatedTarget)) setOpen(false);
        },
      }
    : {};

  return (
    <span ref={wrapperRef} className={`relative inline-flex ${className}`} {...hoverHandlers}>
      <button
        type="button"
        aria-label={label}
        aria-describedby={textId}
        aria-expanded={open}
        // Only a tap toggles it; with a mouse it follows the hover and the focus.
        onClick={canHover ? undefined : () => setOpen((value) => !value)}
        className="inline-flex h-11 w-11 items-center justify-center rounded-full focus-visible:outline-2 focus-visible:outline-purple"
      >
        <span
          aria-hidden="true"
          className="flex h-6 w-6 items-center justify-center rounded-full border border-gray-500 font-heading text-sm font-bold text-gray-700"
        >
          i
        </span>
      </button>
      {/* Always in the page, so that aria-describedby finds the text while the box is closed. */}
      <span
        id={textId}
        role="tooltip"
        hidden={!open}
        className={`absolute top-full z-20 mt-1 w-64 max-w-[80vw] rounded border bg-white p-3 text-sm text-gray-800 shadow-lg ${
          align === "right" ? "right-0" : "left-0"
        }`}
      >
        {children}
      </span>
    </span>
  );
}
