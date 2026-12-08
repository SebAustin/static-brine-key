import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import { VOLUME_CHANNELS, QUALITY_LEVELS } from '../src/app/settings';

/**
 * The documents a judge reads must not point at things that are not there. Links, pictures and
 * heading anchors are checked here because nothing else would notice a renamed file.
 */
const ROOT = resolve(__dirname, '..');
const DOCUMENTS = ['README.md', 'ASSETS.md', 'GLOSSARY.md', ...readdirSync(join(ROOT, 'docs/submission')).map((f) => `docs/submission/${f}`), ...readdirSync(join(ROOT, 'docs/adr')).map((f) => `docs/adr/${f}`)].filter((f) => f.endsWith('.md'));

/** GitHub's anchor for a heading: lower case, punctuation dropped, spaces to hyphens. */
const anchorOf = (heading: string): string =>
  heading
    .trim()
    .toLowerCase()
    .replace(/[^\p{L}\p{N} _-]/gu, '')
    .replace(/ /g, '-');

const links = (text: string): string[] => [...text.matchAll(/!?\[[^\]]*\]\(([^)\s]+)(?:\s+"[^"]*")?\)/g)].map((m) => m[1]!);

describe('the documents', () => {
  it.each(DOCUMENTS)('%s links only to files, pictures and headings that exist', (document) => {
    const text = readFileSync(join(ROOT, document), 'utf8');
    const headings = new Set([...text.matchAll(/^#{1,6}\s+(.+)$/gm)].map((m) => anchorOf(m[1]!)));
    const broken = links(text).filter((target) => {
      if (/^(https?:|mailto:)/.test(target)) return false;
      const [path, anchor] = target.split('#');
      if (path === '') return !headings.has(anchor ?? '');
      return !existsSync(resolve(ROOT, dirname(document), decodeURIComponent(path!)));
    });
    expect(broken).toEqual([]);
  });

  it('name every screenshot the deck outline asks for', () => {
    const deck = readFileSync(join(ROOT, 'docs/submission/deck-outline.md'), 'utf8');
    const named = [...deck.matchAll(/`(\d\d-[a-z0-9-]+)`/g)].map((m) => m[1]!);
    expect(named.length).toBeGreaterThan(5);
    named.forEach((name) => expect(existsSync(join(ROOT, 'docs/screenshots', `${name}.jpg`)), name).toBe(true));
  });

  it('count the settings the way the game does', () => {
    const readme = readFileSync(join(ROOT, 'README.md'), 'utf8');
    const words = ['zero', 'one', 'two', 'three', 'four', 'five', 'six', 'seven'];
    // "five volume sliders, three graphics qualities": written out in the list of what is in the game.
    expect(readme).toContain(`${words[VOLUME_CHANNELS.length]} volume sliders`);
    expect(readme).toContain(`${words[QUALITY_LEVELS.length]} graphics qualities`);
  });
});
