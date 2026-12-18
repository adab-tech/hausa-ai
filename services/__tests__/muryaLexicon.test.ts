// @vitest-environment node
import { execFileSync } from 'node:child_process';
import process from 'node:process';
import { expect, it } from 'vitest';

it('checks the staging glossary against the pinned source lines and exercises local translation', () => {
  const result = execFileSync(process.execPath, ['evaluation/hausa/check-lexicon.mjs'], { encoding: 'utf8' });
  expect(result).toContain('senses: 74');
});
