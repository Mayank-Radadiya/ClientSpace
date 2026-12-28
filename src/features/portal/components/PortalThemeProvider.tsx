"use client";

import { useEffect, useMemo, type CSSProperties } from "react";
import { getBrandActionContrast } from "../lib/brand-contrast";

export interface PortalTheme {
  accentColor: string | null;
  accentColorDark: string | null;
  logoUrl: string | null;
  logoMarkUrl: string | null;
  brandName: string;
  poweredByHidden: boolean;
  faviconUrl: string | null;
}

export function PortalThemeProvider({
  theme,
  children,
}: {
  theme: PortalTheme;
  children: React.ReactNode;
}) {
  const light = theme.accentColor;
  const dark = theme.accentColorDark ?? light;
  const brand = useMemo(() => {
    const lightAction = light ? getBrandActionContrast(light) : null;
    const darkAction = dark ? getBrandActionContrast(dark) : null;
    return {
      "--brand-light": light ?? undefined,
      "--brand-dark": dark ?? undefined,
      "--brand-light-action": lightAction?.surface,
      "--brand-dark-action": darkAction?.surface,
      "--brand-light-ink": lightAction?.ink,
      "--brand-dark-ink": darkAction?.ink,
    };
  }, [dark, light]);

  useEffect(() => {
    // Dialogs and messages can be portalled outside the shell.
    const root = document.documentElement.style;
    const variables = {
      ...brand,
      "--portal-accent": light,
      "--portal-accent-dark": dark,
    };
    for (const [key, value] of Object.entries(variables)) {
      if (value) root.setProperty(key, value);
    }
    return () => {
      for (const key of Object.keys(variables)) root.removeProperty(key);
    };
  }, [brand, dark, light]);

  return (
    <div
      className="portal-shell bg-background text-foreground flex min-h-dvh min-w-0 flex-col"
      style={brand as CSSProperties}
    >
      {children}
    </div>
  );
}
