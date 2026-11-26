"use client";

import { useState } from "react";
import { api } from "@/lib/api";
import { Button } from "@/components/ui/button";

export interface ScoreEvidenceItem {
  quote: string;
  question: string;
  original_answer: string;
  note: string;
  retry_focus: string;
}

interface Comparison {
  improvement?: string;
  gap?: string;
  next_action?: string;
}

export function ScoreEvidence({ evidence, round }: { evidence: ScoreEvidenceItem; round?: string }) {
  const [revision, setRevision] = useState("");
  const [comparison, setComparison] = useState<Comparison | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  async function compare(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const revised = revision.trim();
    if (!revised || busy) return;
    setBusy(true);
    setError("");
    setComparison(null);
    try {
      const { data } = await api<{ data: Comparison }>("/interviews/retry", {
        method: "POST",
        body: JSON.stringify({
          question: evidence.question,
          original_answer: evidence.original_answer,
          revised_answer: revised,
          focus: evidence.retry_focus,
          round_type: round || "mixed",
        }),
      });
      setComparison(data);
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : "The comparison could not be completed.");
    } finally {
      setBusy(false);
    }
  }

  return <div className="mt-3 space-y-3 text-sm">
    <blockquote className="border-l-2 border-primary pl-3 text-muted-foreground">“{evidence.quote}”</blockquote>
    {evidence.note && <p>{evidence.note}</p>}
    <details className="rounded-lg border p-3">
      <summary className="cursor-pointer font-medium">Retry this answer</summary>
      <form onSubmit={compare} className="mt-3 space-y-3">
        <p className="font-medium">{evidence.question}</p>
        {evidence.retry_focus && <p className="text-muted-foreground">{evidence.retry_focus}</p>}
        <details>
          <summary className="cursor-pointer text-muted-foreground">Original answer</summary>
          <p className="mt-2 whitespace-pre-wrap break-words">{evidence.original_answer}</p>
        </details>
        <label className="block space-y-1">
          <span>Revised answer</span>
          <textarea rows={4} className="w-full rounded-md border bg-background p-2" value={revision} maxLength={12000} disabled={busy} onChange={(event) => { setRevision(event.target.value); setComparison(null); }} />
        </label>
        <Button type="submit" size="sm" disabled={busy || !revision.trim() || revision.trim() === evidence.original_answer.trim()}>
          {busy ? "Comparing answers…" : "Compare attempts"}
        </Button>
        {error && <p role="alert" className="text-destructive">{error}</p>}
        {comparison && <dl aria-live="polite" className="space-y-2 rounded-lg bg-secondary/40 p-3">
          {comparison.improvement && <div><dt className="font-medium">What changed</dt><dd>{comparison.improvement}</dd></div>}
          {comparison.gap && <div><dt className="font-medium">Remaining gap</dt><dd>{comparison.gap}</dd></div>}
          {comparison.next_action && <div><dt className="font-medium">Next action</dt><dd>{comparison.next_action}</dd></div>}
        </dl>}
      </form>
    </details>
  </div>;
}
