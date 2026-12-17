import { expect, it } from 'vitest';
import { localTranslation, parseTranslation } from '../../lib/parallel.js';
it('keeps subject, aspect, purpose and direction', () => {
  expect(localTranslation('Children go to school to learn how to read and write.', 'ha')).toBe('Yara suna zuwa makaranta domin su koyi karatu da rubutu.');
  expect(localTranslation('She went to school to learn to sew.', 'ha')).toBe('Ta je makaranta domin ta koyi ɗinki.');
  expect(localTranslation('We will go to the market to buy food.', 'ha')).toBe('Za mu je kasuwa domin mu sayi abinci.');
  expect(localTranslation('Sun je gida domin su huta.', 'en')).toBe('They went home to rest.');
  expect(localTranslation('Children do not go to school.', 'ha')).toBeUndefined();
  expect(localTranslation('They went home. He left.', 'ha')).toBeUndefined();
  expect(parseTranslation('Fassara zuwa Turanci: Sun je gida.')).toEqual({target:'en',source:'Sun je gida.'});
  expect(parseTranslation('Translate into Hausaish: hello')).toBeUndefined();
});
