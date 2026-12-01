import { useMemo } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { toast } from 'sonner'
import { deleteField, doc, getDoc, setDoc } from 'firebase/firestore'
import { auth, db } from '@/lib/firebase'
import { missionPtName, useMissionNames } from './missionNames'

/**
 * Dados do módulo GTA 6.
 * - Dados do jogo: JSON estáticos em /gta6 (gerados por gta6/gta6-extractor/build-web.mjs).
 * - Progresso pessoal: API /gta6/progress (Firestore, 1 doc por usuário).
 */

// ---------------------------------------------------------------------------
// Tipos dos dados estáticos
// ---------------------------------------------------------------------------

/** [lat, lng, markerId] — coordenadas em pixels do mapa (0..44115). */
export type Pin = [number, number, string | null]

export interface ChecklistItem {
  slug: string
  /** Missões: nome em português quando preenchido (ver useChecklists). */
  name: string
  /** Missões: nome original em inglês, só quando `name` foi traduzido. */
  nameEn?: string
  icon?: string
  group?: string
  sub?: string
  section?: string
  description?: string
  edition?: string
  pin?: Pin
  /** Missões secundárias: ponto do contato que oferece a missão (local aproximado). */
  contactPin?: Pin
  /** Missões: centro do bairro/lugar citado na descrição (local aproximado). */
  areaPin?: Pin
  area?: string
  // conquistas
  order?: number
  gamerscore?: number
  trophy?: string
  secret?: boolean
  guides?: (string | { title: string; url: string })[]
  // cofres
  code?: string
  kind?: string
  place?: string
  reported?: boolean
}

export type ChecklistName = 'weapons' | 'vehicles' | 'missions' | 'collections' | 'achievements' | 'safes'
export type Checklists = Record<ChecklistName, ChecklistItem[]>

export interface MarkerCategory {
  key: string
  category: string
  subcategory: string
  count: number
}
/** [id, lat, lng, categoryIndex, name] */
export type MarkerRow = [string, number, number, number, string]
export interface MarkersData {
  categories: MarkerCategory[]
  markers: MarkerRow[]
}

export interface Zone {
  layer: string
  name: string
  polygon: [number, number][]
}

export interface DbCategory {
  tab: string
  cover: string | null
  subs: string[]
  count: number
}
export type DbEntry = { slug: string; name: string; icon?: string; subcategory?: string; description?: string; url?: string } & Record<
  string,
  unknown
>
export interface DatabaseData {
  categories: DbCategory[]
  entries: Record<string, DbEntry[]>
}

export interface CompareItem {
  slug: string
  name: string
  icon?: string
  group?: string
  manufacturer?: string
  standout?: boolean
  stats?: Record<string, number | null>
  specs?: Record<string, unknown>
  attachments?: number
}
export interface CompareData {
  vehicles: CompareItem[]
  weapons: CompareItem[]
}

export interface ExtrasData {
  cheats: { slug: string; name: string; group?: string; code?: string; unlock?: string; description?: string }[]
  news: { slug: string; title: string; date: string; tags?: string[]; image?: string; blurb?: string; url: string }[]
  patches: { title: string; date: string; platforms?: string[]; url: string }[]
  latestPatch: { title: string; date: string; html: string } | null
  updates?: { version: string; date: string; ps5?: string; xbox?: string; summary?: string }[]
  editions: { slug: string; name: string; icon?: string; price_usd?: number; description?: string; includes?: string[] }[]
}

interface Meta {
  extractedAt: string
  source: string
}

// ---------------------------------------------------------------------------
// Carregamento
// ---------------------------------------------------------------------------

const CDN = 'https://static.metaforge.app/'
export const img = (path?: string | null) => (!path ? undefined : path.startsWith('http') ? path : CDN + path)
export const TILE_URL = (variant: 'day' | 'night') =>
  `${CDN}gta-6/map/tiles/20261119/leonida-${variant}/{z}/{x}_{y}.webp`
export const MARKER_ICON = (subcategory: string) => `${CDN}gta-6/map-icons/${subcategory}.webp`
export const SOURCE_URL = (path: string) => `https://metaforge.app${path}`

