"use client";

import {
  FileCheck2,
  FolderKanban,
  MessagesSquare,
  ReceiptText,
  ArrowRight,
} from "lucide-react";
import { Tabs, TabsList, TabsTab, TabsPanel } from "@/components/ui/tabs";
import { Badge } from "@/components/ui/badge";

const features = [
  {
    name: "Files",
    icon: FileCheck2,
    action: "Share a file for review",
    detail: "Upload a version to the project and keep comments with the file.",
    client: "Review the file",
    choices: ["Approve", "Request changes"],
  },
  {
    name: "Projects",
    icon: FolderKanban,
    action: "Plan the work",
    detail: "Set milestones, deadlines and checklist items for your project.",
    client: "Follow project progress",
    choices: ["View milestones", "Open checklist"],
  },
  {
    name: "Messages",
    icon: MessagesSquare,
    action: "Start a conversation",
    detail:
      "Send a message to your client and keep replies together in a thread.",
    client: "Read the conversation",
    choices: ["Open thread", "Reply"],
  },
  {
    name: "Invoices",
    icon: ReceiptText,
    action: "Send an invoice",
    detail:
      "Create the line items and share the invoice. Connect Stripe to accept payments.",
    client: "Check the amount due",
    choices: ["Download PDF", "Pay eligible invoice"],
  },
];

export function FeatureTabs() {
  return (
    <section
      id="features"
      className="bg-sidebar mt-16 rounded-xl border p-2 sm:p-4"
    >
      <Tabs defaultValue="Files" className="gap-4">
        <TabsList
          aria-label="Product features"
          className="mx-auto max-w-full flex-wrap"
        >
          {features.map(({ name, icon: Icon }) => (
            <TabsTab
              key={name}
              value={name}
              className="px-2 text-xs sm:px-4 sm:text-sm"
            >
              <Icon className="hidden sm:block" />
              {name}
            </TabsTab>
          ))}
        </TabsList>
        {features.map(({ name, action, detail, client, choices }) => (
          <TabsPanel
            key={name}
            value={name}
            className="bg-card relative grid rounded-xl border sm:grid-cols-2"
          >
            <div className="p-6 sm:border-r sm:p-10">
              <span className="text-muted-foreground text-sm">
                Your workspace
              </span>
              <h2 className="mt-4 text-xl font-semibold tracking-tight sm:text-2xl">
                {action}
              </h2>
              <p className="text-muted-foreground mt-2 max-w-sm text-sm leading-relaxed">
                {detail}
              </p>
            </div>
            <ArrowRight className="bg-background absolute top-1/2 left-1/2 hidden size-9 -translate-1/2 rounded-full border p-2 sm:block" />
            <div className="border-t p-6 sm:border-0 sm:p-10">
              <span className="text-muted-foreground text-sm">
                Client portal
              </span>
              <h2 className="mt-4 text-xl font-semibold tracking-tight sm:text-2xl">
                {client}
              </h2>
              <ul className="mt-3 flex flex-wrap gap-2">
                {choices.map((choice) => (
                  <li key={choice}>
                    <Badge variant="secondary" size="lg">
                      {choice}
                    </Badge>
                  </li>
                ))}
              </ul>
            </div>
          </TabsPanel>
        ))}
      </Tabs>
    </section>
  );
}
