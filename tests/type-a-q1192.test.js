'use strict';
// 型 A（yorozu-plans D976・Q-1192）: <main> の最初の段落は答えの文。今の最初の段落（「▶ …」のリンク）は字を変えずにその後ろ。
// title・description・h1 は変えない（このテストは見ない。字は行のまま）
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const read = f => fs.readFileSync(path.join(__dirname, '..', f), 'utf8');
const firstP = html => {
  const main = html.slice(html.indexOf('<main'));
  return { main, text: main.match(/<p\b[^>]*>([\s\S]*?)<\/p>/)[1] };
};

const PAGES = [
  ['guide.html',
    '文を貼って「読む人」で学年を選ぶと、その前の学年までに習う漢字だけでできた語には振らず、その学年で習う字から上を 1 字でも含む語に、語全体のふりがなを振ります。学年の字は「学年別漢字配当表」（1,026 字）、中学生・大人は「常用漢字表」（2,136 字）で決めます。',
    '<a href="./">▶ ふりがなメーカー を使う</a>'],
];

for (const [file, answer, link] of PAGES) {
  test(`型 A: ${file} の最初の段落は答えの文、リンクの段落はその後ろ`, () => {
    const { main, text } = firstP(read(file));
    assert.equal(text, answer);
    assert.ok(main.indexOf(link) > main.indexOf(answer));
  });
}
