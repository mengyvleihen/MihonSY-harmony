// MHSR declarative rule runtime: expressions, templates, listing/detail/chapter/page mapping.
import assert from 'node:assert/strict';
import {
  evalExpr,
  makeContext,
  mapChapters,
  mapDetails,
  mapListing,
  mapPages,
  planRequest,
  renderTemplate,
  templateVars,
  validateRulePackage,
} from '../.build/core/rule_engine.ts';
import { MANGA_STATUS_COMPLETED, MANGA_STATUS_ONGOING } from '../.build/core/models.ts';

const pkg = {
  schema: 1,
  pkg: 'com.example.demo',
  sourceId: '1001',
  name: 'Demo HTML Source',
  lang: 'zh',
  baseUrl: 'https://demo.test',
  version: 1,
  headers: { 'User-Agent': 'MihonSY-Harmony', 'Referer': '{base}/' },
  popular: {
    url: '/popular?page={page}',
    method: 'GET',
    body: '',
    kind: 'html',
    list: '.book-list li',
    fields: {
      url: 'css:a@href',
      title: 'css:a@title',
      thumbnail: 'css:img@data-src|abs',
      author: 'css:.author@text',
      genre: 'css:.tag@text|first',
      description: '',
      status: 'css:.status@text',
    },
    nextPage: 'css:a.next@href',
  },
  latest: {
    url: '/latest?page={page}',
    method: 'GET',
    body: '',
    kind: 'html',
    list: '.book-list li',
    fields: { url: 'css:a@href', title: 'css:a@title', thumbnail: 'css:img@data-src|abs', author: '', genre: '', description: '', status: '' },
    nextPage: '',
  },
  search: {
    url: '/search/{query}/{page}',
    method: 'GET',
    body: '',
    kind: 'json',
    list: 'data.list',
    fields: {
      url: 'json:path_word|pre:/comic/',
      title: 'json:name',
      thumbnail: 'json:cover',
      author: 'json:author[].name',
      genre: 'json:theme[0].name',
      description: 'json:desc|trim',
      status: 'json:status',
    },
    nextPage: 'json:data.hasNext',
  },
  detail: {
    url: '/comic/{url}',
    kind: 'html',
    fields: {
      url: '',
      title: 'css:h1.title@text',
      thumbnail: 'css:^meta[property="og:image"]@content',
      author: 'css:.info .author@text|trim',
      genre: 'css:.info .tag@text',
      description: 'css:.summary@text|trim',
      status: 'css:.info .state@text',
    },
  },
  chapters: {
    url: '/chapters/{url}',
    kind: 'html',
    list: '#chapters a',
    fields: { url: 'css:@href', name: 'css:@text', date: 'css:@data-date' },
  },
  pages: {
    url: '/pages/{url}',
    kind: 'html',
    list: '#reader img',
    urlField: 'css:@data-original|abs',
  },
};

// --- templates & request planning ------------------------------------------------------
assert.equal(renderTemplate('/search/{query}/{page}?x={unknown}', { query: 'a%20b', page: '2' }), '/search/a%20b/2?x={unknown}');
assert.equal(renderTemplate('{base}/x', { base: 'B' }), 'B/x');
const vars = templateVars(pkg, 3, '海贼 王', '/comic/a');
const req = planRequest('/search/{query}/{page}', '', '', vars, 'https://demo.test', pkg.headers);
assert.equal(req.url, 'https://demo.test/search/%E6%B5%B7%E8%B4%BC%20%E7%8E%8B/3');
assert.equal(req.method, 'GET');
assert.equal(req.headers['Referer'], 'https://demo.test/');
assert.equal(planRequest('https://other.test/x', 'POST', 'q={query}', { query: 'k' }, 'https://demo.test', {}).body, 'q=k');
assert.equal(planRequest('https://other.test/x', 'POST', '', {}, 'https://demo.test', {}).method, 'POST');

// --- html listing ----------------------------------------------------------------------
const popHtml = `<html><body>
<ul class="book-list">
  <li><a href="/comic/one" title="作品一"><img data-src="/img/1.jpg">作品一</a>
      <span class="author">作者甲, 作者乙</span><span class="tag">冒险, 热血</span><span class="status">连载中</span></li>
  <li><a href="/comic/two" title="作品二"><img data-src="https://cdn.test/2.jpg">作品二</a>
      <span class="author">作者丙</span><span class="tag">恋爱</span><span class="status">已完结</span></li>
</ul>
<a class="next" href="/popular?page=2">下一页</a>
</body></html>`;
const page1 = mapListing(pkg, pkg.popular, popHtml, '1001');
assert.equal(page1.items.length, 2);
assert.equal(page1.hasNext, true);
assert.deepEqual(page1.items[0], {
  sourceId: '1001',
  url: '/comic/one',
  title: '作品一',
  author: '作者甲, 作者乙',
  artist: '',
  description: '',
  genre: '冒险',
  status: MANGA_STATUS_ONGOING,
  thumbnailUrl: 'https://demo.test/img/1.jpg',
  initialized: false,
});
assert.equal(page1.items[1].thumbnailUrl, 'https://cdn.test/2.jpg');
assert.equal(page1.items[1].status, MANGA_STATUS_COMPLETED);

// latest has no next-page selector → hasNext false
const latest = mapListing(pkg, pkg.latest, popHtml, '1001');
assert.equal(latest.items.length, 2);
assert.equal(latest.hasNext, false);

