"use client";

import { SidebarLink } from "./SidebarLink";
import {
  SidebarUserContainer,
  type LogoutAction,
} from "./SidebarUserContainer";

import {
  SidebarBody,
  SidebarFooter,
  SidebarNav,
  workspaceNavigation,
} from "@/components/global/sidebar/components";
import { OrgDropdown } from "@/components/global/org-switcher/OrgDropdown";

type Organization = {
  orgId: string;
  orgName: string;
  orgSlug: string;
  role: string;
};

type SidebarProps = {
  logoutAction: LogoutAction;
  organizations: Organization[];
  currentOrgId: string;
  currentOrgName: string;
  currentRole: string;
};

function Sidebar({
  logoutAction,
  organizations,
  currentOrgId,
  currentOrgName,
  currentRole,
}: SidebarProps) {
  return (
    <SidebarBody>
      <div className="shrink-0 border-b p-2 pr-14 md:pr-2">
        <OrgDropdown
          organizations={organizations}
          currentOrgId={currentOrgId}
          currentOrgName={currentOrgName}
          currentRole={currentRole}
        />
      </div>

      <div className="obsidian-scroll min-h-0 flex-1 space-y-4 overflow-x-hidden overflow-y-auto overscroll-contain px-2 py-3">
        {workspaceNavigation(currentRole).map((group) => (
          <SidebarNav key={group.title} title={group.title}>
            {group.items.map(({ icon: Icon, href, label }) => (
              <SidebarLink
                key={href}
                href={href}
                label={label}
                icon={<Icon size={16} strokeWidth={1.75} />}
              />
            ))}
          </SidebarNav>
        ))}
      </div>
      <SidebarFooter>
        <SidebarUserContainer logoutAction={logoutAction} />
      </SidebarFooter>
    </SidebarBody>
  );
}

export default Sidebar;
