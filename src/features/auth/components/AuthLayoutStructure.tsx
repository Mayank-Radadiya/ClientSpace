import { ArrowLeft } from "lucide-react";
import Link from "next/link";
import { ThemeToggleButton } from "@/components/global/ThemeToggleButton";

export default function AuthLayoutStructure({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <div className="bg-background grid min-h-svh grid-rows-[auto_1fr]">
      <header className="border-border flex items-center justify-between gap-4 border-b px-4 py-2 sm:px-6">
        <Link
          href="/"
          className="text-muted-foreground hover:text-foreground group inline-flex min-h-11 items-center gap-2 rounded-md text-sm font-medium underline-offset-4 hover:underline"
        >
          <ArrowLeft
            aria-hidden
            className="transition-control size-4 motion-safe:group-hover:-translate-x-0.5"
          />
          Back to site
        </Link>
        <ThemeToggleButton className="border-control border" />
      </header>
      <div className="grid min-w-0 place-items-center px-4 py-6 sm:py-10">
        <div className="w-full max-w-[29rem] min-w-0">{children}</div>
      </div>
    </div>
  );
}
