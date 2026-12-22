export function parseResponse(raw) {
  const text = raw.trim().replaceAll('**','').replace(/^feedback\s*:\s*/i,'');
  const match = text.match(/\nQuestion:\s*([^?]+?\?)/i) || text.match(/(?:^|\n|(?<=[.!])\s+)(?:(?:follow[- ]?up )?question\s*:\s*)?([^?\n]+\?)/i);
  const question = match?.[1]?.trim();
  const feedback = (match ? text.slice(0,match.index) : text).trim();
  if (!feedback || !question || feedback.length<10 || question.length<12) return null;
  return {feedback,question};
}
