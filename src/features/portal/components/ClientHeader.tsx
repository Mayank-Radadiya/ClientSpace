import Image from "next/image";
import { PortalLogoutForm } from "./PortalLogoutForm";

interface ClientHeaderProps {
  /** Effective brand name: org.brandName ?? org.name */
  orgName: string;
  /** Public logo URL from Supabase Storage */
  orgLogoUrl?: string;
  /** Logged-in client's display name */
  clientName: string;
}

export function ClientHeader({
  orgName,
  orgLogoUrl,
  clientName,
}: ClientHeaderProps) {
  return (
    <header className="border-border bg-card border-b">
      {/* Leave room for the fixed mobile navigation button. */}
      <div className="mx-auto flex max-w-5xl items-center justify-between gap-3 py-4 pr-4 pl-16 md:pl-4">
        {/* Brand: logo image OR brand name as text */}
        <div className="flex min-w-0 items-center gap-3">
          {orgLogoUrl ? (
            /*
             * Explicit width/height prevents CLS (Cumulative Layout Shift).
             * max-height is controlled via className; width is auto so aspect ratio is preserved.
             * These props are required by next/image to compute the intrinsic size.
             */
            <Image
              src={orgLogoUrl}
              alt={orgName}
              width={120}
              height={32}
              className="h-8 w-auto max-w-[140px] object-contain"
              priority
            />
          ) : (
            <span
              className="text-foreground truncate text-xl font-medium"
              style={{ fontWeight: 500 }}
            >
              {orgName}
            </span>
          )}
        </div>

        {/* Right side: client name + sign-out */}
        <div className="flex items-center gap-4">
          <span className="text-muted-foreground hidden truncate text-sm sm:block">
            {clientName}
          </span>
          <PortalLogoutForm />
        </div>
      </div>
    </header>
  );
}
