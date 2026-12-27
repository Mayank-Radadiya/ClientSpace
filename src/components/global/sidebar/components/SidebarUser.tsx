"use client";
import Link from "next/link";
import { startTransition } from "react";
import {
  ChevronsUpDown,
  LogOut,
  UserRound,
  Home,
  ListChecks,
} from "lucide-react";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { useSidebar } from "./SidebarContext";

interface SidebarUserProps {
  name: string | null;
  email: string | null;
  image: string | null;
  logoutAction: () => void;
  logoutPending: boolean;
}

export const SidebarUser = function SidebarUser({
  name,
  email,
  image,
  logoutAction,
  logoutPending,
}: SidebarUserProps) {
  const { open } = useSidebar();

  return (
    <DropdownMenu>
      <DropdownMenuTrigger
        aria-label="Account menu"
        aria-busy={logoutPending}
        className="hover:bg-muted data-[state=open]:bg-muted transition-control flex min-h-13 w-full items-center gap-2.5 overflow-hidden rounded-md p-2 text-left"
      >
        <Avatar className="border shadow-(--shadow-control)">
          {image && <AvatarImage src={image} alt="" />}
          <AvatarFallback>
            {name?.charAt(0).toUpperCase() || <UserRound size={16} />}
          </AvatarFallback>
        </Avatar>
        {open && (
          <>
            <span className="min-w-0 flex-1">
              <span className="block truncate text-sm font-medium">
                {name || "Account"}
              </span>
              <span className="text-muted-foreground block truncate text-xs">
                {email}
              </span>
            </span>
            <ChevronsUpDown className="text-muted-foreground size-4 shrink-0" />
          </>
        )}
      </DropdownMenuTrigger>
      <DropdownMenuContent side="top" className="w-52">
        <DropdownMenuItem asChild>
          <Link href="/settings/profile">
            <UserRound />
            Profile
          </Link>
        </DropdownMenuItem>
        <DropdownMenuItem asChild>
          <Link href="/">
            <Home />
            ClientSpace
          </Link>
        </DropdownMenuItem>
        <DropdownMenuItem asChild>
          <Link href="/#pricing">
            <ListChecks />
            View plans
          </Link>
        </DropdownMenuItem>
        <DropdownMenuItem
          disabled={logoutPending}
          onSelect={() => startTransition(logoutAction)}
        >
          <LogOut />
          Sign out
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );
};
