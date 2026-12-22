// 日付の「N月N日」と時刻の「N時」「N時N分」「N時半」: 話す時の読みで、点線を付けない。日付・時刻でない物には当てない（yorozu-plans Q-2270）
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
const DAYS = ('ついたち ふつか みっか よっか いつか むいか なのか ようか ここのか とおか じゅういちにち じゅうににち じゅうさんにち じゅうよっか じゅうごにち じゅうろくにち じゅうしちにち じゅうはちにち じゅうくにち はつか ' +
  'にじゅういちにち にじゅうににち にじゅうさんにち にじゅうよっか にじゅうごにち にじゅうろくにち にじゅうしちにち にじゅうはちにち にじゅうくにち さんじゅうにち さんじゅういちにち').split(' ');
const MONTHS = 'いちがつ にがつ さんがつ しがつ ごがつ ろくがつ しちがつ はちがつ くがつ じゅうがつ じゅういちがつ じゅうにがつ'.split(' ');
const got = (s, opts) => analyse(s, opts).filter((u) => u.word).map((u) => u.text + '=' + u.reading + (u.mark ? '*' : '')).join(' ');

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

for (const [name, w] of Object.entries(WRITE)) {
  test(`${name}: 1〜12 月 × 1〜31 日の読み。前後に漢字が続いても、間に空きがあっても、点線なし`, () => {
    assert.equal(DAYS.length, 31);
    for (let m = 1; m <= 12; m++) for (let d = 1; d <= 31; d++) {
      for (const [pre, gap, suf] of [['', '', ''], ['来年', '', '（木）の遠足'], ['毎年', '', '開催'], ['', ' ', 'は休み。']]) {
        const mo = w(m) + '月', da = w(d) + '日', s = pre + mo + gap + da + suf;
        const u = analyse(s).filter((x) => x.word), k = u.findIndex((x) => x.text === mo);
        assert.ok(k >= 0 && u[k + 1], s);
        assert.deepEqual([u[k].reading, u[k].mark, u[k + 1].text, u[k + 1].reading, u[k + 1].mark], [MONTHS[m - 1], '', da, DAYS[d - 1], ''], s);
      }
    }
  });
  test(`${name}: 0〜24 時の「N時」と「N時0分」`, () => {
    for (let h = 0; h <= 24; h++) {
      const t = w(h) + '時';
      if (t !== '一時') assert.equal(got(t + 'に'), t + '=' + HOURS[h], t);
      assert.equal(got('午後' + t + 'に'), '午後=ごご ' + t + '=' + HOURS[h]);
      const z = t + w(0) + w(0) + '分';
      assert.equal(got(z), z + '=' + HOURS[h] + 'れいふん');
    }
  });
}

test('月の付かない漢数字の日: 解析器が誤る 2 けただけ直す。三十日 は みそか とも読むので点線', () => {
  for (const d of [11, 12, 13, 15, 16, 17, 18, 19, 21, 22, 23, 25, 26, 27, 28, 29, 31]) {
    const t = WRITE.漢数字(d) + '日';
    assert.equal(got(t + 'から'), t + '=' + DAYS[d - 1]);
  }
  assert.equal(got('三十日から'), '三十日=さんじゅうにち*');
  assert.equal(got('十五日分'), '十五日=じゅうごにち 分=ぶん*');
  // 1 けた・十四・二十・二十四 は前のまま
  assert.equal(got('四日から、二十日まで'), '四日=よっか* 二十日=はつか');
  assert.equal(got('二十四日から'), '二十=にじゅう* 四日=よっか*');
});

test('四時間・九時間 の形は よじかん・くじかん。ほかの N時間 は前のまま', () => {
  for (const [t, r] of [['四時間', 'よじかん'], ['九時間', 'くじかん'], ['十四時間', 'じゅうよじかん'], ['二十四時間', 'にじゅうよじかん'], ['四十九時間', 'よんじゅうくじかん']]) assert.equal(got(t), t + '=' + r);
  assert.equal(got('一時間、二時間、七時間'), '一時間=いちじかん* 二時間=にじかん* 七時間=ななじかん*');
});

