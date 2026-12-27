import { Plus, Search, Users } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";

export function ClientsEmptyState({
  empty,
  clearFilters,
  onAddClient,
}: {
  empty: boolean;
  clearFilters: () => void;
  onAddClient?: () => void;
}) {
  const Icon = empty ? Users : Search;
  return (
    <Card className="min-h-52 items-center justify-center p-6 text-center">
      <span className="bg-muted text-muted-foreground mb-3 rounded-lg p-2.5">
        <Icon className="size-5" aria-hidden="true" />
      </span>
      <h2 className="font-semibold">
        {empty ? "No clients yet" : "No matching clients"}
      </h2>
      <p className="text-muted-foreground mt-1 text-sm">
        {empty
          ? "Clients added to this workspace will appear here."
          : "Try another search or clear your filters."}
      </p>
      {empty ? (
        onAddClient && (
          <Button
            className="mt-4 pointer-coarse:min-h-11"
            onClick={onAddClient}
          >
            <Plus aria-hidden="true" /> Add client
          </Button>
        )
      ) : (
        <Button
          className="pointer-coarse:min-h-11"
          variant="outline"
          onClick={clearFilters}
        >
          Clear filters
        </Button>
      )}
    </Card>
  );
}
