#!/usr/bin/env node
/**
 * Extrator GTA 6 — MetaForge (uso pessoal)
 *
 * Usa o endpoint interno do SvelteKit (`<página>/__data.json`), decodifica o
 * formato "devalue" e salva tudo em JSON local.
 *
 * Uso:
 *   npm install
 *   node extract.mjs                 # só as listas (rápido, ~20 requisições)
 *   node extract.mjs --details       # + página de detalhe de cada item (centenas)
 *   node extract.mjs --images        # + baixa os ícones (.webp)
 *   node extract.mjs --details --images --force   # refaz tudo, ignorando cache
 *
 * Saída em ./data:
 *   data/lists/<nome>.json             dados decodificados de cada página
 *   data/details/<categoria>/<slug>.json
 *   data/images/<caminho do ícone>
 *   data/index.json                    resumo (contagens, data da extração)
 */

import { unflatten } from 'devalue';
import { mkdir, writeFile, access } from 'node:fs/promises';
import { dirname, join } from 'node:path';

// ---------------------------------------------------------------- config
const BASE = 'https://metaforge.app';
const STATIC = 'https://static.metaforge.app';
const OUT = './data';
const CONCURRENCY = 3;     // requisições simultâneas
const DELAY_MS = 350;      // pausa entre requisições de cada worker
const RETRIES = 3;

// Páginas de lista. `name` vira o nome do arquivo.
const LIST_PAGES = [
  { name: 'weapons-legendary', path: '/gta-6/checklist/weapons' },
  { name: 'vehicles-checklist', path: '/gta-6/checklist/vehicles' },
  { name: 'missions', path: '/gta-6/checklist/missions' },
  { name: 'collections', path: '/gta-6/checklist/collections' },
  { name: 'compare', path: '/gta-6/compare' },          // 560 veículos + 203 armas com stats
  { name: 'safe-codes', path: '/gta-6/safe-codes' },
  { name: 'cheats', path: '/gta-6/cheats' },
  { name: 'achievements', path: '/gta-6/database/achievements' },
  { name: 'editions', path: '/gta-6/editions' },
  { name: 'news', path: '/gta-6/news' },
  { name: 'patch-notes', path: '/gta-6/patch-notes' },
  { name: 'database', path: '/gta-6/database' },
];

// Categorias do database (descobertas em /gta-6/database). Cada uma é
// tentada em /gta-6/database/<cat>; as que não existirem são ignoradas.
const DB_CATEGORIES = [
  'radio', 'vehicles', 'weapons', 'weapon-modifications', 'ammo', 'equipment',
  'robberies', 'gangs', 'contacts', 'strangers', 'activities', 'challenges',
  'missions', 'cheats', 'collections', 'stores', 'wildlife', 'characters',
  'gameplay', 'regions', 'places', 'brands',
];

// ---------------------------------------------------------------- args
const args = new Set(process.argv.slice(2));
const WANT_DETAILS = args.has('--details');
const WANT_IMAGES = args.has('--images');
const FORCE = args.has('--force');
// --tiles ou --tiles=6  → baixa tiles do mapa até esse zoom (padrão 5, máx 8)
const tilesArg = process.argv.find((a) => a.startsWith('--tiles'));
const TILES_MAX_ZOOM = tilesArg ? Math.min(8, Number(tilesArg.split('=')[1] ?? 5)) : -1;

// ---------------------------------------------------------------- mapa
const MAP_ID = 'leonida';
const MAP_API = `${BASE}/api/game-map-data?tableID=gta6_map_data&mapID=${MAP_ID}`;
const MAP_ZONES = `${BASE}/gta-6/map/zones.json`;
const TILES_VERSION = '20261119';              // muda quando o site atualiza o mapa
const TILE_VARIANTS = ['leonida-day', 'leonida-night'];
const tileUrl = (variant, z, x, y) =>
  `${STATIC}/gta-6/map/tiles/${TILES_VERSION}/${variant}/${z}/${x}_${y}.webp`;

// ---------------------------------------------------------------- utils
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const exists = (p) => access(p).then(() => true, () => false);

async function save(path, data) {
  await mkdir(dirname(path), { recursive: true });
  await writeFile(path, typeof data === 'string' || data instanceof Uint8Array
    ? data
    : JSON.stringify(data, null, 2));
}

