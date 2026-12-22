import test from 'node:test';
import assert from 'node:assert/strict';
import {parseResponse} from './response.mjs';
test('separates model feedback and question',()=>{
  assert.deepEqual(parseResponse('**Feedback:** Good rollback detail.\nQuestion: How did you verify recovery?'),{feedback:'Good rollback detail.',question:'How did you verify recovery?'});
});
test('requires feedback and a complete follow-up',()=>{
  for (const raw of ['','Good rollback detail.','Question: How did you verify recovery?','Feedback: Good detail.\nQuestion: How did']) assert.equal(parseResponse(raw),null);
});
