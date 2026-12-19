import { lookup } from './lexicon.js';

// These are phrase readings, never global word replacements.
const senses = [
  ['ci abinci', 'cin wani abu kamar tuwo ko shinkafa', 'eat food'],
  ['ci jarabawa', 'samun nasara a jarabawa', 'pass an exam'],
  ['ci zaɓe', 'samun nasara a zaɓe', 'win an election'],
  ['ci wasa', 'samun nasara a wasa', 'win a match'],
  ['isa gari', 'zuwa wurin da mutane suke zama', 'arrive in town'],
  ['sayi gari a kasuwa', 'sayan gari da aka yi da hatsi ko rogo', 'buy flour at the market']
];

export function chatHints(text) {
  const normalized = text.normalize('NFC').toLowerCase().replace(/\s+/gu,' ');
  const tokens = ' '+normalized.replace(/[^\p{L}\p{M}]+/gu,' ')+' ';
  const phrases = senses.filter(([phrase])=>tokens.includes(' '+phrase+' '));
  const hints = lookup({source:normalized,target:'en'}).hints;
  return [
    phrases.length ? 'Prefer the whole expression over single-word glosses. Possible readings (phrase, Hausa meaning, English meaning): '+JSON.stringify(phrases) : '',
    hints
  ].filter(Boolean).join('\n');
}

function phraseReading(clause) {
  const verb = clause.replace(/^(?:na|ka|kin|ya|ta|mun|kun|sun) /u,'');
  return senses.find(([phrase])=>phrase===verb);
}

function balance(text,history) {
  // Resolve only an explicit, complete first-person ledger and an immediate follow-up.
  const question = /^(?:nawa|kuɗi nawa) (?:ne )?ya rage (?:mini|min|mani)\??(?: (?:ka |ki )?amsa da hausa(?: kawai)?[.!]?)?$/u;
  let statement = text;
  if (question.test(text)) {
    const previous = history.filter(m=>m.role==='user').at(-1)?.content;
    if (!previous || previous.length>=700) return;
    statement = previous.trim().toLowerCase().replace(/\s+/gu,' ');
  } else {
    const i = text.lastIndexOf('. ');
    if (i<0 || !question.test(text.slice(i+2))) return;
    statement = text.slice(0,i+1);
  }
  const m = statement.match(/^ina da ((?:naira |₦ ?)[0-9]{1,9})[.,] na kashe ((?:naira |₦ ?)[0-9]{1,9}(?: da (?:naira |₦ ?)[0-9]{1,9}){0,5})(?: a kasuwa)?\.?$/u);
  if (!m) return;
  const [start,...costs] = statement.match(/[0-9]+/g).map(Number);
  const left = start-costs.reduce((a,b)=>a+b,0);
  if (left<0) return;
  return 'An kashe ₦'+(start-left)+'. Saura ₦'+left+'.';
}

export function localChat(text,history) {
  const q = text.trim().normalize('NFC').toLowerCase().replace(/\s+/gu,' ');
  if (/^(?:wa|wane) (?:ne )?ya (?:ƙirƙiri|ƙirƙiro|gina|samar da) murya[?.!]*$/u.test(q))
    return 'Adamu Danjuma Abubakar ne ya ƙirƙiri Murya.';
  const compare = q.replace(/[“”"]/gu,'').match(/^(?:a taƙaice,? )?(?:(?:mene ne|menene|ina) bambanci tsakanin |me ya bambanta ma[’'ʼ]anar (gari|ci) a waɗannan jimloli[?:] )(.+?)[?.]?$/u);
  if (compare) {
    const [,focus,clauses] = compare;
    const parts = clauses.split(/ da |\. /u);
    if (parts.length===2) {
      const [a,b] = parts.map(phraseReading);
      if (a && b && a!==b && focus!=='gari' && a[0].startsWith('ci ') && b[0].startsWith('ci '))
        return '“'+parts[0]+'” na nufin '+a[1]+', “'+parts[1]+'” kuma na nufin '+b[1]+'.';
      if (a && b && a!==b && focus!=='ci' && a[0].includes('gari') && b[0].includes('gari')) {
        const explain = (part,meaning) => 'A jimlar “'+part+'”, gari na nufin '+(meaning[0]==='isa gari'?'wurin da mutane suke zama':'abin da ake samu idan an niƙa hatsi ko aka sarrafa rogo')+'.';
        return explain(parts[0],a)+' '+explain(parts[1],b);
      }
    }
  }
  return balance(q,history);
}

// Only obvious generation failures. No minimum hook count or dialect rewriting.
export function brokenChat(text) {
  const words = text.toLowerCase().match(/[\p{L}\p{M}\p{N}]+/gu) ?? [];
  if (!words.length) return true;
  for (let size=3;size<=10;size++) {
    for (let i=0;i+size*4<=words.length;i++) {
      let j=0;
      while (j<3*size && words[i+j]===words[i+size+j]) j++;
      if (j===3*size) return true;
    }
  }
  return false;
}
