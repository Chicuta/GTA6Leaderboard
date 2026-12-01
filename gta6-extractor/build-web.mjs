// Compacta os dados extraídos (data/) para o módulo GTA 6 do fin-web.
// Saída: ../web/public/gta6/*.json — servidos como arquivos estáticos junto com o app.
//
// Uso: npm run build:web   (depois de npm run extract)
import { mkdir, readFile, writeFile } from 'node:fs/promises'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const HERE = path.dirname(fileURLToPath(import.meta.url))
const DATA = path.join(HERE, 'data')
const OUT = path.resolve(HERE, '../web/public/gta6')

const read = async (rel) => JSON.parse(await readFile(path.join(DATA, rel), 'utf8'))
const round = (n) => (n == null ? null : Math.round(n))
const pinOf = (p) => (p ? [round(p.lat), round(p.lng), p.id] : null)

/** Remove chaves vazias (null, [], {}) para enxugar o JSON. */
function clean(obj) {
  if (Array.isArray(obj)) return obj.map(clean)
  if (!obj || typeof obj !== 'object') return obj
  const out = {}
  for (const [k, v] of Object.entries(obj)) {
    if (v == null) continue
    if (Array.isArray(v) && v.length === 0) continue
    if (typeof v === 'object' && !Array.isArray(v) && Object.keys(v).length === 0) continue
    out[k] = clean(v)
  }
  return out
}

async function write(name, data) {
  const json = JSON.stringify(data)
  await writeFile(path.join(OUT, name), json)
  console.log(`  ${name.padEnd(18)} ${(json.length / 1024).toFixed(0).padStart(5)} KB`)
}

/**
 * A fonte repete algumas subcategorias em mais de um grupo (ex.: "pay-n-spray" em Lojas e
 * em Veículos), com pontos diferentes em cada um. Unimos cada subcategoria no grupo que tem
 * mais pontos — nenhum ponto se perde, só muda o grupo dos que estavam no menor.
 */
function canonicalCategories(markers) {
  const counts = new Map()
  for (const m of markers) {
    const byCat = counts.get(m.subcategory) ?? new Map()
    byCat.set(m.category, (byCat.get(m.category) ?? 0) + 1)
    counts.set(m.subcategory, byCat)
  }
  const home = new Map()
  for (const [sub, byCat] of counts) {
    if (byCat.size < 2) continue
    const [best] = [...byCat].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))[0]
    home.set(sub, best)
    console.log(`  unindo ${sub}: ${[...byCat].map(([c, n]) => `${c}=${n}`).join(' + ')} → ${best}`)
  }
  return markers.map((m) => (home.has(m.subcategory) ? { ...m, category: home.get(m.subcategory) } : m))
}

/** Bairros ("Xero Food Mart - Grassrivers") e lugares nomeados, com o centro de cada um. */
function namedAreas(markers) {
  const AREA_SUBS = new Set(['atm', 'bus-stop', 'kiosk', 'gas-station', 'cctv'])
  const acc = new Map()
  const add = (name, m) => {
    const a = acc.get(name) ?? { lat: 0, lng: 0, n: 0, id: null }
    a.lat += m.lat
    a.lng += m.lng
    a.n++
    acc.set(name, a)
  }
  for (const m of markers) {
    const name = m.instanceName ?? ''
    if (m.subcategory === 'place' && name) {
      // Um lugar nomeado vale por si (o ponto exato).
      acc.set(name, { lat: m.lat, lng: m.lng, n: 1, id: m.id })
      continue
    }
    if (m.category !== 'stores' && !AREA_SUBS.has(m.subcategory)) continue
    const i = name.lastIndexOf(' - ')
    const area = i < 0 ? '' : name.slice(i + 3).trim()
    if (area.length > 2 && !acc.get(area)?.id) add(area, m)
  }
  // Nomes longos primeiro: "Port Gellhorn" antes de "Gellhorn".
  return [...acc]
    .map(([name, a]) => ({ name, lat: a.lat / a.n, lng: a.lng / a.n }))
    .sort((a, b) => b.name.length - a.name.length)
}

