// Gera os ícones PNG do PWA a partir de scripts/icon-source.svg usando o Chromium do Playwright.
// Uso: npm run icons
import { readFile, writeFile } from 'node:fs/promises'
import { createRequire } from 'node:module'

// Playwright vem pré-instalado no ambiente (require funciona de qualquer pasta).
const { chromium } = createRequire(import.meta.url)('playwright')

const source = await readFile(new URL('./icon-source.svg', import.meta.url), 'utf8')

const targets = [
  { file: 'pwa-192x192.png', size: 192, scale: 0.86, radius: 0 },
  { file: 'pwa-512x512.png', size: 512, scale: 0.86, radius: 0 },
  { file: 'maskable-512x512.png', size: 512, scale: 0.62, radius: 0 },
  { file: 'apple-touch-icon.png', size: 180, scale: 0.8, radius: 0 },
]

const browser = await chromium.launch()
const page = await browser.newPage({ deviceScaleFactor: 1 })
for (const t of targets) {
  const svg = source.replace('SCALE', String(t.scale))
  await page.setViewportSize({ width: t.size, height: t.size })
  await page.setContent(
    `<html><body style="margin:0;background:#0a0a0d">${svg.replace('width="512" height="512"', `width="${t.size}" height="${t.size}"`)}</body></html>`,
  )
  const buf = await page.screenshot({ clip: { x: 0, y: 0, width: t.size, height: t.size } })
  await writeFile(new URL(`../public/${t.file}`, import.meta.url), buf)
  console.log('✓', t.file)
}
await browser.close()
