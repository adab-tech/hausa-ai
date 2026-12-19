import {hausaCardinal} from './gyara/numbers.js';
// Small, original bilingual glossary. Hints are alternatives, not word substitutions.
// Only screen explicit English-to-Hausa requests with multiple known concepts.
const terms = [
  ['children','yara, ƴaƴa, ɗalibai',/^(yara|ƴa|ɗalib)/u],
  ['school','makaranta',/^makarant/u],
  ['learn','koya, koyi',/^koy/u],
  ['read','karanta, karatu',/^(karan|karat)/u],
  ['write','rubuta, rubutu',/^rubut/u],
  ['teacher','malami, malama',/^malam/u],
  ['book','littafi, littattafai',/^litt/u],
  ['water','ruwa',/^ruw/u],
  ['drink','sha',/^sha/u],
  ['hunger','yunwa, yinwa',/^y[ui]nwa/u],
  ['food','abinci',/^(abinci|abincin)/u],
  ['market','kasuwa',/^kasuw/u],
  ['house','gida',/^gid/u],
  ['mother','uwa, mahaifiya, inna',/^(uwa|mahaif|inna|mama)/u],
  ['father','uba, mahaifi, baba',/^(uba|mahaif|baba)/u],
  ['today','yau',/^yau/u],
  ['tomorrow','gobe',/^gobe/u],
  ['yesterday','jiya',/^jiya/u],
  ['money','kuɗi',/^kuɗ/u],
  ['hospital','asibiti',/^asibit/u],
  ['rain','ruwan sama, ruwa',/^ruw/u]
];
export function translationCheck(input) {
  const source = input.match(/^(?:please\s+)?(?:translate(?:\s+from\s+english)?\s+(?:in(?:to)?|to)\s+hausa|fassara\s+zuwa\s+hausa)\s*[:–-]?\s*([\s\S]+)$/iu)?.[1];
  const words = new Set(source?.toLowerCase().match(/[a-z]+/g) ?? []);
  const selected = terms.filter(([term]) => words.has(term));
  return {
    hints: selected.length ? '\nTranslate only the source. Possible senses in context: ' +
      selected.map(([term, gloss]) => term + ' → ' + gloss).join('; ') : '',
    missingMost(answer) {
      if (selected.length < 3) return false;
      const tokens = answer.toLowerCase().match(/\p{L}+/gu) ?? [];
      return selected.filter(([, , pattern]) => tokens.some(t => pattern.test(t))).length * 2 < selected.length;
    }
  };
}

// Conservative rejection signals for explicit translation, never a quality score.
export function translationRisk(task, answer) {
  if (!task) return '';
  const tokenize = s => s.normalize('NFC').toLowerCase().match(/[\p{L}\p{M}\p{N}]+/gu) ?? [];
  const src = tokenize(task.source);
  const dst = tokenize(answer);
  if (!src.length) return '';
  if (!dst.length) return 'empty';
  const loop = words => {
    for (let n=2;n<=6;n++) {
      for (let i=0;i+3*n<=words.length;i++) {
        let k=0;
        while (k<2*n && words[i+k]===words[i+n+k]) k++;
        if (k===2*n) return true;
      }
    }
    return false;
  };
  if (loop(dst) && !loop(src)) return 'repetition';
  const en = task.target==='ha' ? task.source : answer;
  const ha = task.target==='ha' ? answer : task.source;
  const negativeEn = /\b(?:did|do|does|has|have|had|will|was|were|is|are|can)\s+not\b|\b(?:did|do|does|has|have|had|wo|was|were|is|are|ca)n['’]t\b|\b(?:never|cannot|unable|no longer)\b/i.test(en);
  const negativeHa = /(?:^|\s)(?:ba(?=\s+(?:mu|ta|ka|ki|su|shi|na|ya|za|a|ku|sa|ne|ce|da)\b|[.!?,]|$)|bai|ban|babu|bata|basu|bamu|baki|baka|kada|kar|rashin|gaza)(?=\s|[.!?,]|$)/iu.test(ha);
  if (task.target==='ha' && negativeEn && !negativeHa) return 'lost-negation';
  if (task.target==='en' && /^\s*(?:ba\s+(?:mu|ta|su|shi|ka|ki)|bai|ban)\s+.+\s+ba\b/iu.test(ha) &&
      !negativeEn && !/\b(?:no|not|without|failed|lack|neither)\b/i.test(en)) return 'lost-negation';
  // Keep digit strings exact in numeric translations, including leading zeroes.
  const numbers = s => (s.normalize('NFKC').replace(/(\d),(?=\d{3}\b)/g,'$1').match(/\p{Nd}+(?:\.\p{Nd}+)?/gu) ?? []).sort().join('|');
  const counts = new Map([['two','biyu'],['three','uku'],['four','huɗu'],['five','biyar']]);
  if (task.target==='en') {
    const matches = [...ha.toLowerCase().matchAll(/(?:^|\s)(?:littattafa[in]|yara|motoci|gidaje|ɗalibai)\s+(?:nan\s+)?(biyu|uku|huɗu|biyar)(?=[.!?,;:]|\s|$)/gu)];
    if (matches.length===1) {
      const index = [...counts.values()].indexOf(matches[0][1]);
      if (!dst.includes([...counts.keys()][index]) && !dst.includes(String(index+2))) return 'lost-count';
    }
  }
  if (task.target==='ha') {
    // Small unambiguous quantity + count-noun subset. Skip compounds.
    const simple = en.toLowerCase().match(/(?:^|\s)(two|three|four|five) (?:books|children|cars|houses|students)\b/g) ?? [];
    if (simple.length===1 && !/\b(?:twenty|thirty|forty|fifty|sixty|seventy|eighty|ninety|hundred|thousand|and)\b/i.test(en)) {
      const n = simple[0].trim().split(' ')[0];
      if (!dst.includes(counts.get(n)) && !dst.includes(String([...counts.keys()].indexOf(n)+2))) return 'lost-count';
    }
  }
  const value = numbers(task.source);
  if (value && value!==numbers(answer)) {
    // Accept a single naira amount expressed in words, preserving codes separately.
    if (task.target==='ha' && !numbers(answer) && /^[1-9]\d{0,8}$/.test(value)
        && /₦\s*\d/.test(task.source)) {
      const phrase = 'naira '+hausaCardinal(Number(value));
      const normalized = ha.toLowerCase().replace(/\s+/g,' ').replace(/[’ʼ]/g,"'");
      if (normalized.endsWith(phrase) || ['.',',','!','?',';'].some(p=>normalized.includes(phrase+p))) return '';
    }
    return 'changed-digits';
  }
  return '';
}
