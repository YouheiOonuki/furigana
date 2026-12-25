'use strict';
// ふりがなメーカーの画面の形（yorozu-plans Q-2569・D2223）: 面（1 行と主のボタン 1 つ）→ 文と読む人 → 見本 → 折りたたみの設定。日本語と英語で同じ main.js を使う
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const http = require('node:http');
const path = require('node:path');
const ROOT = path.join(__dirname, '..');
const read = (f) => fs.readFileSync(path.join(ROOT, f), 'utf8');
const PAGES = ['index.html', 'en/index.html'];

test('面 → 主な入力 → 見本 → 折りたたみの設定 → そのほか → 紙の順。主のボタンは面の中', () => {
  for (const f of PAGES) {
    const html = read(f), main = html.slice(html.indexOf('<main'), html.indexOf('</main>'));
    const at = ['<main class="v3-make">', '<h1>', 'class="v3-out"', 'id="made"', 'id="by"', 'class="btn-primary"', 'class="v3-set"', 'id="src"', 'id="reader"', 'class="v3-sample"', 'id="preview"', 'id="copy"', 'class="v3-fold"', 'id="more"', 'class="v3-rest"', 'id="dict-box"', '</main>', 'id="print-sheet" class="print-area print-sheet"'].map((s) => html.indexOf(s));
    assert.ok(at[0] > 0, f);
    assert.deepEqual(at, [...at].sort((a, b) => a - b), f);
    assert.equal(main.split('btn-primary').length - 1, 1, f);
    assert.ok(html.indexOf('skin-v3.css') > html.indexOf('style.css"'), f);
    assert.doesNotMatch(html, /app-header|app-main|app-footer/, f);
  }
});
test('main.js が id で取る要素は、日本語と英語の両方の画面に在る', () => {
  const ids = [...new Set([...read('main.js').matchAll(/\$\('([\w-]+)'\)/g)].map((m) => m[1]))];
  assert.ok(ids.length > 30);
  for (const f of PAGES) assert.deepEqual(ids.filter((id) => !read(f).includes(`id="${id}"`)), [], f);
});

