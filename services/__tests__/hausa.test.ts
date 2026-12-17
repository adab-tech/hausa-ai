// @vitest-environment node
import { expect, it } from 'vitest';
import { constitution, cleanAnswer, localAnswer } from '../../lib/hausa.js';
import { prepareForSpeech } from '../../lib/gyara/speech.js';

it('keeps gender, register and tutor instructions independent of user text', () => {
  const prompts = ['masculine','feminine','unspecified'].map(addresseeGender =>
    constitution({addresseeGender,vibe:'Academic',mode:'tutor'}));
  expect(new Set(prompts).size).toBe(3);
  expect(prompts[0]).toContain('kake');
  expect(prompts[1]).toContain('kike');
  expect(prompts[2]).toContain('ask once');
  expect(prompts.every(p => p.includes('Academic') && p.includes('Teach Hausa'))).toBe(true);
  expect(constitution({vibe:'INJECT',addresseeGender:'INJECT'})).not.toContain('INJECT');
});

it('keeps corrections server-side and exact', () => {
  const snapshot = JSON.stringify([{status:'pending',originalText:'a',correction:'x'},
    {status:'approved',originalText:'a',correction:'y'}]);
  expect(localAnswer('a', snapshot)).toBe('y');
  expect(localAnswer('aa', snapshot)).toBeUndefined();
  expect(localAnswer('a', '{')).toBeUndefined();
  expect(localAnswer('Ki rubuta ٥٠٠ da kalmomi.', '')).toBe('ɗari biyar');
  expect(localAnswer('Spell out 4 in Hausa', '')).toBe('huɗu');
});

it('preserves quotes, glottal stops and speech content', () => {
  expect(cleanAnswer("k'asa ya'ya 'yaro'")).toBe("ƙasa ya'ya 'yaro'");
  expect(prepareForSpeech("d'an gari b'aki ₦500", {stripGlosses:false})).toBe('ɗan gari ɓaki naira ɗari biyar');
  expect(prepareForSpeech('25%')).toBe('ashirin da biyar cikin ɗari');
});