export function useGtaMeta() {
  return useQuery({
    queryKey: ['gta6', 'static', 'meta'],
    queryFn: async () => {
      const res = await fetch('/gta6/meta.json', { cache: 'no-cache' })
      if (!res.ok) throw new Error('Dados do GTA 6 não encontrados')
      return (await res.json()) as Meta
    },
    staleTime: 10 * 60_000,
  })
}

/** Os arquivos grandes usam a data da extração como versão (cache do navegador). */
function useStatic<T>(name: string) {
  const meta = useGtaMeta()
  const version = meta.data?.extractedAt
  return useQuery({
    queryKey: ['gta6', 'static', name, version],
    enabled: !!version,
    queryFn: async () => {
      const res = await fetch(`/gta6/${name}.json?v=${encodeURIComponent(version!)}`)
      if (!res.ok) throw new Error(`Falha ao carregar ${name}`)
      return (await res.json()) as T
    },
    staleTime: Infinity,
    gcTime: 30 * 60_000,
  })
}

/**
 * Checklists com o nome das missões em português: o que algum jogador editou no app
 * tem prioridade; senão, a tradução sugerida (missionNames.pt-BR.json). `name` vira o
 * nome em pt-BR e `nameEn` guarda o original — todas as telas e a busca usam os dois.
 */
export function useChecklists() {
  const query = useStatic<Checklists>('checklists')
  const names = useMissionNames()
  const data = useMemo(() => {
    if (!query.data) return query.data
    return {
      ...query.data,
      missions: query.data.missions.map((m) => {
        const pt = missionPtName(m.slug, names)
        return pt && pt !== m.name ? { ...m, name: pt, nameEn: m.name } : m
      }),
    }
  }, [query.data, names])
  return { ...query, data } as typeof query
}
export const useMarkers = () => useStatic<MarkersData>('markers')
export const useZones = () => useStatic<Zone[]>('zones')
export const useDatabase = () => useStatic<DatabaseData>('database')
export const useCompare = () => useStatic<CompareData>('compare')
export const useExtras = () => useStatic<ExtrasData>('extras')

// ---------------------------------------------------------------------------
// Progresso (Firestore: progress/{uid} = { lists: { <lista>: { <chave>: true } }, updated_at })
// Cada conta só lê e grava o próprio documento (firestore.rules).
// ---------------------------------------------------------------------------

export type ProgressList = ChecklistName | 'markers' | 'favorites' | 'garage' | 'arsenal' | 'pins' | 'seen' | 'got' | 'mapcats' | 'cheats'
export const PROGRESS_LISTS: ProgressList[] = [
  'weapons',
  'vehicles',
  'missions',
  'collections',
  'achievements',
  'safes',
  'markers',
  'favorites',
  'garage',
  'arsenal',
  'pins',
  'seen',
  'got',
  'mapcats',
  'cheats',
]

interface ProgressResponse {
  lists: Record<ProgressList, string[]>
  updated_at: string | null
}

const PROGRESS_KEY = ['gta6', 'progress']
const KEY_RE = /^[A-Za-z0-9_-]{1,128}$/

function progressRef() {
  const uid = auth.currentUser?.uid
  if (!uid) throw new Error('Sem login')
  return doc(db, 'progress', uid)
}

type ProgressDoc = { lists?: Partial<Record<ProgressList, Record<string, boolean>>>; updated_at?: string }

async function fetchProgress(): Promise<ProgressResponse> {
  const snap = await getDoc(progressRef())
  const data = (snap.data() ?? {}) as ProgressDoc
  const lists = {} as Record<ProgressList, string[]>
  for (const name of PROGRESS_LISTS) lists[name] = Object.keys(data.lists?.[name] ?? {})
  return { lists, updated_at: data.updated_at ?? null }
}

async function writeProgress(list: ProgressList, keys: string[], done: boolean) {
  const valid = keys.filter((k) => KEY_RE.test(k))
  for (let i = 0; i < valid.length; i += 500) {
    const entries = Object.fromEntries(valid.slice(i, i + 500).map((k) => [k, done ? true : deleteField()]))
    // set+merge cria o documento se ainda não existir.
    await setDoc(progressRef(), { lists: { [list]: entries }, updated_at: new Date().toISOString() }, { merge: true })
  }
}

