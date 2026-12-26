import test from "node:test";
import assert from "node:assert/strict";
import {questions,evaluateAnswer} from "../frontend/public/sample/rubric.mjs";
test("every fictional answer addresses all four checklist criteria",()=>{for(const q of questions)assert.equal(evaluateAnswer(q,q.example).filter(x=>x.matched).length,4);});
test("empty and irrelevant responses never receive coverage",()=>{for(const q of questions){assert.equal(evaluateAnswer(q,"").filter(x=>x.matched).length,0);assert.equal(evaluateAnswer(q,"hello").filter(x=>x.matched).length,0);}});
test("partial response gets partial coverage, not a fabricated score",()=>{assert.equal(evaluateAnswer(questions[0],"Use a timeout and a 503 fallback.").filter(x=>x.matched).length,2);});
test("matches are case insensitive and use word boundaries",()=>{assert.equal(evaluateAnswer(questions[0],"TIMEOUT").filter(x=>x.matched).length,1);assert.equal(evaluateAnswer(questions[0],"contest").filter(x=>x.matched).length,0);});
