"use client";

import Link from "next/link";
import { ArrowLeft } from "lucide-react";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { LibraryPanel } from "./LibraryPanel";

export function ContractTemplatesClient() {
  return (
    <div className="mx-auto flex w-full max-w-7xl min-w-0 flex-col gap-6 px-4 py-5 sm:px-6 sm:py-7 lg:px-8 pointer-coarse:[&_[data-slot=button]]:min-h-11 pointer-coarse:[&_[data-slot=button]]:min-w-11">
      <header className="grid gap-2">
        <Link
          href="/contracts"
          className="text-muted-foreground hover:text-link focus-visible:ring-ring inline-flex w-fit items-center gap-1.5 rounded-sm text-sm focus-visible:ring-2 pointer-coarse:min-h-11"
        >
          <ArrowLeft aria-hidden="true" size={14} />
          Contracts
        </Link>
        <h1 className="text-foreground text-2xl leading-tight font-semibold tracking-tight">
          Contract templates
        </h1>
      </header>
      <Tabs defaultValue="templates" className="min-w-0 gap-4">
        <TabsList aria-label="Contract library">
          <TabsTrigger
            value="templates"
            className="data-active:bg-accent-blue-soft data-active:text-link text-sm pointer-coarse:min-h-11"
          >
            Templates
          </TabsTrigger>
          <TabsTrigger
            value="clauses"
            className="data-active:bg-accent-blue-soft data-active:text-link text-sm pointer-coarse:min-h-11"
          >
            Clause library
          </TabsTrigger>
        </TabsList>
        <TabsContent value="templates">
          <LibraryPanel kind="template" />
        </TabsContent>
        <TabsContent value="clauses">
          <LibraryPanel kind="clause" />
        </TabsContent>
      </Tabs>
    </div>
  );
}
