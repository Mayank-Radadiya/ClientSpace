import Image from "next/image";
import { PortalLogoutForm } from "./PortalLogoutForm";
import { ThemeToggleButton } from "@/components/global/ThemeToggleButton";

interface ClientHeaderProps {
  orgName: string;
  orgLogoUrl?: string;
  clientName: string;
}

export function ClientHeader({
  orgName,
  orgLogoUrl,
  clientName,
}: ClientHeaderProps) {
  return (
    <header className="bg-background sticky top-0 z-30 flex h-16 items-center gap-2 border-b pr-2 pl-14 shadow-(--shadow-control) md:px-5">
      <div className="mr-auto flex min-w-0 items-center">
        {orgLogoUrl ? (
          <Image
            src={orgLogoUrl}
            alt={orgName}
            width={120}
            height={32}
            className="h-8 w-auto max-w-full object-contain"
            priority
          />
        ) : (
          <span
            className="truncate text-sm font-semibold tracking-tight md:text-base"
            title={orgName}
          >
            {orgName}
          </span>
        )}
      </div>
      <span className="text-muted-foreground hidden max-w-[28%] truncate text-sm sm:block">
        {clientName}
      </span>
      <span
        aria-hidden="true"
        className="bg-border hidden h-4 w-px shrink-0 sm:block"
      />
      <ThemeToggleButton />
      <PortalLogoutForm />
    </header>
  );
}
