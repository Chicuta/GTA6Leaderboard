import { useEffect, useMemo, useRef, useState } from 'react'
import L from 'leaflet'
import 'leaflet/dist/leaflet.css'
import {
  Bookmark,
  Check,
  CircleCheck,
  Crosshair,
  Eye,
  EyeOff,
  Flame,
  Layers,
  Share2,
  Trash2,
  ListChecks,
  LocateFixed,
  Moon,
  Navigation,
  Route,
  Sun,
  X,
} from 'lucide-react'
import { toast } from 'sonner'
import { cn } from '@/lib/utils'
import { useIsDesktop } from '@/lib/useMediaQuery'
import { Button } from '@/components/ui/button'
import { Sheet, SheetContent, SheetHeader, SheetTitle } from '@/components/ui/sheet'
import {
  CHECKLIST_META,
  MARKER_ICON,
  TILE_URL,
  groupBy,
  humanize,
  missionMarkerId,
  missionStart,
  norm,
  parsePins,
  useChecklists,
  useMarkerLinks,
  useMarkers,
  useProgress,
  useSetMissionPin,
  useToggleProgress,
  useToggleWithUndo,
  useZones,
  type ChecklistItem,
  type ChecklistName,
  type MarkerCategory,
  type MarkerRow,
  type MarkersData,
} from './data'
import { CATEGORY_LABEL, subcategoryLabel } from './labels'
import { bearing, compass, heatGrid, nearest, planRoute, relDistance, type Point } from './geo'
import { useGtaNav } from './nav'
import { SearchInput, Thumb } from './ui'

/** Mesmo sistema do MetaForge: lat/lng em pixels (0..44115), y para baixo; 44288/256 = 173. */
const CRS = L.extend({}, L.CRS.Simple, { transformation: new L.Transformation(1 / 173, 0, 1 / 173, 0) })
const BOUNDS: L.LatLngBoundsExpression = [
  [0, 0],
  [44115, 44115],
]

const CATEGORY_COLOR: Record<string, string> = {
  missions: '#0ea5e9',
  collectibles: '#f59e0b',
  'unique-finds': '#a855f7',
  activities: '#22c55e',
  stores: '#3b82f6',
  'illegal-operations': '#ef4444',
  'points-of-interest': '#64748b',
  vehicles: '#06b6d4',
}
const ZONE_LABEL: Record<string, string> = {
  fishing: 'Pesca',
  hunting: 'Caça',
  'legendary-animal': 'Animais lendários',
  'spawns-bird': 'Aves',
  'spawns-fish': 'Peixes',
  'spawns-mammal': 'Mamíferos',
  'spawns-reptile': 'Répteis',
  'gang-sites': 'Gangues',
  'robbery-sites': 'Roubos',
}

/** Categorias "de coleta" — base do calor quando nenhuma categoria está ligada. */
const COLLECT_CATEGORIES = new Set(['collectibles', 'unique-finds'])
/** Categoria "virtual" com os locais de missão que você definiu (lista pins). */
const MISSION_CAT = 'missions/mission'
const DEFAULT_CATS = ['unique-finds/unique-weapon', 'unique-finds/standout-vehicle', MISSION_CAT]
const PREFS_VERSION = 3
const HINT_KEY = 'fin.gta6.maphint'
const STORAGE_KEY = 'fin.gta6.map'
const POS_KEY = 'fin.gta6.pos'
const MAX_ROUTE = 200

type Tool = 'perto' | 'rota' | 'calor' | 'encontrados' | null
/** Como mostrar o que já foi encontrado. */
type FoundMode = 'show' | 'fade' | 'hide'
const FOUND_NEXT: Record<FoundMode, FoundMode> = { show: 'fade', fade: 'hide', hide: 'show' }
const FOUND_LABEL: Record<FoundMode, string> = { show: 'Encontrados visíveis', fade: 'Encontrados transparentes', hide: 'Encontrados ocultos' }
const ROUTES_KEY = 'fin.gta6.routes'

interface SavedRoute {
  name: string
  start: Point
  ids: string[]
  at: string
}

function loadRoutes(): SavedRoute[] {
  try {
    const raw = JSON.parse(localStorage.getItem(ROUTES_KEY) ?? '[]')
    return Array.isArray(raw) ? raw : []
  } catch {
    return []
  }
}

interface MapPrefs {
  cats: string[]
  /** Legado (v≤2): virou `found`. */
  hideDone?: boolean
  found: FoundMode
  night: boolean
  zone: string | null
  /** Raio dos marcadores, em px. */
  size: number
  /** Nomes dos bairros sobre o mapa. */
  labels: boolean
  presets: { name: string; cats: string[] }[]
  v?: number
}

const PREF_DEFAULTS: Omit<MapPrefs, 'cats'> = {
  found: 'show',
  night: false,
  zone: null,
  size: 6,
  labels: false,
  presets: [],
}

function loadPrefs(): MapPrefs {
  try {
    const raw = JSON.parse(localStorage.getItem(STORAGE_KEY) ?? 'null')
    if (raw && Array.isArray(raw.cats)) {
      const prefs: MapPrefs = { ...PREF_DEFAULTS, ...raw }
      // v2: liga os locais de missão para quem já tinha preferências salvas.
      if ((prefs.v ?? 1) < 2 && !prefs.cats.includes(MISSION_CAT)) prefs.cats = [...prefs.cats, MISSION_CAT]
      // v3: "ocultar encontrados" virou um modo de 3 estados.
      if (raw.found == null && raw.hideDone) prefs.found = 'hide'
      delete prefs.hideDone
      return { ...prefs, v: PREFS_VERSION }
    }
  } catch {
    /* ignora prefs corrompidas */
  }
  return { cats: DEFAULT_CATS, ...PREF_DEFAULTS, v: PREFS_VERSION }
}

function hintSeen() {
  try {
    return localStorage.getItem(HINT_KEY) === '1'
  } catch {
    return false
  }
}

function loadPos(): Point | null {
  try {
    const raw = JSON.parse(localStorage.getItem(POS_KEY) ?? 'null')
    if (raw && typeof raw.lat === 'number' && typeof raw.lng === 'number') return raw
  } catch {
    /* sem posição salva */
  }
  return null
}

/** "categoria/sub" ↔ chave da API (só aceita letras, números, "-" e "_"). */
const toCatKey = (key: string) => key.replace('/', '__')
const fromCatKey = (key: string) => key.replace('__', '/')

/**
 * Seleções salvas antes da unificação de categorias (ex.: "stores/pay-n-spray") passam
 * para a chave atual da mesma subcategoria; as que não existem mais são descartadas.
 */
function normalizeCats(cats: string[], categories: MarkerCategory[]) {
  const keys = new Set(categories.map((c) => c.key))
  const bySub = new Map(categories.map((c) => [c.subcategory, c.key]))
  const out = cats.map((k) => (keys.has(k) ? k : bySub.get(k.split('/')[1] ?? ''))).filter((k): k is string => !!k)
  return [...new Set(out)]
}

