import { useMemo } from 'react'
import { useChecklists, useDatabase, useMarkers, type MarkersData, type Pin } from './data'
import { MAP_SIZE } from './geo'

export interface VehicleSpots {
  /** Bairro com mais pontos conhecidos (null se longe de qualquer bairro conhecido). */
  area: string | null
  /** Quantos pontos fixos a fonte conhece para o veículo e suas variantes. */
  count: number
  /** Valor para `?focus=` do mapa: um ponto dentro da área principal. */
  focus: string
}

/** Longe disso do bairro mais próximo, não arriscamos um nome. */
const MAX_AREA_DIST = MAP_SIZE * 0.06

/** Categorias cujos nomes terminam no bairro ("Xero Food Mart - Grassrivers"). Outras usam o sufixo para cor/variante. */
const AREA_CATEGORIES = new Set([
  'points-of-interest/atm',
  'points-of-interest/bus-stop',
  'points-of-interest/kiosk',
  'vehicles/gas-station',
  'illegal-operations/cctv',
])

/** Bairros a partir dos nomes dos marcadores. Sufixos de uma letra ("ATM - A") são só numeração. */
function areaAnchors({ categories, markers }: MarkersData) {
  const anchors: { lat: number; lng: number; name: string }[] = []
  for (const m of markers) {
    const key = categories[m[3]]?.key ?? ''
    if (!key.startsWith('stores/') && !AREA_CATEGORIES.has(key)) continue
    const i = m[4].lastIndexOf(' - ')
    if (i < 0) continue
    const name = m[4].slice(i + 3).trim()
    if (name.length > 2) anchors.push({ lat: m[1], lng: m[2], name })
  }
  return anchors
}

function nearestArea(anchors: ReturnType<typeof areaAnchors>, lat: number, lng: number) {
  let best: string | null = null
  let bestD = MAX_AREA_DIST
  for (const a of anchors) {
    const d = Math.hypot(a.lat - lat, a.lng - lng)
    if (d < bestD) {
      bestD = d
      best = a.name
    }
  }
  return best
}

/**
 * Onde encontrar cada veículo (por slug do banco de dados). A fonte só traz pontos fixos —
 * veículos "standout" e variantes (looks) — então não cobre o trânsito aleatório.
 */
export function useVehicleSpots() {
  const db = useDatabase()
  const checklists = useChecklists()
  const markers = useMarkers()

  return useMemo(() => {
    const result = new Map<string, VehicleSpots>()
    if (!db.data || !checklists.data || !markers.data) return result

    const pins = new Map<string, Pin>()
    for (const item of checklists.data.vehicles) if (item.pin) pins.set(item.slug, item.pin)
    const anchors = areaAnchors(markers.data)

    for (const e of db.data.entries.vehicles ?? []) {
      const looks = Array.isArray(e.looks) ? (e.looks as { slug?: string }[]) : []
      const slugs = new Set([e.slug, ...looks.map((l) => l.slug).filter((s): s is string => !!s)])
      const found = [...slugs].map((s) => pins.get(s)).filter((p): p is Pin => !!p)
      if (!found.length) continue

      const byArea = new Map<string | null, Pin[]>()
      for (const p of found) {
        const area = nearestArea(anchors, p[0], p[1])
        byArea.set(area, [...(byArea.get(area) ?? []), p])
      }
      // Área com mais pontos; empate ou sem nome perde para uma com nome.
      const [area, areaPins] = [...byArea].sort((a, b) => b[1].length - a[1].length || (a[0] ? -1 : 1))[0]
      const p = areaPins[0]
      result.set(e.slug, { area, count: found.length, focus: p[2] ?? `${p[0]},${p[1]}` })
    }
    return result
  }, [db.data, checklists.data, markers.data])
}
