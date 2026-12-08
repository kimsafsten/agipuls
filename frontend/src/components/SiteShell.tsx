export default function SiteShell({
  title,
  children,
}: {
  title: string;
  children: React.ReactNode;
}) {
  return (
    <>
      <header className="print:hidden bg-navy px-6 py-4">
        <span className="font-heading text-xl font-extrabold text-white">
          {title}
        </span>
      </header>
      <main className="flex-1 px-6 py-8">{children}</main>
    </>
  );
}
