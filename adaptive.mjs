import {Annotation, StateGraph, START, END} from '@langchain/langgraph';

const state = Annotation.Root({
  answer: Annotation(), role: Annotation(), missing: Annotation(), question: Annotation()
});
const prompts = {
  context: ['What failed and who was affected?', 'Which customer problem led to this decision?'],
  action: ['What did you personally change to restore service?', 'What did you personally change after the interviews?'],
  impact: ['How long did recovery take and how did you verify it?', 'Which metric moved and by how much?'],
  depth: ['How would you prevent a repeat incident?', 'How would you rule out other causes of the improvement?']
};
const cues = [
  [/outage|failed|struggled|problem|challenge|customer/i,'Context'],
  [/\bI\s+\w+/i,'Personal action'],
  [/\d+\s*(%|minutes?|hours?|days?|users?|customers?)/i,'Measured outcome']
];
const builder = new StateGraph(state).addNode('assess', s => ({
  missing: cues.filter(([pattern])=>!pattern.test(s.answer)).map(([,label])=>label)
})).addEdge(START,'assess');
for (const [route,questions] of Object.entries(prompts)) {
  builder.addNode(route,s=>({question:questions[s.role]})).addEdge(route,END);
}
export const interview = builder.addConditionalEdges('assess',s =>
  ['context','action','impact'][cues.findIndex(([,label])=>s.missing.includes(label))] ?? 'depth'
).compile();
