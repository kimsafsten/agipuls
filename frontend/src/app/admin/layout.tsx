export default function AdminLayout({ children }: LayoutProps<"/admin">) {
  return (
    <>
      <header className="bg-navy px-6 py-4">
        <span className="font-heading text-xl font-extrabold text-white">
          AgiPuls Admin
        </span>
      </header>
      <main className="flex-1 px-6 py-8">{children}</main>
    </>
  );
}