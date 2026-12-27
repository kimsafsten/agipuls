import Logo from "@/components/Logo";
import SiteShell from "@/components/SiteShell";

// The page for when there is nothing to show: an unknown address or an error. It brings its own
// header, since these pages sit above the layouts that normally add it. Whoever uses it passes the
// way out as children, usually a button to try again and a link to the start page.
export default function StatusPage({
  heading,
  children,
  actions,
}: {
  heading: string;
  children: React.ReactNode;
  actions: React.ReactNode;
}) {
  return (
    <SiteShell title="AgiPuls" width="narrow">
      <Logo className="h-24 sm:h-32" />
      <h1 className="mt-6 font-heading text-3xl font-extrabold text-navy">{heading}</h1>
      <p className="mt-2 text-gray-700">{children}</p>
      <div className="mt-6 flex flex-wrap gap-3">{actions}</div>
    </SiteShell>
  );
}
