let model;
async function load() {
  const {pipeline,env} = await import('https://cdn.jsdelivr.net/npm/@huggingface/transformers@3.7.6/dist/transformers.min.js');
  env.allowLocalModels = false;
  env.backends.onnx.wasm.numThreads = 1;
  return pipeline('text-generation','onnx-community/Qwen2.5-0.5B-Instruct',{
    revision:'22942cb7d7ba4cc81bb4673549ca4d4614469b5e',
    device:'wasm',dtype:'int8',
    progress_callback: e => {
      if(e.status==='progress' && e.file.endsWith('.onnx')) postMessage({progress:Math.floor(e.loaded/1e6)});
    }
  });
}
self.onmessage=async ({data})=>{
  try {
    model ??= await load();
    postMessage({running:true});
    const source=data.previous && data.answer.length<50 ? data.previous+' '+data.answer : data.answer;
    const input=source.replaceAll('<|','').replaceAll('|>','');
    const numbers = text => text.match(/\d+(?:[.]\d+)?/g) || [];
    const valid = text => numbers(text).every(n => numbers(input).includes(n));
    async function complete(instruction,prefix) {
      const prompt='<|im_start|>system\nYou are conducting a job interview. '+instruction+'<|im_end|>\n<|im_start|>user\n'+input+'<|im_end|>\n<|im_start|>assistant\n'+prefix;
      const out=await model(prompt,{max_new_tokens:52,do_sample:false,return_full_text:false});
      return (prefix+out[0].generated_text).trim().split('\n')[0].split(/(?<=[.!?])\s/)[0];
    }
    const feedback=await complete('Help me improve my answer by asking for missing evidence.', 'You could add more detail about how you');
    const prefix=data.turn===1?'What trade-offs did you consider when':data.turn===2?'What did you learn from':'How did you verify';
    let question=await complete('Ask a short interview question about the specific work described below.',prefix);
    if(!question.includes('?') || !valid(question)) question=await complete('Ask a brief interview question about a specific detail from this answer. End with a question mark.', 'Can you explain how');
    if(!valid(question) || !valid(feedback)) throw Error('Unsupported number');
    postMessage({text:'Feedback: '+feedback+'\nQuestion: '+question});
  } catch(e){postMessage({error:e.message});}
};