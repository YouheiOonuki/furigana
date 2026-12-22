// 時刻の「N時N分」（1〜59 分）と「N時半」: 話す時の読みで、点線を付けない。時刻でない「N分」には当てない（yorozu-plans Q-2270）
const test = require('node:test');
const assert = require('node:assert/strict');
const { Calc, analyse, unitOf } = require('./helpers.js');

// 読みの正解は 1〜59 を 1 つずつ書く（作る側と同じ規則で作らない）
const MINUTES = ('いっぷん にふん さんぷん よんぷん ごふん ろっぷん ななふん はっぷん きゅうふん じっぷん ' +
  'じゅういっぷん じゅうにふん じゅうさんぷん じゅうよんぷん じゅうごふん じゅうろっぷん じゅうななふん じゅうはっぷん じゅうきゅうふん にじっぷん ' +
  'にじゅういっぷん にじゅうにふん にじゅうさんぷん にじゅうよんぷん にじゅうごふん にじゅうろっぷん にじゅうななふん にじゅうはっぷん にじゅうきゅうふん さんじっぷん ' +
  'さんじゅういっぷん さんじゅうにふん さんじゅうさんぷん さんじゅうよんぷん さんじゅうごふん さんじゅうろっぷん さんじゅうななふん さんじゅうはっぷん さんじゅうきゅうふん よんじっぷん ' +
  'よんじゅういっぷん よんじゅうにふん よんじゅうさんぷん よんじゅうよんぷん よんじゅうごふん よんじゅうろっぷん よんじゅうななふん よんじゅうはっぷん よんじゅうきゅうふん ごじっぷん ' +
  'ごじゅういっぷん ごじゅうにふん ごじゅうさんぷん ごじゅうよんぷん ごじゅうごふん ごじゅうろっぷん ごじゅうななふん ごじゅうはっぷん ごじゅうきゅうふん').split(' ');
const HOURS = ('れいじ いちじ にじ さんじ よじ ごじ ろくじ しちじ はちじ くじ じゅうじ じゅういちじ じゅうにじ じゅうさんじ じゅうよじ じゅうごじ じゅうろくじ じゅうしちじ じゅうはちじ じゅうくじ ' +
  'にじゅうじ にじゅういちじ にじゅうにじ にじゅうさんじ にじゅうよじ').split(' ');
const D = '〇一二三四五六七八九';
const WRITE = {
  漢数字: (n) => (n < 10 ? D[n] : (n >= 20 ? D[Math.floor(n / 10)] : '') + '十' + (n % 10 ? D[n % 10] : '')),
  位取りの漢数字: (n) => (n < 10 ? D[n] : D[Math.floor(n / 10)] + D[n % 10]),
  半角: String,
  全角: (n) => String(n).replace(/\d/g, (c) => String.fromCharCode(c.charCodeAt(0) + 0xFEE0)),
};
// 時刻として当たった語（無ければ undefined）
const timeUnit = (units) => units.find((u) => u.word && u.src === 'rule' && u.text.includes('時'));

for (const [name, w] of Object.entries(WRITE)) {
  test(`${name}: 1〜59 分の読み。前後に漢字が続いても 1 語で、点線なし`, () => {
    assert.equal(MINUTES.length, 59);
    for (let n = 1; n <= 59; n++) {
      const t = w(8) + '時' + w(n) + '分';
      for (const [pre, suf] of [['', ''], ['明日の午前', 'までに来る。'], ['毎朝', '集合']]) {
        const u = unitOf(analyse(pre + t + suf), t);
        assert.ok(u, pre + t + suf);
        assert.deepEqual(u.segs, [{ b: w(8) + '時', r: 'はちじ' }, { b: w(n) + '分', r: MINUTES[n - 1] }]);
        assert.equal(u.mark, '', t);
        assert.equal(u.ruby, true);
      }
    }
  });
  test(`${name}: 0〜24 時の「N時半」と「N時五分」`, () => {
    for (let h = 0; h <= 24; h++) {
      const a = unitOf(analyse('明日' + w(h) + '時半に行く。'), w(h) + '時半');
      assert.deepEqual([a.reading, a.mark], [HOURS[h] + 'はん', '']);
      const b = unitOf(analyse(w(h) + '時' + w(5) + '分発'), w(h) + '時' + w(5) + '分');
      assert.deepEqual([b.reading, b.mark], [HOURS[h] + 'ごふん', '']);
    }
  });
}

test('0 を付けた分（05分・〇五分）も同じ読み', () => {
  for (const t of ['8時05分', '八時〇五分']) assert.equal(unitOf(analyse(t), t).reading, 'はちじごふん');
});

test('時刻でない N分 は、直す前と同じ読み・同じ点線のまま', () => {
  const got = (s) => analyse(s).filter((u) => u.word).map((u) => u.text + '=' + u.reading + (u.mark ? '[' + u.mark + ']' : '')).join(' ');
  assert.equal(got('十分に気をつける'), '十分=じゅうぶん 気=き[one]');
  assert.equal(got('三分の一'), '三=さん[one] 分の=ぶんの[split] 一=いち[one]');
  assert.equal(got('二十分の一'), '二十=にじゅう[split] 分の=ぶんの[split] 一=いち[one]');
  assert.equal(got('三分咲き'), '三分=さんふん[split] 咲き=さき[split]');
  assert.equal(got('一分一秒'), '一分一秒=いちふんいちびょう[split]');
  assert.equal(got('十分間'), '十分間=じゅうふんかん[split]');
});

test('時 の後でも、時刻と言い切れない物には当てない', () => {
  for (const s of ['八時三分の一', '八時二十分の一', '八時三分咲き', '八時十分な量', '一時十分な量', '八時十分間', '四時半額', '三時半端', '八時半ばに',
    '当時十分に', '毎時十分', '時五分', '百八時十分', '八時六十分', '八時七十五分', '二十五時十分', '8時00分']) assert.equal(timeUnit(analyse(s)), undefined, s);
  // な で始まる助詞・助動詞が続くのは時刻
  for (const s of ['八時十分など', '八時十分なら', '八時十分なので']) assert.equal(timeUnit(analyse(s)).reading, 'はちじじっぷん', s);
});

test('端末の辞書（直した読み）が優先する', () => {
  assert.equal(unitOf(analyse('八時十分に', { user: { 八時十分: 'はちじじゅっぷん' } }), '八時十分').reading, 'はちじじゅっぷん');
  assert.equal(unitOf(analyse('八時十分に', { user: { 十分: 'じゅっぷん' } }), '十分').reading, 'じゅっぷん');
});

test('学年: 八・十（1年）と 時・分（2年）。2 年生まで振り、3 年生には振らない。出力は本文に戻る', () => {
  assert.equal(unitOf(analyse('八時十分', { reader: 2 }), '八時十分').ruby, true);
  assert.equal(unitOf(analyse('八時十分', { reader: 3 }), '八時十分').ruby, false);
  const s = '明日の音楽会は体育館で行います。上ばきと楽器を持って、八時十分までに教室に来てください。8時半、９時５分。';
  const u = analyse(s);
  assert.equal(u.map((x) => x.text).join(''), s);
  assert.ok(Calc.toBrackets(Calc.toPieces(u)).includes('八時（はちじ）十分（じっぷん）までに'));
});
