// Gera dist/ a partir de site/:
//  - inclui trechos de site/partials (<!-- @include nome.html -->)
//  - versiona CSS/JS por hash (cache de 1 ano no CDN, sem risco de versão velha)
//  - troca {{SITE_URL}} e {{ANO}} e gera sitemap.xml e robots.txt
import { readFile, writeFile, mkdir, rm, readdir, copyFile, stat } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const raiz = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const SRC = path.join(raiz, 'site'), OUT = path.join(raiz, 'dist');
const SITE_URL = (process.env.SITE_URL
  || (process.env.VERCEL_PROJECT_PRODUCTION_URL && 'https://' + process.env.VERCEL_PROJECT_PRODUCTION_URL)
  || (process.env.VERCEL_URL && 'https://' + process.env.VERCEL_URL)
  || 'http://localhost:3000').replace(/\/$/, '');

// Páginas públicas que entram no sitemap (as demais ficam fora e com noindex).
const SITEMAP = [
  ['/', '1.0', 'weekly'], ['/criar-conta', '0.8', 'monthly'], ['/entrar', '0.5', 'monthly'],
  ['/privacidade', '0.3', 'yearly'], ['/termos', '0.3', 'yearly'],
];

export async function build() {
  const t0 = Date.now();
  await rm(OUT, { recursive: true, force: true });
  await mkdir(path.join(OUT, 'assets'), { recursive: true });

  // 1) CSS e JS com hash no nome
  const mapa = {};
  for (const f of await readdir(SRC)) {
    if (!/\.(css|js)$/.test(f)) continue;
    const buf = await readFile(path.join(SRC, f));
    const h = createHash('sha256').update(buf).digest('hex').slice(0, 10);
    const nome = f.replace(/\.(css|js)$/, `.${h}.$1`);
    await writeFile(path.join(OUT, 'assets', nome), buf);
    mapa['/' + f] = '/assets/' + nome;
  }

  // 2) Arquivos estáticos (imagens, ícones, manifest) sem alteração
  async function copiar(dir, destino) {
    for (const f of await readdir(dir)) {
      const o = path.join(dir, f), d = path.join(destino, f);
      if ((await stat(o)).isDirectory()) { if (f === 'partials') continue; await mkdir(d, { recursive: true }); await copiar(o, d); }
      else if (!/\.(html|css|js)$/.test(f) || dir !== SRC) await copyFile(o, d);
    }
  }
  await copiar(SRC, OUT);

  // 3) Páginas HTML
  const partial = async (nome, pilha = []) => {
    if (pilha.includes(nome)) throw new Error('include circular: ' + nome);
    return incluir(await readFile(path.join(SRC, 'partials', nome), 'utf8'), [...pilha, nome]);
  };
  async function incluir(html, pilha = []) {
    const partes = html.split(/<!--\s*@include\s+([\w.-]+)\s*-->/);
    let out = '';
    for (let i = 0; i < partes.length; i++) out += i % 2 ? await partial(partes[i], pilha) : partes[i];
    return out;
  }
  const paginas = [];
  for (const f of await readdir(SRC)) {
    if (!f.endsWith('.html')) continue;
    let html = await incluir(await readFile(path.join(SRC, f), 'utf8'));
    const rota = f === 'index.html' ? '/' : '/' + f.replace(/\.html$/, '');
    html = html.replaceAll('{{SITE_URL}}', SITE_URL).replaceAll('{{ANO}}', String(new Date().getFullYear())).replaceAll('{{ROTA}}', rota === '/' ? '' : rota);
    for (const [de, para] of Object.entries(mapa)) html = html.replaceAll(`"${de}"`, `"${para}"`);
    await writeFile(path.join(OUT, f), html);
    paginas.push(f);
  }

  // 4) SEO
  const hoje = new Date().toISOString().slice(0, 10);
  await writeFile(path.join(OUT, 'sitemap.xml'), `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
${SITEMAP.map(([u, p, f]) => `  <url><loc>${SITE_URL}${u === '/' ? '/' : u}</loc><lastmod>${hoje}</lastmod><changefreq>${f}</changefreq><priority>${p}</priority></url>`).join('\n')}
</urlset>
`);
  await writeFile(path.join(OUT, 'robots.txt'), `User-agent: *
Allow: /
Disallow: /app
Disallow: /api/
Disallow: /obrigado

Sitemap: ${SITE_URL}/sitemap.xml
`);
  console.log(`build ok: ${paginas.length} páginas, ${Object.keys(mapa).length} assets → dist/ (${SITE_URL}) em ${Date.now() - t0}ms`);
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  build().catch(e => { console.error(e); process.exit(1); });
}
