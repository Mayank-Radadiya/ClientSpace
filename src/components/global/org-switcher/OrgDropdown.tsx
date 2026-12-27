"use client";
import { useTransition } from "react";
import { Building2, Check, ChevronsUpDown, ArrowRightLeft } from "lucide-react";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import Link from "next/link";
import { switchOrgAction } from "./actions";
import { cn } from "@/lib/utils";
import { useSidebar } from "../sidebar/components/SidebarContext";

type Organization = {
  orgId: string;
  orgName: string;
  orgSlug: string;
  role: string;
};

type OrgDropdownProps = {
  organizations: Organization[];
  currentOrgId: string;
  currentOrgName: string;
  currentRole: string;
};

export function OrgDropdown({
  organizations,
  currentOrgId,
  currentOrgName,
  currentRole,
}: OrgDropdownProps) {
  const [isPending, startTransition] = useTransition();
  const { open } = useSidebar();
  const identity = (
    <>
      <span className="bg-foreground text-background flex size-8 shrink-0 items-center justify-center rounded-md">
        <Building2 size={17} />
      </span>
      {open && (
        <span className="min-w-0 flex-1">
          <span className="block truncate text-sm font-semibold">
            {currentOrgName}
          </span>
          <span className="text-muted-foreground block truncate text-xs capitalize">
            {currentRole}
          </span>
        </span>
      )}
    </>
  );
  const trigger = cn(
    "flex w-full min-h-11 items-center gap-2.5 rounded-md p-1.5 text-left",
    !open && "justify-center",
  );
  if (organizations.length <= 1)
    return (
      <div title={currentOrgName} className={trigger}>
        {identity}
      </div>
    );
  return (
    <DropdownMenu>
      <DropdownMenuTrigger
        aria-label={`Switch organization, ${currentOrgName}`}
        disabled={isPending}
        className={cn(trigger, "hover:bg-muted data-[state=open]:bg-muted")}
      >
        {identity}
        {open && (
          <ChevronsUpDown className="text-muted-foreground size-4 shrink-0" />
        )}
      </DropdownMenuTrigger>
      <DropdownMenuContent className="w-60">
        {organizations.map((org) => (
          <DropdownMenuItem
            key={org.orgId}
            disabled={isPending}
            onSelect={() => {
              if (org.orgId !== currentOrgId)
                startTransition(async () => {
                  await switchOrgAction(org.orgId);
                });
            }}
          >
            <span className="min-w-0 flex-1 wrap-anywhere">
              {org.orgName}
              <span className="text-muted-foreground block text-xs capitalize">
                {org.role}
              </span>
            </span>
            {org.orgId === currentOrgId && (
              <Check aria-label="Current organization" />
            )}
          </DropdownMenuItem>
        ))}
        <DropdownMenuSeparator />
        <DropdownMenuItem asChild>
          <Link href="/switch-org">
            <ArrowRightLeft />
            View all organizations
          </Link>
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