/** Grava listas inteiras de uma vez (importar backup). Soma ao que já existe. */
export async function importProgress(lists: Partial<Record<string, string[]>>) {
  let total = 0
  for (const name of PROGRESS_LISTS) {
    const keys = Array.isArray(lists[name]) ? lists[name].filter((k) => typeof k === 'string' && KEY_RE.test(k)) : []
    if (keys.length === 0) continue
    await writeProgress(name, keys, true)
    total += keys.length
  }
  return total
}

export function useProgress() {
  const query = useQuery({
    queryKey: [...PROGRESS_KEY, auth.currentUser?.uid],
    queryFn: fetchProgress,
    staleTime: 60_000,
  })
  const sets = useMemo(() => {
    const out = {} as Record<ProgressList, Set<string>>
    for (const name of PROGRESS_LISTS) out[name] = new Set(query.data?.lists[name] ?? [])
    return out
  }, [query.data])
  return { ...query, sets }
}

export function useToggleProgress() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: async ({ list, keys, done }: { list: ProgressList; keys: string[]; done: boolean }) => {
      await writeProgress(list, keys, done)
    },
    // Atualiza na hora; se a API falhar, volta ao estado anterior.
    onMutate: async ({ list, keys, done }) => {
      await queryClient.cancelQueries({ queryKey: PROGRESS_KEY })
      const key = [...PROGRESS_KEY, auth.currentUser?.uid]
      const previous = queryClient.getQueryData<ProgressResponse>(key)
      const base = previous ?? { lists: {} as ProgressResponse['lists'], updated_at: null }
      const current = new Set(base.lists[list] ?? [])
      for (const k of keys) {
        if (done) current.add(k)
        else current.delete(k)
      }
      queryClient.setQueryData<ProgressResponse>(key, {
        ...base,
        lists: { ...base.lists, [list]: [...current] },
      })
      return { previous, key }
    },
    onError: (_err, _vars, context) => {
      if (context?.previous) queryClient.setQueryData(context.key, context.previous)
    },
  })
}

/**
 * Marca/desmarca e mostra um aviso com "Desfazer". Só desfaz o que de fato mudou
 * (num "marcar grupo inteiro", os itens que já estavam marcados continuam marcados).
 */
export function useToggleWithUndo() {
  const toggle = useToggleProgress()
  const { sets } = useProgress()
  return (list: ProgressList, keys: string[], done: boolean, label?: string) => {
    const changed = keys.filter((k) => sets[list].has(k) !== done)
    if (changed.length === 0) return
    const onError = () => toast.error('Não foi possível salvar. Tente de novo.')
    toggle.mutate({ list, keys: changed, done }, { onError })
    const what = label ?? (changed.length === 1 ? '1 item' : `${changed.length} itens`)
    toast(`${done ? 'Marcado' : 'Desmarcado'}: ${what}`, {
      duration: 4000,
      action: { label: 'Desfazer', onClick: () => toggle.mutate({ list, keys: changed, done: !done }, { onError }) },
    })
  }
}

// ---------------------------------------------------------------------------
// Locais de missão definidos pelo usuário (lista "pins": "<slug>__<lat>_<lng>")
// ---------------------------------------------------------------------------

export function parsePins(keys: Iterable<string>) {
  const out = new Map<string, Pin>()
  for (const key of keys) {
    const i = key.lastIndexOf('__')
    if (i <= 0) continue
    const [lat, lng] = key.slice(i + 2).split('_').map(Number)
    if (Number.isFinite(lat) && Number.isFinite(lng)) out.set(key.slice(0, i), [lat, lng, null])
  }
  return out
}

export const pinKey = (slug: string, lat: number, lng: number) => `${slug}__${Math.round(lat)}_${Math.round(lng)}`

/** Id do marcador "virtual" que representa no mapa o local que o usuário deu a uma missão. */
export const missionMarkerId = (slug: string) => `mission:${slug}`

/**
 * Onde a missão começa: local que você definiu (exato) > ponto do contato > bairro citado
 * na descrição (os dois últimos são aproximados — a fonte não traz local por missão).
 */
export function missionStart(item: ChecklistItem, custom?: Pin): { pin: Pin; approx: boolean; label: string } | null {
  if (custom) return { pin: custom, approx: false, label: 'Local definido por você' }
  if (item.contactPin) return { pin: item.contactPin, approx: true, label: 'Aproximado: onde fica o contato' }
  if (item.areaPin) return { pin: item.areaPin, approx: true, label: `Aproximado: ${item.area ?? 'bairro citado'}` }
  return null
}

