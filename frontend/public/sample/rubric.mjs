export const questions = [
  {
    title: "Reliable API design",
    question: "A customer-support service calls an external LLM. How would you keep the API reliable if that provider becomes slow or unavailable?",
    context: "Consider what the client sees, how failures are handled, and how the team verifies reliability.",
    criteria: [
      {label:"Set a deadline or timeout", terms:["timeout","deadline","time limit"]},
      {label:"Bound retries or use a circuit breaker", terms:["retry","retries","backoff","circuit breaker"]},
      {label:"Fail safely with a clear fallback or error", terms:["fallback","error response","503","unavailable"]},
      {label:"Observe and test failure scenarios", terms:["monitor","metrics","logs","test","trace"]}
    ],
    example:"I would set a request timeout and use bounded retries with exponential backoff for transient failures. A circuit breaker would prevent cascading failures, and the API would return a clear 503 response or an explicitly labelled fallback. I would monitor latency and error rates and test simulated provider outages."
  },
  {
    title:"Grounded retrieval",
    question:"An employee asks an AI assistant about a company policy. How would you reduce unsupported answers when the documents contain conflicting versions?",
    context:"Explain a practical retrieval-augmented generation pipeline and what happens when evidence is insufficient.",
    criteria:[
      {label:"Retrieve relevant document chunks",terms:["retrieval","retrieve","embedding","vector","chunks"]},
      {label:"Resolve source/version precedence",terms:["version","current","effective date","precedence"]},
      {label:"Expose citations and source evidence",terms:["citation","cite","source","evidence"]},
      {label:"Abstain or escalate when uncertain",terms:["abstain","escalate","handoff","uncertain","cannot answer"]}
    ],
    example:"I would retrieve relevant chunks using embeddings and apply document version and effective-date precedence. The answer would cite its sources and expose the relevant evidence. If the retrieved policies conflict or are insufficient, I would escalate to a human instead of inventing a response."
  },
  {
    title:"Model evaluation",
    question:"A classifier predicts customer churn from historical data. How would you evaluate it before presenting it to the business?",
    context:"Include data splitting, the appropriate metrics, and how you avoid leaking test information.",
    criteria:[
      {label:"Use a stratified held-out split",terms:["holdout","held-out","held out","stratified","test split"]},
      {label:"Select or tune using training validation only",terms:["cross-validation","cross validation","validation fold","out-of-fold","training validation"]},
      {label:"Consider imbalance-aware metrics",terms:["precision","recall","f1","roc-auc","roc auc"]},
      {label:"State limitations and monitor performance",terms:["calibration","bias","fairness","drift","limitations","monitor"]}
    ],
    example:"I would create a stratified held-out test split, then use cross-validation only on the training partition for selection and threshold tuning. I would report precision, recall, F1 and ROC-AUC on the reserved test set, plus calibration and fairness limitations. Before real use I would independently validate and monitor drift."
  }
];
export function evaluateAnswer(question, answer) {
  if (!question || !Array.isArray(question.criteria)) throw new Error("Unknown question");
  const normalized = String(answer ?? "").toLowerCase().replace(/[–—]/g,"-");
  return question.criteria.map(criterion => ({
    label:criterion.label,
    matched:criterion.terms.some(term => {
      const escaped=term.replace(/[.*+?^${}()|[\]\\]/g,"\\$&");
      return new RegExp("\\b"+escaped+"\\b","i").test(normalized);
    })
  }));
}
