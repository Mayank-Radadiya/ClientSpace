import Link from "next/link";
import { Button } from "@/components/ui/button";

export function FinalCta() {
  return (
    <section className="px-4 py-16 text-center md:py-20">
      <h2 className="text-3xl font-semibold tracking-tight sm:text-4xl">
        Set up your client portal
      </h2>
      <Button className="mt-6" asChild size="lg">
        <Link href="/sign-up">Sign up</Link>
      </Button>
    </section>
  );
}
