import test from 'node:test';
import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';

// 公開の置き場所の標準の機械だけが無料。非公開や大きい機械だと、お金か共通の無料枠を使う。
const dir = new URL('../.github/workflows/', import.meta.url);
for (const name of readdirSync(dir)) {
  test(`${name}：無料の条件でだけ動く`, () => {
    const text = readFileSync(new URL(name, dir), 'utf8').replace(/\r\n/g, '\n');
    const jobs = text.slice(text.indexOf('\njobs:\n') + 7).split(/\n(?=  [\w-]+:\n)/).filter(j => /^\s*[\w-]+:\n/.test(j));
    assert.ok(jobs.length > 0);
    for (const job of jobs) {
      assert.match(job, /\n    if: \$\{\{ !github\.event\.repository\.private \}\}/);
      assert.match(job, /\n    runs-on: (ubuntu-latest|macos-15)\n/);
      assert.match(job, /\n    timeout-minutes: \d+\n/);
    }
    assert.doesNotMatch(text, /pull_request|schedule:/);
  });
}
