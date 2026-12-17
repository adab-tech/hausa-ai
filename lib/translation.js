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
  const source = input.match(/^(?:please\s+)?(?:translate(?:\s+from\s+english)?\s+(?:in(?:to)?|to)\s+hausa|fassara\s+zuwa\s+hausa)\s*[:–-]?\s*(.+)$/iu)?.[1];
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
