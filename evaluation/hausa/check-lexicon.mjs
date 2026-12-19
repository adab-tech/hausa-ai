import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {URL} from 'node:url';
import console from 'node:console';
import {entries} from '../../data/processed/murya_glosses/entries.js';
import {translateLocalV1} from '../../lib/muryaLocal.js';
import {translationPlan} from '../../lib/translationPolicy.js';
import {parseTranslation} from '../../lib/parallel.js';

const read = relative => readFileSync(new URL(relative,import.meta.url),'utf8').trimEnd().split('\n');
const files = {
  R:read('../../data/processed/robinson/en_ha_pairs.jsonl'),
  W:read('../../data/processed/hausa_en_open/ha_en_pairs.jsonl')
};
const heads=new Set();
for (const [key,line,en,ha] of entries) {
  const row=JSON.parse(files[key][line-1]);
  assert.deepEqual([row.source_en,row.target_ha],[en,ha],key+line);
  const [source,target,sense]=key==='W'?[ha,'en',en]:[en,'ha',ha];
  heads.add(target+'/'+source);
  const result=translateLocalV1({source,target});
  assert.equal(result.status,'glosses');
  assert.ok(result.text.split(' / ').includes(sense));
  assert.ok(result.evidence.some(e=>e.line===line && e.source===key));
}
const en=source=>translateLocalV1({source,target:'en'});
for (const [source,a,b] of [['hunger','yunwa','yinwa'],['mother','uwa','mahaifiya'],['father','uba','mahaifi']]) {
  const result = translateLocalV1({source,target:'ha'});
  assert.deepEqual(result.text.split(' / '),[a,b]);
  assert.equal(result.evidence[0].source,'R');
  assert.deepEqual(result.evidence[1],{source:'native-review',line:null});
  for (const form of [a,b]) {
    assert.equal(en(form.toUpperCase()+'?').text,source);
    assert.ok(translationPlan({source:'Na ji '+form+'.',target:'en'}).system.includes(source));
  }
}
assert.match(en('GARI.').text,/town, village.*flour/);
assert.match(en('Sannu').text,/hello.*sympathy/);
assert.equal(en('Ta sayi gari a kasuwa.').text,'She bought flour at the market.');
assert.equal(en('Mun isa gari da dare.').text,'We arrived in town at night.');
assert.equal(en('Wata ya fito.').text,'The moon has risen.');
assert.equal(en('Wata ɗaya ya wuce.').text,'A month has passed.');
assert.equal(en('Ta sayi gari a kasuwa amma ba ta sayi shinkafa ba.').status,'uncovered');
assert.equal(en('kasa').status,'uncovered');
assert.equal(en('ƙasa').status,'glosses');
assert.throws(()=>en('x'.repeat(3901)));
assert.throws(()=>translateLocalV1({source:'gari',target:'constructor'}));
assert.throws(()=>translateLocalV1({source:'',target:'ha'}));
assert.equal(translateLocalV1({source:'book',target:'ha'}).status,'uncovered');
const plan=translationPlan({source:'Wane gari ne?',target:'en'});
assert.match(plan.system,/town, village.*flour/);
assert.equal(plan.local,undefined);
const counts={};
for (const c of read('./cases.jsonl').map(line=>JSON.parse(line))) {
  if(!['en-ha','ha-en'].includes(c.group)) continue;
  const task=parseTranslation(c.text);
  const result=translateLocalV1(task);
  const bucket=c.group+' '+(result.status==='uncovered' && result.evidence.length?'hints only':result.status);
  counts[bucket]=(counts[bucket]??0)+1;
}
console.log({senses:entries.length,heads:heads.size,counts});
for (const subject of ['I','She','He','We','They']) {
  for (const verb of ['bought flour at the market','did not buy flour at the market','arrived in town','did not arrive in town']) {
    for (const when of ['',' yesterday',' at night']) {
      const source=subject+' '+verb+when+'.';
      const result=translateLocalV1({source,target:'ha'});
      assert.equal(result.status,'translation');
      assert.equal(en(result.text).text,source);
    }
  }
}
assert.equal(en('Ba mu isa gari ba jiya.').text,'We did not arrive in town yesterday.');
assert.equal(en('Bai sayi gari a kasuwa ba.').text,'He did not buy flour at the market.');
