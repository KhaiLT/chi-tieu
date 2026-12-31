// index.html nạp trước đúng các module mà sw.js cache: thêm file mới phải thêm ở cả hai nơi.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';

const root = new URL('../', import.meta.url);
const read = (f) => fs.readFileSync(new URL(f, root), 'utf8');

test('modulepreload trong index.html khớp các file .js trong SHELL của sw.js, và mọi file đều tồn tại', () => {
  const shell = [...read('sw.js').match(/const SHELL = \[([\s\S]*?)\];/)[1].matchAll(/'([^']+)'/g)].map((m) => m[1]);
  const shellJs = shell.filter((f) => f.endsWith('.js')).sort();
  const preload = [...read('index.html').matchAll(/<link rel="modulepreload" href="([^"]+)">/g)].map((m) => m[1]).sort();
  assert.deepEqual(preload, shellJs);
  const onDisk = fs.readdirSync(new URL('js/', root), { recursive: true }).filter((f) => f.endsWith('.js'))
    .map((f) => `js/${f}`).filter((f) => f !== 'js/demo-seed.js' && f !== 'js/demo-sample-data.js').sort();
  assert.deepEqual(shellJs, onDisk, 'mọi module của app đều được cache để chạy offline');
});

test('số phiên bản hiện trong Cài đặt khớp VERSION của sw.js', () => {
  const shell = read('sw.js').match(/const VERSION = 'chi-tieu-([\d.]+)'/)[1];
  assert.equal(read('js/app-version.js').match(/'([\d.]+)'/)[1], shell);
});