const escapeHtml = (t: string) => t.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`)

/** Centro de cada bairro, a partir dos nomes "Loja - Bairro" de lojas, caixas eletrônicos, pontos de ônibus… */
function areaCenters({ categories, markers }: MarkersData) {
  const AREA_SUBS = new Set(['atm', 'bus-stop', 'kiosk', 'gas-station', 'cctv'])
  const acc = new Map<string, { lat: number; lng: number; n: number }>()
  for (const m of markers) {
    const cat = categories[m[3]]
    if (!cat || (cat.category !== 'stores' && !AREA_SUBS.has(cat.subcategory))) continue
    const i = m[4].lastIndexOf(' - ')
    const name = i < 0 ? '' : m[4].slice(i + 3).trim()
    if (name.length <= 2) continue
    const a = acc.get(name) ?? { lat: 0, lng: 0, n: 0 }
    a.lat += m[1]
    a.lng += m[2]
    a.n++
    acc.set(name, a)
  }
  return [...acc].map(([name, a]) => ({ name, lat: a.lat / a.n, lng: a.lng / a.n }))
}

const toPoint = (row: MarkerRow) => ({ row, lat: row[1], lng: row[2] })

export default function MapTab() {
  const { params, setParam, go } = useGtaNav()
  const rawMarkers = useMarkers()
  const zones = useZones()
  const checklists = useChecklists()
  const sourceLinks = useMarkerLinks(checklists.data)
  const progress = useProgress()
  const { sets } = progress
  const setProgress = useToggleWithUndo()
  const setMissionPin = useSetMissionPin()

  // Junta aos marcadores do MetaForge os locais de missão que você definiu.
  const customPins = useMemo(() => parsePins(sets.pins), [sets.pins])
  const { markers, links } = useMemo(() => {
    const links = new Map(sourceLinks)
    if (!rawMarkers.data) return { markers: { data: undefined, isLoading: rawMarkers.isLoading }, links }
    const missionIndex = rawMarkers.data.categories.length
    const bySlug = new Map((checklists.data?.missions ?? []).map((m) => [m.slug, m]))
    const rows: MarkerRow[] = []
    for (const item of bySlug.values()) {
      const start = missionStart(item, customPins.get(item.slug))
      if (!start) continue
      const id = missionMarkerId(item.slug)
      rows.push([id, start.pin[0], start.pin[1], missionIndex, start.approx ? `${item.name} (aprox.)` : item.name])
      links.set(id, { list: 'missions', item })
    }
    const data: MarkersData = {
      categories: [
        ...rawMarkers.data.categories,
        { key: MISSION_CAT, category: 'missions', subcategory: 'mission', count: rows.length },
      ],
      markers: [...rawMarkers.data.markers, ...rows],
    }
    return { markers: { data, isLoading: false }, links }
  }, [rawMarkers.data, rawMarkers.isLoading, sourceLinks, customPins, checklists.data])

  const [prefs, setPrefs] = useState<MapPrefs>(loadPrefs)
  const [selected, setSelected] = useState<MarkerRow | null>(null)
  const [filtersOpen, setFiltersOpen] = useState(false)
  const [pos, setPos] = useState<Point | null>(loadPos)
  const [placing, setPlacing] = useState(false)
  const [tool, setTool] = useState<Tool>(null)
  const [route, setRoute] = useState<{ start: Point; ids: string[]; capped: boolean } | null>(null)
  /** Missão cujo local está sendo definido (vem de ?setpin=<slug> das checklists). */
  const [pinTarget, setPinTarget] = useState<ChecklistItem | null>(null)
  const [showHint, setShowHint] = useState(() => !hintSeen())
  const [savedRoutes, setSavedRoutes] = useState<SavedRoute[]>(loadRoutes)
  useEffect(() => {
    try {
      localStorage.setItem(ROUTES_KEY, JSON.stringify(savedRoutes))
    } catch {
      /* sem storage */
    }
  }, [savedRoutes])

  const containerRef = useRef<HTMLDivElement>(null)
  const mapRef = useRef<L.Map | null>(null)
  const tileRef = useRef<L.TileLayer | null>(null)
  const markerLayerRef = useRef<L.LayerGroup | null>(null)
  const labelLayerRef = useRef<L.LayerGroup | null>(null)
  const zoneLayerRef = useRef<L.LayerGroup | null>(null)
  const heatLayerRef = useRef<L.LayerGroup | null>(null)
  const routeLayerRef = useRef<L.LayerGroup | null>(null)
  const posLayerRef = useRef<L.LayerGroup | null>(null)
  const highlightRef = useRef<L.CircleMarker | null>(null)
  // O handler de clique do Leaflet é registrado uma vez; lê o modo atual por ref.
  const placingRef = useRef(false)
  useEffect(() => {
    placingRef.current = placing
  }, [placing])

  /** Toque no mapa em modo "posicionar": sua posição ou o local da missão escolhida. */
  function placeAt(at: Point) {
    if (!pinTarget) {
      setPos(at)
      return
    }
    const item = pinTarget
    setPinTarget(null)
    setMissionPin(item.slug, at)
      .then(() => {
        setSelected([missionMarkerId(item.slug), at.lat, at.lng, rawMarkers.data?.categories.length ?? 0, item.name])
        setPrefs((p) => (p.cats.includes(MISSION_CAT) ? p : { ...p, cats: [...p.cats, MISSION_CAT] }))
        toast.success(`Local de “${item.name}” salvo`, {
          action: { label: 'Voltar à lista', onClick: () => go('progresso', { list: 'missions', q: item.name }) },
        })
      })
      .catch(() => toast.error('Não foi possível salvar o local. Tente de novo.'))
  }
  // O handler do Leaflet é registrado uma vez; chama sempre a versão atual.
  const placeAtRef = useRef(placeAt)
  useEffect(() => {
    placeAtRef.current = placeAt
  })

  // ---- ?setpin=<slug>: definir o local de uma missão ----
  const setpin = params.get('setpin')
  useEffect(() => {
    if (!setpin || !checklists.data) return
    const item = checklists.data.missions.find((m) => m.slug === setpin)
    if (item) {
      setPinTarget(item)
      setPlacing(true)
      setTool(null)
      setSelected(null)
    }
    setParam('setpin', null)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [setpin, checklists.data])

  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(prefs))
    } catch {
      /* sem storage: só não lembra */
    }
  }, [prefs])

  // ---- Categorias ligadas: salvas na conta (lista "mapcats"), valem em qualquer aparelho ----
  const toggleProgress = useToggleProgress()
  const adoptedCats = useRef(false)
  const savedCats = useRef(sets.mapcats)
  savedCats.current = sets.mapcats
  useEffect(() => {
    if (adoptedCats.current || !progress.isSuccess || !markers.data) return
    adoptedCats.current = true
    // Link compartilhado (?cats=…) > o que está salvo na conta > o deste aparelho.
    const fromLink = params.get('cats')
    const fromServer = [...sets.mapcats].map(fromCatKey)
    const source =
      fromLink != null ? fromLink.split(',').filter(Boolean).map(fromCatKey) : fromServer.length ? fromServer : prefs.cats
    const cats = normalizeCats(source, markers.data.categories)
    const found = params.get('found') as FoundMode | null
    setPrefs((p) => ({ ...p, cats, found: found && found in FOUND_NEXT ? found : p.found }))
    if (fromLink != null) {
      setParam('cats', null)
      toast.success('Filtros do link aplicados')
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [progress.isSuccess, markers.data])
  useEffect(() => {
    if (!adoptedCats.current) return
    const timer = window.setTimeout(() => {
      const want = new Set(prefs.cats.map(toCatKey))
      const have = savedCats.current
      const add = [...want].filter((k) => !have.has(k))
      const remove = [...have].filter((k) => !want.has(k))
      if (add.length) toggleProgress.mutate({ list: 'mapcats', keys: add, done: true })
      if (remove.length) toggleProgress.mutate({ list: 'mapcats', keys: remove, done: false })
    }, 800)
    return () => window.clearTimeout(timer)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [prefs.cats])

  useEffect(() => {
    try {
      if (pos) localStorage.setItem(POS_KEY, JSON.stringify(pos))
      else localStorage.removeItem(POS_KEY)
    } catch {
      /* idem */
    }
  }, [pos])

  const isDone = (row: MarkerRow) => {
    const link = links.get(row[0])
    return link ? sets[link.list].has(link.item.slug) : sets.markers.has(row[0])
  }

  function toggleMarker(row: MarkerRow) {
    const link = links.get(row[0])
    const value = !isDone(row)
    if (link) setProgress(link.list, [link.item.slug], value, link.item.name)
    else setProgress('markers', [row[0]], value, labelOf(row))
  }

  function focusRow(row: MarkerRow, zoom = 5) {
    mapRef.current?.setView([row[1], row[2]], Math.max(zoom, mapRef.current.getZoom()))
    setSelected(row)
  }

  // ---- cria o mapa uma vez ----
  useEffect(() => {
    if (!containerRef.current || mapRef.current) return
    const map = L.map(containerRef.current, {
      crs: CRS,
      minZoom: 0,
      maxZoom: 9,
      zoomSnap: 0.5,
      preferCanvas: true,
      attributionControl: false,
      maxBounds: [
        [-4000, -4000],
        [48000, 48000],
      ],
    })
    map.setView([22000, 17000], 1.5)
    tileRef.current = L.tileLayer(TILE_URL(prefs.night ? 'night' : 'day'), {
      tileSize: 256,
      maxNativeZoom: 8,
      noWrap: true,
      bounds: BOUNDS,
    }).addTo(map)
    zoneLayerRef.current = L.layerGroup().addTo(map)
    heatLayerRef.current = L.layerGroup().addTo(map)
    routeLayerRef.current = L.layerGroup().addTo(map)
    labelLayerRef.current = L.layerGroup().addTo(map)
    markerLayerRef.current = L.layerGroup().addTo(map)
    posLayerRef.current = L.layerGroup().addTo(map)
    map.on('click', (e: L.LeafletMouseEvent) => {
      if (placingRef.current) {
        placeAtRef.current({ lat: Math.round(e.latlng.lat), lng: Math.round(e.latlng.lng) })
        setPlacing(false)
        return
      }
      setSelected(null)
    })
    mapRef.current = map
    return () => {
      map.remove()
      mapRef.current = null
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  useEffect(() => {
    tileRef.current?.setUrl(TILE_URL(prefs.night ? 'night' : 'day'))
  }, [prefs.night])

  useEffect(() => {
    containerRef.current?.classList.toggle('cursor-crosshair', placing)
  }, [placing])

  // ---- marcadores ----
  const catSet = useMemo(() => new Set(prefs.cats), [prefs.cats])
  const visible = useMemo(() => {
    if (!markers.data) return []
    const { categories } = markers.data
    return markers.data.markers.filter((m) => catSet.has(categories[m[3]].key) && !(prefs.found === 'hide' && isDone(m)))
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [markers.data, catSet, prefs.found, sets, links])

  /** Encontrados nas categorias ligadas (ou em todas, se nada estiver ligado) — painel "Encontrados". */
  const foundRows = useMemo(() => {
    if (tool !== 'encontrados' || !markers.data) return []
    const { categories } = markers.data
    return markers.data.markers.filter((m) => (catSet.size === 0 || catSet.has(categories[m[3]].key)) && isDone(m))
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [tool, markers.data, catSet, sets, links])

  /** Pendentes nas categorias ligadas — base de "perto", "rota" e "calor". */
  const pending = useMemo(
    () => visible.filter((m) => !isDone(m)),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [visible, sets, links],
  )

  useEffect(() => {
    const layer = markerLayerRef.current
    if (!layer || !markers.data) return
    layer.clearLayers()
    const { categories } = markers.data
    for (const row of visible) {
      const cat = categories[row[3]]
      const done = isDone(row)
      const faded = done && prefs.found === 'fade'
      L.circleMarker([row[1], row[2]], {
        radius: prefs.size,
        weight: 1.5,
        color: done ? '#94a3b8' : '#0f172a',
        opacity: faded ? 0.25 : 1,
        fillColor: done ? '#cbd5e1' : (CATEGORY_COLOR[cat.category] ?? '#f59e0b'),
        fillOpacity: faded ? 0.12 : done ? 0.5 : 0.95,
      })
        .on('click', (e) => {
          L.DomEvent.stopPropagation(e)
          if (placingRef.current) return
          setSelected(row)
        })
        .addTo(layer)
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [visible, markers.data, prefs.size, prefs.found])

  // ---- nomes dos bairros (centro dos marcadores "Loja - Bairro") ----
  const areaLabels = useMemo(() => (rawMarkers.data ? areaCenters(rawMarkers.data) : []), [rawMarkers.data])
  useEffect(() => {
    const layer = labelLayerRef.current
    if (!layer) return
    layer.clearLayers()
    if (!prefs.labels) return
    for (const a of areaLabels) {
      L.marker([a.lat, a.lng], {
        interactive: false,
        keyboard: false,
        icon: L.divIcon({
          className: '',
          iconSize: [0, 0],
          html: `<div style="transform:translate(-50%,-50%);white-space:nowrap;font:600 11px/1 system-ui;color:#fff;text-shadow:0 0 3px #000,0 0 6px #000;letter-spacing:.02em">${escapeHtml(a.name)}</div>`,
        }),
      }).addTo(layer)
    }
  }, [prefs.labels, areaLabels])

  // ---- zonas (pesca, caça…) ----
  useEffect(() => {
    const layer = zoneLayerRef.current
    if (!layer) return
    layer.clearLayers()
    if (!prefs.zone || !zones.data) return
    for (const z of zones.data) {
      if (z.layer !== prefs.zone) continue
      L.polygon(z.polygon, { color: '#0ea5e9', weight: 1, fillOpacity: 0.15 }).bindTooltip(z.name).addTo(layer)
    }
  }, [prefs.zone, zones.data])

  // ---- minha posição ----
  useEffect(() => {
    const layer = posLayerRef.current
    if (!layer) return
    layer.clearLayers()
    if (!pos) return
    L.circleMarker([pos.lat, pos.lng], { radius: 14, color: '#2563eb', weight: 0, fillOpacity: 0.2, interactive: false }).addTo(layer)
    L.circleMarker([pos.lat, pos.lng], {
      radius: 7,
      color: '#ffffff',
      weight: 3,
      fillColor: '#2563eb',
      fillOpacity: 1,
      interactive: false,
    }).addTo(layer)
  }, [pos])

  // ---- calor: concentração de pendentes ----
  const heatSource = useMemo(() => {
    if (tool !== 'calor' || !markers.data) return []
    if (prefs.cats.length > 0) return pending
    // Nada ligado: usa todos os colecionáveis/achados pendentes.
    const { categories } = markers.data
    return markers.data.markers.filter((m) => COLLECT_CATEGORIES.has(categories[m[3]].category) && !isDone(m))
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [tool, pending, markers.data, prefs.cats.length, sets])

  const heat = useMemo(() => heatGrid(heatSource.map(toPoint)), [heatSource])
  const hotspots = useMemo(() => [...heat.cells].sort((a, b) => b.count - a.count).slice(0, 5), [heat])

  useEffect(() => {
    const layer = heatLayerRef.current
    if (!layer) return
    layer.clearLayers()
    if (tool !== 'calor' || heat.max === 0) return
    for (const c of heat.cells) {
      const t = c.count / heat.max
      L.rectangle(c.bounds, {
        stroke: false,
        fillColor: t > 0.66 ? '#dc2626' : t > 0.33 ? '#f97316' : '#facc15',
        fillOpacity: 0.15 + t * 0.45,
        interactive: false,
      }).addTo(layer)
    }
  }, [tool, heat])

  // ---- rota ----
  const routeRows = useMemo(() => {
    if (!route || !markers.data) return []
    const byId = new Map(markers.data.markers.map((m) => [m[0], m]))
    return route.ids.map((id) => byId.get(id)).filter((m): m is MarkerRow => !!m && !isDone(m))
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [route, markers.data, sets, links])

  useEffect(() => {
    const layer = routeLayerRef.current
    if (!layer) return
    layer.clearLayers()
    if (!route || routeRows.length === 0) return
    const latlngs: L.LatLngExpression[] = [[route.start.lat, route.start.lng], ...routeRows.map((r) => [r[1], r[2]] as [number, number])]
    L.polyline(latlngs, { color: '#ec4899', weight: 3, opacity: 0.85, dashArray: '6 6', interactive: false }).addTo(layer)
    routeRows.slice(0, 40).forEach((r, i) => {
      L.marker([r[1], r[2]], {
        interactive: false,
        icon: L.divIcon({
          className: '',
          iconSize: [18, 18],
          iconAnchor: [9, 22],
          html: `<div style="background:#ec4899;color:#fff;border-radius:9999px;font:600 10px/18px system-ui;text-align:center;width:18px;height:18px;box-shadow:0 1px 2px #0005">${i + 1}</div>`,
        }),
      }).addTo(layer)
    })
  }, [route, routeRows])

  function buildRoute() {
    const map = mapRef.current
    if (!map) return
    if (pending.length === 0) {
      toast.info('Nenhum ponto pendente nas categorias ligadas.')
      return
    }
    const center = map.getCenter()
    const start = pos ?? { lat: center.lat, lng: center.lng }
    const stops = planRoute(start, pending.map(toPoint), MAX_ROUTE)
    setRoute({ start, ids: stops.map((s) => s.row[0]), capped: pending.length > MAX_ROUTE })
    map.fitBounds(L.latLngBounds([[start.lat, start.lng], ...stops.map((s) => [s.lat, s.lng] as [number, number])]), {
      padding: [24, 24],
    })
  }

  // ---- perto de mim ----
  const nearby = useMemo(
    () => (tool === 'perto' && pos ? nearest(pos, pending.map(toPoint), 10) : []),
    [tool, pos, pending],
  )

  // ---- destaque do selecionado ----
  useEffect(() => {
    const map = mapRef.current
    highlightRef.current?.remove()
    highlightRef.current = null
    if (!map || !selected) return
    highlightRef.current = L.circleMarker([selected[1], selected[2]], {
      radius: 13,
      color: '#ec4899',
      weight: 3,
      fill: false,
      interactive: false,
    }).addTo(map)
  }, [selected])

  // ---- ?focus=<markerId> ou ?focus=lat,lng (vindo das checklists/painel) ----
  const focus = params.get('focus')
  useEffect(() => {
    const map = mapRef.current
    if (!focus || !map || !markers.data) return
    // Local de missão seu: espera o progresso carregar antes de desistir.
    if (focus.startsWith('mission:') && !progress.isSuccess) return
    let target: MarkerRow | undefined
    if (focus.includes(',')) {
      const [lat, lng] = focus.split(',').map(Number)
      target = markers.data.markers.find((m) => m[1] === lat && m[2] === lng)
      map.setView([lat, lng], 5)
    } else {
      target = markers.data.markers.find((m) => m[0] === focus)
    }
    if (target) {
      const key = markers.data.categories[target[3]].key
      setPrefs((p) => ({
        ...p,
        cats: p.cats.includes(key) ? p.cats : [...p.cats, key],
        found: p.found === 'hide' ? 'show' : p.found,
      }))
      map.setView([target[1], target[2]], 5)
      setSelected(target)
    }
    setParam('focus', null)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [focus, markers.data, progress.isSuccess])

  const selectedCat = selected && markers.data ? markers.data.categories[selected[3]] : null
  const selectedLink = selected ? links.get(selected[0]) : undefined
  const selectedDone = selected ? isDone(selected) : false
  const catOf = (row: MarkerRow) => markers.data!.categories[row[3]]
  const labelOf = (row: MarkerRow) => row[4] || subcategoryLabel(catOf(row).subcategory)
  const selectedMission = selected?.[0].startsWith('mission:') ? selectedLink?.item : undefined
  const selectedMissionCustom = !!selectedMission && customPins.has(selectedMission.slug)

  function dismissHint() {
    setShowHint(false)
    try {
      localStorage.setItem(HINT_KEY, '1')
    } catch {
      /* sem storage: a dica volta a aparecer */
    }
  }

  async function shareFilters() {
    const url = new URL(window.location.href)
    url.search = ''
    url.searchParams.set('tab', 'mapa')
    url.searchParams.set('cats', prefs.cats.map(toCatKey).join(','))
    if (prefs.found !== 'show') url.searchParams.set('found', prefs.found)
    try {
      if (navigator.share) await navigator.share({ title: 'Mapa GTA 6 — meus filtros', url: url.toString() })
      else {
        await navigator.clipboard.writeText(url.toString())
        toast.success('Link com os filtros copiado')
      }
    } catch {
      /* cancelado */
    }
  }

  function saveRoute() {
    if (!route) return
    const name = prompt('Nome da rota:', `Rota ${savedRoutes.length + 1}`)?.trim()
    if (!name) return
    setSavedRoutes((list) => [
      { name, start: route.start, ids: route.ids, at: new Date().toISOString() },
      ...list.filter((r) => r.name !== name),
    ])
    toast.success(`Rota “${name}” salva`)
  }

  function loadRoute(r: SavedRoute) {
    setRoute({ start: r.start, ids: r.ids, capped: false })
    const map = mapRef.current
    const byId = new Map(markers.data?.markers.map((m) => [m[0], m]) ?? [])
    const pts = r.ids.map((id) => byId.get(id)).filter((m): m is MarkerRow => !!m)
    if (map && pts.length) map.fitBounds(L.latLngBounds(pts.map((m) => [m[1], m[2]] as [number, number])), { padding: [24, 24] })
  }

  function pickTool(next: Tool) {
    setTool((cur) => (cur === next ? null : next))
    if (next === 'perto' && !pos) {
      setPlacing(true)
      toast.info('Toque no mapa onde você está no jogo.')
    }
  }

  return (
    <div className="space-y-2">
      <div className="flex items-center gap-2">
        <Button variant="outline" size="sm" onClick={() => setFiltersOpen(true)}>
          <Layers className="size-4" /> Categorias ({prefs.cats.length})
        </Button>
        <Button
          variant={prefs.found === 'show' ? 'outline' : 'default'}
          size="sm"
          onClick={() => {
            const next = FOUND_NEXT[prefs.found]
            setPrefs((p) => ({ ...p, found: next }))
            toast(FOUND_LABEL[next], { duration: 1500 })
          }}
          aria-label={`${FOUND_LABEL[prefs.found]}. Tocar para mudar.`}
          title={FOUND_LABEL[prefs.found]}
        >
          {prefs.found === 'hide' ? (
            <EyeOff className="size-4" />
          ) : (
            <Eye className={cn('size-4', prefs.found === 'fade' && 'opacity-50')} />
          )}
        </Button>
        <Button variant="outline" size="sm" onClick={shareFilters} aria-label="Compartilhar link com os filtros">
          <Share2 className="size-4" />
        </Button>
        <Button
          variant="outline"
          size="sm"
          onClick={() => setPrefs((p) => ({ ...p, night: !p.night }))}
          aria-label={prefs.night ? 'Mapa de dia' : 'Mapa de noite'}
        >
          {prefs.night ? <Sun className="size-4" /> : <Moon className="size-4" />}
        </Button>
        <span className="ml-auto text-xs tabular-nums text-muted-foreground">
          {markers.isLoading ? 'carregando…' : `${pending.length}/${visible.length} pendentes`}
        </span>
      </div>

      <div className="-mx-4 flex gap-2 overflow-x-auto px-4 [scrollbar-width:none]">
        <ToolChip
          active={placing && !pinTarget}
          onClick={() => {
            setPinTarget(null)
            setPlacing(!(placing && !pinTarget))
          }}
          icon={LocateFixed}
        >
          {placing && !pinTarget ? 'Toque no mapa…' : pos ? 'Mudar posição' : 'Estou aqui'}
        </ToolChip>
        <ToolChip active={tool === 'perto'} onClick={() => pickTool('perto')} icon={Crosshair}>
          Perto de mim
        </ToolChip>
        <ToolChip active={tool === 'rota'} onClick={() => pickTool('rota')} icon={Route}>
          Rota
        </ToolChip>
        <ToolChip active={tool === 'calor'} onClick={() => pickTool('calor')} icon={Flame}>
          Calor
        </ToolChip>
        <ToolChip active={tool === 'encontrados'} onClick={() => pickTool('encontrados')} icon={CircleCheck}>
          Encontrados
        </ToolChip>
      </div>

      {showHint && (
        <div className="relative rounded-xl border bg-muted/40 p-3 pr-8 text-xs text-muted-foreground">
          <button type="button" aria-label="Fechar dica" onClick={dismissHint} className="absolute right-2 top-2">
            <X className="size-4" />
          </button>
          <p className="mb-1 font-medium text-foreground">Como usar o mapa</p>
          <ul className="space-y-0.5">
            <li>
              <b>Categorias</b>: escolha o que aparece (armas, cartas, lojas…). Toque num ponto para marcar como encontrado.
            </li>
            <li>
              <b>Estou aqui</b>: toque no mapa onde você está no jogo.
            </li>
            <li>
              <b>Perto de mim</b>: lista o que falta mais perto da sua posição.
            </li>
            <li>
              <b>Rota</b>: monta um caminho passando pelos pontos pendentes.
            </li>
            <li>
              <b>Calor</b>: pinta as áreas com mais coisa pendente.
            </li>
            <li>
              <b>Encontrados</b>: lista o que você já marcou, para desmarcar enganos. O olho alterna mostrar /
              transparente / esconder.
            </li>
            <li>
              Em <b>Categorias</b>: presets, tamanho dos pontos e nomes dos bairros. O botão de compartilhar copia um link
              com os filtros.
            </li>
          </ul>
        </div>
      )}

      {/* isolate: os z-index do Leaflet (400–1000) ficam presos aqui e não passam por cima de Sheet/Dialog (z-50). */}
      <div className="relative isolate">
        <div
          ref={containerRef}
          className="h-[calc(100dvh-20rem)] min-h-80 w-full lg:h-[calc(100dvh-13rem)] overflow-hidden rounded-xl border bg-[#2a6f97]"
        />

        {placing && (
          <div className="pointer-events-none absolute inset-x-0 top-2 z-[1000] flex justify-center px-2">
            <span className="pointer-events-auto flex max-w-full items-center gap-2 rounded-full bg-blue-600 py-1 pl-3 pr-1 text-xs font-medium text-white shadow">
              <span className="truncate">
                {pinTarget ? `Toque onde fica “${pinTarget.name}”` : 'Toque onde você está no jogo'}
              </span>
              <button
                type="button"
                aria-label="Cancelar"
                onClick={() => {
                  setPlacing(false)
                  setPinTarget(null)
                }}
                className="rounded-full p-0.5 hover:bg-white/20"
              >
                <X className="size-3.5" />
              </button>
            </span>
          </div>
        )}

        {selected && selectedCat && (
          <div className="absolute inset-x-2 bottom-2 z-[1000] rounded-xl border bg-background/95 p-3 shadow-lg backdrop-blur">
            <div className="flex gap-3">
              {selectedLink?.item.icon ? (
                <Thumb src={selectedLink.item.icon} className="size-16" />
              ) : (
                <img
                  src={MARKER_ICON(selectedCat.subcategory)}
                  alt=""
                  className="size-10 shrink-0"
                  onError={(e) => (e.currentTarget.style.display = 'none')}
                />
              )}
              <div className="min-w-0 flex-1">
                <p className="truncate font-medium">{labelOf(selected)}</p>
                <p className="truncate text-xs text-muted-foreground">
                  {CATEGORY_LABEL[selectedCat.category] ?? humanize(selectedCat.category)} ·{' '}
                  {subcategoryLabel(selectedCat.subcategory)}
                </p>
                {selectedLink?.item.description && (
                  <p className="mt-1 line-clamp-2 text-xs text-muted-foreground">{selectedLink.item.description}</p>
                )}
              </div>
              <button type="button" aria-label="Fechar" onClick={() => setSelected(null)} className="self-start">
                <X className="size-4 text-muted-foreground" />
              </button>
            </div>
            <div className="mt-2 flex gap-2">
              <Button
                size="sm"
                className="flex-1"
                variant={selectedDone ? 'outline' : 'default'}
                onClick={() => toggleMarker(selected)}
              >
                <Check className="size-4" /> {selectedDone ? 'Encontrado ✓' : 'Marcar encontrado'}
              </Button>
              {selectedLink && (
                <Button
                  size="sm"
                  variant="outline"
                  onClick={() => go('progresso', { list: selectedLink.list, q: selectedLink.item.name })}
                >
                  <ListChecks className="size-4" /> {CHECKLIST_META[selectedLink.list].short}
                </Button>
              )}
            </div>
            {selectedMission && (
              <div className="mt-2 flex items-center gap-2 text-xs text-muted-foreground">
                <span className="flex-1">
                  {selectedMissionCustom ? 'Local definido por você.' : (missionStart(selectedMission)?.label ?? 'Local aproximado')}
                </span>
                <Button
                  size="sm"
                  variant="ghost"
                  className="h-7 text-xs"
                  onClick={() => {
                    setPinTarget(selectedMission)
                    setPlacing(true)
                    setSelected(null)
                  }}
                >
                  {selectedMissionCustom ? 'Mudar local' : 'Definir local exato'}
                </Button>
                {selectedMissionCustom && (
                  <Button
                    size="sm"
                    variant="ghost"
                    className="h-7 text-xs text-destructive"
                    onClick={() => {
                      setSelected(null)
                      setMissionPin(selectedMission.slug, null).catch(() => toast.error('Não foi possível remover.'))
                    }}
                  >
                    Remover
                  </Button>
                )}
              </div>
            )}
          </div>
        )}
      </div>

      {tool === 'perto' && (
        <ToolPanel title="Perto de mim" onClose={() => setTool(null)}>
          {!pos ? (
            <p className="text-sm text-muted-foreground">Toque em “Estou aqui” e depois no mapa, onde você está no jogo.</p>
          ) : nearby.length === 0 ? (
            <p className="text-sm text-muted-foreground">Nada pendente nas categorias ligadas.</p>
          ) : (
            <ul className="divide-y">
              {nearby.map((p) => {
                const deg = bearing(pos, p)
                return (
                  <li key={p.row[0]}>
                    <button type="button" className="flex w-full items-center gap-3 py-2 text-left" onClick={() => focusRow(p.row)}>
                      <span
                        className="size-2.5 shrink-0 rounded-full"
                        style={{ background: CATEGORY_COLOR[catOf(p.row).category] ?? '#f59e0b' }}
                      />
                      <span className="min-w-0 flex-1">
                        <span className="block truncate text-sm">{labelOf(p.row)}</span>
                        <span className="block truncate text-xs text-muted-foreground">{subcategoryLabel(catOf(p.row).subcategory)}</span>
                      </span>
                      <span className="flex shrink-0 items-center gap-1 text-xs text-muted-foreground">
                        <Navigation className="size-3.5 text-blue-600" style={{ transform: `rotate(${deg}deg)` }} />
                        {compass(deg)} · {relDistance(p.d)}
                      </span>
                    </button>
                  </li>
                )
              })}
            </ul>
          )}
          <p className="mt-2 text-[11px] text-muted-foreground">
            A posição fica salva neste aparelho. O jogo não informa escala, então a distância é aproximada.
          </p>
        </ToolPanel>
      )}

      {tool === 'rota' && (
        <ToolPanel title="Rota de coleta" onClose={() => setTool(null)}>
          <p className="text-sm text-muted-foreground">
            Caminho curto pelos {pending.length} pontos pendentes das categorias ligadas, saindo{' '}
            {pos ? 'da sua posição' : 'do centro do mapa (marque “Estou aqui” para sair de onde você está)'}.
          </p>
          <div className="mt-2 flex gap-2">
            <Button size="sm" onClick={buildRoute} disabled={pending.length === 0}>
              <Route className="size-4" /> {route ? 'Refazer rota' : 'Gerar rota'}
            </Button>
            {route && (
              <>
                <Button size="sm" variant="outline" onClick={saveRoute}>
                  <Bookmark className="size-4" /> Salvar
                </Button>
                <Button size="sm" variant="outline" onClick={() => setRoute(null)}>
                  Limpar
                </Button>
              </>
            )}
          </div>
          {savedRoutes.length > 0 && (
            <div className="mt-3">
              <p className="mb-1 text-xs font-medium">Rotas salvas</p>
              <ul className="divide-y rounded-lg border">
                {savedRoutes.map((r) => (
                  <li key={r.name} className="flex items-center gap-2 px-2 py-1.5">
                    <button type="button" className="min-w-0 flex-1 text-left" onClick={() => loadRoute(r)}>
                      <span className="block truncate text-sm">{r.name}</span>
                      <span className="block text-[11px] text-muted-foreground">
                        {r.ids.length} paradas · {new Date(r.at).toLocaleDateString('pt-BR')}
                      </span>
                    </button>
                    <Button
                      variant="ghost"
                      size="icon"
                      className="size-7"
                      aria-label={`Apagar rota ${r.name}`}
                      onClick={() =>
                        confirm(`Apagar a rota “${r.name}”?`) && setSavedRoutes((l) => l.filter((x) => x.name !== r.name))
                      }
                    >
                      <Trash2 className="size-3.5" />
                    </Button>
                  </li>
                ))}
              </ul>
            </div>
          )}
          {route && (
            <div className="mt-3 space-y-1">
              <p className="text-xs text-muted-foreground">
                {routeRows.length === 0
                  ? 'Rota concluída! 🎉'
                  : `${routeRows.length} parada(s) restantes${route.capped ? ` · limitado aos ${MAX_ROUTE} mais próximos` : ''}. Marque como encontrado e a rota avança.`}
              </p>
              <ol className="divide-y">
                {routeRows.slice(0, 8).map((r, i) => (
                  <li key={r[0]}>
                    <button type="button" className="flex w-full items-center gap-3 py-1.5 text-left" onClick={() => focusRow(r)}>
                      <span className="flex size-5 shrink-0 items-center justify-center rounded-full bg-pink-500 text-[10px] font-semibold text-white">
                        {i + 1}
                      </span>
                      <span className="min-w-0 flex-1 truncate text-sm">{labelOf(r)}</span>
                      <span className="shrink-0 text-xs text-muted-foreground">{subcategoryLabel(catOf(r).subcategory)}</span>
                    </button>
                  </li>
                ))}
              </ol>
            </div>
          )}
        </ToolPanel>
      )}

      {tool === 'encontrados' && (
        <ToolPanel title={`Encontrados (${foundRows.length})`} onClose={() => setTool(null)}>
          <p className="text-xs text-muted-foreground">
            {catSet.size > 0 ? 'Nas categorias ligadas.' : 'Em todas as categorias.'} Desmarque o que foi marcado por engano.
          </p>
          {foundRows.length === 0 ? (
            <p className="mt-2 text-sm text-muted-foreground">Nada encontrado ainda.</p>
          ) : (
            <ul className="mt-2 max-h-80 divide-y overflow-y-auto">
              {foundRows.slice(0, 200).map((r) => (
                <li key={r[0]} className="flex items-center gap-2 py-1.5">
                  <button type="button" className="flex min-w-0 flex-1 items-center gap-3 text-left" onClick={() => focusRow(r)}>
                    <span
                      className="size-2.5 shrink-0 rounded-full"
                      style={{ background: CATEGORY_COLOR[catOf(r).category] ?? '#f59e0b' }}
                    />
                    <span className="min-w-0 flex-1">
                      <span className="block truncate text-sm">{labelOf(r)}</span>
                      <span className="block truncate text-xs text-muted-foreground">{subcategoryLabel(catOf(r).subcategory)}</span>
                    </span>
                  </button>
                  <Button size="sm" variant="ghost" className="h-7 shrink-0 text-xs" onClick={() => toggleMarker(r)}>
                    Desmarcar
                  </Button>
                </li>
              ))}
            </ul>
          )}
          {foundRows.length > 200 && <p className="mt-1 text-[11px] text-muted-foreground">Mostrando os 200 primeiros.</p>}
        </ToolPanel>
      )}

      {tool === 'calor' && (
        <ToolPanel title="Onde tem mais coisa pendente" onClose={() => setTool(null)}>
          <p className="text-sm text-muted-foreground">
            {heatSource.length} pendentes{' '}
            {prefs.cats.length > 0 ? 'nas categorias ligadas' : 'entre todos os colecionáveis e achados únicos'}. Quanto mais
            vermelho, mais coisa na área.
          </p>
          {hotspots.length > 0 && (
            <ol className="mt-2 divide-y">
              {hotspots.map((h, i) => (
                <li key={i}>
                  <button
                    type="button"
                    className="flex w-full items-center gap-3 py-1.5 text-left text-sm"
                    onClick={() => mapRef.current?.setView([h.center.lat, h.center.lng], 4)}
                  >
                    <Flame className={cn('size-4', i === 0 ? 'text-red-600' : 'text-orange-500')} />
                    <span className="flex-1">Área {i + 1}</span>
                    <span className="text-xs tabular-nums text-muted-foreground">{h.count} pendentes</span>
                  </button>
                </li>
              ))}
            </ol>
          )}
        </ToolPanel>
      )}

      {markers.data && (
        <CategorySheet
          open={filtersOpen}
          onOpenChange={setFiltersOpen}
          categories={markers.data.categories}
          rows={markers.data.markers}
          isDone={isDone}
          links={links}
          prefs={prefs}
          setPrefs={setPrefs}
          zoneLayers={[...new Set(zones.data?.map((z) => z.layer) ?? [])]}
        />
      )}
    </div>
  )
}

function ToolChip({
  active,
  onClick,
  icon: Icon,
  children,
}: {
  active: boolean
  onClick: () => void
  icon: typeof Route
  children: React.ReactNode
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      className={cn(
        'flex shrink-0 items-center gap-1.5 rounded-full border px-3 py-1 text-xs transition-colors',
        active ? 'border-primary bg-primary text-primary-foreground' : 'bg-background text-muted-foreground',
      )}
    >
      <Icon className="size-3.5" />
      {children}
    </button>
  )
}

function ToolPanel({ title, onClose, children }: { title: string; onClose: () => void; children: React.ReactNode }) {
  return (
    <div className="rounded-xl border p-3">
      <div className="mb-1 flex items-center justify-between">
        <p className="text-sm font-medium">{title}</p>
        <button type="button" aria-label="Fechar" onClick={onClose}>
          <X className="size-4 text-muted-foreground" />
        </button>
      </div>
      {children}
    </div>
  )
}

function CategorySheet({
  open,
  onOpenChange,
  categories,
  rows,
  isDone,
  links,
  prefs,
  setPrefs,
  zoneLayers,
}: {
  open: boolean
  onOpenChange: (open: boolean) => void
  categories: MarkerCategory[]
  rows: MarkerRow[]
  isDone: (row: MarkerRow) => boolean
  links: Map<string, { list: ChecklistName }>
  prefs: MapPrefs
  setPrefs: React.Dispatch<React.SetStateAction<MapPrefs>>
  zoneLayers: string[]
}) {
  const [query, setQuery] = useState('')

  // Encontrados por subcategoria (só calcula com o painel aberto).
  const doneByCat = useMemo(() => {
    const out = new Map<number, number>()
    if (!open) return out
    for (const r of rows) if (isDone(r)) out.set(r[3], (out.get(r[3]) ?? 0) + 1)
    return out
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, rows])

  // Quantos pontos de cada subcategoria correspondem a um item de checklist. Explica por que
  // os totais diferem: o mapa conta locais (há spawns repetidos e pontos extras), a checklist conta itens.
  const linkedByCat = useMemo(() => {
    const out = new Map<number, { n: number; list: ChecklistName }>()
    if (!open) return out
    for (const r of rows) {
      const link = links.get(r[0])
      if (!link) continue
      const cur = out.get(r[3])
      out.set(r[3], { n: (cur?.n ?? 0) + 1, list: link.list })
    }
    return out
  }, [open, rows, links])

  const grouped = useMemo(() => {
    const q = norm(query)
    const withIndex = categories
      .map((c, i) => ({ ...c, index: i }))
      .filter(
        (c) =>
          !q ||
          norm(`${c.subcategory} ${subcategoryLabel(c.subcategory)} ${CATEGORY_LABEL[c.category] ?? c.category}`).includes(q),
      )
      .sort((a, b) => subcategoryLabel(a.subcategory).localeCompare(subcategoryLabel(b.subcategory), 'pt-BR'))
    return [...groupBy(withIndex, (c) => c.category)].sort((a, b) =>
      (CATEGORY_LABEL[a[0]] ?? a[0]).localeCompare(CATEGORY_LABEL[b[0]] ?? b[0], 'pt-BR'),
    )
  }, [categories, query])

  const selected = new Set(prefs.cats)
  const desktop = useIsDesktop()

  function setCats(keys: string[], on: boolean) {
    setPrefs((p) => {
      const next = new Set(p.cats)
      for (const k of keys) {
        if (on) next.add(k)
        else next.delete(k)
      }
      return { ...p, cats: [...next] }
    })
  }

  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetContent
        side={desktop ? 'right' : 'bottom'}
        className="max-h-[85dvh] gap-0 overflow-y-auto lg:max-h-none lg:w-[24rem] lg:max-w-[24rem]"
      >
        <SheetHeader>
          <SheetTitle>Categorias do mapa</SheetTitle>
        </SheetHeader>
        <div className="space-y-4 px-4 pb-6">
          <SearchInput value={query} onChange={setQuery} placeholder="Buscar categoria…" />
          <div className="flex gap-2">
            <Button variant="outline" size="sm" onClick={() => setPrefs((p) => ({ ...p, cats: [] }))}>
              Limpar
            </Button>
            <Button variant="outline" size="sm" onClick={() => setPrefs((p) => ({ ...p, cats: DEFAULT_CATS }))}>
              Padrão
            </Button>
            <Button
              variant="outline"
              size="sm"
              disabled={prefs.cats.length === 0}
              onClick={() => {
                const name = prompt('Nome do preset (ex.: "Caça às cartas"):')?.trim()
                if (!name) return
                setPrefs((p) => ({
                  ...p,
                  presets: [{ name, cats: p.cats }, ...p.presets.filter((x) => x.name !== name)].slice(0, 12),
                }))
                toast.success(`Preset “${name}” salvo`)
              }}
            >
              <Bookmark className="size-4" /> Salvar preset
            </Button>
          </div>

          {prefs.presets.length > 0 && (
            <div>
              <p className="mb-2 text-sm font-medium">Presets</p>
              <div className="flex flex-wrap gap-2">
                {prefs.presets.map((pr) => {
                  const active = pr.cats.length === prefs.cats.length && pr.cats.every((c) => selected.has(c))
                  return (
                    <span
                      key={pr.name}
                      className={cn(
                        'flex items-center rounded-full border text-xs',
                        active ? 'border-primary bg-primary text-primary-foreground' : 'text-muted-foreground',
                      )}
                    >
                      <button
                        type="button"
                        className="py-1 pl-3 pr-1"
                        onClick={() => setPrefs((p) => ({ ...p, cats: pr.cats }))}
                      >
                        {pr.name} ({pr.cats.length})
                      </button>
                      <button
                        type="button"
                        aria-label={`Apagar preset ${pr.name}`}
                        className="py-1 pl-1 pr-2"
                        onClick={() =>
                          confirm(`Apagar o preset “${pr.name}”?`) &&
                          setPrefs((p) => ({ ...p, presets: p.presets.filter((x) => x.name !== pr.name) }))
                        }
                      >
                        <X className="size-3" />
                      </button>
                    </span>
                  )
                })}
              </div>
            </div>
          )}

          <div className="space-y-2">
            <p className="text-sm font-medium">Exibição</p>
            <label className="flex items-center gap-3 text-sm">
              <span className="w-28 shrink-0 text-muted-foreground">Tamanho dos pontos</span>
              <input
                type="range"
                min={3}
                max={12}
                step={1}
                value={prefs.size}
                onChange={(e) => setPrefs((p) => ({ ...p, size: Number(e.target.value) }))}
                className="flex-1 accent-primary"
              />
              <span className="w-6 text-right text-xs tabular-nums text-muted-foreground">{prefs.size}</span>
            </label>
            <div className="flex items-center gap-3 text-sm">
              <span className="w-28 shrink-0 text-muted-foreground">Encontrados</span>
              <div className="flex flex-1 gap-1">
                {(['show', 'fade', 'hide'] as const).map((f) => (
                  <button
                    key={f}
                    type="button"
                    onClick={() => setPrefs((p) => ({ ...p, found: f }))}
                    className={cn(
                      'flex-1 rounded-md border px-2 py-1 text-xs',
                      prefs.found === f ? 'border-primary bg-primary text-primary-foreground' : 'text-muted-foreground',
                    )}
                  >
                    {f === 'show' ? 'Mostrar' : f === 'fade' ? 'Transparente' : 'Esconder'}
                  </button>
                ))}
              </div>
            </div>
            <label className="flex items-center gap-3 text-sm">
              <input
                type="checkbox"
                className="size-4 accent-primary"
                checked={prefs.labels}
                onChange={(e) => setPrefs((p) => ({ ...p, labels: e.target.checked }))}
              />
              Nomes dos bairros sobre o mapa
            </label>
          </div>

          {zoneLayers.length > 0 && (
            <div>
              <p className="mb-2 text-sm font-medium">Zonas</p>
              <div className="flex flex-wrap gap-2">
                {[null, ...zoneLayers].map((z) => (
                  <button
                    key={z ?? 'none'}
                    type="button"
                    onClick={() => setPrefs((p) => ({ ...p, zone: z }))}
                    className={cn(
                      'rounded-full border px-3 py-1 text-xs',
                      prefs.zone === z ? 'border-sky-500 bg-sky-500 text-white' : 'text-muted-foreground',
                    )}
                  >
                    {z ? (ZONE_LABEL[z] ?? humanize(z)) : 'Nenhuma'}
                  </button>
                ))}
              </div>
            </div>
          )}

          {grouped.map(([category, cats]) => {
            const allOn = cats.every((c) => selected.has(c.key))
            return (
              <div key={category}>
                <div className="mb-1 flex items-center justify-between">
                  <p className="flex items-center gap-2 text-sm font-medium">
                    <span className="size-3 rounded-full" style={{ background: CATEGORY_COLOR[category] ?? '#f59e0b' }} />
                    {CATEGORY_LABEL[category] ?? humanize(category)}
                  </p>
                  <button
                    type="button"
                    className="text-xs text-primary"
                    onClick={() => setCats(cats.map((c) => c.key), !allOn)}
                  >
                    {allOn ? 'Nenhum' : 'Todos'}
                  </button>
                </div>
                <div className="divide-y rounded-lg border">
                  {cats.map((c) => (
                    <label key={c.key} className="flex items-center gap-3 px-3 py-2 text-sm">
                      <input
                        type="checkbox"
                        className="size-4 accent-primary"
                        checked={selected.has(c.key)}
                        onChange={(e) => setCats([c.key], e.target.checked)}
                      />
                      <img
                        src={MARKER_ICON(c.subcategory)}
                        alt=""
                        loading="lazy"
                        className="size-5"
                        onError={(e) => (e.currentTarget.style.visibility = 'hidden')}
                      />
                      <span className="min-w-0 flex-1">
                        <span className="block truncate">{subcategoryLabel(c.subcategory)}</span>
                        {(() => {
                          const linked = linkedByCat.get(c.index)
                          if (!linked || c.category === 'missions') return null
                          return (
                            <span className="block truncate text-[11px] text-muted-foreground">
                              {linked.n === c.count
                                ? `todos na checklist de ${CHECKLIST_META[linked.list].label}`
                                : `${linked.n} na checklist de ${CHECKLIST_META[linked.list].label} · ${c.count - linked.n} só no mapa`}
                            </span>
                          )
                        })()}
                      </span>
                      <span className="text-right text-xs tabular-nums text-muted-foreground">
                        {doneByCat.get(c.index) ? `${doneByCat.get(c.index)}/` : ''}
                        {c.count}
                        <span className="block text-[10px]">{c.count === 1 ? 'local' : 'locais'}</span>
                      </span>
                    </label>
                  ))}
                </div>
              </div>
            )
          })}
        </div>
      </SheetContent>
    </Sheet>
  )
}
