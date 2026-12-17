import { expect, it } from 'vitest';
import { translationCheck } from '../../lib/translation.js';

it('screens gross omissions without forcing an exact reference translation', () => {
  const check = translationCheck('Translate into Hausa: Children go to school to learn how to read and write.');
  expect(check.missingMost('Ji-ƙawo su ga school da kujar da basu kan ƙarfafa da ƙarfafa.')).toBe(true);
  expect(check.missingMost('Yara sukan je makaranta don koyon karatu da rubutu.')).toBe(false);
  expect(check.missingMost('Ɗalibai suna zuwa makaranta domin su koyi karatu da rubutu.')).toBe(false);
});
it('does not screen dialogue, reverse translation or short expressions', () => {
  for (const input of ['Children drink water', 'Translate to English: Yara suna shan ruwa.', 'Translate to Hausa: school']) {
    expect(translationCheck(input).missingMost('Amsa')).toBe(false);
  }
  expect(translationCheck('Translate to Hausa: Children drink water.').missingMost('Amsa')).toBe(true);
});
