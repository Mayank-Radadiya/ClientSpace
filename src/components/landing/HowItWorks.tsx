import Link from "next/link";
import { Button } from "@/components/ui/button";

const steps = [
  ["Set up a project", "Choose a client, add milestones and set deadlines."],
  [
    "Invite your client",
    "Your client signs up or signs in to accept the invitation.",
  ],
  [
    "Review the work",
    "Share a file. Clients can leave comments, request changes or approve it.",
  ],
  [
    "Send an invoice",
    "Create a draft from logged time or add line items directly, then send it to your client.",
  ],
];

export function HowItWorks() {
  return (
    <section
      id="how-it-works"
      className="mx-auto max-w-6xl scroll-mt-16 px-4 py-14 sm:px-6 md:py-20"
    >
      <h2 className="text-center text-3xl font-semibold tracking-tight sm:text-4xl">
        How it works
      </h2>
      <ol className="bg-card mt-8 grid divide-y rounded-xl border sm:grid-cols-2 sm:divide-y-0 lg:grid-cols-4">
        {steps.map(([title, detail], index) => (
          <li
            key={title}
            className="p-5 sm:even:border-l sm:nth-[n+3]:border-t lg:not-first:border-l lg:nth-[n+3]:border-t-0"
          >
            <span className="bg-sidebar text-muted-foreground grid size-8 place-items-center rounded-lg border font-mono text-sm tabular-nums">
              {index + 1}
            </span>
            <h3 className="mt-4 font-semibold">{title}</h3>
            <p className="text-muted-foreground mt-1 text-sm leading-relaxed">
              {detail}
            </p>
          </li>
        ))}
      </ol>
      <div className="mt-6 text-center">
        <Button asChild variant="outline">
          <Link href="/sign-up">Sign up</Link>
        </Button>
      </div>
    </section>
  );
}
