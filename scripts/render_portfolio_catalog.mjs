import { readFileSync, writeFileSync } from 'node:fs';
import { runInNewContext } from 'node:vm';

const root = new URL('../', import.meta.url);
const read = name => readFileSync(new URL(name, root), 'utf8');
const { window } = { window: {} };
for (const name of ['films.js', 'releases.js', 'featured.js']) {
  runInNewContext(read(name), { window }, { filename: name, timeout: 500 });
}

const escape = value => String(value ?? '').replace(/[&<>"']/g, c => ({
  '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;',
})[c]);
const label = (en, ru) => !ru || ru === en ? escape(en)
  : `<span data-l="en" lang="en">${escape(en)}</span><span data-l="ru" lang="ru">${escape(ru)}</span>`;
const oneLine = value => value?.replace(/\s+/g, ' ').trim();
const link = (url, body) => /^https:\/\//i.test(url) ? `<a href="${escape(url)}">${body}</a>` : body;
const cover = (src, width, height) => /^(covers|posters)\/[\w.-]+$/i.test(src)
  ? `<img src="${escape(src)}" alt="" width="${width}" height="${height}" loading="lazy">` : '';
const year = r => r.year ? ` <span class="y">${escape(r.year)}</span>` : '';
const key = title => title.toLowerCase().replace(/[^a-z0-9а-яё]+/g, '');
const releases = [...window.RELEASES];
const featured = window.FEATURED;
if (featured) {
  const index = releases.findIndex(r => key(r.title) === key(featured.title));
  if (index !== -1) {
    const release = releases[index];
    releases[index] = {
      ...release, cover: featured.cover || release.cover,
      links: release.links.concat((featured.links || []).filter(l => !release.links.some(r => r.name === l.name))),
    };
  } else {
    releases.unshift({ kind: 'release', ...featured });
  }
}

const film = f => `<article class="poster${f.wide ? ' wide' : ''}">
        <span class="img${f.fit === 'contain' ? ' contain' : ''}${f.wide ? ' land' : ''}">${cover(f.poster, 400, 600)}</span>
        <h3 class="t">${link(f.url, label(oneLine(f.title), oneLine(f.titleRu)))}</h3>
        ${f.role ? `<p class="s">${label(f.role, f.roleRu)}</p>` : ''}${year(f)}
      </article>`;
const release = r => `<article class="cover">
        <span class="img">${cover(r.cover, 640, 640)}</span>
        <h3 class="t">${label(r.title, r.titleRu)}</h3>
        ${r.sub ? `<p class="s">${label(r.sub, r.subRu)}</p>` : ''}${year(r)}
        ${(r.links || []).filter(l => /^https:\/\//i.test(l.url)).map(l => link(l.url, escape(l.name))).join(' · ')}
      </article>`;

const input = read('index.html');
let output = input;
for (const [id, cards] of [
  ['films', window.FILMS.map(film)],
  ['scores', releases.filter(r => r.kind === 'score').map(release)],
  ['releases', releases.filter(r => r.kind !== 'score').map(release)],
]) {
  const contents = id === 'scores' && cards.length ? `<div class="row-scroll">${cards.join('\n      ')}</div>` : cards.join('\n      ');
  const tag = new RegExp(`(<section class="reel" id="${id}")(?: hidden)?(>)`);
  const block = new RegExp(`(<!-- catalog:${id} -->)[\\s\\S]*?(<!-- /catalog:${id} -->)`);
  if (!tag.test(output) || !block.test(output)) throw new Error(`Missing catalog section: ${id}`);
  output = output.replace(tag, (_, start, end) => start + (cards.length ? '' : ' hidden') + end)
    .replace(block, (_, start, end) => `${start}\n      ${contents}\n      ${end}`);
}

if (process.argv.includes('--check')) {
  if (output !== input) throw new Error('Run node scripts/render_portfolio_catalog.mjs to refresh index.html');
} else if (output !== input) {
  writeFileSync(new URL('index.html', root), output);
}
