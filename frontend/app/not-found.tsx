import Link from "next/link";

export default function NotFound() {
  return (
    <main className="mx-auto flex min-h-dvh max-w-2xl flex-col items-start justify-center gap-6 px-6">
      <h1 className="text-4xl text-green">Page not found</h1>
      <p>The address may be mistyped, or the page may have moved.</p>
      <Link className="rounded-md bg-green px-5 py-3 font-semibold text-white" href="/">
        Go to the homepage
      </Link>
    </main>
  );
}
