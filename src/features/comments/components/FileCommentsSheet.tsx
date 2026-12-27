"use client";

import { MessageSquare } from "lucide-react";
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
} from "@/components/ui/sheet";
import { CommentThread } from "./CommentThread";

type Role = "owner" | "admin" | "member" | "client";

type FileCommentsSheetProps = {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  assetId: string;
  assetName: string;
  currentUserId: string;
  currentUserRole: Role;
};

export function FileCommentsSheet({
  open,
  onOpenChange,
  assetId,
  assetName,
  currentUserId,
  currentUserRole,
}: FileCommentsSheetProps) {
  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetContent className="bg-popover flex w-full max-w-full flex-col gap-0 p-0 shadow-(--shadow-popover) sm:max-w-md">
        <SheetHeader className="border-b pr-14 pb-4">
          <SheetTitle className="flex items-center gap-2">
            <MessageSquare className="h-5 w-5" />
            Comments
          </SheetTitle>
          <SheetDescription className="wrap-anywhere">
            {assetName}
          </SheetDescription>
        </SheetHeader>

        <div className="min-h-0 flex-1">
          <CommentThread
            assetId={assetId}
            currentUserId={currentUserId}
            currentUserRole={currentUserRole}
          />
        </div>
      </SheetContent>
    </Sheet>
  );
}
