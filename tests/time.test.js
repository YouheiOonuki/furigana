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
      if (t === '一二時' || t === '二三時') continue;   // に、さんじ とも読む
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
    一日中: 'いちにちじゅう', 三日坊主: 'みっかぼうず', 三日月: 'みかづき', 二日酔い: 'ふつかよい', 数十日間: 'すうじゅうにちかん*', 何十日間: 'なんじゅうにちかん*', 百十五日間: 'ひゃくじゅうごにちかん*',
    十一日曜日: 'じゅういちにちようび*', 四日市市: 'よっかいちし', 四月: 'しがつ', 一時: 'いちじ', 一時的: 'いちじてき*', 一時間: 'いちじかん*', 一時停止: 'いちじていし*', 一時期: 'いちじき',
    何時: 'いつ', 当時: 'とうじ', 同時: 'どうじ', 定時: 'ていじ', 毎時: 'まいじ', 三時代: 'さんじだい*', 二時点: 'にじてん*', 命令和解: 'めいれいわかい*',
  };
  for (const [t, r] of Object.entries(same)) assert.equal(got(t), t + '=' + r);
  assert.equal(got('一日いちにち'), '一日=いちにち*');
  assert.equal(got('二十日大根'), '二十日=はつか 大根=だいこん');
  assert.equal(got('4月から'), '月=がつ*');
  assert.equal(got('4時間'), '時間=じかん');
  assert.equal(got('1月3日間'), '月=がつ* 3日間=みっかかん');
  assert.equal(got('二、三日間'), '二=に* 三日間=さんにちかん*');
  assert.equal(got('十日間隔'), '十日=とおか 間隔=かんかく');
});

for (const [name, w] of Object.entries(WRITE)) {
  test(`${name}: N日間（1〜31・40・50・60・90・100）`, () => {
    const spans = DAYS.map((r, i) => [i + 1, (i === 0 ? 'いちにち' : r) + 'かん']).concat([[40, 'よんじゅうにちかん'], [50, 'ごじゅうにちかん'], [60, 'ろくじゅうにちかん'], [90, 'きゅうじゅうにちかん']]);
    if (name === '漢数字') spans.push([100, 'ひゃくにちかん']);
    for (const [n, r] of spans) {
      const t = (n === 100 ? '百' : w(n)) + '日間';
      if (t === '一二日間' || t === '二三日間') continue;   // に、さんにちかん とも読む
      assert.equal(got(t + 'の旅'), t + '=' + r + ' 旅=たび*', t);
    }
  });
}
test('100日間・１００日間 も ひゃくにちかん', () => {
  for (const t of ['100日間', '１００日間']) assert.equal(got(t), t + '=ひゃくにちかん');
});

test('4 で終わる年: 四年・四年生・四年間・四年度 は よねん の形。学年は よんがくねん', () => {
  const R = { '': '', 生: 'せい', 間: 'かん', 度: 'ど' };
  for (const [a, r] of Object.entries(R)) {
    for (const [n, y] of [['四', 'よねん'], ['4', 'よねん'], ['４', 'よねん'], ['十四', 'じゅうよねん'], ['二十四', 'にじゅうよねん'], ['14', 'じゅうよねん'], ['34', 'さんじゅうよねん']]) {
      assert.equal(got(n + '年' + a), n + '年' + a + '=' + y + r);
    }
  }
  assert.equal(got('第四学年'), '第四学年=だいよんがくねん*');
  assert.equal(got('小学四年生'), '小学=しょうがく 四年生=よねんせい');
  assert.equal(got('四年ぶり'), '四年=よねん');
  assert.equal(got('二千二十四年'), '二千二十四年=にせんにじゅうよねん*');
  assert.equal(got('九年'), '九年=きゅうねん*');
  assert.equal(got('2024年'), '年=ねん*');
});

test('1〜6 年生', () => {
  const R = ['いちねんせい', 'にねんせい', 'さんねんせい', 'よねんせい', 'ごねんせい', 'ろくねんせい'];
  R.forEach((r, i) => {
    assert.equal(got(WRITE.漢数字(i + 1) + '年生').replace('*', ''), WRITE.漢数字(i + 1) + '年生=' + r);
    for (const n of [String(i + 1), WRITE.全角(i + 1)]) assert.equal(got(n + '年生'), i === 3 ? n + '年生=よねんせい' : '年生=ねんせい');
  });
});

test('二三日・三四年 などの続いた 2 つの数と、小数・桁区切りの途中には当てない', () => {
  assert.equal(got('二三日間'), '二三日間=にさんにちかん*');
  assert.equal(got('三四時間'), '三四時間=さんよんじかん*');
  assert.equal(got('三四年'), '三四年=さんよねん*');
  for (const s of ['二三日', '二三時', '1.5日間', '1,024日間', '2.4年', '1.4時']) assert.ok(!analyse(s).some((u) => u.src === 'rule' && u.text.length > 1 && !/^[45]日$/.test(u.text)), s);
  assert.equal(got('十二月二三日'), '十二月=じゅうにがつ 二三日=にじゅうさんにち');
});

test('時限 1〜7: 四時限 は よじげん。ほかは前のまま', () => {
  const R = ['いちじげん', 'にじげん', 'さんじげん', 'よじげん', 'ごじげん', 'ろくじげん', 'ななじげん'];
  R.forEach((r, i) => {
    const t = WRITE.漢数字(i + 1) + '時限', ok = i === 3;
    assert.equal(got(t), t + '=' + r + (ok ? '' : '*'));
    assert.equal(got(t + '目'), ok ? t + '=' + r + ' 目=め*' : t + '目=' + r + 'め*');
    assert.equal(got((i + 1) + '時限'), '時限=じげん');
  });
});

