const rows = [
  ["Publish a project update", "Read the status digest"],
  ["Share the latest version", "Annotate and review files"],
  ["Send a contract", "Review and sign"],
  ["Issue an invoice", "View or download the invoice"],
];

export function Comparison() {
  return (
    <section className="section-wrapper">
      <div className="grid grid-cols-2 gap-4 pb-6 text-xl font-semibold tracking-tight sm:text-3xl md:grid-cols-3 md:gap-8">
        <h2 className="md:col-span-2">Your team</h2>
        <h2>Your client</h2>
      </div>
      {rows.map(([team, client]) => (
        <div
          key={team}
          className="grid grid-cols-2 gap-4 border-t py-4 text-sm md:grid-cols-3 md:gap-8"
        >
          <p className="md:col-span-2">{team}</p>
          <p className="text-muted-foreground">{client}</p>
        </div>
      ))}
    </section>
  );
}
