"use client";
import Link from "next/link";
import { Menu, X } from "lucide-react";
import { useRef, useState } from "react";
import { ThemeToggleButton } from "@/components/global/ThemeToggleButton";
import { Button } from "@/components/ui/button";
import { BrandLink } from "./BrandLink";

const links = [
  ["Features", "#features"],
  ["How it works", "#how-it-works"],
  ["Plans", "#pricing"],
  ["FAQ", "#faq"],
] as const;

export function Navbar() {
  const [open, setOpen] = useState(false);
  const trigger = useRef<HTMLButtonElement>(null);
  return (
    <header
      className="bg-background sticky top-0 z-50 border-b"
      onKeyDown={(event) => {
        if (event.key === "Escape" && open) {
          setOpen(false);
          trigger.current?.focus();
        }
      }}
    >
      <div className="mx-auto flex h-16 max-w-7xl items-center gap-1 px-3 sm:gap-3 sm:px-6 lg:px-12">
        <BrandLink />
        <nav
          id="marketing-navigation"
          aria-label="Main"
          className={`${open ? "flex" : "hidden"} bg-background absolute inset-x-0 top-full flex-col border-y p-3 md:static md:ml-6 md:flex md:flex-row md:border-0 md:p-0`}
        >
          {links.map(([name, href]) => (
            <a
              key={href}
              href={href}
              onClick={(event) => {
                if (
                  !open ||
                  event.metaKey ||
                  event.ctrlKey ||
                  event.shiftKey ||
                  event.altKey
                )
                  return;

                setOpen(false);
                // Let the native fragment jump update the URL and scroll before moving focus.
                requestAnimationFrame(() => {
                  const heading = document
                    .getElementById(href.slice(1))
                    ?.querySelector("h2");
                  if (!heading) return;
                  if (!heading.hasAttribute("tabindex")) {
                    heading.tabIndex = -1;
                    heading.addEventListener(
                      "blur",
                      () => heading.removeAttribute("tabindex"),
                      { once: true },
                    );
                  }
                  heading.focus({ preventScroll: true });
                });
              }}
              className="text-muted-foreground hover:bg-muted hover:text-foreground rounded-md px-3 py-3 text-sm font-medium md:py-2"
            >
              {name}
            </a>
          ))}
        </nav>
        <div className="ml-auto flex items-center gap-0.5 sm:gap-2">
          <ThemeToggleButton />
          <Button variant="ghost" size="sm" className="px-1.5 sm:px-3" asChild>
            <Link href="/login">Sign in</Link>
          </Button>
          <Button size="sm" className="px-2 sm:px-3" asChild>
            <Link href="/sign-up">Sign up</Link>
          </Button>
          <Button
            ref={trigger}
            variant="ghost"
            size="icon"
            aria-label={open ? "Close menu" : "Open menu"}
            aria-controls="marketing-navigation"
            aria-expanded={open}
            onClick={() => setOpen(!open)}
            className="md:hidden"
          >
            {open ? <X /> : <Menu />}
          </Button>
        </div>
      </div>
    </header>
  );
}
