import {
  LayoutDashboard,
  FolderKanban,
  Clock3,
  Users,
  Contact,
  ReceiptText,
  FileSignature,
  Settings,
  BarChart3,
  TrendingUp,
  Activity,
  Bell,
  MessagesSquare,
  Newspaper,
} from "lucide-react";

import { canManageWorkspace } from "@/lib/auth/workspace-capabilities";

const navigation = [
  {
    title: "Overview",
    items: [
      { label: "Dashboard", href: "/dashboard", icon: LayoutDashboard },
      { label: "Analytics", href: "/analytics", icon: BarChart3 },
      {
        label: "Reports",
        href: "/reports",
        icon: TrendingUp,
        requiresManagement: true,
      },
      { label: "Activity", href: "/activity", icon: Activity },
    ],
  },
  {
    title: "Workspace",
    items: [
      { label: "Projects", href: "/projects", icon: FolderKanban },
      { label: "Clients", href: "/clients", icon: Users },
      { label: "Contacts", href: "/contacts", icon: Contact },
      { label: "Messages", href: "/messages", icon: MessagesSquare },
      { label: "Status digests", href: "/digests", icon: Newspaper },
    ],
  },
  {
    title: "Billing",
    items: [
      { label: "Invoices", href: "/invoices", icon: ReceiptText },
      { label: "Time", href: "/time", icon: Clock3 },
      { label: "Contracts", href: "/contracts", icon: FileSignature },
    ],
  },
  {
    title: "Settings",
    items: [
      { label: "Notifications", href: "/notifications", icon: Bell },
      { label: "Settings", href: "/settings", icon: Settings },
    ],
  },
];
// The shell uses this list to name the current route, including access-denied pages.
export const workspacePages = navigation.flatMap((group) => group.items);

export function workspaceNavigation(role: string) {
  const canManage = canManageWorkspace(role);
  return navigation.map((group) => ({
    ...group,
    items: group.items.filter((item) => !item.requiresManagement || canManage),
  }));
}
