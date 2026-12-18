// Offline by default. Only the checked-in development set is used.
import {readFileSync} from 'node:fs';
import console from 'node:console';
import process from 'node:process';
import {URL} from 'node:url';
import {translationPlan} from '../../lib/translationPolicy.js';
import {translationRisk} from '../../lib/translation.js';
import {parseTranslation} from '../../lib/parallel.js';
import {version} from '../../lib/hausa.js';

const [mode='rules',model] = process.argv.slice(2);
const endpoints = new Map([['ollama','http://127.0.0.1:11434/v1'],['llama','http://127.0.0.1:8080/v1']]);
if (mode !== 'rules' && (!endpoints.has(mode) || !model || /cloud/i.test(model))) {
  throw new Error('Use rules, ollama LOCAL_MODEL or llama LOCAL_MODEL');
}
const base = endpoints.get(mode);
if (base) {
  const response = await globalThis.fetch(base+'/models',{redirect:'error',signal:globalThis.AbortSignal.timeout(5000)});
  if (!response.ok || !(await response.json()).data?.some(m=>m.id===model)) {
    throw new Error('Model must already be loaded locally under the exact ID');
  }
}
const rows=readFileSync(new URL('./cases.jsonl',import.meta.url),'utf8').trim().split('\n')
  .map(s=>JSON.parse(s)).filter(c=>['en-ha','ha-en'].includes(c.group));
const counts={};
for (const row of rows) {
  const task=parseTranslation(row.text);
  const plan=translationPlan(task);
  const start=Date.now();
  let text=plan.local, actual=plan.route ?? 'none', status=text?'answer':'uncovered';
  if (base) {
    // Always test the model itself, even for local grammar hits.
    text=''; actual='unknown'; status='error';
    try {
      const response=await globalThis.fetch(base+'/chat/completions',{
        method:'POST',redirect:'error',signal:globalThis.AbortSignal.timeout(60000),
        headers:{'content-type':'application/json'},
        body:JSON.stringify({model,temperature:0.1,max_tokens:512,stream:false,
          messages:[{role:'system',content:plan.system},{role:'user',content:plan.source}]})
      });
      if (response.ok) {
        const data=await response.json();
        actual=data.model||'unknown';
        const choice=data.choices?.[0];
        text=choice?.message?.content?.trim()||'';
        status=actual!==model?'model-mismatch':choice?.finish_reason==='length'?'truncated':text?'answer':'empty';
      } else status='http-'+response.status;
    } catch { status='transport-error'; }
  }
  const risk=text?(translationRisk(task,text)||(plan.missingMost(text)?'omission':'')):'';
  const key=row.group+'/'+status;
  counts[key]=(counts[key]||0)+1;
  console.log(JSON.stringify({id:row.id,promptVersion:version,mode,requested:model,model:actual,status,text:text||'',risk,elapsedMs:Date.now()-start}));
  if (base && status!=='answer') {process.exitCode=1;break;}
}
console.error(JSON.stringify(counts));
