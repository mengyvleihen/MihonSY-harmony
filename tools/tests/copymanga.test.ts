// CopyManga native source (port of copymanga-copy20 extension 1.6.90): urls, headers, DTO mapping.
import assert from 'node:assert/strict';
import {
  COPYMANGA_SOURCE_ID,
  copyApiHeaders,
  copyChapterListUrl,
  copyChapterTotal,
  copyCollectUrl,
  copyComicPath,
  copyComicsUrl,
  copyContentUrl,
  copyDetailUrl,
  copyFilters,
  copyImageUrl,
  copyNewestUrl,
  copyPopularUrl,
  copyRankUrl,
  copyResolutionValue,
  copySearchParams,
  copySearchUrl,
  copyUpdatedUrl,
  isHotMangaDomain,
  mapCopyChapters,
  mapCopyCollect,
  mapCopyComics,
  mapCopyDetail,
  mapCopyNewest,
  mapCopyPages,
  mapCopyPopular,
  mapCopyRank,
  mapCopySearch,
} from '../.build/sources/copymanga.ts';
import { MANGA_STATUS_COMPLETED, MANGA_STATUS_ONGOING, MANGA_STATUS_UNKNOWN } from '../.build/core/models.ts';

const API = 'api.copy4000.com';

// --- domains / headers ------------------------------------------------------------------
assert.equal(isHotMangaDomain('mapi.hotmangasd.com'), true);
assert.equal(isHotMangaDomain('api.manga2025.com'), true);
assert.equal(isHotMangaDomain('api.copy4000.com'), false);
{
  const h = copyApiHeaders('api.copy4000.com');
  assert.equal(h['Version'], '2026.08.21');
  assert.equal(h['Origin'], 'https://2025copy.com');
  assert.equal(h['Region'], '0');
  assert.equal(h['Webp'], '0');
  assert.equal(h['platform'], '1');
  assert.equal(h['sec-fetch-dest'], 'document');
  const hot = copyApiHeaders('mapi.hotmangasd.com');
  assert.equal(hot['Webp'], '1');
  assert.equal(hot['Version'], '2025.11.21');
  assert.equal(hot['Origin'], 'https://m.relamanhua.org');
}

// --- urls ------------------------------------------------------------------------------
assert.equal(copyPopularUrl(API, 1), 'https://api.copy4000.com/api/v3/recs?pos=3200102&limit=21&offset=0');
assert.equal(copyPopularUrl(API, 3), 'https://api.copy4000.com/api/v3/recs?pos=3200102&limit=21&offset=42');
assert.equal(copyNewestUrl(API, 2), 'https://api.copy4000.com/api/v3/update/newest?limit=21&offset=21');
assert.equal(copyUpdatedUrl(API, 1), 'https://api.copy4000.com/api/v3/comics?limit=21&offset=0&ordering=-datetime_updated');
assert.equal(
  copySearchUrl(API, 2, '海贼 王', 'name'),
  'https://api.copy4000.com/api/v3/search/comic?limit=21&offset=21&q=%E6%B5%B7%E8%B4%BC%20%E7%8E%8B&q_type=name&_update=true',
);
assert.equal(
  copyRankUrl(API, 1, 'week', 'female'),
  'https://api.copy4000.com/api/v3/ranks?type=1&limit=21&offset=0&date_type=week&audience_type=female&_update=true',
);
assert.equal(
  copyComicsUrl(API, 1, 'japan', 'theme-key', '1', '-popular'),
  'https://api.copy4000.com/api/v3/comics?limit=21&offset=0&top=japan&theme=theme-key&free_type=1&ordering=-popular&_update=true',
);
assert.equal(copyComicsUrl(API, 1, '', '', '', '-datetime_updated'), 'https://api.copy4000.com/api/v3/comics?limit=21&offset=0&ordering=-datetime_updated&_update=true');
assert.equal(copyCollectUrl(API, 1), 'https://api.copy4000.com/api/v3/member/collect/comics?limit=21&offset=0&ordering=-datetime_modifier&_update=true');
assert.equal(copyDetailUrl(API, 'abc'), 'https://api.copy4000.com/api/v3/comic2/abc');
assert.equal(copyChapterListUrl(API, 'abc', 'default', 0), 'https://api.copy4000.com/api/v3/comic/abc/group/default/chapters?limit=100&offset=0&_update=true');
assert.equal(copyChapterListUrl(API, 'abc', 'g2', 100), 'https://api.copy4000.com/api/v3/comic/abc/group/g2/chapters?limit=100&offset=100&_update=true');
// content: chapter urls stored as "<path>/chapter/<uuid>" → chapter2, except HotManga
assert.equal(copyContentUrl(API, 'abc/chapter/u1'), 'https://api.copy4000.com/api/v3/comic/abc/chapter2/u1');
assert.equal(copyContentUrl(API, '/comic/abc/chapter/u1'), 'https://api.copy4000.com/api/v3/comic/abc/chapter2/u1');
assert.equal(copyContentUrl('mapi.hotmangasd.com', 'abc/chapter/u1'), 'https://mapi.hotmangasd.com/api/v3/comic/abc/chapter/u1');
// passthrough url with chapter2 already
assert.equal(copyContentUrl(API, 'abc/chapter2/u1'), 'https://api.copy4000.com/api/v3/comic/abc/chapter2/u1');

