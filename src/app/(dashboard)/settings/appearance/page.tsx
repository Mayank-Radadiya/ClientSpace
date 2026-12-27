"use client";

import { useTheme } from "next-themes";
import { useSyncExternalStore } from "react";
import { Check, Monitor, Moon, Sun } from "lucide-react";
import { cn } from "@/lib/utils";

const THEMES = [
  {
    id: "light" as const,
    label: "Light",
    icon: Sun,
    description: "Crisp neutral light surfaces",
  },
  {
    id: "dark" as const,
    label: "Dark",
    icon: Moon,
    description: "Subtle achromatic dark surfaces",
  },
  {
    id: "system" as const,
    label: "System",
    icon: Monitor,
    description: "Matches your device preference",
  },
];

const subscribeToHydration = () => () => {};

export default function AppearanceSettingsPage() {
  const { theme, setTheme } = useTheme();
  const mounted = useSyncExternalStore(
    subscribeToHydration,
    () => true,
    () => false,
  );

  return (
    <div className="space-y-8">
      <header className="border-border border-b pb-5">
        <h1 className="text-foreground text-2xl font-semibold tracking-tight">
          Appearance
        </h1>
        <p className="text-muted-foreground mt-1 text-sm">
          Choose how ClientSpace looks on this device.
        </p>
      </header>

      <section aria-labelledby="theme-heading" className="max-w-2xl space-y-3">
        <div className="space-y-0.5">
          <h2
            id="theme-heading"
            className="text-foreground text-sm font-semibold"
          >
            Theme
          </h2>
          <p className="text-muted-foreground text-xs">
            Applies immediately to your workspace navigation, panels, and
            dialogs.
          </p>
        </div>

        <div
          role="radiogroup"
          aria-labelledby="theme-heading"
          className="grid grid-cols-1 gap-3 sm:grid-cols-3"
        >
          {THEMES.map(({ id, label, icon: Icon, description }) => {
            const isSelected = mounted && theme === id;
            return (
              <button
                key={id}
                type="button"
                role="radio"
                aria-checked={isSelected}
                onClick={() => setTheme(id)}
                disabled={!mounted}
                className={cn(
                  "transition-control focus-visible:ring-ring/70 focus-visible:ring-offset-background relative flex min-h-28 flex-col items-start gap-3 rounded-xl border p-4 text-left shadow-(--shadow-control) focus-visible:ring-2 focus-visible:ring-offset-2 focus-visible:outline-none active:scale-[0.99] disabled:cursor-not-allowed disabled:opacity-60",
                  isSelected
                    ? "border-accent-blue bg-accent-blue-soft/60 ring-accent-blue/30 ring-1"
                    : "border-border bg-card hover:border-border-strong hover:shadow-(--shadow-lift)",
                )}
              >
                <div className="flex w-full items-center justify-between">
                  <span
                    className={cn(
                      "flex size-9 items-center justify-center rounded-lg border",
                      isSelected
                        ? "border-accent-blue/30 bg-accent-blue-soft text-accent-blue"
                        : "border-border bg-muted text-muted-foreground",
                    )}
                  >
                    <Icon className="size-4" aria-hidden="true" />
                  </span>
                  {isSelected && (
                    <span className="bg-accent-blue-soft text-accent-blue flex size-5 items-center justify-center rounded-full">
                      <Check className="size-3.5" aria-hidden="true" />
                    </span>
                  )}
                </div>

                <div className="space-y-0.5">
                  <span
                    className={cn(
                      "block text-sm font-semibold",
                      isSelected ? "text-accent-blue" : "text-foreground",
                    )}
                  >
                    {label}
                  </span>
                  <span className="text-muted-foreground block text-xs leading-relaxed">
                    {description}
                  </span>
                </div>
              </button>
            );
          })}
        </div>
      </section>
    </div>
  );
}