// --- json search -----------------------------------------------------------------------
const searchRaw = JSON.stringify({
  data: {
    hasNext: true,
    list: [
      {
        name: 'JSON 作品',
        path_word: 'jw',
        cover: 'https://cdn.test/jw.jpg',
        author: [{ name: 'A' }, { name: 'B' }],
        theme: [{ name: '奇幻' }],
        desc: '  一段简介  ',
        status: '已完結',
      },
    ],
  },
});
const found = mapListing(pkg, pkg.search, searchRaw, '1001');
assert.equal(found.hasNext, true);
assert.equal(found.items.length, 1);
assert.equal(found.items[0].url, '/comic/jw');
assert.equal(found.items[0].title, 'JSON 作品');
assert.equal(found.items[0].author, 'A、B');
assert.equal(found.items[0].genre, '奇幻');
assert.equal(found.items[0].description, '一段简介');
assert.equal(found.items[0].thumbnailUrl, 'https://cdn.test/jw.jpg');
assert.equal(found.items[0].status, MANGA_STATUS_COMPLETED);

// --- detail ----------------------------------------------------------------------------
const detailHtml = `<html><head><meta property="og:image" content="https://cdn.test/og.jpg"></head>
<body><h1 class="title"> 作品一 </h1>
<div class="info"><span class="author"> 作者甲 </span><span class="tag">冒险</span><span class="state">連載中</span></div>
<p class="summary"> 一段很长的简介…… </p></body></html>`;
const detail = mapDetails(pkg, detailHtml, '1001', '/comic/one');
assert.equal(detail.title, '作品一');
assert.equal(detail.thumbnailUrl, 'https://cdn.test/og.jpg');
assert.equal(detail.author, '作者甲');
assert.equal(detail.description, '一段很长的简介……');
assert.equal(detail.status, MANGA_STATUS_ONGOING);
assert.equal(detail.url, '/comic/one');
assert.equal(detail.initialized, true);

// --- chapters --------------------------------------------------------------------------
const chaptersHtml = `<div id="chapters">
  <a href="/comic/one/ch/2" data-date="2024-05-02">第2话</a>
  <a href="/comic/one/ch/1" data-date="2024-05-01">第1话</a>
  <a href="https://demo.test/comic/one/ch/0">番外 生日</a>
</div>`;
const chapters = mapChapters(pkg, chaptersHtml, '1001');
assert.equal(chapters.length, 3);
assert.equal(chapters[0].url, '/comic/one/ch/2');
assert.equal(chapters[0].name, '第2话');
assert.equal(chapters[0].chapterNumber, 2);
assert.equal(chapters[0].dateUpload, new Date(2024, 4, 2).getTime());
assert.equal(chapters[0].sourceOrder, 0);
assert.equal(chapters[2].url, '/comic/one/ch/0');
assert.equal(chapters[2].chapterNumber, -1);
assert.equal(chapters[2].dateUpload, 0);

// --- pages -----------------------------------------------------------------------------
const pagesHtml = `<div id="reader">
  <img data-original="/p/1.jpg"><img data-original="https://cdn.test/p/2.jpg"><img src="/lazy.jpg"></div>`;
const pages = mapPages(pkg, pagesHtml, { Referer: 'https://demo.test/' });
assert.equal(pages.length, 2);
assert.equal(pages[0].imageUrl, 'https://demo.test/p/1.jpg');
assert.equal(pages[1].imageUrl, 'https://cdn.test/p/2.jpg');
assert.equal(pages[0].index, 0);
assert.equal(pages[0].headers['Referer'], 'https://demo.test/');

// --- expressions directly --------------------------------------------------------------
const ctx = makeContext('html', '<div class="x"><b>5</b><i>10</i></div>', 'https://demo.test/a/b.html');
assert.equal(evalExpr('css:b@text|num', ctx), '5');
assert.equal(evalExpr('css:i@text', ctx), '10');
assert.equal(evalExpr('regex:<b>(\\d+)</b>', ctx), '5');
assert.equal(evalExpr('const:hello|upper', ctx), 'HELLO');
assert.equal(evalExpr('css:.none@text|default:fallback', ctx), 'fallback');
assert.equal(evalExpr('css:a@href|abs', makeContext('html', '<a href="../c.html">x</a>', 'https://demo.test/a/b.html')), 'https://demo.test/c.html');
const jctx = makeContext('json', '{"a":{"b":[{"n":"x"},{"n":"y"}]},"t":true,"z":null}', 'https://demo.test');
assert.equal(evalExpr('json:a.b[].n', jctx), 'x、y');
assert.equal(evalExpr('json:a.b[1].n', jctx), 'y');
assert.equal(evalExpr('json:a.b[9].n', jctx), '');
assert.equal(evalExpr('json:t', jctx), 'true');
assert.equal(evalExpr('json:z', jctx), '');
assert.equal(evalExpr('json:missing.deep', jctx), '');

// --- validation ------------------------------------------------------------------------
assert.deepEqual(validateRulePackage(pkg), []);
const bad = validateRulePackage({ schema: 2, pkg: '', name: '', baseUrl: 'ftp://x' });
assert.ok(bad.length >= 4);
assert.ok(validateRulePackage('nope' as unknown as Object).length > 0);

console.log('rule_engine.test: ok');
