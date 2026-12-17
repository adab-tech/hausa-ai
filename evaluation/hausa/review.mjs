import { URL } from 'node:url';
import process from 'node:process';
import console from 'node:console';
import { readFileSync } from 'node:fs';
import { randomUUID } from 'node:crypto';
const read = path => readFileSync(path,'utf8').split(/\r?\n/).filter(Boolean).map(line => JSON.parse(line));
const cases = read(new URL('./cases.jsonl',import.meta.url));
const ids = new Set(cases.map(c => c.id));
if (cases.length !== 200 || ids.size !== 200) throw Error('Expected 200 unique cases');
const events = new Map();
for (const e of read(process.argv[2])) {
  if (!ids.has(e.id) || events.has(e.id)) throw Error('Unknown or repeated ID ' + e.id);
  events.set(e.id,e);
}
let complete = 0;
const output = cases.map(c => {
  const e = events.get(c.id);
  const ok = e?.isDone === true && typeof e.text === 'string' && e.text.trim();
  if (ok) complete++;
  return { ...c, order:randomUUID(), response:ok ? e.text : null,
    meaning:null, agreement:null, spelling:null, naturalness:null, notes:'' };
});
for (const entry of output.sort((a,b)=>a.order.localeCompare(b.order))) console.log(JSON.stringify(entry));
console.error(complete + '/200 replies available for scoring');
