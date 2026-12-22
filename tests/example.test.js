// 開いた時点の例（calc.js の EXAMPLE）: 欄の薄い字と同じ文で、写した解析器の出力が今の解析器と同じ（yorozu-plans Q-2270）
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { Calc, CONSTANTS, rawTokens, analyse, levels } = require('./helpers.js');
const read = (p) => fs.readFileSync(path.join(__dirname, '..', p), 'utf8');
const ex = Calc.EXAMPLE;

test('例のトークンは、解析器が今出すものと同じ', () => {
  assert.deepEqual(ex.tokens, rawTokens(ex.text));
});

test('例の結果は、辞書・追加辞書を読んだ後の結果と同じで、読みが合っている', () => {
  for (const reader of [0, 2, 3, 6, 8]) {
    const u = Calc.annotate(ex.text, Calc.alignTokens(ex.text, ex.tokens), { reader }, { levels, user: {}, extra: {}, amb: CONSTANTS.ambiguousReadings.value });
    assert.deepEqual(u, analyse(ex.text, { reader }));
    if (reader === 0) assert.equal(Calc.toBrackets(Calc.toPieces(u)), '楽器（がっき）を持（も）って、八時（はちじ）十分（じっぷん）までに体育館（たいいくかん）に来（き）てください。');
  }
});

test('日英の欄の薄い字は、例と同じ文', () => {
  assert.ok(read('index.html').includes(`placeholder="例：${ex.text}"`));
  assert.ok(read('en/index.html').includes(`placeholder="e.g. ${ex.text}"`));
});
