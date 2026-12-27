import Link from "next/link";
import { Button } from "@/components/ui/button";

export function Pricing({
  plans,
}: {
  plans: Record<string, { maxUploadSizeBytes: number }>;
}) {
  return (
    <section
      id="pricing"
      className="mx-auto max-w-5xl scroll-mt-16 px-4 py-14 sm:px-6 md:py-20"
    >
      <h2
        id="plans-heading"
        className="text-center text-3xl font-semibold tracking-tight sm:text-4xl"
      >
        Compare plans
      </h2>
      <p className="text-muted-foreground mt-3 text-center text-sm">
        Plan pricing isn’t listed yet.
      </p>
      <div className="bg-card mt-8 rounded-xl border">
        <table
          aria-labelledby="plans-heading"
          className="w-full text-left text-sm"
        >
          <thead className="bg-sidebar text-muted-foreground">
            <tr>
              <th
                scope="col"
                className="rounded-tl-xl px-3 py-3 font-medium sm:px-5"
              >
                Plan
              </th>
              <th scope="col" className="px-3 py-3 font-medium sm:px-5">
                Upload per file
              </th>
              <th
                scope="col"
                className="rounded-tr-xl px-3 py-3 font-medium sm:px-5"
              >
                Custom portal domain
              </th>
            </tr>
          </thead>
          <tbody>
            {Object.entries(plans).map(([name, limits]) => {
              const mib = limits.maxUploadSizeBytes / 1024 ** 2;
              return (
                <tr key={name} className="border-t">
                  <th
                    scope="row"
                    className="px-3 py-4 font-medium capitalize sm:px-5"
                  >
                    {name}
                  </th>
                  <td className="px-3 py-4 whitespace-nowrap tabular-nums sm:px-5">
                    {mib >= 1024 ? `${mib / 1024} GiB` : `${mib} MiB`}
                  </td>
                  <td className="px-3 py-4 sm:px-5">
                    {name === "starter" ? "Unavailable" : "Eligible"}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
      <div className="mt-4 flex flex-wrap items-center justify-between gap-4">
        <p className="text-muted-foreground text-sm">
          Eligible plans can connect one portal hostname after verification.
        </p>
        <Button asChild variant="outline">
          <Link href="/sign-up">Sign up</Link>
        </Button>
      </div>
    </section>
  );
}
