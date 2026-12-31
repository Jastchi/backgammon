import assert from 'node:assert/strict';
import { test } from 'node:test';

let served = 'new';
let reloads = 0;
let focused: unknown = null;
class Input { value = 'half a name'; }
const page = (hash: string) => `<div></div><script src="/_expo/static/js/web/entry-${hash}.js" defer></script>`;
const kept = new Map<string, string>();
Object.assign(globalThis, {
  HTMLInputElement: Input,
  document: { documentElement: { innerHTML: page('old') }, get activeElement() { return focused; } },
  sessionStorage: { getItem: (k: string) => kept.get(k) ?? null, setItem: (k: string, v: string) => kept.set(k, v) },
  location: { reload: () => { reloads++; } },
  fetch: async () => new Response(page(served)),
});
const { bundleIn, keepUpToDate } = await import('../src/update.ts');
const { appState } = await import('./native.ts');
keepUpToDate();
const comeBack = async () => {
  reloads = 0;
  appState('active');
  await new Promise((r) => { setTimeout(r, 5); });
  return reloads;
};

test('coming back reloads for a new version, once, and never while someone is typing', async () => {
  served = 'old';
  assert.equal(await comeBack(), 0, 'same version');
  served = 'new';
  focused = new Input();
  assert.equal(await comeBack(), 0, 'typing');
  focused = null;
  assert.equal(await comeBack(), 1, 'new version');
  assert.equal(await comeBack(), 0, 'the reload did not help; no circles');
  served = 'newer';
  assert.equal(await comeBack(), 1, 'the next version counts again');
});

test('a page without a bundle, such as an error page, is no version', () => {
  assert.equal(bundleIn('<h1>Sorry</h1>'), null);
});
