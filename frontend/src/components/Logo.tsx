import Image from "next/image";

// The full logo, for the light background of the pages. The file has a transparent background and
// is cut to the edges of the drawing. It is served as it is: the image optimizer would only make
// the Docker image depend on one more thing, for a file that is already the right size.
// It always sits at the top of a page, so it is loaded at once instead of when it scrolls near.
export default function Logo({ className = "" }: { className?: string }) {
  return (
    <Image
      src="/logo.png"
      alt="AgiPuls"
      width={800}
      height={516}
      unoptimized
      preload
      className={`block w-auto ${className}`}
    />
  );
}
