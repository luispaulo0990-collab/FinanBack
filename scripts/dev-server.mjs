// Servidor local que imita a Vercel: serve dist/ (com URLs limpas e 404.html)
// e executa as funções de api/. Reconstrói o site quando algo em site/ muda.
// Sem DATABASE_URL, usa um Postgres embutido (PGlite) salvo em .data/.
import http from 'node:http';
import { readFile, stat } from 'node:fs/promises';
import { existsSync, readFileSync, watch } from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { build } from './build.mjs';

const raiz = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const porta = Number(process.env.PORT) || 3000;
const DIST = path.join(raiz, 'dist');

for (const f of ['.env.local', '.env']) {
  const p = path.join(raiz, f);
  if (!existsSync(p)) continue;
  for (const linha of readFileSync(p, 'utf8').split(/\r?\n/)) {
    const m = linha.match(/^\s*([A-Z0-9_]+)\s*=\s*(.*)\s*$/);
    if (m && !(m[1] in process.env)) process.env[m[1]] = m[2].replace(/^"(.*)"$/, '$1');
  }
}

if (!process.env.DATABASE_URL && !process.env.POSTGRES_URL) {
  const { PGlite } = await import('@electric-sql/pglite');
  const dir = process.env.PGLITE_DIR === 'memory' ? undefined : path.join(raiz, '.data', 'pglite');
  if (dir) (await import('node:fs')).mkdirSync(dir, { recursive: true });
  const db = new PGlite(dir);
  globalThis.__devDb = {
    query: async (t, p = []) => (await db.query(t, p)).rows,
    transaction: fn => db.transaction(tx => fn({ query: async (t, p = []) => (await tx.query(t, p)).rows })),
  };
  console.log(`Banco local: ${dir || 'em memória'} (defina DATABASE_URL para usar a Neon)`);
} else console.log('Banco: Neon (DATABASE_URL)');

await build();
let timer = null;
watch(path.join(raiz, 'site'), { recursive: true }, () => { clearTimeout(timer); timer = setTimeout(() => build().catch(e => console.error(e.message)), 150); });

const tipos = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.svg': 'image/svg+xml', '.json': 'application/json', '.webmanifest': 'application/manifest+json', '.ico': 'image/x-icon', '.png': 'image/png', '.xml': 'application/xml', '.txt': 'text/plain; charset=utf-8' };

function adaptar(res) {
  res.status = c => { res.statusCode = c; return res; };
  res.json = o => { if (!res.getHeader('Content-Type')) res.setHeader('Content-Type', 'application/json; charset=utf-8'); res.end(JSON.stringify(o)); return res; };
  return res;
}

http.createServer(async (req, res) => {
  const url = new URL(req.url, 'http://localhost');
  try {
    // Só local: salva imagens geradas por scripts/gerar-imagens.html em site/.
    if (url.pathname === '/__salvar-imagem' && req.method === 'POST') {
      const nome = url.searchParams.get('arquivo') || '';
      if (!/^(img\/)?[a-z0-9-]+\.png$/.test(nome)) { res.statusCode = 400; return res.end(); }
      let raw = ''; for await (const ch of req) raw += ch;
      const { writeFile } = await import('node:fs/promises');
      await writeFile(path.join(raiz, 'site', nome), Buffer.from(raw.replace(/^data:image\/png;base64,/, ''), 'base64'));
      res.statusCode = 204; return res.end();
    }
    if (url.pathname.startsWith('/api/')) {
      const nome = url.pathname.slice(5).replace(/[^a-z0-9_-]/gi, '');
      const arq = path.join(raiz, 'api', nome + '.js');
      if (!existsSync(arq)) { res.statusCode = 404; return res.end('{}'); }
      let raw = '';
      for await (const ch of req) raw += ch;
      req.body = raw ? (() => { try { return JSON.parse(raw); } catch { return raw; } })() : {};
      req.query = Object.fromEntries(url.searchParams);
      const mod = await import(pathToFileURL(arq).href);
      return await mod.default(req, adaptar(res));
    }
    const pedido = decodeURIComponent(url.pathname);
    if (pedido.endsWith('.html')) { res.statusCode = 308; res.setHeader('Location', pedido.replace(/(index)?\.html$/, '')); return res.end(); }
    const candidatos = pedido === '/' ? ['index.html'] : [pedido, pedido + '.html'];
    for (const c of candidatos) {
      const p = path.join(DIST, c);
      if (!p.startsWith(DIST) || !existsSync(p) || (await stat(p)).isDirectory()) continue;
      res.setHeader('Content-Type', tipos[path.extname(p)] || 'application/octet-stream');
      return res.end(await readFile(p));
    }
    res.statusCode = 404; res.setHeader('Content-Type', tipos['.html']);
    res.end(await readFile(path.join(DIST, '404.html')).catch(() => 'Não encontrado'));
  } catch (e) {
    console.error(e);
    res.statusCode = 500; res.end(String(e));
  }
}).listen(porta, () => console.log(`Controle Pessoal em http://localhost:${porta}`));