async function fetchRetry(url, asBuffer = false) {
  for (let i = 1; i <= RETRIES; i++) {
    try {
      const res = await fetch(url, {
        headers: { 'User-Agent': 'gta6-personal-tracker/1.0', Accept: '*/*' },
      });
      if (res.status === 404) return null;
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      return asBuffer ? new Uint8Array(await res.arrayBuffer()) : await res.json();
    } catch (err) {
      if (i === RETRIES) throw err;
      await sleep(1000 * i * i); // backoff 1s, 4s...
    }
  }
}

/**
 * Busca `<path>/__data.json` e devolve os dados da página já decodificados.
 * nodes[0] é o layout global (livestreams, sessão) — pegamos o último nó com dados.
 */
async function fetchPage(path, query = '') {
  const json = await fetchRetry(`${BASE}${path}/__data.json${query}`);
  if (!json) return null;
  if (json.type === 'redirect') return fetchPage(json.location);
  if (json.type !== 'data') throw new Error(`Resposta inesperada em ${path}: ${json.type}`);
  const node = [...json.nodes].reverse().find((n) => n?.type === 'data' && n.data);
  if (!node) return null;
  return unflatten(node.data);
}

/** Roda `fn` sobre `items` com concorrência limitada. */
async function pool(items, fn, label) {
  let i = 0, done = 0, failed = 0;
  const worker = async () => {
    while (i < items.length) {
      const item = items[i++];
      try { await fn(item); } catch (e) { failed++; console.warn(`  ! ${label} ${item}: ${e.message}`); }
      done++;
      if (done % 25 === 0 || done === items.length) {
        process.stdout.write(`\r  ${label}: ${done}/${items.length}${failed ? ` (${failed} falhas)` : ''}   `);
      }
      await sleep(DELAY_MS);
    }
  };
  await Promise.all(Array.from({ length: CONCURRENCY }, worker));
  process.stdout.write('\n');
}

/** Varre um objeto qualquer e coleta strings que batem com `test`. */
function collectStrings(obj, test, acc = new Set(), seen = new Set()) {
  if (obj && typeof obj === 'object') {
    if (seen.has(obj)) return acc;
    seen.add(obj);
    for (const v of Object.values(obj)) collectStrings(v, test, acc, seen);
  } else if (typeof obj === 'string' && test(obj)) {
    acc.add(obj);
  }
  return acc;
}

const summarize = (data) => Object.fromEntries(
  Object.entries(data ?? {}).map(([k, v]) => [k,
    Array.isArray(v) ? v.length : v && typeof v === 'object' ? Object.keys(v).length : v]),
);

