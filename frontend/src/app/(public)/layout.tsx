export default function PublicLayout({ children }: LayoutProps<"/">) {
  return (
    <>
      <header className="bg-navy px-6 py-4">
        <span className="font-heading text-xl font-extrabold text-white">
          AgiPuls
        </span>
      </header>
      <main className="flex-1 px-6 py-8">{children}</main>
    </>
  );
}