test('日付・時刻でない物は、直す前と同じ読み・同じ点線のまま', () => {
  const same = {
    一日中: 'いちにちじゅう', 三日坊主: 'みっかぼうず', 三日月: 'みかづき', 二日酔い: 'ふつかよい', 二日間: 'ににちかん*', 四日間: 'よんにちかん*', 十五日間: 'じゅうごにちかん*', 二十日間: 'にじゅうにちかん*',
    三十日間: 'さんじゅうにちかん*', 十一日曜日: 'じゅういちにちようび*', 四日市市: 'よっかいちし', 四月: 'しがつ', 一時: 'いちじ', 一時的: 'いちじてき*', 一時間: 'いちじかん*', 一時停止: 'いちじていし*', 一時期: 'いちじき',
    何時: 'いつ', 当時: 'とうじ', 同時: 'どうじ', 定時: 'ていじ', 毎時: 'まいじ', 三時代: 'さんじだい*', 二時点: 'にじてん*', 四時限目: 'よんじげんめ*',
  };
  for (const [t, r] of Object.entries(same)) assert.equal(got(t), t + '=' + r);
  assert.equal(got('一日いちにち'), '一日=いちにち*');
  assert.equal(got('二十日大根'), '二十日=はつか 大根=だいこん');
  assert.equal(got('4月から'), '月=がつ*');
  assert.equal(got('4時間'), '時間=じかん');
  assert.equal(got('1月3日間'), '月=がつ* 日間=にちかん');
});

test('0 を付けた分（05分・〇五分）も同じ読み', () => {
  for (const t of ['8時05分', '八時〇五分']) assert.equal(unitOf(analyse(t), t).reading, 'はちじごふん');
});

test('時刻でない N分 は、直す前と同じ読み・同じ点線のまま', () => {
  assert.equal(got('十分に気をつける'), '十分=じゅうぶん 気=き*');
  assert.equal(got('三分の一'), '三=さん* 分の=ぶんの* 一=いち*');
  assert.equal(got('二十分の一'), '二十=にじゅう* 分の=ぶんの* 一=いち*');
  assert.equal(got('三分咲き'), '三分=さんふん* 咲き=さき*');
  assert.equal(got('一分一秒'), '一分一秒=いちふんいちびょう*');
  assert.equal(got('十分間'), '十分間=じゅうふんかん*');
});

test('N時 の後の 分・半 でも、時刻と言い切れない物には当てない（N時 だけに当てる）', () => {
  const ruled = (s) => analyse(s).filter((u) => u.word && u.src === 'rule').map((u) => u.text + '=' + u.reading).join(' ');
  for (const s of ['八時三分の一', '八時二十分の一', '八時三分咲き', '八時十分な量', '八時十分間', '八時半ばに', '八時六十分', '八時七十五分']) assert.equal(ruled(s), '八時=はちじ', s);
  assert.equal(ruled('四時半額'), '四時=よじ');
  for (const s of ['一時十分な量', '当時十分に', '毎時十分', '時五分', '百八時十分', '二十五時十分', '二十五時', '十三月一日', '三十二日']) assert.equal(ruled(s), '', s);
  // な で始まる助詞・助動詞が続くのは時刻
  for (const s of ['八時十分など', '八時十分なら', '八時十分なので']) assert.ok(got(s).startsWith('八時十分=はちじじっぷん'), s);
});

test('端末の辞書（直した読み）が優先する', () => {
  assert.equal(unitOf(analyse('八時十分に', { user: { 八時十分: 'はちじじゅっぷん' } }), '八時十分').reading, 'はちじじゅっぷん');
  assert.equal(got('四月一日', { user: { 一日: 'いっぴ' } }), '四月=しがつ 一日=いっぴ');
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
