export const CLASS_TYPES = [
  { value: 0, label: "A" },
  { value: 1, label: "B" },
  { value: 2, label: "C" },
];

export const CLASS_LEVELS = [
  { value: 0, label: "Blåbär" },
  { value: 1, label: "Hoppklass" },
  { value: 2, label: "Agilityklass" },
  { value: 3, label: "Hallon" },
  { value: 4, label: "Annat" },
];

export const ANNAT_LEVEL = 4;

// The level as shown to people; "Annat" classes go by the name the admin gave them.
export const levelLabel = (level: number, customLevelName: string) =>
  level === ANNAT_LEVEL ? customLevelName : (CLASS_LEVELS.find((l) => l.value === level)?.label ?? "");

// A class without its size, written level first and then type: "Blåbär A". Add the size after it for "Blåbär A S".
export const classGroupLabel = (type: number, level: number, customLevelName: string) =>
  `${levelLabel(level, customLevelName)} ${CLASS_TYPES.find((t) => t.value === type)?.label ?? ""}`;

// "label" is the short form used in class names; "name" is what it stands for.
export const SIZE_CATEGORIES = [
  { value: 0, label: "XS", name: "Extra small" },
  { value: 1, label: "S", name: "Small" },
  { value: 2, label: "M", name: "Medium" },
  { value: 3, label: "L", name: "Large" },
  { value: 4, label: "XL", name: "Extra large" },
];

export const CLASS_STATUSES = [
  { value: 0, label: "Utkast" },
  { value: 1, label: "Startlista publicerad" },
  { value: 2, label: "Pågår" },
  { value: 3, label: "Avslutad" },
];

export const CLASS_STATUS = { Draft: 0, StartListPublished: 1, Started: 2, Finished: 3 } as const;