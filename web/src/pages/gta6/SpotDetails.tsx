import { MapPin } from 'lucide-react'
import { Button } from '@/components/ui/button'
import type { VehicleSpots } from './spots'

/** "Onde encontrar" do veículo, mostrado embaixo da foto grande. */
export function SpotDetails({ spot, onMap }: { spot?: VehicleSpots; onMap: (focus: string) => void }) {
  if (!spot) {
    return (
      <p className="px-2 pb-1 text-xs text-muted-foreground">
        Sem ponto fixo conhecido — este aparece no trânsito, sem local definido na fonte.
      </p>
    )
  }
  return (
    <div className="flex items-center gap-2 px-2 pb-1">
      <MapPin className="size-4 shrink-0 text-sky-500" />
      <p className="min-w-0 flex-1 text-sm">
        {spot.area ? (
          <>
            Mais encontrado em <span className="font-medium">{spot.area}</span>
          </>
        ) : (
          'Encontrado em área remota'
        )}
        <span className="block text-xs text-muted-foreground">
          {spot.count === 1 ? '1 ponto conhecido' : `${spot.count} pontos conhecidos`} (ele ou variantes)
        </span>
      </p>
      <Button size="sm" variant="outline" onClick={() => onMap(spot.focus)}>
        Ver no mapa
      </Button>
    </div>
  )
}
