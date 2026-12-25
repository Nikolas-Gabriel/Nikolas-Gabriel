import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('../', import.meta.url));
const config = JSON.parse(await readFile(resolve(root, 'profile/config.json'), 'utf8'));
const escape = value => String(value).replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;').replaceAll('"', '&quot;');
const card = (name, title, width, url) => ({ name, title, width, url });
function panel(mode) {
  function image({ name, title, width, url }) {
    const img = `<img src="/profile/cards/${name}-${mode}.svg" alt="${escape(title)}" style="width:${width}%">`;
    return url ? `<a href="${escape(url)}">${img}</a>` : img;
  }
  const rows = [
    [card('header', config.name, 100)], [card('about', 'About', 100)], [card('stack', 'Stack', 100)],
    [card('stats', 'Stats', 49), card('languages', 'Languages', 49)], [card('streak', 'Streak', 100)],
    [card('projects', 'Projects', 100)]
  ];
  for (let index = 0; index < config.projects.length; index += 2) {
    rows.push(config.projects.slice(index, index + 2).map((project, offset) =>
      card(`project-${index + offset + 1}`, project.name, 49, project.url)));
  }
  rows.push(config.links.map((link, index) => card(`link-${index + 1}`, link.name, 23, link.url)));
  rows.push([card('footer', 'Footer', 100)]);
  return `<section class="${mode}"><h2>${mode === 'dark' ? 'Dark' : 'Light'}</h2><article>${rows.map(row =>
    `<div class="row">${row.map(image).join('')}</div>`).join('')}</article></section>`;
}
const html = `<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>Profile cards preview</title><style>
*{box-sizing:border-box}body{margin:0;background:#777;font:16px system-ui,sans-serif}
section{padding:24px 16px 40px}.light{background:#fff;color:#1f2328}.dark{background:#0d1117;color:#e6edf3}
h2,article{max-width:896px;margin:0 auto}h2{font-size:20px;margin-bottom:16px}
.row{display:flex;gap:2%;align-items:start;margin-bottom:12px}.row img{display:block;height:auto}
.row a{display:contents}.row a img{cursor:pointer}
</style><body>${panel('light')}${panel('dark')}</body></html>`;
const server = createServer(async (request, response) => {
  try {
    const path = new URL(request.url, 'http://localhost').pathname;
    if (path === '/') {
      response.writeHead(200, { 'content-type': 'text/html; charset=utf-8' });
      response.end(html);
      return;
    }
    const match = path.match(/^\/profile\/cards\/([a-z0-9-]+\.svg)$/);
    if (!match) throw new Error('Not found');
    const svg = await readFile(resolve(root, 'profile/cards', match[1]));
    response.writeHead(200, { 'content-type': 'image/svg+xml; charset=utf-8' });
    response.end(svg);
  } catch {
    response.writeHead(404);
    response.end('Not found');
  }
});
server.listen(Number(process.env.PORT ?? 4173), '127.0.0.1', () => {
  console.log(`Preview running at http://127.0.0.1:${server.address().port}/`);
});
