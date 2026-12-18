import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {URL} from 'node:url';
import console from 'node:console';
import process from 'node:process';
import {translationRisk,translationCheck} from '../../lib/translation.js';
import {localTranslation,parseTranslation} from '../../lib/parallel.js';
import {constitution} from '../../lib/hausa.js';
import relay from '../../api/murya-chat-full.js';

const rows = readFileSync(new URL('./cases.jsonl',import.meta.url),'utf8').trim().split('\n').map(s=>JSON.parse(s));
const pairs=rows.filter(c=>['en-ha','ha-en'].includes(c.group));
assert.equal(pairs.length,40);
for (const c of pairs) {
  const task=parseTranslation(c.text);
  assert.ok(task,c.id);
  assert.equal(translationRisk(task,c.reference),'',c.id);
  assert.equal(translationCheck(c.text).missingMost(c.reference),false,c.id);
}
const probe='Translate into Hausa: She did not buy the three books yesterday.';
const task=parseTranslation(probe);
const bad='Murya ga ni a cikin ƙarami a cikin ƙarami a cikin ƙarami ga jiya.';
const good='Ba ta sayi littattafan nan uku ba jiya.';
assert.equal(translationRisk(task,bad),'repetition');
assert.equal(translationRisk(task,'Ta sayi littattafan uku jiya.'),'lost-negation');
assert.equal(translationRisk(task,'Ba ta sayi littattafan biyu ba jiya.'),'lost-count');
assert.equal(translationRisk(task,good),'');
assert.equal(translationRisk({target:'en',source:'Ba mu samu ruwan sha ba tun jiya.'},'We have had drinking water since yesterday.'),'lost-negation');
assert.equal(translationRisk({target:'ha',source:'I paid ₦800.'},'Na biya ₦80.'),'changed-digits');
assert.equal(translationRisk({target:'ha',source:'I paid ₦5,000.'},'Na biya ₦5000.'),'');
assert.equal(translationRisk({target:'ha',source:'Go home, go home, go home.'},'Je gida, je gida, je gida.'),'');
assert.equal(new Set(['feminine','masculine','unspecified'].map(addresseeGender=>constitution({addresseeGender}))).size,3);

assert.equal(translationRisk({target:'ha',source:'She did not give me a book.'},'Ta ba ni littafi.'),'lost-negation');
assert.equal(translationRisk({target:'ha',source:'She gave me a book.'},'Ta ba ni littafi.'),'');
assert.equal(translationRisk({target:'en',source:'Yara uku sun dawo.'},'Two children returned.'),'lost-count');
assert.equal(translationRisk({target:'en',source:'Yara uku sun dawo.'},'Three children returned.'),'');
assert.equal(translationRisk(task,'...'),'empty');
for (const who of ['I','She','He','We','They'])
  for (const verb of ['bought','did not buy'])
    for (const article of ['','the '])
      for (const n of ['two','three','four','five'])
        for (const when of ['',' yesterday']) {
          const source=who+' '+verb+' '+article+n+' books'+when+'.';
          const result=localTranslation(source,'ha');
          assert.equal(localTranslation(result,'en'),source);
          assert.equal(translationRisk({target:'ha',source},result),'');
          assert.equal(translationRisk({target:'en',source:result},source),'');
        }
assert.equal(localTranslation('They did not buy four books.','ha'),'Ba su sayi littattafai huɗu ba.');
assert.equal(localTranslation('He bought two books yesterday.','ha'),'Ya sayi littattafai biyu jiya.');
assert.equal(localTranslation('She did not buy thirty books.','ha'),undefined);
for (const [source,expected] of [
  ['Ta ci abinci.', 'She ate food.'], ['Ta ci jarabawa.', 'She passed the exam.'],
  ['Ya ci zaɓe.', 'He won the election.'], ['Sun ci wasa.', 'They won the match.'],
  ['Ta ba ni littafi.', 'She gave me a book.'], ['Ba ta ba ni littafi ba.', 'She did not give me a book.']
]) {
  assert.equal(localTranslation(source,'en'),expected);
  assert.equal(localTranslation(expected,'ha'),source);
}
assert.equal(localTranslation('Ta ci jarabawa amma ta gaza a hira.','en'),undefined);
const origin='https://example.org';
const call=async text=>{
  const r=await relay.fetch(new globalThis.Request(origin+'/api/murya-chat-full',{method:'POST',
    headers:{origin,'content-type':'application/json'},body:JSON.stringify({text,history:[{role:'user',text:'private'}]})}));
  assert.equal(r.status,200);
  return JSON.parse((await r.text()).slice(6));
};
process.env.VITE_MURYA_CHAT_RELAY='1';
delete process.env.MURYA_APPROVED_QA;
delete process.env.MURYA_OPENROUTER_PREVIEW_KEY;
let responses=[bad,good,bad,bad];
const sent=[];
globalThis.fetch=async (_,opts)=>{
  sent.push(JSON.parse(opts.body));
  return globalThis.Response.json({model:'fixture',choices:[{message:{content:responses.shift()}}]});
};
assert.equal((await call('Write 4 in Hausa')).text,'huɗu');
assert.equal((await call(probe)).text,good);
assert.equal((await call('Fassara zuwa Turanci: Ta ci jarabawa.')).text,'She passed the exam.');
const gloss=await call('Fassara zuwa Turanci: Gari');
assert.equal(gloss.model,'local-dictionary');
assert.equal(gloss.evidence.length,3);
assert.ok(gloss.evidence.every(e=>e.source==='W'));
assert.equal((await call('Translate into Hausa: greeting')).text,'gaisuwa');
assert.equal(sent.length,0);
const remoteProbe='Translate into Hausa: Yesterday she did not buy the three books.';
process.env.MURYA_OPENROUTER_PREVIEW_KEY='offline-mock';
assert.equal((await call(remoteProbe)).text,good);
assert.equal((await call(remoteProbe)).model,'local-abstention');
assert.equal(sent.length,4);
for (const b of sent) {
  assert.ok(b.model.endsWith(':free') && !b.models);
  assert.equal(b.messages.length,2);
  assert.ok(!b.messages[0].content.includes('[ADDRESSEE_GENDER]'));
  assert.equal(b.messages[1].content,'Yesterday she did not buy the three books.');
  assert.ok(!JSON.stringify(b).includes('private'));
  assert.ok((b.models??[b.model]).every(m=>m==='openrouter/free'||m.endsWith(':free')));
}
console.log('40 reference translations accepted. Incident, number, free routing, privacy, retry and abstention checks passed.');
