// Shared class names for buttons and links that look like buttons, so the pages agree on size,
// emphasis and focus. Every target is at least 44 px high (min-h-11), the size WCAG 2.5.5 and
// Apple's guidelines ask for on a touch screen, and every one has a visible focus outline.

// A page has one main action at a time. Make it filled, and everything else outlined.
export const PRIMARY_BUTTON_CLASS =
  "inline-flex min-h-11 items-center rounded bg-purple px-4 py-2 font-medium text-white hover:bg-purple/90 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-purple";

export const SECONDARY_BUTTON_CLASS =
  "inline-flex min-h-11 items-center rounded border border-purple bg-white px-4 py-2 font-medium text-purple hover:bg-purple/5 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-purple";

// Red outline that fills on hover, for an action that cannot be undone.
export const DANGER_BUTTON_CLASS =
  "inline-flex min-h-11 items-center rounded border border-red-700 bg-white px-4 py-2 font-medium text-red-700 hover:bg-red-700 hover:text-white focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-red-700";

// Text buttons inside a list: small type, but still a full-height target for a finger.
export const TEXT_BUTTON_CLASS =
  "inline-flex min-h-11 items-center rounded px-2 text-sm text-purple hover:underline disabled:no-underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-purple";

// The same, for a text button that removes something.
export const TEXT_DANGER_BUTTON_CLASS =
  "inline-flex min-h-11 items-center rounded px-2 text-sm text-red-700 hover:underline disabled:no-underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-red-700";

// The actions of a start list and of its awards. Compact in width, but a full-height target. Add the
// colours at the call site: bg-purple text-white, bg-navy text-white, or border for the quiet one.
export const COMPACT_BUTTON_CLASS =
  "inline-flex min-h-11 items-center rounded px-3 text-sm font-medium focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-purple disabled:cursor-not-allowed disabled:opacity-40";

// A small choice among a few, such as which size to add.
export const CHIP_BUTTON_CLASS =
  "inline-flex min-h-11 min-w-11 items-center justify-center rounded border border-purple bg-white px-3 text-sm text-purple hover:bg-purple hover:text-white focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-purple";

// Grey until hovered, so a page full of delete icons does not read as a page full of warnings.
// 44 px in both directions: on a tablet the icon sits next to the row that opens the start list,
// and a smaller target is easy to hit by mistake.
export const DELETE_ICON_BUTTON_CLASS =
  "inline-flex min-h-11 min-w-11 items-center justify-center rounded text-gray-500 hover:bg-red-50 hover:text-red-700 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-red-700";
