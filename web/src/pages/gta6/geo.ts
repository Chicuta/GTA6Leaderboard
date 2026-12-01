/**
 * Geometria do mapa de Leonida. Coordenadas em pixels do mapa (0..44115),
 * y para baixo (lat = y, lng = x), como no MetaForge.
 */

export type Point = { lat: number; lng: number }

export const MAP_SIZE = 44115

export const dist = (a: Point, b: Point) => Math.hypot(a.lat - b.lat, a.lng - b.lng)

const COMPASS = ['N', 'NE', 'L', 'SE', 'S', 'SO', 'O', 'NO'] as const

/** Ângulo em graus (0 = norte/para cima, sentido horário) de `from` para `to`. */
export function bearing(from: Point, to: Point) {
  // y cresce para baixo: norte é -lat.
  const deg = (Math.atan2(to.lng - from.lng, -(to.lat - from.lat)) * 180) / Math.PI
  return (deg + 360) % 360
}

export const compass = (deg: number) => COMPASS[Math.round(deg / 45) % 8]

/** Distância relativa ao mapa, em texto curto (o jogo não expõe a escala real). */
export function relDistance(d: number) {
  const share = d / MAP_SIZE
  if (share < 0.02) return 'colado'
  if (share < 0.06) return 'perto'
  if (share < 0.15) return 'médio'
  return 'longe'
}

/** Os `n` pontos mais próximos de `origin`. */
export function nearest<T extends Point>(origin: Point, points: T[], n: number): (T & { d: number })[] {
  return points
    .map((p) => ({ ...p, d: dist(origin, p) }))
    .sort((a, b) => a.d - b.d)
    .slice(0, n)
}

/**
 * Rota curta passando por todos os pontos, saindo de `start`:
 * vizinho mais próximo + melhoria 2-opt (bom o bastante para ~200 pontos).
 */
export function planRoute<T extends Point>(start: Point, points: T[], maxStops = 200): T[] {
  if (points.length === 0) return []
  // Muitos pontos: fica com os mais próximos do início para a rota ser jogável.
  const pool = points.length > maxStops ? nearest(start, points, maxStops) : points.slice()

  // 1) vizinho mais próximo
  const route: T[] = []
  const left = new Set(pool.map((_, i) => i))
  let cur: Point = start
  while (left.size) {
    let best = -1
    let bestD = Infinity
    for (const i of left) {
      const d = dist(cur, pool[i])
      if (d < bestD) {
        bestD = d
        best = i
      }
    }
    left.delete(best)
    route.push(pool[best])
    cur = pool[best]
  }

  // 2) 2-opt: inverte trechos enquanto isso encurtar o caminho (início fixo, fim livre).
  const path: Point[] = [start, ...route]
  let improved = true
  let guard = 0
  while (improved && guard++ < 50) {
    improved = false
    for (let i = 1; i < path.length - 1; i++) {
      for (let k = i + 1; k < path.length; k++) {
        const a = path[i - 1]
        const b = path[i]
        const c = path[k]
        const d = path[k + 1]
        const before = dist(a, b) + (d ? dist(c, d) : 0)
        const after = dist(a, c) + (d ? dist(b, d) : 0)
        if (after + 1e-6 < before) {
          const rev = path.slice(i, k + 1).reverse()
          path.splice(i, rev.length, ...rev)
          improved = true
        }
      }
    }
  }
  return path.slice(1) as T[]
}

export function routeLength(start: Point, route: Point[]) {
  let total = 0
  let cur = start
  for (const p of route) {
    total += dist(cur, p)
    cur = p
  }
  return total
}

/** Conta pontos por célula de uma grade `size`×`size` sobre o mapa. */
export function heatGrid(points: Point[], size = 28) {
  const cell = MAP_SIZE / size
  const counts = new Map<string, number>()
  for (const p of points) {
    const r = Math.min(size - 1, Math.max(0, Math.floor(p.lat / cell)))
    const c = Math.min(size - 1, Math.max(0, Math.floor(p.lng / cell)))
    const key = `${r},${c}`
    counts.set(key, (counts.get(key) ?? 0) + 1)
  }
  const cells = [...counts].map(([key, count]) => {
    const [r, c] = key.split(',').map(Number)
    return {
      count,
      bounds: [
        [r * cell, c * cell],
        [(r + 1) * cell, (c + 1) * cell],
      ] as [[number, number], [number, number]],
      center: { lat: (r + 0.5) * cell, lng: (c + 0.5) * cell },
    }
  })
  const max = cells.reduce((m, c) => Math.max(m, c.count), 0)
  return { cells, max }
}
