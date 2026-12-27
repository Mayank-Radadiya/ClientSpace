import Link from "next/link";
import { BrandLink } from "./BrandLink";

const columns = [
  [
    "Product",
    [
      ["Features", "#features"],
      ["How it works", "#how-it-works"],
    ],
  ],
  [
    "Resources",
    [
      ["Plans", "#pricing"],
      ["FAQ", "#faq"],
    ],
  ],
  [
    "Account",
    [
      ["Sign in", "/login"],
      ["Sign up", "/sign-up"],
      ["Reset password", "/forgot-password"],
    ],
  ],
] as const;

export function Footer() {
  return (
    <footer className="bg-sidebar border-t">
      <div className="mx-auto grid max-w-7xl grid-cols-2 gap-8 px-6 py-12 md:grid-cols-[2fr_1fr_1fr_1fr] lg:px-12">
        <div className="col-span-2 md:col-span-1">
          <BrandLink />
          <p className="text-muted-foreground mt-3 max-w-xs text-sm leading-relaxed">
            A workspace for your projects and a branded portal for your clients.
          </p>
        </div>
        {columns.map(([heading, links]) => (
          <nav
            key={heading}
            aria-label={heading}
            className="flex flex-col items-start gap-3 text-sm"
          >
            <h2 className="font-semibold">{heading}</h2>
            {links.map(([label, href]) => (
              <Link
                key={href}
                href={href}
                className="text-muted-foreground hover:text-foreground hover:underline"
              >
                {label}
              </Link>
            ))}
          </nav>
        ))}
      </div>
    </footer>
  );
}
