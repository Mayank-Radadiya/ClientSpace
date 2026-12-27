import { Navbar } from "@/components/landing/Navbar";
import { Footer } from "@/components/landing/Footer";

export default function MarketingLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <div className="landing flex min-h-screen flex-col [&_section]:scroll-mt-16">
      <Navbar />
      <main className="flex-1">{children}</main>
      <Footer />
    </div>
  );
}
