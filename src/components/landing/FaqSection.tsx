"use client";

import * as Accordion from "@radix-ui/react-accordion";
import { ChevronDown } from "lucide-react";

const questions = [
  [
    "Do my clients need to create an account?",
    "Clients sign in or create an account to accept a portal invitation. You can also share specific work through a separate public link.",
  ],
  [
    "Can I use my own domain?",
    "Pro, Growth and Business workspaces can connect a portal hostname after verification.",
  ],
  [
    "Can clients pay invoices online?",
    "When Stripe is connected, clients can pay sent and overdue invoices through the portal.",
  ],
  [
    "Can I limit access to shared work?",
    "You can set a password, expiration date or view limit on a share link. You can also revoke it.",
  ],
  [
    "Can I send updates to other tools?",
    "You can configure webhook subscriptions and Slack alerts in your workspace.",
  ],
] as const;

export function FaqSection() {
  return (
    <section
      id="faq"
      className="bg-sidebar scroll-mt-16 border-y px-4 py-14 sm:px-6 md:py-20"
    >
      <div className="mx-auto max-w-2xl">
        <h2 className="mb-8 text-center text-3xl font-semibold tracking-tight sm:text-4xl">
          Frequently asked questions
        </h2>
        <Accordion.Root type="single" collapsible className="space-y-2">
          {questions.map(([question, answer]) => (
            <Accordion.Item
              key={question}
              value={question}
              className="bg-card rounded-xl border"
            >
              <Accordion.Header>
                <Accordion.Trigger className="group hover:bg-muted/40 focus-visible:outline-ring flex w-full items-center justify-between gap-4 rounded-xl px-4 py-4 text-left text-sm font-medium focus-visible:outline-2 focus-visible:outline-offset-2">
                  {question}
                  <ChevronDown className="size-4 shrink-0 group-data-[state=open]:rotate-180" />
                </Accordion.Trigger>
              </Accordion.Header>
              <Accordion.Content className="text-muted-foreground max-w-prose px-4 pt-1 pb-4 text-sm leading-relaxed">
                {answer}
              </Accordion.Content>
            </Accordion.Item>
          ))}
        </Accordion.Root>
      </div>
    </section>
  );
}
