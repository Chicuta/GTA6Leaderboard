# gta6-extractor

Extrai os dados de GTA 6 do MetaForge (uso pessoal) pelo endpoint interno do SvelteKit (`<página>/__data.json`) e salva em JSON local.

## Uso

```bash
npm install
npm run extract          # só listas (~45 requisições, ~30s)
npm run extract:full     # + ~2.000 páginas de detalhe + ~2.200 fotos/ícones (~10 min)
node extract.mjs --tiles=5           # + tiles do mapa (dia e noite) até o zoom 5
node extract.mjs --details --force   # refaz ignorando o cache
```

### Publicar no app (../web)

```bash
npm run extract      # atualiza data/
npm run build:web    # compacta para ../web/public/gta6/*.json
cd ../web && npm run deploy
```

O progresso de cada pessoa fica no Firestore (`progress/{uid}`) e não é afetado por re-extrações.

Para ver o exemplo do mapa: `npx serve .` e abra `/map-example.html`.

O script retoma de onde parou: detalhes e imagens já baixados são pulados, a não ser que você passe `--force`.

## Saída (`data/`)

| Arquivo | Conteúdo |
|---|---|
| `lists/weapons-legendary.json` | 130 armas lendárias + pins/markers do mapa |
| `lists/vehicles-checklist.json` | 314 veículos do checklist + 376 markers |
| `lists/missions.json` | 195 missões |
| `lists/collections.json` | 1.030 colecionáveis + 1.000 markers |
| `lists/compare.json` | 560 veículos + 203 armas, com `stats` |
| `lists/safe-codes.json` | 117 códigos de cofre + 108 markers |
| `lists/cheats.json` | 62 cheats |
| `lists/achievements.json` | 55 conquistas |
| `lists/db-<categoria>.json` | 22 categorias do database, já com todas as páginas juntas em `entries` (cada entry ganha `url`) |
| `lists/news.json`, `patch-notes.json`, `editions.json` | notícias, patches, edições |
| `details/<categoria>/<slug>.json` | página de detalhe (`entry`, `mods`, `looks`, `pins`, `refs`...) |
| `images/gta-6/...` | ícones `.webp` (mesmo caminho do campo `icon`) |
| `map/markers.json` | **todos os 8.920 marcadores** do mapa (`id`, `lat`, `lng`, `category`, `subcategory`, `instanceName`) |
| `map/item-pins.json` | `slug do item → [{id, lat, lng}]`: liga item ↔ marcador (≈1.400 itens) |
| `map/zones.json` | 548 polígonos (áreas de pesca, caça etc.) |
| `images/gta-6/map-icons/<subcategory>.webp` | ícones dos marcadores (com `--images`) |
| `tiles/leonida-{day,night}/{z}/{x}_{y}.webp` | imagem de fundo do mapa (com `--tiles`) |
| `index.json` | data da extração + contagens |

## Mapa

- **Foto do popup**: é o próprio `icon` do item (`gta-6/progress/...webp`). Para achar o item de um marcador, use o `item-pins.json` (marker `id` → slug) e depois busque o item nas listas.
- **Coordenadas**: `lat`/`lng` são pixels do mapa (0–44115), com y para baixo. No Leaflet, use o mesmo CRS do site:

  ```js
  const CRS = L.extend({}, L.CRS.Simple, {
    transformation: new L.Transformation(1 / 173, 0, 1 / 173, 0),
  });
  L.tileLayer('.../leonida-day/{z}/{x}_{y}.webp', { tileSize: 256, maxNativeZoom: 8, noWrap: true,
    bounds: [[0, 0], [44115, 44115]] });
  ```
- **Tiles**: zoom 0–8, grade 2^z × 2^z de 256px. Zoom 8 sozinho tem 65 mil tiles por variante, então baixe até 5 ou 6 e, acima disso, use o CDN (`maxNativeZoom` no Leaflet faz o upscale). Quando o site atualizar o mapa, a pasta `20261119` muda (`TILES_VERSION` no script).
- 20 subcategorias não têm ícone próprio no CDN (`unique-weapon`, `loot`, `street-food`...). O exemplo usa um ponto colorido no lugar.

Imagem de um item: `https://static.metaforge.app/<item.icon>`, ou `data/images/<item.icon>` se você rodou com `--images`.

## Observações

- Não é uma API oficial. Se o site mudar, ajuste `fetchPage()` (ele pega o último nó com `data` da resposta).
- O site responde 403 sem `User-Agent`, por isso o script envia um.
- Paginação do database: `?page=N` depois do `__data.json`.
- Seja gentil com o servidor: `CONCURRENCY = 3` e `DELAY_MS = 350` já estão no topo do arquivo. Rode a extração completa só de vez em quando (ex.: depois de um patch).
- Os marcadores do mapa interativo (`/gta-6/map/leonida`) não vêm no `__data.json`. As coordenadas que existem estão em `pins`/`markers` dos checklists e dos safe-codes.
