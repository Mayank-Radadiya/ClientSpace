import { cn } from "@/lib/utils";
export function SidebarFooter({
  children,
  className,
}: {
  children: React.ReactNode;
  className?: string;
}) {
  return (
    <div className={cn("mt-auto border-t p-2", className)}>{children}</div>
  );
}
