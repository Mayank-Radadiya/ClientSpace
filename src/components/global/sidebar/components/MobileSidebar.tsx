"use client";

import { useState } from "react";

import { Menu } from "lucide-react";
import {
  Sheet,
  SheetContent,
  SheetTitle,
  SheetTrigger,
} from "@/components/ui/sheet";
import { SidebarProvider } from "./SidebarContext";

export function MobileSidebar({ children }: { children: React.ReactNode }) {
  const [isOpen, setIsOpen] = useState(false);
  return (
    <Sheet open={isOpen} onOpenChange={setIsOpen}>
      <SheetTrigger
        aria-label="Open menu"
        className="transition-control hover:bg-accent-blue-soft focus-visible:ring-ring focus-visible:ring-offset-background fixed top-1.5 left-2 z-40 flex size-11 cursor-pointer items-center justify-center rounded-md outline-none focus-visible:ring-2 focus-visible:ring-offset-2 motion-safe:active:scale-95 md:hidden"
      >
        <Menu size={18} />
      </SheetTrigger>
      <SheetContent
        side="left"
        className="bg-sidebar max-w-80"
        onClick={(event) => {
          if (event.target instanceof Element && event.target.closest("a"))
            setIsOpen(false);
        }}
      >
        <SheetTitle className="sr-only">Workspace navigation</SheetTitle>
        <SidebarProvider open>{children}</SidebarProvider>
      </SheetContent>
    </Sheet>
  );
}
