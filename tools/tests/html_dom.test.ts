// HTML parser + CSS selector subset.
import assert from 'node:assert/strict';
import {
  cleanTextOf,
  decodeEntities,
  parseHtml,
  querySelector,
  querySelectorAll,
  textOf,
} from '../.build/core/html_dom.ts';

const html = `<!DOCTYPE html>
<html><head><title>漫画 &amp; 列表</title><style>.x{color:red}</style></head>
<body>
<!-- comment <div class="fake">no</div> -->
<div id="app" class="list main">
  <ul class="items">
    <li class="item" data-id="1"><a href="/comic/a">海贼王 <span class="tag">冒险</span></a><img src="/cover/a.jpg" alt="A"></li>
    <li class="item hot" data-id="2"><a href="/comic/b">进击的巨人</a><img data-src="https://cdn.test/b.jpg"></li>
  </ul>
  <div class="pager"><a class="next" href="?page=2">下一页</a></div>
  <input disabled>
  <p>first<p>second
  <script>var x = "<li class='item'>fake</li>";</script>
</div>
</body></html>`;

const root = parseHtml(html);

assert.equal(decodeEntities('a&amp;b &#x4e2d;&#25991; &lt;x&gt; &quot;q&quot; &nbsp; &unknown; &'), 'a&b 中文 <x> "q"   &unknown; &');

const title = querySelector(root, 'title');
assert.ok(title);
assert.equal(cleanTextOf(title!), '漫画 & 列表');

// scripts/styles are raw text, comments are dropped, fake nodes do not exist
assert.equal(querySelectorAll(root, '.item').length, 2);
assert.equal(querySelector(root, '.fake'), null);

// descendant / child / class / attr / tag
assert.equal(querySelectorAll(root, '#app li').length, 2);
assert.equal(querySelectorAll(root, 'div.list > ul.items > li').length, 2);
assert.equal(querySelectorAll(root, 'ul li a').length, 2);
assert.equal(querySelectorAll(root, '.pager a.next').length, 1);
assert.equal(querySelectorAll(root, 'li[data-id="2"]').length, 1);
assert.equal(querySelectorAll(root, 'li[data-id^="1"]').length, 1);
assert.equal(querySelectorAll(root, 'li[class~="hot"]').length, 1);
assert.equal(querySelectorAll(root, 'img[data-src]').length, 1);
assert.equal(querySelectorAll(root, 'img[data-src^="https://"]').length, 1);
assert.equal(querySelectorAll(root, 'a[href$="page=2"]').length, 1);
assert.equal(querySelectorAll(root, 'a[href*="comic"]').length, 2);
assert.equal(querySelectorAll(root, 'li:first-child').length, 1);
assert.equal(querySelectorAll(root, 'li:last-child').length, 1);
assert.equal(querySelectorAll(root, 'li:first-child, a.next').length, 2);

// sibling combinators
assert.equal(querySelectorAll(root, 'li.hot + li').length, 0);
assert.equal(querySelectorAll(root, 'ul + div').length, 1);
assert.equal(querySelectorAll(root, 'li.hot ~ .none').length, 0);
assert.equal(querySelectorAll(root, '.list > ul').length, 1);

// text & attributes
const firstLi = querySelector(root, 'li.item');
assert.ok(firstLi);
assert.equal(cleanTextOf(firstLi!), '海贼王 冒险');
assert.equal(firstLi!.attrs['data-id'], '1');
const a = querySelector(firstLi!, 'a');
assert.ok(a);
assert.equal(a!.attrs['href'], '/comic/a');
assert.equal(a!.tag, 'a');
assert.ok(textOf(firstLi!).includes('海贼王'));

// implicit closing of <p> and void <input>
assert.equal(querySelectorAll(root, 'p').length, 2);
assert.equal(querySelectorAll(root, 'input').length, 1);

// entities inside attributes
const ent = parseHtml('<a href="/x?a=1&amp;b=2" title="&#20013;">t</a>');
const ea = querySelector(ent, 'a');
assert.equal(ea!.attrs['href'], '/x?a=1&b=2');
assert.equal(ea!.attrs['title'], '中');

// selector with no match / unusual whitespace
assert.equal(querySelectorAll(root, '   .missing ,  ').length, 0);
assert.equal(cleanTextOf(parseHtml('<div>  a\n\t b  <b>c</b> </div>')), 'a b c');

console.log('html_dom.test: ok');
