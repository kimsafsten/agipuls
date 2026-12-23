// A grey placeholder shaped like what is about to load, so the page does not jump when it arrives.
// The bars are decoration; screen readers hear the label instead, and the pulse stops for visitors
// who have asked their system for less motion.
export default function Skeleton({
  rows = 3,
  heading = false,
  label = "Laddar…",
  className,
}: {
  // How many rows the real content is likely to have, about as tall as a link in a list.
  rows?: number;
  // A bar above the rows, for a page that starts with a title.
  heading?: boolean;
  label?: string;
  className?: string;
}) {
  return (
    <div role="status" className={className}>
      <span className="sr-only">{label}</span>
      <div aria-hidden="true" className="space-y-2 motion-safe:animate-pulse">
        {heading && <div className="mb-4 h-8 w-2/3 rounded bg-gray-200" />}
        {Array.from({ length: rows }, (_, i) => (
          <div key={i} className="h-12 rounded bg-gray-200" />
        ))}
      </div>
    </div>
  );
}
