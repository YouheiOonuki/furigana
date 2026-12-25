// ===========================
// ふりがなメーカー — ルビの決め方と出力（画面から切り離した純粋関数）
// DOM や localStorage に触らない。tests/*.test.js から node --test で確かめる
// ブラウザでは window.Calc、Node（テスト・計測）では module.exports で使う
//
// 流れ: 解析器のトークン（worker.js）→ alignTokens（本文の位置に合わせる）→ annotate（振る・振らない・印）→ 各形式の出力
// ===========================
(function (root) {
  'use strict';

  // --- 文字の種類 ---
  // 漢字として扱う字: CJK 統合漢字（拡張 A・B 以降を含む）・互換漢字・々（くり返し）・〆・ヶ・ヵ（霞ヶ関・3ヶ月）
  function isKanjiCode(c) {
    return (c >= 0x4E00 && c <= 0x9FFF) || (c >= 0x3400 && c <= 0x4DBF) || (c >= 0xF900 && c <= 0xFAFF) ||
      (c >= 0x20000 && c <= 0x3134F) || c === 0x3005 || c === 0x3006 || c === 0x30F6 || c === 0x30F5;
  }
  function isKanjiChar(ch) { return isKanjiCode(ch.codePointAt(0)); }
  // 学年の判定に使う「本当の漢字」（々・〆・ヶ・ヵ は数えない）
  function isRealKanji(ch) { var c = ch.codePointAt(0); return isKanjiCode(c) && c !== 0x3005 && c !== 0x3006 && c !== 0x30F6 && c !== 0x30F5; }
  function hasKanji(s) { return Array.from(s).some(isKanjiChar); }
  function allKanji(s) { return s.length > 0 && Array.from(s).every(isKanjiChar); }
  function kataToHira(s) {
    return String(s).replace(/[ァ-ヶ]/g, function (c) { return String.fromCharCode(c.charCodeAt(0) - 0x60); });
  }
  // 読みとして使える文字（ひらがな・カタカナ・長音）
  var KANA_RE = /^[ぁ-ゖゝゞァ-ヺーヽヾ]+$/;
  function isKana(s) { return KANA_RE.test(s); }
  var DIGIT_RE = /[0-9０-９]/;

  // --- 学年（決定 D69） ---
  // 字の段階: 1〜6 = 配当表の学年、7 = 常用漢字（配当表の外。中学で習う）、8 = 常用漢字表にない字
  function buildLevels(constants) {
    var m = Object.create(null);
    Array.from(constants.joyoKanji.value).forEach(function (ch) { m[ch] = 7; });
    var same = constants.joyoKanji.sameAs || {};
    Object.keys(same).forEach(function (k) { m[k] = 7; });
    var g = constants.kanjiByGrade.value;
    Object.keys(g).forEach(function (n) { Array.from(g[n]).forEach(function (ch) { m[ch] = Number(n); }); });
    return m;
  }
  function kanjiLevel(levels, ch) { return levels[ch] || 8; }
  // 語の中でいちばん上の段階（漢字が無ければ 0。々・ヶ だけなら 1）
  function wordLevel(levels, s) {
    var max = 0;
    Array.from(s).forEach(function (ch) {
      if (isRealKanji(ch)) max = Math.max(max, kanjiLevel(levels, ch));
      else if (isKanjiChar(ch)) max = Math.max(max, 1);
    });
    return max;
  }
  // 読む人: 0 = すべて、1〜6 = N 年生、7 = 中学生、8 = 大人（常用漢字表にない字だけ）
  // N 年生には N 年生の字から上を振る（N−1 年までに習った字は振らない）。語の中に 1 字でも振る字があれば語ごと振る
  function needsRuby(level, reader) {
    if (level <= 0) return false;
    return level >= Math.max(1, Number(reader) || 0);
  }

  // --- 解析器のトークンを本文の位置に合わせる ---
  // raw: lindera の出力（surface・reading・partOfSpeech・partOfSpeechSubcategory1）。空白・改行は解析器が捨てることがあるので、
  // 表層形を本文の中で順に探して位置を決める（見つからないトークンは捨て、その部分は地の文のまま出す）
  function alignTokens(text, raw) {
    var out = [], pos = 0;
    for (var i = 0; i < raw.length; i++) {
      var t = raw[i], s = t.surface;
      if (!s) continue;
      var at = text.indexOf(s, pos);
      if (at < 0) continue;
      var r = t.reading && t.reading !== '*' ? kataToHira(t.reading) : '';
      // 四年・四人・四円・四畳 の 四 は よ（二千二十四年・四年ぶり・十四人・四人組。解析器は よん と読む）
      var next = raw[i + 1];
      if (s === '四' && (text.charAt(at + 1) === '年' || (next && /^(?:人(?!間)|円$|畳$)/.test(next.surface) && /^(?:ニン|エン|ジョウ)/.test(next.reading)))) r = 'よ';
      out.push({ s: s, r: r, pos: t.partOfSpeech || '', pos1: t.partOfSpeechSubcategory1 || '', start: at, end: at + s.length });
      pos = at + s.length;
    }
    return out;
  }

  // --- 読みを表層形に割り付ける（送り仮名の外に出す）---
  // 例: 取り扱い / とりあつかい → [取:と] り [扱:あつか] い。漢字の並び 1 つずつに読みを付ける。合わなければ null
  function splitRuns(surface) {
    var runs = [];
    Array.from(surface).forEach(function (ch) {
      var k = isKanjiChar(ch);
      var last = runs[runs.length - 1];
      if (last && last.k === k) last.t += ch; else runs.push({ t: ch, k: k });
    });
    return runs;
  }
  function escRe(s) { return s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'); }
  function alignReading(surface, reading) {
    var r = kataToHira(reading);
    if (!r || !isKana(r)) return null;
    var runs = splitRuns(surface);
    if (!runs.some(function (x) { return x.k; })) return null;
    var pat = '^' + runs.map(function (x) { return x.k ? '(.+?)' : '(' + escRe(kataToHira(x.t)) + ')'; }).join('') + '$';
    var m;
    try { m = new RegExp(pat).exec(r); } catch (e) { return null; }
    if (!m) return null;
    return runs.map(function (x, i) { return x.k ? { b: x.t, r: m[i + 1] } : { b: x.t }; });
  }

  // --- 日付の「N日」（算用数字の後の 日）---
  // 2〜10・14・20・24 日は数字ごと読む（ふつか・とおか…）。1 日は ついたち／いちにち で割れるので「読み分けあり」。ほかは「にち」
  var DAY_READINGS = { 1: 'ついたち', 2: 'ふつか', 3: 'みっか', 4: 'よっか', 5: 'いつか', 6: 'むいか', 7: 'なのか', 8: 'ようか', 9: 'ここのか', 10: 'とおか', 14: 'じゅうよっか', 20: 'はつか', 24: 'にじゅうよっか' };
  function toHalfDigits(s) { return s.replace(/[０-９]/g, function (c) { return String.fromCharCode(c.charCodeAt(0) - 0xFEE0); }); }

  // --- 日付と時刻の数（話す時の読み）---
  // 解析器は数字を 1 字ずつに分けて はちじじゅうふん・じゅういつか と読むので、読みを数から作る。算用数字（半角・全角）・漢数字（三十・三〇）に当てる
  var NUM_KANA = ['', 'いち', 'に', 'さん', 'よん', 'ご', 'ろく', 'なな', 'はち', 'きゅう'];
  var HOUR_ONES = ['', 'いちじ', 'にじ', 'さんじ', 'よじ', 'ごじ', 'ろくじ', 'しちじ', 'はちじ', 'くじ'];
  var MIN_ONES = ['', 'いっぷん', 'にふん', 'さんぷん', 'よんぷん', 'ごふん', 'ろっぷん', 'ななふん', 'はっぷん', 'きゅうふん'];
  var DAY_ONES = ['', 'いち', 'に', 'さん', '', 'ご', 'ろく', 'しち', 'はち', 'く'];   // 4 は DAY_READINGS（よっか）
  var MONTHS = ['', 'いち', 'に', 'さん', 'し', 'ご', 'ろく', 'しち', 'はち', 'く', 'じゅう', 'じゅういち', 'じゅうに'];
  function tensKana(n) { return (n >= 20 ? NUM_KANA[Math.floor(n / 10)] : '') + (n >= 10 ? 'じゅう' : ''); }
  function hourReading(n) { return n === 0 ? 'れいじ' : tensKana(n) + (n % 10 ? HOUR_ONES[n % 10] : 'じ'); }
  function minuteReading(n) {
    if (n === 0) return 'れいふん';
    return n % 10 ? tensKana(n) + MIN_ONES[n % 10] : tensKana(n).slice(0, -2) + 'っぷん';
  }
  function dayReading(n) { return DAY_READINGS[n] || tensKana(n) + DAY_ONES[n % 10] + 'にち'; }
  // 日数（1日間 = いちにちかん、3日間 = みっかかん、34日間 = さんじゅうよっかかん）
  function daysReading(n) {
    if (n === 1 || n === 100) return (n === 1 ? 'いち' : 'ひゃく') + 'にちかん';
    return (DAY_READINGS[n] || tensKana(n) + (n % 10 === 4 ? 'よっか' : DAY_ONES[n % 10] + 'にち')) + 'かん';
  }
  function yearReading(n) { return tensKana(n) + (n % 10 === 4 ? 'よ' : NUM_KANA[n % 10]) + 'ねん'; }
  // 〇 を挟む年・4 けたの漢数字の年（二〇二六年）の数。4 で終わる物は後ろが 年 なので よ
  var HUNDREDS = ['', 'ひゃく', 'にひゃく', 'さんびゃく', 'よんひゃく', 'ごひゃく', 'ろっぴゃく', 'ななひゃく', 'はっぴゃく', 'きゅうひゃく'];
  var THOUSANDS = ['', 'せん', 'にせん', 'さんぜん', 'よんせん', 'ごせん', 'ろくせん', 'ななせん', 'はっせん', 'きゅうせん'];
  function digitYearReading(n) { return THOUSANDS[Math.floor(n / 1000)] + HUNDREDS[Math.floor(n / 100) % 10] + yearReading(n % 100); }
  function toNumber(s) {
    if (s === '百') return 100;
    var d = toHalfDigits(s).replace(/[〇零一二三四五六七八九]/g, function (c) { return c === '零' ? '0' : String('〇一二三四五六七八九'.indexOf(c)); });
    var m = /^([0-9]?)十([0-9]?)$/.exec(d);
    return m ? Number(m[1] || 1) * 10 + Number(m[2] || 0) : Number(d);
  }
  var KAN_SRC = '([二三四五六七八九]?十[一二三四五六七八九]?|[〇零一二三四五六七八九]{1,2})';
  var NUM_SRC = '([0-9０-９]{1,2}|' + KAN_SRC.slice(1);
  var NUMERAL_RE = /[0-9０-９〇零一二三四五六七八九十百千]/;
  var DATE_RE = new RegExp('^' + NUM_SRC + '月([ 　]?)' + NUM_SRC + '日(?!間)');
  // 後ろが な の 十分 は じゅうぶん（など・なら・なの は時刻でも続く）、咲 は 三分咲き
  var TIME_RE = new RegExp('^' + NUM_SRC + '時(?:(半)|' + NUM_SRC + '分(?!な(?![どらの])|咲))');
  var HOUR_RE = new RegExp('^' + NUM_SRC + '時(?![間限])');
  var HOURS_RE = new RegExp('^' + KAN_SRC + '時([間限])');
  var DAYS_RE = new RegExp('^([0-9０-９]{1,3}|百|' + KAN_SRC.slice(1) + '日間');
  var DAY_RE = new RegExp('^(百?)' + KAN_SRC + '日');
  var ERA_RE = /(?:明治|大正|昭和|平成|令和)$/;
  var YEAR_RE = new RegExp('^(?:(元)|' + NUM_SRC + ')年(度?)');
  // 4 で終わる年（四年生・4年間・十四年度）
  var YEAR4_RE = new RegExp('^' + NUM_SRC + '年([生間度]?)');
  var YEAR4_AFTER = { '': '', 生: 'せい', 間: 'かん', 度: 'ど', 代: 'だい' };
  var DIGIT_YEAR_RE = /^([一二三四五六七八九][〇零一二三四五六七八九]{1,3})年([間度代]?)/;
  // 時刻でない N分（九十分・30分間）。分数・十六分音符・三十分割・八十分な は除く
  var MINUTES_RE = new RegExp('^(百?)' + NUM_SRC + '分(間?)(?!の[0-9０-９〇零一二三四五六七八九十百千数何]|音符|休符|咲|割|目|な(?![どらの]))');
  // 二三日・三四年 は「に、さん」「さん、よ」とも読むので、続いた 2 つの数は位取りと見ない（月日・時分・元号の年の中を除く）
  function isRange(d) { return d.length === 2 && '一二三四五六七八九'.indexOf(d) >= 0; }
  /**
   * トークン i から始まる日付・時刻。語の切れ目で終わらない（三分の一・半額・三日月）、数の途中、端末の辞書に当たる語を含むときは null
   * @returns {{j:number, parts:Array}|null} j: 最後のトークン。parts: 語 {start, end, segs, mark, alts?}（日付は 月 と 日 で 2 語）
   */
  function numberAt(text, toks, i, dicts) {
    var start = toks[i].start;
    var before = text.slice(Math.max(0, start - 2), start);
    if (NUMERAL_RE.test(before.slice(-1)) || /[0-9０-９][.．,，]$/.test(before)) return null;   // 1.5日間・1,024日間
    var s = text.substr(start, 11), m, n, k;
    // 語の切れ目で終わり、端末の辞書の語を含まないとき、最後のトークンを返す（だめなら -1）
    function lastTok(len) {
      var j = i;
      while (j < toks.length && toks[j].end < start + len) j++;
      if (j >= toks.length || toks[j].end !== start + len) return -1;
      for (var q = i; q <= j; q++) {
        var d = matchAt(text, toks, q, dicts);
        if (d && d.src === 'user') return -1;
      }
      return j;
    }
    function part(from, segs, alts) {
      var len = segs.reduce(function (a, x) { return a + x.b.length; }, 0);
      var p = { start: from, end: from + len, segs: segs, mark: alts ? 'amb' : '' };
      if (alts) p.alts = alts;
      return p;
    }
    if ((m = DATE_RE.exec(s))) {
      k = toNumber(m[1]); n = toNumber(m[3]);
      if (k >= 1 && k <= 12 && n >= 1 && n <= 31 && lastTok(m[0].length) >= 0) {
        var dayAt = start + m[1].length + 1 + m[2].length;
        return { j: lastTok(m[0].length), parts: [part(start, [{ b: m[1] + '月', r: MONTHS[k] + 'がつ' }]), part(dayAt, [{ b: m[3] + '日', r: dayReading(n) }])] };
      }
    }
    if ((m = TIME_RE.exec(s))) {
      k = toNumber(m[1]); n = m[2] ? 0 : toNumber(m[3]);
      if (k <= 24 && n <= 59 && lastTok(m[0].length) >= 0) {
        return { j: lastTok(m[0].length), parts: [part(start, [{ b: m[1] + '時', r: hourReading(k) }, { b: m[2] || m[3] + '分', r: m[2] ? 'はん' : minuteReading(n) }])] };
      }
    }
    // 時間の長さの 2 けたの N分。十分・十二分 は じゅうぶん・じゅうにぶん とも読むので、間・後・前 などの前か 約 の後だけ
    if ((m = MINUTES_RE.exec(s)) && !isRange(m[2]) && toNumber(m[2]) >= 10 && !/時$/.test(before) &&
      (m[1] || m[3] || !/^十二?$/.test(m[2]) || /約$/.test(before) || /^(?:後|前|以内|おき|ごと)/.test(s.slice(m[0].length)))) {
      k = lastTok(m[0].length);
      if (k < 0 && (n = lastTok(m[0].length + 1)) >= 0 && toks[n].s === '分の') k = n;   // 九十分の授業 は 分の で 1 つのトークン
      if (k >= 0) return { j: k, parts: [part(start, [{ b: m[0], r: (m[1] ? 'ひゃく' : '') + minuteReading(toNumber(m[2])) + (m[3] ? 'かん' : '') }])] };
    }
    // 漢数字の 一時 は いっとき・ひととき とも読むので、午前・午後の後だけ
    if ((m = HOUR_RE.exec(s)) && !isRange(m[1]) && (m[1] !== '一' || /午[前後]$/.test(before))) {
      k = toNumber(m[1]);
      if (k <= 24 && lastTok(m[0].length) >= 0) return { j: lastTok(m[0].length), parts: [part(start, [{ b: m[0], r: hourReading(k) }])] };
    }
    // 日数。二、三日間（に、さんにちかん）・数十日間 は解析器の読みのまま
    if ((m = DAYS_RE.exec(s)) && !isRange(m[1]) && !/[数何幾]$/.test(before) && !(NUMERAL_RE.test(before.charAt(0)) && /[、，・]$/.test(before))) {
      n = toNumber(m[1]);
      if (n >= 1 && n <= 100 && lastTok(m[0].length) >= 0) return { j: lastTok(m[0].length), parts: [part(start, [{ b: m[0], r: daysReading(n) }])] };
    }
    // 元号と年。解析器は 令和 を りょうわ、元年度 を もとねんど、四年 を よんねん と読む
    if (s.slice(0, 2) === '令和' && lastTok(2) >= 0) return { j: lastTok(2), parts: [part(start, [{ b: '令和', r: 'れいわ' }])] };
    if (ERA_RE.test(before) && (m = YEAR_RE.exec(s))) {
      n = m[1] ? 1 : toNumber(m[2]);
      if (n >= 1 && lastTok(m[0].length) >= 0) return { j: lastTok(m[0].length), parts: [part(start, [{ b: m[0], r: (m[1] ? 'がんねん' : yearReading(n)) + (m[3] ? 'ど' : '') }])] };
    }
    if ((m = DIGIT_YEAR_RE.exec(s)) && (m[1].length === 4 || /[〇零]/.test(m[1]))) {
      k = m[1].length + 1;
      var yr = digitYearReading(toNumber(m[1]));
      if (m[2] && lastTok(k + 1) >= 0) k++;
      if (lastTok(k) >= 0) return { j: lastTok(k), parts: [part(start, [{ b: s.slice(0, k), r: yr + YEAR4_AFTER[s.slice(m[1].length + 1, k)] }])] };
      // 二〇二六年末: 数だけを読み、年末 は解析器の語のまま
      if (lastTok(m[1].length) >= 0) return { j: lastTok(m[1].length), parts: [part(start, [{ b: m[1], r: yr.slice(0, -2) }])] };
    }
    if ((m = YEAR4_RE.exec(s)) && !isRange(m[1]) && toNumber(m[1]) % 10 === 4) {
      k = m[1].length + 1;
      if (m[2] && lastTok(k + 1) >= 0) k++;
      if (lastTok(k) >= 0) return { j: lastTok(k), parts: [part(start, [{ b: s.slice(0, k), r: yearReading(toNumber(m[1])) + YEAR4_AFTER[s.slice(m[1].length + 1, k)] }])] };
    }
    // 四時間・九時間・四時限（解析器は よんじかん・きゅうじかん・よんじげん と読む）。ほかの N時間・N時限 は解析器の読みのまま
    if ((m = HOURS_RE.exec(s)) && !isRange(m[1])) {
      k = toNumber(m[1]);
      if ((k % 10 === 4 || k % 10 === 9) && lastTok(m[0].length) >= 0) return { j: lastTok(m[0].length), parts: [part(start, [{ b: m[0], r: hourReading(k) + (m[2] === '間' ? 'かん' : 'げん') }])] };
    }
    // 月の付かない漢数字の日: 解析器が じゅういつか・さんとおか と読む 2 けたと、その前に 百 の付くもの（百十一 などは読みが合っている）だけ。三十日 は みそか とも読む
    if ((m = DAY_RE.exec(s)) && !isRange(m[2])) {
      n = toNumber(m[2]);
      if (n > 10 && n <= 31 && !DAY_READINGS[n] && !(m[1] && n % 10 === 1) && lastTok(m[0].length) >= 0) {
        return { j: lastTok(m[0].length), parts: [part(start, [{ b: m[0], r: (m[1] ? 'ひゃく' : '') + dayReading(n) }], n === 30 && !m[1] ? ['さんじゅうにち', 'みそか'] : null)] };
      }
    }
    return null;
  }

  // --- 追加辞書・端末の辞書の引き当て ---
  // トークンの切れ目から始まり切れ目で終わる、いちばん長い見出しを探す（語の途中には当てない: 市場 の 市 には当てない）
  var MAX_JOIN = 8;
  var own = Object.prototype.hasOwnProperty;
  function matchAt(text, toks, i, dicts) {
    var best = null;
    for (var j = i; j < toks.length && j < i + MAX_JOIN; j++) {
      if (j > i && toks[j].start !== toks[j - 1].end) break;   // 間に空白などがあれば続けない
      var s = text.slice(toks[i].start, toks[j].end);
      if (dicts.user && own.call(dicts.user, s)) best = { j: j, s: s, src: 'user', r: dicts.user[s] };
      else if (dicts.extra && own.call(dicts.extra, s)) best = { j: j, s: s, src: 'extra', r: dicts.extra[s][0], flag: dicts.extra[s][1] || '' };
    }
    return best && hasKanji(best.s) ? best : null;
  }

  // --- 送り仮名の重なり（俄か → 俄 + か）---
  // IPADIC には送り仮名を含まない見出し（俄 = にわか、身近 = みぢか）や、古い送り仮名（短かい・悪るい・或る・疑ぐる）に当たる語がある。
  // 解析器はそのとき「漢字だけのトークン（読みは語全体）」と「後ろの仮名」に分けるので、読みの終わりが本文の続きの仮名と重なる。
  // 重なった分を読みから外し、ルビは漢字の分だけにする（俄 → にわ）。
  // 名詞（中から・今まで・お金ね）では重なりがふつうに起きるので、形容動詞の語幹・形容詞・動詞・連体詞だけに限る
  function trimOverlap(text, t) {
    if (!(t.pos1 === '形容動詞語幹' || t.pos === '形容詞' || t.pos === '動詞' || t.pos === '連体詞')) return t.r;
    var chars = Array.from(t.s);
    if (!isKanjiChar(chars[chars.length - 1])) return t.r;
    for (var k = Math.min(3, t.r.length - 1); k >= 1; k--) {
      var next = text.substr(t.end, k);
      if (/^[ぁ-ゖ]+$/.test(next) && t.r.slice(-k) === next) return t.r.slice(0, -k);
    }
    return t.r;
  }

  function okToken(t) {
    return !!t.r && isKana(t.r) && t.pos1 !== '固有名詞' && t.pos !== 'UNK';
  }

  /**
   * 本文にルビを付ける単位（語）を決める
   * @param {string} text 本文
   * @param {Array} toks alignTokens の結果
   * @param {{reader:number}} opts 読む人（needsRuby を見る）
   * @param {{user?:Object, extra?:Object, amb?:Object, levels:Object}} dicts user: 端末の辞書 {表記: 読み（'' は振らない）}、extra: 追加辞書 {表記: [読み, 'p'|'a'|'']}、amb: 読み分けのある語 {表記: [読み, …]}
   * @returns {Array} 単位の配列。{start, end, text, word, segs:[{b, r?}], reading, ruby, mark:''|'one'|'split'|'amb'|'okuri', alts?:[読み], skip:''|'unknown'|'proper'|'user'|'align', src, level}
   */
  function annotate(text, toks, opts, dicts) {
    var reader = opts && opts.reader != null ? opts.reader : 0;
    var levels = dicts.levels;
    var units = [];
    var pos = 0;
    function plain(start, end) { if (end > start) units.push({ start: start, end: end, text: text.slice(start, end), word: false }); }
    function word(start, end, u) {
      u.start = start; u.end = end; u.text = text.slice(start, end); u.word = true;
      u.level = wordLevel(levels, u.text);
      u.ruby = !u.skip && !!u.segs && needsRuby(u.level, reader);
      units.push(u);
    }
    // 直前の地の文から [from, 今) を切り取る（数字を語に含めるとき）。語の単位にかかるなら false
    function takeBack(from) {
      for (var k = units.length - 1; k >= 0 && units[k].end > from; k--) if (units[k].word) return false;
      while (units.length && units[units.length - 1].end > from) {
        var last = units[units.length - 1];
        if (last.start >= from) units.pop();
        else { last.end = from; last.text = text.slice(last.start, from); break; }
      }
      return true;
    }
    // 読み分けのある語（tools/ambiguous-verified.tsv。どちらの読みも辞書にある語）: 読みは変えず印を付け、ほかの読みを持たせる（直す画面に出す）
    function ambMark(u, s) {
      if (dicts.amb && own.call(dicts.amb, s)) { u.mark = 'amb'; u.alts = dicts.amb[s].slice(); }
    }
    var i = 0;
    while (i < toks.length) {
      var t = toks[i];
      plain(pos, t.start);
      pos = t.start;
      var na = numberAt(text, toks, i, dicts);
      if (na) {
        na.parts.forEach(function (p) {
          plain(pos, p.start);   // 月 と 日 の間の空き
          var nu = { segs: p.segs, reading: p.segs.map(function (x) { return x.r; }).join(''), src: 'rule', mark: p.mark, skip: '' };
          if (p.alts) nu.alts = p.alts;
          word(p.start, p.end, nu);
          pos = p.end;
        });
        i = na.j + 1; continue;
      }
      var surfaceHasKanji = hasKanji(t.s);
      var m = matchAt(text, toks, i, dicts);
      if (m) {
        var end = toks[m.j].end;
        if (m.src === 'user') {
          if (!m.r) word(pos, end, { skip: 'user', src: 'user', mark: '' });
          else word(pos, end, { segs: alignReading(m.s, m.r) || [{ b: m.s, r: kataToHira(m.r) }], reading: kataToHira(m.r), src: 'user', mark: '', skip: '' });
        } else {
          var segs = alignReading(m.s, m.r);
          var eu = segs ? { segs: segs, reading: m.r, src: m.flag === 'p' ? 'place' : 'extra', mark: m.flag === 'a' ? 'amb' : '', skip: '' }
            : { skip: 'align', src: 'extra', mark: '' };
          if (segs && m.flag !== 'p') ambMark(eu, m.s);
          word(pos, end, eu);
        }
        pos = end; i = m.j + 1; continue;
      }
      if (!surfaceHasKanji) { plain(pos, t.end); pos = t.end; i++; continue; }

      // 算用数字 + 日（日付）・算用数字 + 月（4月 → がつ。解析器は つき と読むことがある）
      var prev = t.start > 0 ? text.charAt(t.start - 1) : '';
      if ((t.s === '日' || t.s === '月') && DIGIT_RE.test(prev)) {
        var ds = t.start;
        while (ds > 0 && DIGIT_RE.test(text.charAt(ds - 1))) ds--;
        var n = Number(toHalfDigits(text.slice(ds, t.start)));
        if (t.s === '月') {
          word(pos, t.end, { segs: [{ b: '月', r: 'がつ' }], reading: 'がつ', src: 'rule', mark: 'one', skip: '' });
        } else if (DAY_READINGS[n] && takeBack(ds)) {
          word(ds, t.end, { segs: [{ b: text.slice(ds, t.end), r: DAY_READINGS[n] }], reading: DAY_READINGS[n], src: 'rule', mark: n === 1 ? 'amb' : 'one', skip: '' });
        } else {
          word(pos, t.end, { segs: [{ b: '日', r: 'にち' }], reading: 'にち', src: 'rule', mark: 'one', skip: '' });
        }
        pos = t.end; i++; continue;
      }

      // 割れた複合語: 漢字だけのトークンが 2 つ以上続く（三毛猫 → 三/毛/猫）→ 1 語にまとめて印
      if (allKanji(t.s) && okToken(t)) {
        var j = i;
        while (j + 1 < toks.length && toks[j + 1].start === toks[j].end && allKanji(toks[j + 1].s) && okToken(toks[j + 1]) &&
          !matchAt(text, toks, j + 1, dicts) && !numberAt(text, toks, j + 1, dicts)) j++;
        if (j > i) {
          var rd = toks.slice(i, j + 1).map(function (x) { return x.r; }).join('');
          var su = { segs: [{ b: text.slice(t.start, toks[j].end), r: rd }], reading: rd, src: 'analyzer', mark: 'split', skip: '' };
          ambMark(su, text.slice(t.start, toks[j].end));
          word(pos, toks[j].end, su);
          pos = toks[j].end; i = j + 1; continue;
        }
      }

      // 1 トークン
      var u = { src: 'analyzer', mark: '', skip: '', pos: t.pos };
      if (!t.r || !isKana(t.r) || t.pos === 'UNK') u.skip = 'unknown';
      else if (t.pos1 === '固有名詞') u.skip = 'proper';
      else {
        var tr = trimOverlap(text, t);
        u.segs = alignReading(t.s, tr);
        if (!u.segs) u.skip = 'align';
        else {
          u.reading = tr;
          if (Array.from(t.s).length === 1) u.mark = 'one';   // 1 字だけの漢字の語（額・方・外）
          else if (tr !== t.r) u.mark = 'okuri';               // 送り仮名の重なりを外した語（身近か）。外し方が推測なので印
          ambMark(u, t.s);
        }
      }
      word(pos, t.end, u);
      pos = t.end; i++;
    }
    plain(pos, text.length);
    // 漢字どうしが語の切れ目で接している（無暗に → 無 / 暗に、立停まった）: 1 つの語が割れたかもしれないので、
    // 両側とも印を付ける（割れた複合語と同じ扱い）。両側とも解析器の語のときだけ（追加辞書・端末の辞書の語は語の切れ目が確かなので、
    // 一日中|歩いた は数えない）。振らない語（人名など）の隣も数えない
    for (var q = 0; q + 1 < units.length; q++) {
      var a = units[q], b = units[q + 1];
      if (!a.word || !b.word || a.end !== b.start || a.skip || b.skip || a.src !== 'analyzer' || b.src !== 'analyzer') continue;
      var ac = Array.from(a.text), bc = Array.from(b.text);
      if (!isKanjiChar(ac[ac.length - 1]) || !isKanjiChar(bc[0])) continue;
      if (!a.mark) a.mark = 'split';
      if (!b.mark) b.mark = 'split';
    }
    return units;
  }

  // 数える（画面の 1 行と計測に使う）
  function summarize(units) {
    var s = { words: 0, ruby: 0, marked: 0, skipped: 0 };
    units.forEach(function (u) {
      if (!u.word) return;
      s.words++;
      if (u.skip) s.skipped++;
      if (u.ruby) { s.ruby++; if (u.mark) s.marked++; }
    });
    return s;
  }

  // --- ローマ字（ヘボン式。長音は ā ū ō。決定 D74）---
  var ROMA = {
    'きゃ': 'kya', 'きゅ': 'kyu', 'きょ': 'kyo', 'しゃ': 'sha', 'しゅ': 'shu', 'しょ': 'sho', 'ちゃ': 'cha', 'ちゅ': 'chu', 'ちょ': 'cho',
    'にゃ': 'nya', 'にゅ': 'nyu', 'にょ': 'nyo', 'ひゃ': 'hya', 'ひゅ': 'hyu', 'ひょ': 'hyo', 'みゃ': 'mya', 'みゅ': 'myu', 'みょ': 'myo',
    'りゃ': 'rya', 'りゅ': 'ryu', 'りょ': 'ryo', 'ぎゃ': 'gya', 'ぎゅ': 'gyu', 'ぎょ': 'gyo', 'じゃ': 'ja', 'じゅ': 'ju', 'じょ': 'jo',
    'ぢゃ': 'ja', 'ぢゅ': 'ju', 'ぢょ': 'jo', 'びゃ': 'bya', 'びゅ': 'byu', 'びょ': 'byo', 'ぴゃ': 'pya', 'ぴゅ': 'pyu', 'ぴょ': 'pyo',
    'しぇ': 'she', 'ちぇ': 'che', 'じぇ': 'je', 'てぃ': 'ti', 'でぃ': 'di', 'とぅ': 'tu', 'どぅ': 'du', 'ふぁ': 'fa', 'ふぃ': 'fi', 'ふぇ': 'fe', 'ふぉ': 'fo',
    'うぃ': 'wi', 'うぇ': 'we', 'うぉ': 'wo', 'ゔぁ': 'va', 'ゔぃ': 'vi', 'ゔぇ': 've', 'ゔぉ': 'vo',
    'あ': 'a', 'い': 'i', 'う': 'u', 'え': 'e', 'お': 'o', 'か': 'ka', 'き': 'ki', 'く': 'ku', 'け': 'ke', 'こ': 'ko',
    'さ': 'sa', 'し': 'shi', 'す': 'su', 'せ': 'se', 'そ': 'so', 'た': 'ta', 'ち': 'chi', 'つ': 'tsu', 'て': 'te', 'と': 'to',
    'な': 'na', 'に': 'ni', 'ぬ': 'nu', 'ね': 'ne', 'の': 'no', 'は': 'ha', 'ひ': 'hi', 'ふ': 'fu', 'へ': 'he', 'ほ': 'ho',
    'ま': 'ma', 'み': 'mi', 'む': 'mu', 'め': 'me', 'も': 'mo', 'や': 'ya', 'ゆ': 'yu', 'よ': 'yo',
    'ら': 'ra', 'り': 'ri', 'る': 'ru', 'れ': 're', 'ろ': 'ro', 'わ': 'wa', 'ゐ': 'i', 'ゑ': 'e', 'を': 'o',
    'が': 'ga', 'ぎ': 'gi', 'ぐ': 'gu', 'げ': 'ge', 'ご': 'go', 'ざ': 'za', 'じ': 'ji', 'ず': 'zu', 'ぜ': 'ze', 'ぞ': 'zo',
    'だ': 'da', 'ぢ': 'ji', 'づ': 'zu', 'で': 'de', 'ど': 'do', 'ば': 'ba', 'び': 'bi', 'ぶ': 'bu', 'べ': 'be', 'ぼ': 'bo',
    'ぱ': 'pa', 'ぴ': 'pi', 'ぷ': 'pu', 'ぺ': 'pe', 'ぽ': 'po', 'ゔ': 'vu',
    'ぁ': 'a', 'ぃ': 'i', 'ぅ': 'u', 'ぇ': 'e', 'ぉ': 'o', 'ゃ': 'ya', 'ゅ': 'yu', 'ょ': 'yo', 'ゎ': 'wa',
  };
  var MACRON = { a: 'ā', i: 'ī', u: 'ū', e: 'ē', o: 'ō' };
  /**
   * ひらがな → ヘボン式ローマ字（1 語ずつ）
   * - ん は母音・や行の前で n'（きんえん → kin'en）
   * - っ は次の子音を重ねる（ch の前は t: まっちゃ → matcha）
   * - 長音: おう・おお → ō、うう → ū、ああ → ā、ー は前の母音を伸ばす。えい・いい はそのまま（ei・ii）
   * - keepFinalU: 動詞の終わりの う は伸ばさない（思う → omou）
   */
  function toRomaji(hira, keepFinalU) {
    var s = kataToHira(hira);
    var out = '';
    var i = 0;
    var sokuon = false;
    while (i < s.length) {
      var two = s.substr(i, 2), one = s.charAt(i), syl;
      if (two.length === 2 && ROMA[two] && /[ゃゅょぁぃぅぇぉ]/.test(two.charAt(1))) { syl = ROMA[two]; i += 2; }
      else if (one === 'っ') { sokuon = true; i++; continue; }
      else if (one === 'ん') { syl = /[あいうえおやゆよ]/.test(s.charAt(i + 1)) ? "n'" : 'n'; i++; }
      else if (one === 'ー') {
        var lv = out.charAt(out.length - 1);
        if (MACRON[lv]) out = out.slice(0, -1) + MACRON[lv];
        i++; continue;
      } else if (ROMA[one]) { syl = ROMA[one]; i++; }
      else { syl = one; i++; }
      if (sokuon) { syl = (syl.indexOf('ch') === 0 ? 't' : syl.charAt(0)) + syl; sokuon = false; }
      var prevV = out.charAt(out.length - 1);
      var isLast = i >= s.length;
      if ((syl === 'u' && (prevV === 'o' || prevV === 'u') && !(keepFinalU && isLast)) ||
          (syl === 'o' && prevV === 'o') || (syl === 'a' && prevV === 'a')) {
        out = out.slice(0, -1) + MACRON[prevV];
        continue;
      }
      out += syl;
    }
    if (sokuon) out += "'";
    return out;
  }

  // --- 出力（HTML の <ruby>・青空文庫形式・括弧・ひらがなだけ・印刷）---
  // pieces: 地の文 {t} と ルビ {b, r, mark} の並び。画面・印刷・コピーはすべてここから作る
  function toPieces(units, script) {
    var out = [];
    function pushText(t) {
      if (!t) return;
      var last = out[out.length - 1];
      if (last && last.t != null) last.t += t; else out.push({ t: t });
    }
    units.forEach(function (u) {
      if (!u.ruby) { pushText(u.text); return; }
      u.segs.forEach(function (sg) {
        if (sg.r == null) pushText(sg.b);
        else out.push({ b: sg.b, r: script === 'romaji' ? toRomaji(sg.r, u.src === 'analyzer' && /動詞/.test(u.pos || '')) : sg.r, mark: u.mark || '' });
      });
    });
    return out;
  }
  function escHtml(s) { return String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;'); }
  function toHtml(pieces) {
    return pieces.map(function (p) {
      if (p.t != null) return escHtml(p.t).replace(/\r?\n/g, '<br>\n');
      return '<ruby>' + escHtml(p.b) + '<rp>(</rp><rt>' + escHtml(p.r) + '</rt><rp>)</rp></ruby>';
    }).join('');
  }
  function toAozora(pieces) {
    return pieces.map(function (p) {
      if (p.t != null) return p.t.replace(/[｜《》]/g, function (c) { return '※' + c; });
      return '｜' + p.b + '《' + p.r + '》';
    }).join('');
  }
  function toBrackets(pieces) {
    return pieces.map(function (p) { return p.t != null ? p.t : p.b + '（' + p.r + '）'; }).join('');
  }
  function toHiraganaOnly(pieces) {
    return pieces.map(function (p) { return p.t != null ? p.t : p.r; }).join('');
  }

  // 読み戻し（往復のテスト用。自分の出力を読む前提で、一般の HTML は読まない）
  function mergeText(arr) {
    var out = [];
    arr.forEach(function (p) {
      if (p.t != null) { if (!p.t) return; var l = out[out.length - 1]; if (l && l.t != null) l.t += p.t; else out.push({ t: p.t }); }
      else out.push({ b: p.b, r: p.r });
    });
    return out;
  }
  function parseAozora(s) {
    var out = [], re = /※([｜《》])|｜([^｜《》\n]+)《([^《》\n]*)》/g, last = 0, m;
    while ((m = re.exec(s))) {
      out.push({ t: s.slice(last, m.index) });
      if (m[1]) out.push({ t: m[1] }); else out.push({ b: m[2], r: m[3] });
      last = re.lastIndex;
    }
    out.push({ t: s.slice(last) });
    return mergeText(out);
  }
  // 括弧形式は「（」の直前の漢字の並びを親文字とみなす（漢字が続いて片方だけ振ったときは戻せない。使い方ページに書く）
  function parseBrackets(s) {
    var out = [], re = /（([ぁ-ゖー]+)）/g, last = 0, m;
    while ((m = re.exec(s))) {
      var chars = Array.from(s.slice(last, m.index)), k = chars.length;
      while (k > 0 && isKanjiChar(chars[k - 1])) k--;
      if (k === chars.length) { out.push({ t: s.slice(last, re.lastIndex) }); last = re.lastIndex; continue; }
      out.push({ t: chars.slice(0, k).join('') });
      out.push({ b: chars.slice(k).join(''), r: m[1] });
      last = re.lastIndex;
    }
    out.push({ t: s.slice(last) });
    return mergeText(out);
  }
  function unescHtml(s) { return s.replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&amp;/g, '&'); }
  function parseHtmlRuby(html) {
    var out = [], re = /<ruby>([^<]*)(?:<rp>[^<]*<\/rp>)?<rt>([^<]*)<\/rt>(?:<rp>[^<]*<\/rp>)?<\/ruby>/g, last = 0, m;
    function txt(h) { return unescHtml(h.replace(/<br>\n?/g, '\n')); }
    while ((m = re.exec(html))) {
      out.push({ t: txt(html.slice(last, m.index)) });
      out.push({ b: unescHtml(m[1]), r: unescHtml(m[2]) });
      last = re.lastIndex;
    }
    out.push({ t: txt(html.slice(last)) });
    return mergeText(out);
  }

  // --- 端末の辞書（タップで直した読み。localStorage furigana_dict）---
  var DICT_MAX = 3000;
  function normalizeUserDict(d) {
    var out = {};
    if (!d || typeof d !== 'object' || Array.isArray(d)) return out;
    var n = 0;
    Object.keys(d).forEach(function (k) {
      if (n >= DICT_MAX) return;
      var v = d[k];
      if (k.length > 30 || !hasKanji(k) || /[\s<>]/.test(k)) return;
      if (typeof v !== 'string' || v.length > 60) return;
      v = kataToHira(v.trim());
      if (v && !isKana(v)) return;
      out[k] = v; n++;
    });
    return out;
  }
  // 入力された読みを確かめる（画面の修正ダイアログ）。ひらがな・カタカナ以外が入っていれば null
  function cleanReading(s) {
    var v = kataToHira(String(s || '').replace(/[\s　]/g, ''));
    return v && isKana(v) ? v : null;
  }

  // --- 設定 ---
  var READERS = [0, 1, 2, 3, 4, 5, 6, 7, 8];
  function normalizeSettings(s) {
    s = s && typeof s === 'object' ? s : {};
    return {
      reader: READERS.indexOf(Number(s.reader)) >= 0 ? Number(s.reader) : 0,
      showMarks: s.showMarks !== false,
      printMarks: s.printMarks === true,
      size: ['m', 'l', 'xl'].indexOf(s.size) >= 0 ? s.size : 'm',
      vertical: s.vertical === true,
      script: s.script === 'romaji' ? 'romaji' : 'hiragana',
      credit: s.credit !== false,
      format: ['html', 'aozora', 'brackets', 'hiragana'].indexOf(s.format) >= 0 ? s.format : 'html',
    };
  }

  // --- 欄が空のときに見本に出す例 ---
  // 欄の薄い字と同じ文。辞書を読まずに出すため、解析器の出力を写して持つ（tests/example.test.js が解析器と突き合わせる）
  var EXAMPLE = {
    text: '楽器を持って、八時十分までに体育館に来てください。',
    tokens: [
      { surface: '楽器', reading: 'ガッキ', partOfSpeech: '名詞', partOfSpeechSubcategory1: '一般' },
      { surface: 'を', reading: 'ヲ', partOfSpeech: '助詞', partOfSpeechSubcategory1: '格助詞' },
      { surface: '持っ', reading: 'モッ', partOfSpeech: '動詞', partOfSpeechSubcategory1: '自立' },
      { surface: 'て', reading: 'テ', partOfSpeech: '助詞', partOfSpeechSubcategory1: '接続助詞' },
      { surface: '、', reading: '、', partOfSpeech: '記号', partOfSpeechSubcategory1: '読点' },
      { surface: '八', reading: 'ハチ', partOfSpeech: '名詞', partOfSpeechSubcategory1: '数' },
      { surface: '時', reading: 'ジ', partOfSpeech: '名詞', partOfSpeechSubcategory1: '接尾' },
      { surface: '十', reading: 'ジュウ', partOfSpeech: '名詞', partOfSpeechSubcategory1: '数' },
      { surface: '分', reading: 'フン', partOfSpeech: '名詞', partOfSpeechSubcategory1: '接尾' },
      { surface: 'まで', reading: 'マデ', partOfSpeech: '助詞', partOfSpeechSubcategory1: '副助詞' },
      { surface: 'に', reading: 'ニ', partOfSpeech: '助詞', partOfSpeechSubcategory1: '格助詞' },
      { surface: '体育館', reading: 'タイイクカン', partOfSpeech: '名詞', partOfSpeechSubcategory1: '一般' },
      { surface: 'に', reading: 'ニ', partOfSpeech: '助詞', partOfSpeechSubcategory1: '格助詞' },
      { surface: '来', reading: 'キ', partOfSpeech: '動詞', partOfSpeechSubcategory1: '自立' },
      { surface: 'て', reading: 'テ', partOfSpeech: '助詞', partOfSpeechSubcategory1: '接続助詞' },
      { surface: 'ください', reading: 'クダサイ', partOfSpeech: '動詞', partOfSpeechSubcategory1: '非自立' },
      { surface: '。', reading: '。', partOfSpeech: '記号', partOfSpeechSubcategory1: '句点' },
    ],
  };

  // --- 入力の上限 ---
  var MAX_CHARS = 10000;
  function clampInput(text) {
    var s = String(text || '');
    return s.length > MAX_CHARS ? { text: s.slice(0, MAX_CHARS), cut: s.length - MAX_CHARS } : { text: s, cut: 0 };
  }

  // --- ブックマークレット（決定 D73。PC だけ）---
  // 開いているページの選んだ文字（無ければ本文）を取り、このツールを新しいタブで開く。
  // 短ければ # 以降に入れ、長ければ開いた先から「準備できた」を受けて postMessage で渡す（どちらもサーバーには届かない）。
  // 相手のページには何も書き込まない。
  var HASH_LIMIT = 6000;   // encodeURIComponent 後の長さ。これを超えたら postMessage
  function makeBookmarklet(toolUrl) {
    var origin = toolUrl.replace(/^(https?:\/\/[^/]+).*$/, '$1');
    var src = '(function(){' +
      'var s=String(window.getSelection?getSelection():"").trim();' +
      'if(!s){var m=document.querySelector("article,main,[role=main]");s=((m||document.body).innerText||"").trim();}' +
      's=s.slice(0,' + MAX_CHARS + ');' +
      'var e=encodeURIComponent(s),u=' + JSON.stringify(toolUrl) + ';' +
      'if(e.length<=' + HASH_LIMIT + '){window.open(u+"#t="+e,"_blank");return;}' +
      'var w=window.open(u+"#pm","_blank");if(!w)return;' +
      'var f=function(ev){if(ev.origin!==' + JSON.stringify(origin) + '||ev.source!==w||!ev.data||ev.data.type!=="furigana-ready")return;' +
      'window.removeEventListener("message",f);w.postMessage({type:"furigana-text",text:s},' + JSON.stringify(origin) + ');};' +
      'window.addEventListener("message",f);' +
      '})();';
    return 'javascript:' + encodeURIComponent(src);
  }
  // 開いた側: #t=… の本文を取り出す（壊れていれば null）
  function readHashText(hash) {
    var m = /^#t=(.*)$/.exec(hash || '');
    if (!m) return null;
    try { return clampInput(decodeURIComponent(m[1])).text; } catch (e) { return null; }
  }
  // リンク（#t=）や開いたページ（#pm）から来た文を受けるか。返りは入れる文か null（入れない）。
  // 保存中の下書きが空でなく、来た文と違うときだけ ask()（confirm）で聞く。ブックマークレットのいつもの使い方では聞かない（D73、K191 段 2 の F2）
  function acceptIncoming(current, incoming, ask) {
    if (typeof incoming !== 'string') return null;
    if (current && current !== incoming && !ask()) return null;
    return incoming;
  }

  // --- バックアップファイル（README「ツールを追加するとき」20。決定 D31） ---
  // 形式: { tool, version, exportedAt, data }。data はブラウザに保存しているものと同じ形
  var BACKUP_VERSION = 1;
  function backupFileName(tool, date) {
    var d = date || new Date();
    return tool + '-backup-' + d.getFullYear() + String(d.getMonth() + 1).padStart(2, '0') + String(d.getDate()).padStart(2, '0') + '.json';
  }
  function buildBackup(tool, data, date) {
    return { tool: tool, version: BACKUP_VERSION, exportedAt: (date || new Date()).toISOString(), data: data };
  }
  var BACKUP_MSG_JA = {
    unreadable: 'ファイルを読み取れませんでした。このツールの「ファイルに書き出す」で作った .json ファイルを選んでください。',
    other: function (t) { return 'ほかのツール（' + t + '）のファイルです。このツールで書き出したファイルを選んでください。'; },
    newer: '新しいバージョンのツールで書き出したファイルのため読み込めません。ページを再読み込みしてから、もう一度お試しください。',
    format: 'ファイルの形式が正しくないため読み込めません。このツールの「ファイルに書き出す」で保存したファイルを選んでください。',
    missing: 'ファイルの内容が不足しているため読み込めません。このツールの「ファイルに書き出す」で保存したファイルを選んでください。',
  };
  /**
   * 読み込んだファイルの文字列を確かめる。中身の正規化は normalizeUserDict / normalizeSettings で行う
   * @param {Object} [msg] 画面に出す文（英語ページ用に差し替える。形は BACKUP_MSG_JA と同じ）
   * @returns {{ok: true, data: object} | {ok: false, error: string}}
   */
  function parseBackup(text, tool, requiredKeys, msg) {
    msg = msg || BACKUP_MSG_JA;
    var o;
    try { o = JSON.parse(text); } catch (e) { o = null; }
    if (!o || typeof o !== 'object' || Array.isArray(o) || typeof o.tool !== 'string') return { ok: false, error: msg.unreadable };
    if (o.tool !== tool) return { ok: false, error: msg.other(o.tool.slice(0, 40)) };
    if (o.version !== BACKUP_VERSION) {
      return { ok: false, error: typeof o.version === 'number' && o.version > BACKUP_VERSION ? msg.newer : msg.format };
    }
    var data = o.data;
    var missing = !data || typeof data !== 'object' || Array.isArray(data) ||
      (requiredKeys || []).some(function (k) { return data[k] === undefined || data[k] === null; });
    if (missing) return { ok: false, error: msg.missing };
    return { ok: true, data: data };
  }

  var api = {
    isKanjiChar: isKanjiChar, hasKanji: hasKanji, kataToHira: kataToHira,
    buildLevels: buildLevels, wordLevel: wordLevel, needsRuby: needsRuby,
    alignTokens: alignTokens, alignReading: alignReading, annotate: annotate, summarize: summarize,
    toRomaji: toRomaji, toPieces: toPieces, toHtml: toHtml, toAozora: toAozora, toBrackets: toBrackets, toHiraganaOnly: toHiraganaOnly,
    parseAozora: parseAozora, parseBrackets: parseBrackets, parseHtmlRuby: parseHtmlRuby, escHtml: escHtml,
    normalizeUserDict: normalizeUserDict, cleanReading: cleanReading, normalizeSettings: normalizeSettings,
    EXAMPLE: EXAMPLE, MAX_CHARS: MAX_CHARS, clampInput: clampInput, HASH_LIMIT: HASH_LIMIT, makeBookmarklet: makeBookmarklet, readHashText: readHashText, acceptIncoming: acceptIncoming,
    backupFileName: backupFileName, buildBackup: buildBackup, parseBackup: parseBackup,
  };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.Calc = api;
})(this);