// --- paths / images ----------------------------------------------------------------------
assert.equal(copyComicPath('/comic/abc'), 'abc');
assert.equal(copyComicPath('/comic/abc/'), 'abc');
assert.equal(copyComicPath('https://www.copy5000.com/comic/abc'), 'abc');
assert.equal(copyComicPath('/comic2/abc?x=1'), 'abc');
// real pattern: digits directly before "x.jpg"
assert.equal(copyImageUrl('https://hi77.test/c/123.jpg/800x.webp', '1500'), 'https://hi77.test/c/123.jpg/1500x.webp');
assert.equal(copyImageUrl('https://hi77.test/c/123.jpg/900x.jpg', '800'), 'https://hi77.test/c/123.jpg/800x.jpg');
assert.equal(copyImageUrl('https://hi77.test/c/nores.jpg', '800'), 'https://hi77.test/c/nores.jpg');
assert.equal(copyResolutionValue('800'), '800');
assert.equal(copyResolutionValue('1200'), '1200');
assert.equal(copyResolutionValue('1500'), '1500');
assert.equal(copyResolutionValue('bogus'), '1500');

// --- listings --------------------------------------------------------------------------
const searchJson = JSON.stringify({
  code: 200,
  message: 'ok',
  results: {
    total: 50,
    limit: 21,
    offset: 0,
    list: [
      { name: '海贼王', path_word: 'haizeiwang', cover: 'https://hi77.test/c/1.jpg/800x.jpg', author: [{ name: '尾田荣一郎', path_word: 'w' }], popular: 100 },
      { name: '作品二', path_word: 'two', cover: 'https://hi77.test/c/2.jpg/800x.jpg', author: [{ name: 'A' }, { name: 'B' }], popular: 5 },
    ],
  },
});
{
  const r = mapCopySearch(searchJson, '1500');
  assert.equal(r.items.length, 2);
  assert.equal(r.hasNext, true);
  assert.equal(r.items[0].sourceId, COPYMANGA_SOURCE_ID);
  assert.equal(r.items[0].url, '/comic/haizeiwang');
  assert.equal(r.items[0].title, '海贼王');
  assert.equal(r.items[0].author, '尾田荣一郎');
  assert.equal(r.items[0].thumbnailUrl, 'https://hi77.test/c/1.jpg/1500x.jpg');
  assert.equal(r.items[0].initialized, false);
  assert.equal(r.items[1].author, 'A、B');
  assert.equal(r.items[1].status, MANGA_STATUS_UNKNOWN);
  // last page: offset 42 + limit 21 = 63 >= 50 → no next
  const last = mapCopySearch(JSON.stringify({ code: 200, message: 'ok', results: { total: 50, limit: 21, offset: 42, list: [{ name: 'x', path_word: 'x', cover: '', author: [] }] } }), '1500');
  assert.equal(last.hasNext, false);
  // exact boundary: offset 29 + limit 21 = 50 == total → search uses "<" → no next
  const exact = mapCopySearch(JSON.stringify({ code: 200, message: 'ok', results: { total: 50, limit: 21, offset: 29, list: [{ name: 'x', path_word: 'x', cover: '', author: [] }] } }), '1500');
  assert.equal(exact.hasNext, false);
  // /comics uses "<=" so the same boundary has a next page
  const exactComics = mapCopyComics(JSON.stringify({ code: 200, message: 'ok', results: { total: 50, limit: 21, offset: 29, list: [{ name: 'x', path_word: 'x', cover: '', author: [] }] } }), '1500');
  assert.equal(exactComics.hasNext, true);
  // empty list never has next
  const empty = mapCopyPopular(JSON.stringify({ code: 200, message: 'ok', results: { total: 100, limit: 21, offset: 0, list: [] } }), '1500');
  assert.equal(empty.hasNext, false);
  // error envelope
  assert.throws(() => mapCopyPopular('{"code":400,"message":"bad","results":null}', '1500'), /拷贝漫画接口错误/);
  assert.throws(() => mapCopyPopular('<html>oops</html>', '1500'), /非 JSON/);
}

