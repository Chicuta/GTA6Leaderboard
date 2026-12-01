// Gera favicon e ícones do PWA: pino de mapa com check, fundo pôr do sol.
// Rode com: npm run icons
import { writeFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { dirname, resolve } from 'node:path'
import { Resvg } from '@resvg/resvg-js'

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..')

function master({ scale = 1 } = {}) {
  return `<svg xmlns="http://www.w3.org/2000/svg" width="64" height="64" viewBox="0 0 64 64">
  <defs>
    <linearGradient id="g" x1="0" y1="0" x2="0" y2="1">
      <stop offset="0" stop-color="#7c3aed"/>
      <stop offset="0.6" stop-color="#ec4899"/>
      <stop offset="1" stop-color="#f97316"/>
    </linearGradient>
  </defs>
  <rect width="64" height="64" fill="url(#g)"/>
  <g transform="translate(32 32) scale(${scale}) translate(-32 -32)">
    <path d="M32 10c-9.4 0-17 7.4-17 16.6C15 39 32 54 32 54s17-15 17-27.4C49 17.4 41.4 10 32 10z" fill="#ffffff"/>
    <path d="M24.5 27l5.2 5.2 9.8-10" fill="none" stroke="#db2777" stroke-width="4.5" stroke-linecap="round" stroke-linejoin="round"/>
  </g>
</svg>`
}

function render(svg, size, out) {
  const png = new Resvg(svg, { fitTo: { mode: 'width', value: size } }).render().asPng()
  writeFileSync(resolve(root, 'public', out), png)
  console.log(`✓ ${out} (${size}px)`)
}

writeFileSync(resolve(root, 'public', 'favicon.svg'), master())
render(master(), 192, 'pwa-192x192.png')
render(master(), 512, 'pwa-512x512.png')
render(master({ scale: 0.78 }), 512, 'maskable-512x512.png')
render(master(), 180, 'apple-touch-icon.png')
