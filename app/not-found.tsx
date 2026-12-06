import Link from 'next/link';

export default function NotFound() {
  return (
    <main className="min-h-screen flex flex-col items-center justify-center p-6 bg-light-background dark:bg-dark-background text-light-on-surface dark:text-dark-on-surface text-center gap-4">
      <h1 className="font-headline text-[32px] leading-[38px] font-bold">
        Хуудас олдсонгүй
      </h1>
      <p className="text-[14px] text-light-on-surface-variant dark:text-dark-on-surface-variant max-w-md">
        Таны хайсан хуудас байхгүй эсвэл шилжсэн байна.
      </p>
      <Link
        href="/"
        className="px-4 py-2 rounded-[10px] bg-primary text-on-primary text-[14px] font-semibold hover:bg-primary/90 transition-colors"
      >
        Самбар руу буцах
      </Link>
    </main>
  );
}
