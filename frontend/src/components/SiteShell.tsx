import LogoutButton from "@/components/LogoutButton";

export default function SiteShell({
  title,
  children,
}: {
  title: string;
  children: React.ReactNode;
}) {
  return (
    <>
      {/* The minimum height keeps the header from jumping when the button appears. */}
      <header className="print:hidden flex min-h-15 items-center justify-between gap-4 bg-navy px-6 py-2">
        <span className="font-heading text-xl font-extrabold text-white">
          {title}
        </span>
        <LogoutButton />
      </header>
      <main className="flex-1 px-6 py-8">{children}</main>
    </>
  );
}