// newest: results.list[i] wraps the comic in `.comic`
{
  const newest = JSON.stringify({
    code: 200,
    message: 'ok',
    results: {
      total: 1,
      limit: 21,
      offset: 0,
      list: [{ name: 'x', datetime_created: '2024-01-01', comic: { name: '新作', path_word: 'new1', cover: 'https://hi77.test/c/3.jpg/800x.jpg', author: [{ name: '作者' }], theme: [{ name: '冒险' }], popular: 1, datetime_updated: '2024-01-02', last_chapter_name: '第1话' } }],
    },
  });
  const r = mapCopyNewest(newest, '800');
  assert.equal(r.items.length, 1);
  assert.equal(r.items[0].title, '新作');
  assert.equal(r.items[0].url, '/comic/new1');
  assert.equal(r.items[0].genre, '冒险');
  assert.equal(r.items[0].thumbnailUrl, 'https://hi77.test/c/3.jpg/800x.jpg');
}

// comics (updated): results.list[i] is the comic directly
{
  const body = JSON.stringify({
    code: 200,
    message: 'ok',
    results: {
      total: 100,
      limit: 21,
      offset: 0,
      list: [{ name: '更新作', path_word: 'upd', cover: 'https://hi77.test/c/4.jpg/1200x.jpg', author: [{ name: '作者' }], theme: [{ name: '热血' }], popular: 9 }],
    },
  });
  const r = mapCopyComics(body, '1200');
  assert.equal(r.items[0].title, '更新作');
  assert.equal(r.items[0].genre, '热血');
  assert.equal(r.items[0].url, '/comic/upd');
  assert.equal(r.hasNext, true);
  const pop = mapCopyPopular(body, '1200');
  assert.equal(pop.items[0].url, '/comic/upd');
  const rank = mapCopyRank(body, '1200');
  assert.equal(rank.items.length, 1);
}

// collect: page 1 prepends results.info.comic, list items are wrapped in `.comic`
{
  const body = JSON.stringify({
    code: 200,
    message: 'ok',
    results: {
      total: 3,
      limit: 21,
      offset: 0,
      info: { comic: { name: '我的收藏', path_word: 'mine', cover: 'https://hi77.test/c/5.jpg/800x.jpg', author: [] } },
      list: [{ comic: { name: '收藏二', path_word: 'fav2', cover: 'https://hi77.test/c/6.jpg/800x.jpg', author: [] } }],
    },
  });
  const p1 = mapCopyCollect(body, '800', true);
  assert.equal(p1.items.length, 2);
  assert.equal(p1.items[0].url, '/comic/mine');
  assert.equal(p1.items[1].url, '/comic/fav2');
  const p2 = mapCopyCollect(body, '800', false);
  assert.equal(p2.items.length, 1);
  assert.equal(p2.items[0].url, '/comic/fav2');
  assert.equal(p1.hasNext, false); // 0 + 21 <= 3 is false
}

