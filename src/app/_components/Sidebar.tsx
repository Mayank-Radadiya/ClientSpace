/**
 * Sidebar Component
 * -----------------
 * Composes the complete application sidebar by assembling
 * all sidebar building blocks together.
 *
 * Responsibilities:
 *  - Render the sidebar layout (header, navigation, footer)
 *  - Map navigation configuration into sidebar links
 *  - Integrate upgrade CTA and user account section
 *
 * This component acts as the final composition layer
 * for the sidebar system.
 */

"use client";

import { SidebarLink } from "./SidebarLink";
import {
  SidebarUserContainer,
  type LogoutAction,
} from "./SidebarUserContainer";

import {
  SidebarBody,
  SidebarHeader,
  SidebarFooter,
  SidebarNav,
  UpgradeProButton,
  NAV_ITEMS,
  NAV_SECONDARY_ITEMS,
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
      {/* Top branding section */}
      <SidebarHeader />

      {/* Organization switcher */}
      <div className="px-3 pb-3">
        <OrgDropdown
          organizations={organizations}
          currentOrgId={currentOrgId}
          currentOrgName={currentOrgName}
          currentRole={currentRole}
        />
      </div>

      {/* Main navigation section */}
      <SidebarNav title="Main">
        {NAV_ITEMS.map((item) => (
          <SidebarLink key={item.href} {...item} />
        ))}
      </SidebarNav>

      {/* Divider */}
      <div className="bg-border/50 mx-3 h-px" />

      {/* Secondary navigation: analytics, activity, settings */}
      <SidebarNav title="More">
        {NAV_SECONDARY_ITEMS.map((item) => (
          <SidebarLink key={item.href} {...item} />
        ))}
      </SidebarNav>

      {/* Footer actions */}
      <SidebarFooter>
        <UpgradeProButton />
        <SidebarUserContainer logoutAction={logoutAction} />
      </SidebarFooter>
    </SidebarBody>
  );
}

export default Sidebar;
