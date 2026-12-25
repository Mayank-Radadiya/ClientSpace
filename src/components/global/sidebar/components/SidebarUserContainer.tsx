"use client";

import { memo, useActionState, useEffect, useState } from "react";
import { SidebarUser } from "./SidebarUser";
import { createClient } from "@/lib/supabase/client";
import type { User } from "@supabase/supabase-js";
import { trpc } from "@/lib/trpc/client";
import { gooeyToast as toast } from "@/components/ui/goey-toaster";

export type LogoutAction = () => Promise<{ error: string }>;

type SidebarUserContainerProps = {
  logoutAction: LogoutAction;
};

export const SidebarUserContainer = memo(function SidebarUserContainer({
  logoutAction,
}: SidebarUserContainerProps) {
  // Initialize once to prevent unnecessary effect triggers on re-renders
  const [supabase] = useState(() => createClient());
  const [user, setUser] = useState<User | null>(null);
  const [logoutState, submitLogout, logoutPending] = useActionState<{
    error: string;
  } | null>(logoutAction, null);

  const { data: profile } = trpc.auth.me.useQuery(undefined, {
    enabled: !!user,
    staleTime: Infinity, // Profile data: only changes on explicit update
    gcTime: 30 * 60 * 1000,
  });

  useEffect(() => {
    // 1. Fetch initial user immediately to prevent UI flashing
    supabase.auth.getUser().then(({ data }) => {
      setUser(data.user ?? null);
    });

    // 2. Listen for subsequent auth changes purely via the session object
    const {
      data: { subscription },
    } = supabase.auth.onAuthStateChange((_event, session) => {
      // Use session?.user directly instead of making another network request
      setUser(session?.user ?? null);
    });

    return () => subscription.unsubscribe();
  }, [supabase]);

  useEffect(() => {
    if (logoutState?.error) toast.error(logoutState.error);
  }, [logoutState]);

  const name =
    profile?.name ??
    user?.user_metadata?.full_name ??
    user?.user_metadata?.name ??
    user?.email?.split("@")[0] ??
    null;

  const image = profile?.avatarUrl ?? user?.user_metadata?.avatar_url ?? null;

  return (
    <SidebarUser
      name={name}
      email={user?.email ?? null}
      image={image}
      logoutAction={submitLogout}
      logoutPending={logoutPending}
    />
  );
});