/** Grava (ou troca) o local de uma missão; `null` remove. */
export function useSetMissionPin() {
  const toggle = useToggleProgress()
  const { sets } = useProgress()
  return async (slug: string, at: { lat: number; lng: number } | null) => {
    const old = [...sets.pins].filter((k) => k.startsWith(`${slug}__`))
    if (old.length) await toggle.mutateAsync({ list: 'pins', keys: old, done: false })
    if (at) await toggle.mutateAsync({ list: 'pins', keys: [pinKey(slug, at.lat, at.lng)], done: true })
  }
}

/** Missões da história em ordem (sem a lista de "Objectives", que não é linear). */
export const storyLine = (missions: ChecklistItem[]) =>
  missions.filter((m) => m.section === 'story' && m.group !== 'Objectives')

export function useResetProgress() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: (list: ProgressList) =>
      setDoc(progressRef(), { lists: { [list]: deleteField() }, updated_at: new Date().toISOString() }, { merge: true }),
    onSettled: () => queryClient.invalidateQueries({ queryKey: PROGRESS_KEY }),
  })
}

// ---------------------------------------------------------------------------
// Feed de novidades (doc público meta/gta6_feed; vazio até existir um vigia que o atualize)
// ---------------------------------------------------------------------------

export interface Gta6Feed {
  news: { slug: string; title: string; date: string; image: string | null; blurb: string | null; url: string }[]
  patches: { id: string; title: string; date: string; url: string }[]
  updates: { version: string; date: string; summary: string | null }[]
  latest_patch: { title: string; date: string; html: string } | null
  checked_at: string
  changed_at: string | null
  last_error: string | null
}

const FEED_KEY = ['gta6', 'feed']

export function useGtaFeed() {
  return useQuery({
    queryKey: FEED_KEY,
    queryFn: async () => {
      try {
        return ((await getDoc(doc(db, 'meta', 'gta6_feed'))).data() as Gta6Feed | undefined) ?? null
      } catch {
        return null
      }
    },
    staleTime: 10 * 60_000,
  })
}


// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

export const CHECKLIST_META: Record<ChecklistName, { label: string; short: string }> = {
  weapons: { label: 'Armas lendárias', short: 'Armas' },
  vehicles: { label: 'Veículos de destaque', short: 'Veículos' },
  missions: { label: 'Missões', short: 'Missões' },
  collections: { label: 'Colecionáveis', short: 'Coleção' },
  achievements: { label: 'Conquistas', short: 'Conquistas' },
  safes: { label: 'Cofres', short: 'Cofres' },
}
export const CHECKLIST_ORDER: ChecklistName[] = ['missions', 'collections', 'vehicles', 'weapons', 'achievements', 'safes']

export const SECTION_LABEL: Record<string, string> = {
  story: 'História',
  side: 'Secundárias',
  standouts: 'Destaques',
  wyman: 'Wyman',
  cards: 'Cartas',
  waink: 'Waink',
}

/** marcador do mapa → item de checklist (para marcar a mesma coisa nos dois lugares). */
export function useMarkerLinks(checklists?: Checklists) {
  return useMemo(() => {
    const map = new Map<string, { list: ChecklistName; item: ChecklistItem }>()
    if (!checklists) return map
    for (const list of CHECKLIST_ORDER) {
      for (const item of checklists[list]) {
        const id = item.pin?.[2]
        if (id) map.set(id, { list, item })
      }
    }
    return map
  }, [checklists])
}

/** "cards-vice-city-flamingos" → "Cards vice city flamingos" */
export const humanize = (s: string) => {
  const t = s.replace(/[-_]+/g, ' ').trim()
  return t.charAt(0).toUpperCase() + t.slice(1)
}

export const pct = (done: number, total: number) => (total ? Math.round((done / total) * 100) : 0)

export function groupBy<T>(items: T[], key: (item: T) => string) {
  const map = new Map<string, T[]>()
  for (const item of items) {
    const k = key(item)
    const list = map.get(k)
    if (list) list.push(item)
    else map.set(k, [item])
  }
  return map
}

/** Remove acentos e caixa para busca. */
export const norm = (s: string) =>
  s
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
