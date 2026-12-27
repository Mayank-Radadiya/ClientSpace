"use client";

import type { ReactNode } from "react";
import Sidebar from "@/app/_components/Sidebar";
import { SidebarProvider } from "@/components/global/sidebar/components";
import MainContentWrapper from "./MainContentWrapper";
import { logoutAction } from "@/features/auth/server/actions";
import { NotificationBell } from "@/features/notifications/components/NotificationBell";
import { PageTransition } from "@/components/PageTransition";

type Organization = {
  orgId: string;
  orgName: string;
  orgSlug: string;
  role: string;
};

type WorkspaceShellProps = {
  children: ReactNode;
  organizations: Organization[];
  currentOrgId: string;
  currentOrgName: string;
  currentRole: string;
};

export default function WorkspaceShell({
  children,
  organizations,
  currentOrgId,
  currentOrgName,
  currentRole,
}: WorkspaceShellProps) {
  return (
    <SidebarProvider>
      {/* Persistent navigation sidebar */}
      <Sidebar
        logoutAction={logoutAction}
        organizations={organizations}
        currentOrgId={currentOrgId}
        currentOrgName={currentOrgName}
        currentRole={currentRole}
      />

      <MainContentWrapper headerActions={<NotificationBell />}>
        <PageTransition>{children}</PageTransition>
      </MainContentWrapper>
    </SidebarProvider>
  );
}