let hasPw = true;
try { require.resolve('playwright'); } catch (e) { hasPw = false; }
// 本物の画面: NODE_PATH=<playwright を入れた node_modules> node --test tests/v3-make.test.js
test('辞書を読む間・読んだ後・設定を選ぶ間の面の字。触っている欄が動かず、横にはみ出さない', { skip: !hasPw && 'playwright が無い' }, async () => {
  const TYPE = { html: 'text/html; charset=utf-8', js: 'text/javascript', css: 'text/css', json: 'application/json', wasm: 'application/wasm' };
  let gate = null, wasm = 0;
  const srv = http.createServer((q, r) => {
    let u = new URL(q.url, 'http://x').pathname; if (u.endsWith('/')) u += 'index.html';
    const file = path.join(ROOT, u);
    if (!fs.existsSync(file)) { r.writeHead(404); r.end(); return; }
    r.writeHead(200, { 'content-type': TYPE[file.split('.').pop()] || 'application/octet-stream' });
    const b = fs.readFileSync(file);
    if (!file.endsWith('.wasm')) { r.end(b); return; }
    wasm++;
    // 進みの知らせは 0.1 秒に 1 回（worker.js）。間を空けて 2 回に分け、半分の所で止める
    r.write(b.subarray(0, b.length >> 2));
    setTimeout(() => { r.write(b.subarray(b.length >> 2, b.length >> 1)); gate.then(() => r.end(b.subarray(b.length >> 1))); }, 400);
  });
  await new Promise((ok) => srv.listen(0, '127.0.0.1', ok));
  const b = await require('playwright').chromium.launch();
  try {
    for (const [lang, width, height] of [['', 320, 568], ['', 390, 664], ['', 1280, 800], ['en/', 320, 568], ['en/', 390, 844]]) {
      let open; gate = new Promise((ok) => { open = ok; }); wasm = 0;
      const ctx = await b.newContext({ viewport: { width, height }, serviceWorkers: 'block' });
      const p = await ctx.newPage(), at = `${lang || 'ja/'} ${width}x${height}`;
      await p.route(/^https:/, (r) => r.abort());
      await p.goto(`http://127.0.0.1:${srv.address().port}/${lang}`);
      const made = () => p.evaluate(() => document.getElementById('made').textContent.replace(/\u00a0/g, ' '));
      const top = (s) => p.evaluate((q) => document.querySelector(q).getBoundingClientRect().top, s);
      const fits = async (name) => assert.ok(await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth), `${at} ${name}: 横にはみ出す`);
      const still = async (see, act, done, name) => {
        await p.focus(see); await p.waitForTimeout(50);
        const y = await top(see);
        await act(); if (done) await p.waitForFunction(done, null, { timeout: 60000 }); await p.waitForTimeout(100);
        assert.ok(Math.abs(await top(see) - y) <= 1, `${at} ${name}: ${y} → ${await top(see)}`);
        await fits(name);
      };
      const pick = (s, v) => p.evaluate(([q, t]) => { const e = document.querySelector(q); e.value = t; e.dispatchEvent(new Event('change', { bubbles: true })); }, [s, v]);
      assert.equal(await made(), lang ? 'Furigana on 5 words' : '5語にふりがな');
      // 例のまま、印刷・コピー・大きな字で読むができる。辞書は読まず、文も保存しない
      await p.evaluate(() => { window.printed = 0; window.print = () => { window.printed++; }; });
      await p.click('#print');
      assert.deepEqual(await p.evaluate(() => [window.printed, document.querySelector('#print-sheet .print-body').textContent.replace(/\([^)]*\)/g, ''), document.getElementById('src').value, localStorage.getItem('furigana_text')]), [1, '楽器を持って、八時十分までに体育館に来てください。', '', null], at);
      const rubi = '楽器（がっき）を持（も）って、八時（はちじ）十分（じっぷん）までに体育館（たいいくかん）に来（き）てください。';
      await ctx.grantPermissions(['clipboard-read', 'clipboard-write']);
      const copied = async () => { await p.evaluate(() => navigator.clipboard.writeText('')); await p.click('#copy'); await p.waitForFunction(() => navigator.clipboard.readText().then((t) => t !== '')); return p.evaluate(() => navigator.clipboard.readText()); };
      assert.equal(await copied(), rubi, `${at} コピー（ルビつき HTML の文字だけの形）`);
      const pasted = await p.evaluate(async () => { const [i] = await navigator.clipboard.read(); return (await i.getType('text/html')).text(); });
      assert.match(pasted, /<ruby>楽器<rp>/, at);
      await p.selectOption('#format', 'aozora'); assert.match(await copied(), /^｜?楽器《がっき》/, at);
      await p.selectOption('#format', 'html');
      await p.click('#open-reading');
      assert.ok(await p.isVisible('#rv-body'), at);
      assert.equal(await p.evaluate(() => document.getElementById('rv-body').textContent.replace(/\([^)]*\)/g, '')), '楽器を持って、八時十分までに体育館に来てください。', at);
      await p.click('#rv-close');
      assert.deepEqual(await p.evaluate(() => [document.getElementById('src').value, document.getElementById('out').value, localStorage.getItem('furigana_text'), document.getElementById('result-card').classList.contains('is-example')]), ['', '', null, true], at);
      assert.equal(wasm, 0, `${at}: 例の間に辞書を読んだ`);
      await fits('開いた時');
      await still('#src', () => p.evaluate(() => { const e = document.getElementById('src'); e.value = '猫が来た。\n学校へ行く。\n薔薇を見る。'; e.dispatchEvent(new Event('input', { bubbles: true })); }),
        () => /[1-9]\d?%/.test(document.getElementById('made').textContent), '辞書を読む間');
      assert.match(await made(), lang ? /^Loading dictionary \d+%$/ : /^辞書を読み込み中 \d+%$/);
      assert.ok(await p.isDisabled('#print'));
      assert.equal(await p.evaluate(() => document.getElementById('result-card').classList.contains('is-example')), false);
      await still('#src', async () => open(), () => !document.getElementById('print').disabled, '読んだ後');
      for (const id of ['#copy', '#open-reading']) assert.ok(await p.isEnabled(id), `${at} 読んだ後: ${id}`);
      assert.equal(await made(), lang ? 'Furigana on 6 words' : '6語にふりがな');
      await still('#reader', () => pick('#reader', '8'), null, '読む人');
      assert.equal(await made(), lang ? 'Furigana on 1 word' : '1語にふりがな');
      await pick('#reader', '0');
      await p.evaluate(() => { document.getElementById('more').open = true; });
      await still('#size', () => pick('#size', 'xl'), null, '文字の大きさ');
      await still('input[value=romaji]', () => p.check('input[value=romaji]'), null, 'ローマ字');
      await still('#marks', () => p.click('#marks'), null, '点線');
      await ctx.close();
    }
  } finally { await b.close(); srv.closeAllConnections(); srv.close(); }
});
