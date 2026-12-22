import test from 'node:test';
import assert from 'node:assert/strict';
import {interview} from './adaptive.mjs';
for (const role of [0,1]) {
  test('Adaptive path for role '+role,async()=>{
    const seen=new Set();
    for (const answer of ['Hello','Customer problem','Customer problem I fixed','Customer problem I fixed in 5 minutes']) {
      const result=await interview.invoke({role,answer});
      assert.equal(result.missing.length,3-seen.size);
      seen.add(result.question);
    }
    assert.equal(seen.size,4);
  });
}
