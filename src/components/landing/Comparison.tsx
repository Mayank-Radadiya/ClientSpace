const rows = [
  ["Updates", "Publish a project update", "Read the status digest"],
  ["Files", "Share the latest version", "Annotate, approve or request changes"],
  ["Contracts", "Send a contract", "Review and sign"],
  [
    "Invoices",
    "Issue an invoice",
    "Download the PDF or pay an eligible invoice",
  ],
];

export function Comparison() {
  return (
    <section
      aria-labelledby="comparison-heading"
      className="bg-sidebar border-y"
    >
      <div className="mx-auto max-w-5xl px-4 py-14 sm:px-6 md:py-20">
        <h2
          id="comparison-heading"
          className="text-center text-3xl font-semibold tracking-tight sm:text-4xl"
        >
          Your team and your client
        </h2>
        <div className="bg-card mt-8 hidden overflow-hidden rounded-xl border sm:block">
          <table
            aria-labelledby="comparison-heading"
            className="w-full table-fixed text-left text-sm"
          >
            <thead className="bg-sidebar text-muted-foreground">
              <tr>
                <th scope="col" className="w-1/5 px-5 py-3 font-medium">
                  Workflow
                </th>
                <th scope="col" className="px-5 py-3 font-medium">
                  Your team
                </th>
                <th scope="col" className="px-5 py-3 font-medium">
                  Your client
                </th>
              </tr>
            </thead>
            <tbody>
              {rows.map(([workflow, team, client]) => (
                <tr key={workflow} className="border-t">
                  <th scope="row" className="px-5 py-4 font-medium">
                    {workflow}
                  </th>
                  <td className="px-5 py-4">{team}</td>
                  <td className="px-5 py-4">{client}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <div className="bg-card mt-6 divide-y rounded-xl border sm:hidden">
          {rows.map(([workflow, team, client]) => (
            <div key={workflow} className="p-4 text-sm">
              <h3 className="mb-2 font-semibold">{workflow}</h3>
              <dl className="space-y-2">
                <div className="grid grid-cols-[5rem_1fr] gap-2">
                  <dt className="text-muted-foreground">Your team</dt>
                  <dd>{team}</dd>
                </div>
                <div className="grid grid-cols-[5rem_1fr] gap-2">
                  <dt className="text-muted-foreground">Your client</dt>
                  <dd>{client}</dd>
                </div>
              </dl>
            </div>
          ))}
        </div>
      </div>
    </section>
  );
}
