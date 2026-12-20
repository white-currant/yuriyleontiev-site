import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { runInNewContext } from 'node:vm';
import { createPilot } from './pilot.mjs';

const home = 'https://yuriyleontiev.music/';
const chatgpt = 'Mozilla/5.0 AppleWebKit/537.36 (KHTML, like Gecko); compatible; ChatGPT-User/1.0; +https://openai.com/bot';
const searchbot = 'Mozilla/5.0; compatible; OAI-SearchBot/1.4; +https://openai.com/searchbot';
const perplexity = 'Mozilla/5.0 (compatible; PerplexityBot/1.0; +https://perplexity.ai/perplexitybot)';
const portfolio = readFileSync(new URL('../../index.html', import.meta.url), 'utf8');

function request(agent, ip = '192.0.2.4', {
  url = home, method = 'GET', edge = true, headers = {},
} = {}) {
  const req = new Request(url, {
    method,
    headers: { 'User-Agent': agent, 'CF-Connecting-IP': ip, ...headers },
  });
  if (edge) Object.defineProperty(req, 'cf', { value: {} });
  return req;
}

function setup(origin = portfolio) {
  const feeds = new Map([
    ['https://openai.com/searchbot.json', { prefixes: [{ ipv4Prefix: '203.0.113.96/28' }] }],
    ['https://openai.com/chatgpt-user.json', {
      prefixes: [{ ipv4Prefix: '192.0.2.32/28' }, { ipv6Prefix: '2001:db8::/48' }],
    }],
    ['https://www.perplexity.ai/perplexitybot.json', {
      prefixes: [{ ipv4Prefix: '198.51.100.4/32' }],
    }],
  ]);
  const calls = [];
  let time = 0;
  const serve = createPilot(portfolio, async (target, options) => {
    calls.push([target, options]);
    if (typeof target === 'string') {
      return feeds.has(target) ? Response.json(feeds.get(target)) : new Response(null, { status: 503 });
    }
    if (origin instanceof Error) throw origin;
    return new Response(target.method === 'HEAD' ? null : origin, {
      headers: { 'Content-Type': 'text/html', 'Cache-Control': 'public, max-age=600' },
    });
  }, () => time);
  return { serve, feeds, calls, advance: (ms) => { time += ms; } };
}

function assertUncacheable(response) {
  assert.match(response.headers.get('Cache-Control'), /no-store/);
  assert.equal(response.headers.get('CDN-Cache-Control'), 'no-store');
  assert.equal(response.headers.get('Cloudflare-CDN-Cache-Control'), 'no-store');
  assert.equal(response.headers.get('Vary'), '*');
}

test('ordinary visitors and other bots get the original HTML regardless of Accept', async () => {
  const { serve, calls } = setup();
  for (const agent of ['Mozilla/5.0', 'Googlebot/2.1', 'bingbot/2.0', 'GPTBot/1.4', 'Perplexity-User/1.0']) {
    const response = await serve(request(agent, '192.0.2.40', { headers: { Accept: 'text/markdown' } }));
    assert.equal(await response.text(), portfolio);
    assertUncacheable(response);
  }
  assert.equal(calls.length, 5);
  assert.ok(calls.every(([target, options]) => target instanceof Request && options.cache === 'no-store'));
});

test('only matching bot ranges get lightweight HTML with the same homepage text, links and structured data', async () => {
  const { serve } = setup();
  for (const [agent, ip] of [[chatgpt, '192.0.2.40'], [chatgpt, '2001:db8::1'], [perplexity, '198.51.100.4'], [searchbot, '203.0.113.100']]) {
    const response = await serve(request(agent, ip));
    assert.equal(response.headers.get('X-Portfolio-Variant'), 'portfolio');
    assert.match(response.headers.get('Content-Type'), /^text\/html/);
    assertUncacheable(response);
    const html = await response.text();
    const body = source => source.split('<body>')[1].replace(/<script\b[^>]*>[\s\S]*?<\/script>/gi, '');
    assert.equal(body(html), body(portfolio));
    const graph = source => JSON.parse(source.match(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/)[1]);
    assert.deepEqual(graph(html), graph(portfolio));
    assert.equal(graph(html)['@graph'][1]['@id'], home + '#person');
    assert.doesNotMatch(html, /<style\b|<script\b(?! type="application\/ld\+json")|rel="stylesheet"/i);
    assert.match(html, /rel="canonical" href="https:\/\/yuriyleontiev\.music\/"/);
  }
  const head = await serve(request(chatgpt, '192.0.2.40', { method: 'HEAD' }));
  assert.equal(head.headers.get('X-Portfolio-Variant'), 'portfolio');
  assert.equal(await head.text(), '');
});

