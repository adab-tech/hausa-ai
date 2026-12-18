// Provider-independent, in-process interface. No credentials or network.
import { translationPlan } from './translationPolicy.js';
import { version } from './hausa.js';

export function translateLocalV1(input) {
  if (!input || typeof input.source!=='string' || input.source.length>3900 ||
      !input.source.trim() || !['ha','en'].includes(input.target)) {
    throw new TypeError('Expected 1–3900 characters and target ha or en');
  }
  const {local,route,lexicon} = translationPlan(input);
  const evidence = route==='local-grammar' ? [] :
    lexicon.entries.map(({source,line})=>({source,line}));
  return {
    apiVersion:1,promptVersion:version,target:input.target,
    status:!local?'uncovered':route==='local-grammar'?'translation':'glosses',
    route:route??null,text:local??null,evidence
  };
}
