import Link from "next/link";
import { Button } from "@/components/ui/button";
import { Home, LayoutDashboard, SearchX } from "lucide-react";

export default function NotFound() {
  return (
    <main className="bg-background grid min-h-svh place-items-center px-4 py-6">
      <section className="bg-card w-full max-w-md space-y-5 rounded-xl border p-5 text-center shadow-(--shadow-panel) sm:p-8">
        <div className="flex justify-center">
          <span className="bg-muted grid size-11 place-items-center rounded-lg border">
            <SearchX aria-hidden className="text-muted-foreground size-5" />
          </span>
        </div>

        <div className="space-y-2">
          <p className="text-muted-foreground font-mono text-xs">404</p>
          <h1 className="text-2xl font-semibold tracking-tight">
            Page not found
          </h1>
          <p className="text-muted-foreground text-sm leading-relaxed">
            The page you are looking for does not exist or may have been moved.
          </p>
        </div>

        <div className="flex flex-col items-center justify-center gap-3 sm:flex-row">
          <Button asChild className="h-11 w-full sm:w-auto">
            <Link href="/dashboard">
              <LayoutDashboard aria-hidden className="size-4" />
              Back to dashboard
            </Link>
          </Button>
          <Button
            asChild
            variant="outline"
            className="border-control h-11 w-full sm:w-auto"
          >
            <Link href="/">
              <Home aria-hidden className="size-4" />
              Go to homepage
            </Link>
          </Button>
        </div>

        <p className="text-muted-foreground text-xs">Powered by ClientSpace</p>
      </section>
    </main>
  );
}
