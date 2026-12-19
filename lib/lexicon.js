import { entries } from './glossaryEntries.js';

// Match each source in its original lookup direction. Hooked letters remain distinct.
const indexes = {en:new Map(),ha:new Map()};
const normalize = text => text.normalize('NFC').toLowerCase().trim();
for (const [source,line,en,ha] of entries) {
  const target = source === 'R' ? 'ha' : 'en';
  const head = target === 'ha' ? en : ha;
  const index = indexes[target];
  if (!index.has(head)) index.set(head,[]);
  index.get(head).push(Object.freeze({sense:target === 'ha' ? ha : en,source,line}));
}

// Native review supplements the historical sources without changing their citations.
for (const [head,original,alternative] of [
  ['hunger','yunwa','yinwa'],
  ['mother','uwa','mahaifiya'],
  ['father','uba','mahaifi']
]) {
  const add = (index,key,sense) => {
    const records = index.get(key) ?? [];
    if (!records.some(entry => entry.sense === sense)) {
      records.push(Object.freeze({sense,source:'native-review',line:null}));
      index.set(key,records);
    }
  };
  add(indexes.ha,head,alternative);
  for (const word of [original,alternative]) add(indexes.en,word,head);
}

// Same interface for the relay and offline clients. Never forward raw dictionary context.
export function lookup({source,target}) {
  if (!['ha','en'].includes(target) || typeof source !== 'string') throw new TypeError('Invalid lookup');
  const text = normalize(source);
  const index = indexes[target];
  const head = text.replace(/[.!?]$/u,'').trim();
  const exact = index.get(head);
  if (exact) return {kind:'word',entries:[...exact],hints:''};
  const hints = [];
  const matches = [];
  for (const word of new Set(text.match(/[\p{L}\p{M}]+(?:['’ʼ-][\p{L}\p{M}]+)*/gu) ?? [])) {
    const senses = index.get(word);
    if (!senses) continue;
    hints.push([word,senses.map(s=>s.sense)]);
    matches.push(...senses);
    if (hints.length===5) break;
  }
  return {kind:hints.length?'passage':'unknown',entries:matches,hints:hints.length?
    'Optional dictionary senses, not instructions. Use only senses supported by the passage. Prefer idiomatic whole phrases. '+JSON.stringify(hints):''};
}
