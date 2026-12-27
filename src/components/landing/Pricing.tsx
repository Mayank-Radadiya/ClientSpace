import Link from "next/link";

import { Button } from "@/components/ui/button";

export function Pricing({
  plans,
}: {
  plans: Record<string, { maxUploadSizeBytes: number }>;
}) {
  return (
    <section id="pricing" className="section-wrapper">
      <h2 className="text-3xl font-semibold tracking-tight">Compare plans</h2>
      <div className="mt-8 overflow-x-auto">
        <table className="w-full text-left text-sm">
          <thead className="text-muted-foreground">
            <tr>
              <th className="py-3">Plan</th>
              <th>Upload per file</th>
              <th>Portal domain</th>
            </tr>
          </thead>
          <tbody>
            {Object.entries(plans).map(([name, limits]) => {
              const mib = limits.maxUploadSizeBytes / 1024 ** 2;
              return (
                <tr key={name} className="border-t">
                  <th scope="row" className="py-4 font-medium capitalize">
                    {name}
                  </th>
                  <td>{mib >= 1024 ? `${mib / 1024} GiB` : `${mib} MiB`}</td>
                  <td>{name === "starter" ? "Default" : "Custom eligible"}</td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
      <p className="text-muted-foreground my-4 text-sm">
        Custom domains require verification.
      </p>
      <Button asChild>
        <Link href="/sign-up">Sign up</Link>
      </Button>
    </section>
  );
}
