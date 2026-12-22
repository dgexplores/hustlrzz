const el = id => document.getElementById(id);
function show(title, why, next) {
  el('result').textContent = title;
  el('why').textContent = why;
  el('next').textContent = next;
  if (innerWidth < 740) document.querySelector('aside').scrollIntoView({block:'nearest'});
}
const questions = [el('question').textContent, 'Tell me about a product decision backed by customer feedback.'];
el('sample').onclick = () => {
  el('answer').value = el('role').selectedIndex ?
    'Customers struggled with checkout. I interviewed buyers and simplified the form. Completion rose by 12%.' :
    'Checkout failed during a release. I rolled back the deployment and restored service in 8 minutes.';
  show('Example loaded','Review the revised answer.','Use your own verified results in a real interview.');
};
import {interview} from './adaptive.mjs';
import {parseResponse} from './response.mjs';
let turns = [], worker, ready=false, busy=false;
const ai = () => el('mode').value === 'ai';
function lock(value) {
  busy=value;
  for (const id of ['go','mode','role','sample','answer','reset']) el(id).disabled=value;
  el('stop').hidden=!value;
}
function reset() {
  turns=[];
  el('history').textContent='';
  el('status').textContent='';
  el('question').textContent=questions[el('role').selectedIndex];
  el('go').textContent=ai() ? 'Get AI feedback' : 'Submit answer';
  el('note').textContent=ai() ?
    'Qwen 2.5 0.5B runs on this device. First use downloads about 512 MB plus runtime files. Use Wi-Fi. AI advice can be wrong.' :
    'LangGraph uses local keyword rules. No AI model or model download.';
  show('Ready to practise','Write a short answer in English or load an example.','Your answers stay in this browser. Avoid private information.');
}
el('role').onchange=el('reset').onclick=()=>{el('answer').value='';reset();};
el('mode').onchange=reset;
reset();

function generate(input) {
  return new Promise((resolve,reject)=>{
    worker ??= new Worker('coach.js',{type:'module'});
    const timer=setTimeout(()=>fail('The model took too long.'), 420000);
    function fail(reason){
      clearTimeout(timer);
      worker.terminate();
      worker=null;
      ready=false;
      reject(Error(reason));
    }
    el('stop').onclick=()=>fail('Cancelled.');
    worker.onerror=()=>fail('Could not start Qwen.');
    el('status').textContent=ready?'Generating feedback…':'Connecting to the model host…';
    worker.onmessage=({data})=>{
      if(data.error) return fail('Model unavailable. Check your connection and available memory.');
      if(data.progress!==undefined) el('status').textContent='Loading Qwen · '+data.progress+' MB of about 512 MB';
      if(data.running) {
        ready=true;
        el('status').textContent='Qwen is reading your answer…';
      }
      if(data.text!==undefined) {
        clearTimeout(timer);
        resolve(data.text);
      }
    };
    worker.postMessage(input);
  });
}
el('go').onclick=async()=>{
  if(busy) return;
  const answer=el('answer').value.trim();
  if(!answer) {el('status').textContent='Enter your answer first.';el('answer').focus();return;}
  if(turns.length===3) reset();
  const question=el('question').textContent;
  const role=el('role').selectedIndex;
  lock(true);
  try {
    let feedback,next;
    if(ai()){
      const input={answer,turn:turns.length,previous:turns.at(-1)?.answer.slice(-200)};
      show('Preparing feedback','The first download can take several minutes.','You can cancel and switch to quick practice at any time.');
      const raw=await generate(input);
      const parsed=parseResponse(raw);
      if(!parsed) throw Error('Qwen did not return a complete response. Try a more specific example.');
      feedback=parsed.feedback;
      next=parsed.question;
      el('status').textContent='Generated locally · Qwen 2.5 0.5B';
    } else {
      const result=await interview.invoke({role,answer:[...turns.map(t=>t.answer),answer].join(' ')});
      feedback=result.missing.length ? 'Add '+result.missing.join(', ').toLowerCase()+'.' : 'Context, action and outcome found.';
      next=result.question;
      el('status').textContent='Rule-based practice · '+(3-result.missing.length)+' of 3 signals';
    }
    turns.push({question,answer,feedback});
    el('history').textContent=turns.map((t,i)=>(i+1)+'. '+t.question+'\n'+t.answer+'\nFeedback · '+t.feedback).join('\n\n');
    const done=turns.length===3;
    el('question').textContent=done ? questions[role] : next;
    show(done?'Round complete':'Turn '+turns.length+' of 3',feedback,(done?'For further practice · ':'Next question · ')+next);
    el('answer').value='';
    if(done) el('go').textContent='Start another round';
  } catch(e) {
    el('status').textContent=e.message;
    show('Answer saved in the editor',e.message,'Retry or select Quick practice for a rule-based follow-up.');
  } finally { lock(false); }
};