// ---------------------------------------------------------------- main
async function main() {
  const index = { extractedAt: new Date().toISOString(), source: BASE, lists: {}, details: 0, images: 0 };
  const allData = [];

  // 1) Listas
  console.log('> Listas');
  const pages = [
    ...LIST_PAGES,
    ...DB_CATEGORIES.map((c) => ({ name: `db-${c}`, path: `/gta-6/database/${c}` })),
  ];
  for (const { name, path } of pages) {
    try {
      const data = await fetchPage(path);
      if (!data) { console.log(`  - ${name}: não existe (404)`); continue; }

      // Categorias do database são paginadas (60 por página, ?page=N):
      // junta todas as páginas em `entries` e adiciona a URL de detalhe.
      if (Array.isArray(data.entries) && data.totalPages > 1) {
        for (let p = 2; p <= data.totalPages; p++) {
          await sleep(DELAY_MS);
          const next = await fetchPage(path, `?page=${p}`);
          if (next?.entries) data.entries.push(...next.entries);
        }
        data.page = 1;
        data.totalPages = 1;
      }
      if (Array.isArray(data.entries) && data.tab) {
        for (const e of data.entries) {
          if (e?.slug && !e.url) e.url = `/gta-6/database/${e.tab ?? data.tab}/${e.slug}`;
        }
      }

      await save(join(OUT, 'lists', `${name}.json`), data);
      index.lists[name] = summarize(data);
      allData.push(data);
      console.log(`  ✓ ${name}`, JSON.stringify(index.lists[name]));
    } catch (e) {
      console.warn(`  ! ${name}: ${e.message}`);
    }
    await sleep(DELAY_MS);
  }

  // 1b) Mapa: todos os marcadores + zonas + ligação item → marcadores
  console.log('> Mapa');
  let markers = [];
  try {
    markers = (await fetchRetry(MAP_API))?.allData ?? [];
    await save(join(OUT, 'map', 'markers.json'), markers);
    console.log(`  ✓ markers: ${markers.length}`);
    const zones = await fetchRetry(MAP_ZONES);
    if (zones) { await save(join(OUT, 'map', 'zones.json'), zones); console.log(`  ✓ zones: ${zones.length}`); }

    // `pins` das listas: { slug: {id,lat,lng} | [{...}] } → junta tudo num arquivo só
    const itemPins = {};
    for (const d of allData) {
      if (!d?.pins || typeof d.pins !== 'object' || Array.isArray(d.pins)) continue;
      for (const [slug, p] of Object.entries(d.pins)) {
        const arr = (Array.isArray(p) ? p : [p]).filter((x) => x?.id);
        itemPins[slug] = [...(itemPins[slug] ?? []), ...arr]
          .filter((x, i, all) => all.findIndex((y) => y.id === x.id) === i);
      }
    }
    await save(join(OUT, 'map', 'item-pins.json'), itemPins);
    console.log(`  ✓ item-pins: ${Object.keys(itemPins).length} itens com localização`);
    index.map = { markers: markers.length, itemsWithPins: Object.keys(itemPins).length };
  } catch (e) {
    console.warn(`  ! mapa: ${e.message}`);
  }

  // 2) Detalhes de cada item (/gta-6/database/<cat>/<slug>)
  if (WANT_DETAILS) {
    console.log('> Detalhes');
    const urls = [...collectStrings(allData, (s) => /^\/gta-6\/database\/[^/]+\/[^/?#]+$/.test(s))];
    console.log(`  ${urls.length} itens encontrados`);
    await pool(urls, async (url) => {
      const [, , , cat, slug] = url.split('/');
      const file = join(OUT, 'details', cat, `${slug}.json`);
      if (!FORCE && await exists(file)) return;
      const data = await fetchPage(url);
      if (data) { await save(file, data); allData.push(data); }
    }, 'detalhes');
    index.details = urls.length;
  }

  // 3) Ícones
  if (WANT_IMAGES) {
    console.log('> Imagens');
    const icons = [...collectStrings(allData, (s) => /^gta-6\/.+\.(webp|png|jpg|jpeg)$/i.test(s))];
    console.log(`  ${icons.length} imagens encontradas`);
    await pool(icons, async (icon) => {
      const file = join(OUT, 'images', icon);
      if (!FORCE && await exists(file)) return;
      const buf = await fetchRetry(`${STATIC}/${icon}`, true);
      if (buf) await save(file, buf);
    }, 'imagens');
    index.images = icons.length;

    // Ícones dos marcadores do mapa: gta-6/map-icons/<subcategory>.webp
    // (algumas subcategorias não têm ícone próprio → 404, ignorado)
    const subs = [...new Set(markers.map((m) => m.subcategory).filter(Boolean))];
    await pool(subs, async (sub) => {
      const file = join(OUT, 'images', 'gta-6', 'map-icons', `${sub}.webp`);
      if (!FORCE && await exists(file)) return;
      const buf = await fetchRetry(`${STATIC}/gta-6/map-icons/${sub}.webp`, true);
      if (buf) await save(file, buf);
    }, 'ícones do mapa');
  }

  // 4) Tiles do mapa (imagem de fundo). z0..z8, grade 2^z × 2^z, 256px.
  if (TILES_MAX_ZOOM >= 0) {
    console.log(`> Tiles (zoom 0–${TILES_MAX_ZOOM})`);
    const jobs = [];
    for (const v of TILE_VARIANTS) {
      for (let z = 0; z <= TILES_MAX_ZOOM; z++) {
        const n = 2 ** z;
        for (let x = 0; x < n; x++) for (let y = 0; y < n; y++) jobs.push(`${v}/${z}/${x}_${y}`);
      }
    }
    console.log(`  ${jobs.length} tiles`);
    await pool(jobs, async (job) => {
      const file = join(OUT, 'tiles', `${job}.webp`);
      if (!FORCE && await exists(file)) return;
      const [v, z, xy] = job.split('/');
      const [x, y] = xy.split('_');
      const buf = await fetchRetry(tileUrl(v, z, x, y), true);
      if (buf) await save(file, buf);
    }, 'tiles');
    index.tiles = { maxZoom: TILES_MAX_ZOOM, count: jobs.length };
  }

  await save(join(OUT, 'index.json'), index);
  console.log(`\nPronto. Dados em ${OUT}/`);
}

main().catch((e) => { console.error(e); process.exit(1); });