const escapeRe = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')

async function main() {
  await mkdir(OUT, { recursive: true })
  const index = await read('index.json')
  console.log(`> Dados extraídos em ${index.extractedAt}`)

  // ---------------- Checklists ----------------
  const checklistItems = async (file) => {
    const j = await read(`lists/${file}.json`)
    return j.items.map((i) =>
      clean({
        slug: i.slug,
        name: i.name,
        icon: i.icon,
        group: i.group,
        sub: i.sub,
        section: i.section,
        description: i.description,
        edition: i.edition,
        pin: pinOf(j.pins?.[i.slug]),
      }),
    )
  }

  const achievements = (await read('lists/achievements.json')).entries.map((a) =>
    clean({
      slug: a.slug,
      name: a.name,
      icon: a.icon,
      group: a.subcategory,
      order: a.order,
      gamerscore: a.gamerscore,
      trophy: a.trophy,
      secret: a.secret,
      description: a.description,
      guides: a.guides,
    }),
  )

  const safes = (await read('lists/safe-codes.json')).entries.map((s) =>
    clean({
      slug: s.id,
      name: s.name,
      group: s.area,
      kind: s.kind,
      place: s.place,
      code: s.code,
      reported: s.reported,
      description: s.note,
      pin: s.lat != null ? [round(s.lat), round(s.lng), s.nodeId] : null,
    }),
  )

  // A fonte não tem local por missão nem imagem para ~60 delas. Para as missões
  // secundárias, o grupo é o contato que as oferece: usamos o retrato dele como
  // imagem substituta e o marcador "contact" do mapa como local aproximado.
  // Casa por palavra inteira ("Pilot Pete" ↔ "Pete", "Lucia's Requests" ↔ "Lucia Caminos").
  const words = (s) =>
    s
      .toLowerCase()
      .replace(/'s\b/g, '')
      .split(/[^a-z0-9]+/)
      .filter((w) => w && w !== 'requests')
  const sameName = (a, b) => {
    const wb = new Set(words(b))
    return words(a).some((w) => wb.has(w))
  }
  const people = []
  for (const f of ['db-characters', 'db-contacts', 'db-strangers']) {
    for (const p of (await read(`lists/${f}.json`)).entries) if (p.icon) people.push(p)
  }
  const allMarkers = await read('map/markers.json')
  const contactMarkers = allMarkers.filter((m) => m.subcategory === 'contact' && m.instanceName)
  // Sem local na fonte: se a descrição cita um bairro/lugar conhecido, usamos o centro dele (aproximado).
  const areas = namedAreas(allMarkers)
  const dbMissions = new Map((await read('lists/db-missions.json')).entries.map((e) => [e.slug, e]))
  const areaPinOf = (m) => {
    const text = m.description ?? dbMissions.get(m.slug)?.description ?? ''
    const hit = areas.find((a) => new RegExp(`\\b${escapeRe(a.name)}\\b`).test(text))
    return hit ? { areaPin: [round(hit.lat), round(hit.lng), null], area: hit.name } : {}
  }
  // Sinopse: a lista de missões só traz descrição de parte delas; o database tem o resto.
  const withSynopsis = (m) => (m.description ? m : clean({ ...m, description: dbMissions.get(m.slug)?.description }))
  const missions = (await checklistItems('missions')).map(withSynopsis).map((m) => {
    if (m.section !== 'side' || !m.group) return { ...m, ...areaPinOf(m) }
    const out = { ...m, ...areaPinOf(m) }
    if (!out.icon) {
      const person = people.find((p) => sameName(m.group, p.name))
      if (person) out.icon = person.icon
    }
    const marker = contactMarkers.find((c) => sameName(m.group, c.instanceName))
    if (marker) out.contactPin = [round(marker.lat), round(marker.lng), marker.id]
    return out
  })

  await write('checklists.json', {
    weapons: await checklistItems('weapons-legendary'),
    vehicles: await checklistItems('vehicles-checklist'),
    missions,
    collections: await checklistItems('collections'),
    achievements,
    safes,
  })

  // ---------------- Mapa ----------------
  const markers = canonicalCategories(await read('map/markers.json'))
  const catIndex = new Map()
  const categories = []
  const rows = []
  for (const m of markers) {
    const key = `${m.category}/${m.subcategory}`
    if (!catIndex.has(key)) {
      catIndex.set(key, categories.length)
      categories.push({ key, category: m.category, subcategory: m.subcategory, count: 0 })
    }
    const ci = catIndex.get(key)
    categories[ci].count++
    rows.push([m.id, round(m.lat), round(m.lng), ci, m.instanceName ?? ''])
  }
  await write('markers.json', { categories, markers: rows })

  const zones = (await read('map/zones.json')).map((z) => ({
    layer: z.layer,
    name: z.name,
    polygon: z.polygon.map(([a, b]) => [round(a), round(b)]),
  }))
  await write('zones.json', zones)

  // ---------------- Database ----------------
  const dbIndex = await read('lists/database.json')
  const achievementsList = await read('lists/achievements.json')
  const subsByTab = achievementsList.subsByTab ?? {}
  const tabs = Object.keys(index.lists)
    .filter((k) => k.startsWith('db-'))
    .map((k) => k.slice(3))
  const entries = {}
  const dbCategories = []
  for (const tab of tabs) {
    const j = await read(`lists/db-${tab}.json`)
    if (!j.entries?.length) continue
    entries[tab] = j.entries.map(({ tab: _t, ...e }) => clean(e))
    dbCategories.push({
      tab,
      cover: dbIndex.covers?.[tab] ?? null,
      subs: subsByTab[tab] ?? [],
      count: j.entries.length,
    })
  }
  await write('database.json', { categories: dbCategories, entries })

  // ---------------- Comparar ----------------
  const compare = await read('lists/compare.json')
  const slim = (list) =>
    list.map((v) =>
      clean({
        slug: v.slug,
        name: v.name,
        icon: v.icon,
        group: v.group,
        manufacturer: v.manufacturer,
        standout: v.standout || null,
        stats: v.stats,
        specs: v.specs,
        attachments: v.attachments,
      }),
    )
  await write('compare.json', { vehicles: slim(compare.vehicles), weapons: slim(compare.weapons) })

  // ---------------- Extras ----------------
  const cheats = (await read('lists/cheats.json')).cheats.map((c) =>
    clean({
      slug: c.slug,
      name: c.name,
      group: c.subcategory,
      code: c.cheat_code,
      unlock: c.unlock_requirement,
      description: c.description,
    }),
  )
  const news = (await read('lists/news.json')).posts.map((p) =>
    clean({ slug: p.slug, title: p.title, date: p.date, tags: p.tags, image: p.image, blurb: p.blurb, url: p.url }),
  )
  const patch = await read('lists/patch-notes.json')
  const editions = (await read('lists/editions.json')).editions.map((e) =>
    clean({ slug: e.slug, name: e.name, icon: e.icon, price_usd: e.price_usd, description: e.description, includes: e.includes }),
  )
  await write('extras.json', {
    cheats,
    news,
    patches: patch.articles.map((a) => clean({ title: a.title, date: a.updated, platforms: a.platforms, url: a.url })),
    latestPatch: patch.article ? { title: patch.article.title, date: patch.article.updated, html: patch.article.html } : null,
    updates: patch.updates,
    editions,
  })

  await write('meta.json', { extractedAt: index.extractedAt, source: index.source })
  console.log(`> Pronto: ${OUT}`)
}

main().catch((err) => {
  console.error(err)
  process.exit(1)
})
