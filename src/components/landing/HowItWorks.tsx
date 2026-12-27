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
      className="section-wrapper grid gap-8 md:grid-cols-2"
    >
      <div>
        <h2 className="text-3xl font-semibold tracking-tight">How it works</h2>
        <Button asChild className="mt-6">
          <Link href="/sign-up">Sign up</Link>
        </Button>
      </div>
      <ol className="marker:text-muted-foreground list-decimal divide-y pl-5">
        {steps.map(([title, detail]) => (
          <li key={title} className="py-5 pl-2 first:pt-0">
            <h3 className="font-medium">{title}</h3>
            <p className="text-muted-foreground mt-1 text-sm leading-relaxed">
              {detail}
            </p>
          </li>
        ))}
      </ol>
    </section>
  );
}
