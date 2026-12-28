import type { Metadata } from "next";
import { Navbar } from "@/components/landing/Navbar";
import { Footer } from "@/components/landing/Footer";

/** Allow search indexing for the public site on production deployments. */
export function generateMetadata(): Metadata {
  return process.env.VERCEL_ENV === "production"
    ? { robots: { index: true, follow: true } }
    : {};
}

export default function MarketingLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <div className="landing [&_section_h2:focus-visible]:outline-ring flex min-h-screen flex-col [&_section]:scroll-mt-16 [&_section_h2:focus-visible]:outline-2 [&_section_h2:focus-visible]:outline-offset-2">
      <Navbar />
      <main className="flex-1">{children}</main>
      <Footer />
    </div>
  );
}
