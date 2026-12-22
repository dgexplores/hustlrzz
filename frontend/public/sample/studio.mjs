import {questions, evaluateAnswer} from "./rubric.mjs";
const get = id => document.getElementById(id);
let index=0; let attempts=questions.map(()=>[]);
const answer=get("answer"), form=get("answerForm"), feedback=get("feedback"), summary=get("summary");
function item(parent,text){const node=document.createElement("li");node.textContent=text;parent.append(node);return node;}
function render(){
  const q=questions[index]; get("steps").replaceChildren();
  questions.forEach((question,i)=>{const li=item(get("steps"),question.title+(attempts[i].length?" · reviewed":"")); if(i===index)li.setAttribute("aria-current","step");});
  get("completed").textContent=attempts.filter(a=>a.length).length+" of "+questions.length+" reviewed";
  get("position").textContent="Question "+(index+1)+" · "+q.title;
  get("progress").style.width=((index+1)/questions.length*100)+"%";
  get("question").textContent=q.question;get("context").textContent=q.context;
  answer.value="";answer.disabled=false;get("review").disabled=false;get("sample").disabled=false;
  feedback.hidden=true;summary.hidden=true;form.hidden=false;get("error").textContent="";get("counter").textContent="0 / 3000 characters";
}
answer.addEventListener("input",()=>{get("counter").textContent=answer.value.length+" / 3000 characters";get("error").textContent="";});
get("sample").addEventListener("click",()=>{answer.value=questions[index].example;answer.dispatchEvent(new Event("input"));answer.focus();});
form.addEventListener("submit",event=>{
  event.preventDefault();const value=answer.value.trim();
  if(value.length<12){get("error").textContent="Enter at least 12 characters to review an answer.";answer.focus();return;}
  const results=evaluateAnswer(questions[index],value), total=results.filter(r=>r.matched).length;
  const previous=attempts[index].at(-1);attempts[index].push(total);
  get("score").textContent=total+" / "+results.length;
  get("result").textContent=total===results.length?"All checklist topics detected":"Review the missing topics";
  get("comparison").textContent=previous===undefined?"A keyword match indicates topic coverage, not whether your explanation is correct.":"Previous coverage: "+previous+"/"+results.length+". Latest: "+total+"/"+results.length+".";
  get("criteria").replaceChildren();
  results.forEach(r=>item(get("criteria"),(r.matched?"Detected: ":"Consider adding: ")+r.label));
  feedback.hidden=false;answer.disabled=true;get("review").disabled=true;get("sample").disabled=true;get("next").textContent=index===questions.length-1?"Finish review":"Next question";
  get("completed").textContent=attempts.filter(a=>a.length).length+" of "+questions.length+" reviewed";
  get("retry").focus();
});
get("retry").addEventListener("click",()=>{answer.disabled=false;get("review").disabled=false;get("sample").disabled=false;feedback.hidden=true;answer.focus();});
get("next").addEventListener("click",()=>{
  if(!attempts[index].length)return;
  if(index<questions.length-1){index++;render();answer.focus();return;}
  form.hidden=true;feedback.hidden=true;summary.hidden=false;get("question").textContent="Your interview review";get("context").textContent="";
  get("reports").replaceChildren();questions.forEach((q,i)=>item(get("reports"),q.title+": "+attempts[i].at(-1)+" / "+q.criteria.length));
  get("restart").focus();
});
get("restart").addEventListener("click",()=>{index=0;attempts=questions.map(()=>[]);render();answer.focus();});
render();
