interface Activity {
  answers_accepted: number;
  reconnections: number;
  answer_errors: number;
  knowledge_used: number;
  knowledge_no_match: number;
  knowledge_unavailable: number;
  scoring: "complete" | "unavailable";
}

export function SessionActivity({ activity, savedToHistory }: { activity: Activity; savedToHistory?: boolean }) {
  const metrics: [string, number][] = [
    ["Answers recorded", activity.answers_accepted],
    ["Reconnects", activity.reconnections],
    ["Answer processing errors", activity.answer_errors],
    ["Answers with knowledge context", activity.knowledge_used],
    ["Answers with no knowledge context returned", activity.knowledge_no_match],
    ["Answers when retrieval was unavailable", activity.knowledge_unavailable],
  ];
  return (
    <section className="space-y-3">
      <h2 className="font-semibold">Session activity</h2>
      <dl className="grid gap-3 text-sm sm:grid-cols-3">
        {metrics.map(([label, value]) => (
          <div key={label}>
            <dt className="text-muted-foreground">{label}</dt>
            <dd className="font-medium tabular-nums">{value}</dd>
          </div>
        ))}
      </dl>
      {activity.scoring === "unavailable" && <p role="status" className="text-sm">Detailed scoring is temporarily unavailable.</p>}
      {savedToHistory === false && <p role="status" className="text-sm">This report could not be saved to practice history. Export a copy to keep it.</p>}
    </section>
  );
}