// --- detail ------------------------------------------------------------------------------
{
  const body = JSON.stringify({
    code: 200,
    message: 'ok',
    results: {
      comic: {
        uuid: 'u', name: '海贼王', path_word: 'haizeiwang', brief: '简介文本', cover: 'https://hi77.test/c/1.jpg/800x.jpg',
        author: [{ name: '尾田荣一郎' }], theme: [{ name: '冒险' }, { name: '热血' }],
        region: { value: 1, display: '日本' }, status: { value: 0, display: '连载中' },
      },
      popular: 1, groups: { default: { path_word: 'default', count: 2, name: '默认' } },
    },
  });
  const m = mapCopyDetail(body, '/comic/haizeiwang', '1500');
  assert.equal(m.title, '海贼王');
  assert.equal(m.author, '尾田荣一郎');
  assert.equal(m.description, '简介文本');
  assert.equal(m.genre, '日本, 冒险、热血');
  assert.equal(m.status, MANGA_STATUS_ONGOING);
  assert.equal(m.thumbnailUrl, 'https://hi77.test/c/1.jpg/1500x.jpg');
  assert.equal(m.url, '/comic/haizeiwang');
  assert.equal(m.initialized, true);
  const done = JSON.parse(body);
  done.results.comic.status.value = 2;
  assert.equal(mapCopyDetail(JSON.stringify(done), '/comic/x', '800').status, MANGA_STATUS_COMPLETED);
  done.results.comic.status.value = 9;
  assert.equal(mapCopyDetail(JSON.stringify(done), '/comic/x', '800').status, MANGA_STATUS_UNKNOWN);
  assert.throws(() => mapCopyDetail('{"code":200,"message":"","results":{}}', '/comic/x', '800'), /详情为空/);
}

// --- chapters ----------------------------------------------------------------------------
{
  const body = JSON.stringify({
    total: 45, limit: 100, offset: 0,
    list: [
      { index: 2, uuid: 'u2', name: '第2话', comic_id: 'c1', comic_path_word: 'haizeiwang', group_path_word: 'default', datetime_created: '2024-05-02' },
      { index: 1, uuid: 'u1', name: '第1话', comic_id: 'c1', comic_path_word: 'haizeiwang', group_path_word: 'default', datetime_created: '2024-05-01' },
    ],
  });
  const list = mapCopyChapters(body, '默认', 0);
  assert.equal(list.length, 2);
  assert.equal(list[0].url, 'haizeiwang/chapter/u2');
  assert.equal(list[0].name, '第2话');
  assert.equal(list[0].chapterNumber, 2);
  assert.equal(list[0].dateUpload, new Date(2024, 4, 2).getTime());
  assert.equal(list[1].chapterNumber, 1);
  // non-default groups are prefixed with the group name
  const groupBody = JSON.stringify({ total: 1, limit: 100, offset: 0, list: [{ index: 1, uuid: 'g', name: '番外', comic_id: 'c1', comic_path_word: 'p', group_path_word: 'official', datetime_created: '' }] });
  const grouped = mapCopyChapters(groupBody, '官方组', 0);
  assert.equal(grouped[0].name, '官方组：番外');
  assert.equal(grouped[0].dateUpload, 0);
  assert.equal(grouped[0].url, 'p/chapter/g');
  assert.equal(copyChapterTotal(body), 45);
  assert.equal(copyChapterTotal('not json'), 0);
}

