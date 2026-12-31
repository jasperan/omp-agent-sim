// Builds the public site into _site/: npm run site. The front page comes from this folder,
// its pictures from assets/ and the demo in demo/ is the office itself, without a watcher.
import { cpSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';

const root = new URL('../', import.meta.url), out = new URL('_site/', root);
export const home = 'https://jasperan.github.io/omp-agent-sim/';
const swap = (text, from, to) => {
  if (!text.includes(from)) throw new Error(`The page no longer contains ${from}`);
  return text.replace(from, to);
};

rmSync(out, { recursive: true, force: true });
mkdirSync(new URL('assets/', out), { recursive: true });
for (const name of ['index.html', 'site.css', 'site.js']) cpSync(new URL(name, import.meta.url), new URL(name, out));
for (const name of ['hero.png', 'needs-you.png', 'shift.png', 'team.png', 'museum.png', 'social-preview.png'])
  cpSync(new URL(`assets/${name}`, root), new URL(`assets/${name}`, out));
cpSync(new URL('web/favicon.svg', root), new URL('favicon.svg', out));
cpSync(new URL('web/', root), new URL('demo/', out), { recursive: true });

const page = new URL('demo/index.html', out);
let html = readFileSync(page, 'utf8');
html = swap(html, '<html lang="en">', '<html lang="en" data-hosted>');
html = swap(html, '<title>After Hours · OMP</title>', `<title>Live demo · After Hours, a pixel-art office for coding agents</title>
  <meta name="description" content="A scripted evening in After Hours: AI coding agents at work in a pixel-art office. Runs in your browser, with no install and no real sessions." />
  <link rel="canonical" href="${home}demo/" />
  <meta property="og:type" content="website" />
  <meta property="og:title" content="After Hours live demo" />
  <meta property="og:description" content="Watch a scripted crew of coding agents work a night shift." />
  <meta property="og:url" content="${home}demo/" />
  <meta property="og:image" content="${home}assets/social-preview.png" />
  <meta name="twitter:card" content="summary_large_image" />`);
// The way back to the front page takes the place of the totals on a phone.
html = swap(html, '<span id="stats"></span>', '<span id="stats"></span>\n      <a id="get" href="../" target="_top">Get After Hours</a>');
html = swap(html, '<main id="office">', `<style>
    #get { flex: none; display: flex; align-items: center; min-height: 28px; margin-left: 12px; padding: 4px 12px; background: var(--gold); color: var(--ink); text-decoration: none; }
    #get:hover { background: var(--cream); }
    @media (max-width: 860px) {
      #office > footer #stats { display: none; }
      #get { grid-area: 2 / 1 / auto / 3; justify-self: start; margin: 0; }
    }
  </style>
  <main id="office">`);
writeFileSync(page, html);

writeFileSync(new URL('robots.txt', out), `User-agent: *\nAllow: /\nSitemap: ${home}sitemap.xml\n`);
writeFileSync(new URL('sitemap.xml', out), `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
  <url><loc>${home}</loc></url>
  <url><loc>${home}demo/</loc></url>
</urlset>
`);
// Files whose names start with an underscore are left alone.
writeFileSync(new URL('.nojekyll', out), '');
console.log('Built _site/');
