import { getAppOrigin } from "@/lib/app-url";
import type { Metadata } from "next";
import { Geist, Geist_Mono } from "next/font/google";
import "./globals.css";
import Provider from "@/provider/Provider";
import { TRPCProvider } from "@/trpc/provider";
import { NuqsAdapter } from "nuqs/adapters/next/app";

const geistSans = Geist({ subsets: ["latin"], variable: "--font-geist-sans" });
const geistMono = Geist_Mono({
  subsets: ["latin"],
  variable: "--font-geist-mono",
});

/** Supply the product icon unless a branded portal overrides it. */
export async function generateMetadata(): Promise<Metadata> {
  // Determine plan tier from session context (defaults to starter for unauthenticated pages)
  let isStarter = true;
  try {
    const { getSessionContext } = await import("@/lib/auth/session");
    const session = await getSessionContext();
    if (session?.orgId) {
      const { createDrizzleClient } = await import("@/db/createDrizzleClient");
      const { organizations } = await import("@/db/schema");
      const { eq } = await import("drizzle-orm");
      const db = await createDrizzleClient();
      const org = await db.query.organizations.findFirst({
        where: eq(organizations.id, session.orgId),
        columns: { plan: true },
      });
      isStarter = !org?.plan || org.plan === "starter";
    }
  } catch {
    // Unauthenticated pages — default to starter behavior
  }

  const base =
    "Manage your client projects, invoices, and file approvals - all in one place.";
  const description = isStarter ? `${base} Powered by ClientSpace.` : base;

  const appUrl = getAppOrigin();

  return {
    title: {
      template: "%s | ClientSpace",
      default: "ClientSpace - Client Portal & Project Management",
    },
    description,
    icons: { icon: "/favicon.ico" },
    metadataBase: new URL(appUrl),
    openGraph: {
      title: "ClientSpace",
      description:
        "Client portal and project management for freelancers and agencies.",
      url: appUrl,
      siteName: "ClientSpace",
      type: "website",
      images: [
        { url: "/og-image.png", width: 1200, height: 630, alt: "ClientSpace" },
      ],
    },
    twitter: {
      card: "summary_large_image",
      images: ["/og-image.png"],
      title: "ClientSpace",
      description:
        "Client portal and project management for freelancers and agencies.",
    },
    robots: {
      index: false,
      follow: false,
    },
  };
}

export default function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <html
      className={`${geistSans.variable} ${geistMono.variable}`}
      lang="en"
      suppressHydrationWarning
    >
      <body className="bg-background text-foreground h-full min-h-screen w-full font-sans antialiased">
        <NuqsAdapter>
          <TRPCProvider>
            <Provider>{children}</Provider>
          </TRPCProvider>
        </NuqsAdapter>
      </body>
    </html>
  );
}
