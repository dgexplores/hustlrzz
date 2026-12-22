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
import {interview} from './adaptive.mjs';
let history = [];
const reset = el('role').onchange;
el('role').onchange = () => {
  history = [];
  el('history').textContent = '';
  reset();
};
el('go').onclick = async () => {
  const answer = el('answer').value.trim();
  if (!answer) return show('Write an answer','Try the example to start.','');
  const role = el('role').selectedIndex;
  const result = await interview.invoke({role,answer:[...history,answer].join(' ')});
  if (role !== el('role').selectedIndex) return;
  const missing = result.missing;
  history.push(answer);
  el('history').textContent = history.map((a,i)=>'Turn '+(i+1)+' · '+a).join('\n');
  if (history.length >= 3) {
    show((3-missing.length)+' of 3 signals','Round complete',missing.length ? 'Practise next: '+missing.join(', ') : 'Review the evidence in your answers.');
    el('question').textContent = questions[role];
    history=[];
  } else {
    el('question').textContent = result.question;
    show((3-missing.length)+' of 3 signals',missing.length ? 'Missing: '+missing.join(', ') : 'Ready for a deeper question','Next question · '+result.question);
  }
  el('answer').value='';
};
