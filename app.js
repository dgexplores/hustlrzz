const el = id => document.getElementById(id);
function show(title, why, next) {
  el('result').textContent = title;
  el('why').textContent = why;
  el('next').textContent = next;
  if (innerWidth < 740) document.querySelector('aside').scrollIntoView({block:'nearest'});
}
const questions = [el('question').textContent, 'Tell me about a product decision backed by customer feedback.'];
el('role').onchange = () => {
  el('question').textContent = questions[el('role').selectedIndex];
  el('answer').value = '';
  show('New question','Write your response or load an example.','Review the structure before you practise aloud.');
};
el('sample').onclick = () => {
  el('answer').value = el('role').selectedIndex ?
    'Customers struggled with checkout. I interviewed buyers and simplified the form. Completion rose by 12%.' :
    'Checkout failed during a release. I rolled back the deployment and restored service in 8 minutes.';
  show('Example loaded','Review the revised answer.','Use your own verified results in a real interview.');
};
el('go').onclick = () => {
  const answer = el('answer').value;
  const checks = [
    [/outage|failed|struggled|problem|challenge|customer/i,'Context'],
    [/\bI\s+\w+/i,'Personal action'],
    [/\d+\s*(%|minutes?|hours?|days?|users?|customers?)/i,'Measured outcome']
  ];
  const missing = checks.filter(([pattern])=>!pattern.test(answer)).map(([,label])=>label);
  show((3-missing.length)+' of 3 signals',checks.map(([pattern,label])=>(pattern.test(answer)?'✓ ':'– ')+label).join('\n'),
    missing.length ? 'Add: '+missing.join(', ')+'. Try the stronger example and review it again.' : 'All three signals found. Rehearse aloud and be ready to explain the result.');
};