test('百一日〜百三十一日: 百十二 など読みが切れる物だけ 1 語にする', () => {
  const plain = (s) => got(s).split(' ').map((x) => x.split('=')[1].replace('*', '')).join('');
  for (let d = 1; d <= 31; d++) {
    const t = '百' + WRITE.漢数字(d) + '日';
    assert.equal(plain(t), 'ひゃく' + (d === 1 ? 'いちにち' : DAYS[d - 1]), t);
    if (d > 10 && ![14, 20, 24].includes(d) && d % 10 !== 1) assert.equal(got(t), t + '=ひゃく' + DAYS[d - 1]);
  }
});

test('元号: 令和 は れいわ。5 つの元号の後の 元年・N年 は話す時の読み（明治〜平成 は固有名詞なので振らない）', () => {
  assert.equal(got('令和'), '令和=れいわ');
  for (const era of ['明治', '大正', '昭和', '平成', '令和']) {
    const e = era === '令和' ? '令和=れいわ ' : era + '=undefined ';
    for (const [y, r] of [['元年', 'がんねん'], ['元年度', 'がんねんど'], ['八年', 'はちねん'], ['8年', 'はちねん'], ['８年', 'はちねん'], ['四年', 'よねん'], ['二十四年', 'にじゅうよねん'], ['三十一年', 'さんじゅういちねん'], ['4年度', 'よねんど']]) {
      assert.equal(got(era + y), e + y + '=' + r);
    }
  }
  assert.equal(got('令和八年四月一日'), '令和=れいわ 八年=はちねん 四月=しがつ 一日=ついたち');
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

test('時間の長さの 2 けたの N分 は話す時の読み。十分・十二分 は後ろか前の語で言い切れる時だけ', () => {
  MINUTES.forEach((r, i) => {
    const n = i + 1;
    if (n < 11 || n === 12) return;
    for (const w of [WRITE.漢数字, WRITE.半角, WRITE.全角]) assert.equal(got(w(n) + '分'), w(n) + '分=' + r);
    assert.equal(got(WRITE.漢数字(n) + '分間'), WRITE.漢数字(n) + '分間=' + r + 'かん');
  });
  for (const [t, r] of [['九十分', 'きゅうじっぷん'], ['九〇分', 'きゅうじっぷん'], ['百二十分', 'ひゃくにじっぷん'], ['十分間', 'じっぷんかん'], ['十二分間', 'じゅうにふんかん']]) assert.equal(got(t), t + '=' + r);
  assert.equal(got('九十分の授業'), '九十分=きゅうじっぷん 授業=じゅぎょう');
  assert.equal(analyse('九十分の授業').map((u) => u.text).join('|'), '九十分|の|授業');
  assert.equal(got('三十分五十秒').split(' ')[0], '三十分=さんじっぷん');
  assert.equal(got('約十分'), '約=やく* 十分=じっぷん');
  assert.equal(got('十分後'), '十分=じっぷん 後=ご*');
  for (const s of ['十分ある', '十二分に楽しむ', '二十五分の一', '十六分音符', '三十分割', '百分率', '八十分な', '八時六十分']) assert.ok(!analyse(s).some((u) => u.src === 'rule' && /分/.test(u.text)), s);
});

test('〇 を挟む年・4 けたの漢数字の年 は、位取りの数で読む', () => {
  for (const [t, r] of [['二〇二六年', 'にせんにじゅうろくねん'], ['二零二六年', 'にせんにじゅうろくねん'], ['二〇二四年', 'にせんにじゅうよねん'], ['二〇〇〇年', 'にせんねん'], ['二〇〇五年', 'にせんごねん'],
    ['一九九〇年', 'せんきゅうひゃくきゅうじゅうねん'], ['一九八五年', 'せんきゅうひゃくはちじゅうごねん'], ['一八六八年', 'せんはっぴゃくろくじゅうはちねん'], ['一六〇〇年', 'せんろっぴゃくねん'], ['一三三三年', 'せんさんびゃくさんじゅうさんねん'],
    ['二〇年', 'にじゅうねん'], ['一〇〇年', 'ひゃくねん'], ['二〇二六年度', 'にせんにじゅうろくねんど'], ['二〇三〇年代', 'にせんさんじゅうねんだい'], ['二〇年間', 'にじゅうねんかん']]) assert.equal(got(t), t + '=' + r);
  assert.equal(got('西暦二〇二六年一月一日'), '西暦=せいれき 二〇二六年=にせんにじゅうろくねん 一月=いちがつ 一日=ついたち');
  assert.equal(got('二〇二四年頭'), '二〇二四=にせんにじゅうよ 年頭=ねんとう');
  assert.equal(got('二〇二六年に', { user: { 二〇二六年: 'にーまるにーろくねん' } }), '二〇二六年=にーまるにーろくねん');
});

test('四人・四円・四畳 の 四 は よ。四回・四枚 などは よん のまま', () => {
  for (const [t, r] of [['四人', 'よにん'], ['十四人', 'じゅうよにん'], ['四人組', 'よにんぐみ'], ['四人家族', 'よにんかぞく'], ['四円', 'よえん'], ['十四円', 'じゅうよえん'], ['四畳', 'よじょう'],
    ['四回', 'よんかい'], ['四枚', 'よんまい'], ['四円形', 'よんえんけい'], ['四週間', 'よんしゅうかん']]) assert.equal(got(t), t + '=' + r + '*');
});
