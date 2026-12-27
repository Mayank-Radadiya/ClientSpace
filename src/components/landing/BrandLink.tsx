import Link from "next/link";

export function BrandLink() {
  return (
    <Link
      href="/"
      className="inline-flex shrink-0 items-center gap-2 rounded-md text-base font-semibold tracking-tight"
    >
      <svg
        aria-hidden
        width="24"
        height="24"
        viewBox="0 0 12 12"
        fill="currentColor"
      >
        <rect width="5.4" height="5.4" rx="1.2" />
        <rect x="6.6" width="5.4" height="5.4" rx="1.2" opacity=".5" />
        <rect y="6.6" width="5.4" height="5.4" rx="1.2" opacity=".5" />
        <rect x="6.6" y="6.6" width="5.4" height="5.4" rx="1.2" />
      </svg>
      ClientSpace
    </Link>
  );
}
