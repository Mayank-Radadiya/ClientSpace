import Link from "next/link";
import { FileQuestion, ArrowLeft } from "lucide-react";
import { Button } from "@/components/ui/button";

export default function PortalNotFound() {
  return (
    <div className="flex flex-1 flex-col items-center justify-center gap-4 p-5 text-center sm:p-8">
      <div className="bg-muted grid size-11 place-items-center rounded-lg">
        <FileQuestion aria-hidden className="text-muted-foreground size-5" />
      </div>
      <div className="space-y-2">
        <h1 className="text-2xl font-semibold tracking-tight">
          Page not found
        </h1>
        <p className="text-muted-foreground max-w-md text-sm leading-relaxed">
          The page you&apos;re looking for doesn&apos;t exist or has been moved.
        </p>
      </div>
      <Button asChild variant="outline" className="border-control h-11">
        <Link href="/portal">
          <ArrowLeft aria-hidden className="size-4" />
          Back to dashboard
        </Link>
      </Button>
    </div>
  );
}