test('spoofed agents and IP headers are rejected, including after a verified request', async () => {
  const { serve } = setup();
  assert.equal((await serve(request(chatgpt, '192.0.2.40'))).headers.get('X-Portfolio-Variant'), 'portfolio');
  for (const req of [
    request(chatgpt, '192.0.2.4', { headers: { 'X-Forwarded-For': '192.0.2.40', 'X-Real-IP': '192.0.2.40' } }),
    request(chatgpt, '198.51.100.4'),
    request(searchbot, '192.0.2.40'),
    request(chatgpt, '203.0.113.100'),
    request(searchbot, '203.0.113.112', { headers: { 'X-Forwarded-For': '203.0.113.100' } }),
    request('GPTBot/1.4', '203.0.113.100'),
    request(perplexity, '192.0.2.40'),
    request(chatgpt, '', { headers: { 'X-Forwarded-For': '192.0.2.40' } }),
    request(chatgpt, '192.0.2.40', { edge: false }),
    request(chatgpt, '192.0.2.40', { headers: { 'CF-Worker': 'yuriyleontiev.music' } }),
  ]) {
    const response = await serve(req);
    assert.equal(response.headers.get('X-Portfolio-Variant'), null);
    assert.equal(await response.text(), portfolio);
    assertUncacheable(response);
  }
});

test('other paths and the query-string homepage pass through untouched', async () => {
  const { serve, calls } = setup();
  for (const path of ['commission/', 'fonts.css', 'robots.txt', '?lang=en']) {
    const response = await serve(request(searchbot, '203.0.113.100', { url: home + path }));
    assert.equal(await response.text(), portfolio);
    assert.equal(response.headers.get('Cache-Control'), 'public, max-age=600');
  }
  assert.equal(calls.length, 4);
  assert.ok(calls.every(([target]) => target instanceof Request));
});

test('failed refresh or invalid ranges give a normal page, including after an earlier match', async () => {
  const { serve, feeds, advance, calls } = setup();
  const source = 'https://openai.com/chatgpt-user.json';
  const handle = () => serve(request(chatgpt, '192.0.2.40'));
  assert.equal((await handle()).headers.get('X-Portfolio-Variant'), 'portfolio');
  feeds.delete(source);
  advance(3600_001);
  assert.equal(await (await handle()).text(), portfolio);
  assert.equal(await (await handle()).text(), portfolio);
  assert.equal(calls.filter(([target]) => target === source).length, 2);
  advance(30_001);
  feeds.set(source, { prefixes: [{ ipv4Prefix: '0.0.0.0/0' }] });
  assert.equal(await (await handle()).text(), portfolio);
});

test('static pages agree on the composer, work links and canonical URLs', () => {
  const order = readFileSync(new URL('../../commission/index.html', import.meta.url), 'utf8');
  const graph = html => JSON.parse(html.match(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/)[1])['@graph'];
  const person = graph(portfolio).find(node => node['@type'] === 'Person');
  assert.deepEqual(person, graph(order).find(node => node['@type'] === 'Person'));
  assert.equal(graph(order).find(node => node['@type'] === 'Service').provider['@id'], person['@id']);
  for (const [html, url] of [[portfolio, home], [order, home + 'commission/']]) {
    assert.equal(html.match(/rel="canonical"/g).length, 1);
    assert.ok(html.includes('rel="canonical" href="' + url + '"'));
    const body = html.split('<body>')[1].split('<script')[0];
    assert.ok(body.includes('mailto:' + person.email.replace(/^mailto:/, '')));
    for (const { item } of graph(order).find(node => node['@type'] === 'ItemList').itemListElement) {
      assert.ok(body.includes('href="' + item.url + '"'), item.name);
    }
  }
});


test('the verified agent gets all films and releases as visible static cards and links', async () => {
  const { serve } = setup();
  const html = await (await serve(request(chatgpt, '192.0.2.40'))).text();
  const window = {};
  for (const file of ['films.js', 'releases.js']) {
    runInNewContext(readFileSync(new URL('../../' + file, import.meta.url), 'utf8'), { window });
  }
  const body = id => {
    assert.ok(html.includes(`<section class="reel" id="${id}">`), id);
    return html.split(`<!-- catalog:${id} -->`)[1].split(`<!-- /catalog:${id} -->`)[0];
  };
  assert.equal((body('films').match(/<article/g) || []).length, window.FILMS.length);
  for (const f of window.FILMS) {
    assert.ok(body('films').includes(f.title.replace(/\s+/g, ' ')), f.title);
    assert.ok(body('films').includes(encodeURI(f.url)) || body('films').includes(f.url), f.url);
  }
  const esc = s => s.replace(/[&<>"']/g, c => ({
    '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;',
  })[c]);
  const scores = body('scores'), releases = body('releases');
  assert.equal(((scores + releases).match(/<article/g) || []).length, window.RELEASES.length);
  for (const r of window.RELEASES) {
    const section = r.kind === 'score' ? scores : releases;
    assert.ok(section.includes(esc(r.title)), r.title);
    for (const l of r.links) assert.ok(section.includes(`href="${esc(l.url)}"`), l.url);
  }
  assert.ok(scores.includes('youtube.com/watch?v=zf96bI-HJZg'), 'featured extras remain available');
});

test('uses the current published catalog and falls back to the bundled one if needed', async () => {
  const req = () => request(chatgpt, '192.0.2.40');
  const current = portfolio.replaceAll('Workshop 47, Vol. 3', 'Updated Catalog Title');
  const response = await setup(current).serve(req());
  assert.match(await response.text(), /Updated Catalog Title/);
  for (const missing of [new Error('origin unavailable'), '<html>old origin without catalog</html>']) {
    const fallback = await setup(missing).serve(req());
    assert.match(await fallback.text(), /Workshop 47, Vol\. 3/);
  }
});