// --- pages -------------------------------------------------------------------------------
{
  const body = JSON.stringify({
    code: 200,
    message: 'ok',
    results: {
      comic: { name: '海贼王', uuid: 'c1', path_word: 'haizeiwang' },
      chapter: {
        index: 1, uuid: 'u1', count: 3, ordered: 1, size: 3, name: '第1话', comic_id: 'c1', comic_path_word: 'haizeiwang',
        group_path_word: 'default', type: 1, news: '', datetime_created: '', is_long: false,
        contents: [{ url: 'https://hi77.test/c/a/1.jpg/800x.jpg' }, { url: 'https://hi77.test/c/a/2.jpg/800x.jpg' }, { url: 'https://hi77.test/c/a/3.jpg/800x.jpg' }],
      },
    },
  });
  const pages = mapCopyPages(body, '1500');
  assert.equal(pages.length, 3);
  assert.equal(pages[0].index, 0);
  assert.equal(pages[0].imageUrl, 'https://hi77.test/c/a/1.jpg/1500x.jpg');
  assert.equal(pages[2].imageUrl, 'https://hi77.test/c/a/3.jpg/1500x.jpg');
  assert.equal(pages[0].headers['Referer'], 'https://www.copy5000.com/');
  // words reorder pages: contents[i] belongs to position words[i]
  const scrambled = JSON.parse(body);
  scrambled.results.chapter.contents = [{ url: 'https://hi77.test/a.jpg/800x.jpg' }, { url: 'https://hi77.test/b.jpg/800x.jpg' }, { url: 'https://hi77.test/c.jpg/800x.jpg' }];
  scrambled.results.chapter.words = [3, 1, 2];
  const reordered = mapCopyPages(JSON.stringify(scrambled), '800');
  assert.deepEqual(reordered.map((p) => p.imageUrl), ['https://hi77.test/b.jpg/800x.jpg', 'https://hi77.test/c.jpg/800x.jpg', 'https://hi77.test/a.jpg/800x.jpg']);
  assert.deepEqual(reordered.map((p) => p.index), [0, 1, 2]);
  // empty contents → the "hidden/deleted" message from the extension
  assert.throws(() => mapCopyPages('{"code":200,"message":"","results":{"chapter":{"contents":[]}}}', '800'), /章节内容获取失败/);
  assert.throws(() => mapCopyPages('{"code":200,"message":"","results":{"chapter":{"contents":[{"url":""}]}}}', '800'), /缺少图片网址/);
}

// --- filters -----------------------------------------------------------------------------
{
  const filters = copyFilters(['冒险', '恋爱'], ['key-a', 'key-b']);
  assert.equal(filters.length, 7);
  assert.equal(filters[0].name, '搜尋類型');
  assert.deepEqual(filters[0].keys, ['', 'name', 'author', 'local']);
  assert.equal(filters[0].selected, 0);
  const sort = filters.find((f) => f.name === '排序方式')!;
  assert.equal(sort.type, 'sort');
  assert.deepEqual(sort.keys, ['popular', 'datetime_updated']);
  assert.equal(sort.selected, 1);
  assert.equal(sort.ascending, false);
  const theme = filters.find((f) => f.name === '題材')!;
  assert.deepEqual(theme.keys, ['key-a', 'key-b']);
  assert.deepEqual(theme.values, ['冒险', '恋爱']);
  assert.equal(copyFilters([], []).length, 6);

  // defaults: query "foo" → type "" → search url; ordering "-datetime_updated"
  const p = copySearchParams('foo', filters);
  assert.equal(p.type, '');
  assert.equal(p.ordering, '-datetime_updated');
  assert.equal(p.rank, '');
  assert.equal(p.audience, 'male');
  assert.equal(p.region, '');
  assert.equal(p.freeType, '');
  assert.equal(p.theme, 'key-a');

  // select rank → rank url branch; region/theme/free + sort asc
  const f2 = copyFilters(['冒险'], ['key-a']);
  f2.find((f) => f.name === '排行榜')!.selected = 2; // week
  f2.find((f) => f.name === '受众类型 (仅限拷贝)')!.selected = 2; // female
  f2.find((f) => f.name === '地區/狀態 (仅限拷贝)')!.selected = 1; // japan
  f2.find((f) => f.name === '免费类型')!.selected = 1; // 1
  const s2 = f2.find((f) => f.name === '排序方式')!;
  s2.selected = 0;
  s2.ascending = true;
  const p2 = copySearchParams('', f2);
  assert.equal(p2.rank, 'week');
  assert.equal(p2.audience, 'female');
  assert.equal(p2.region, 'japan');
  assert.equal(p2.freeType, '1');
  assert.equal(p2.ordering, 'popular'); // ascending popular
  assert.ok(mapCopyComics(JSON.stringify({ code: 200, message: '', results: { total: 1, limit: 21, offset: 0, list: [{ name: 'x', path_word: 'x', cover: '', author: [] }] } }), '800').items.length === 1);
}

console.log('copymanga.test: ok');
