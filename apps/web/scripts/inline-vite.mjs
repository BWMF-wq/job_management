import { readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'

const distDir = fileURLToPath(new URL('../dist/', import.meta.url))
let html = readFileSync(join(distDir, 'index.html'), 'utf8')

html = html.replace(/<link rel="stylesheet"[^>]*href="([^"]+)"[^>]*>/g, (_match, href) => {
  const file = join(distDir, href.replace(/^\//, ''))
  return `<style>${readFileSync(file, 'utf8')}</style>`
})

html = html.replace(/<script type="module"[^>]*src="([^"]+)"[^>]*><\/script>/g, (_match, src) => {
  const file = join(distDir, src.replace(/^\//, ''))
  const code = readFileSync(file, 'utf8').replaceAll('</script', '<\\/script')
  return `<script type="module">${code}</script>`
})

for (const file of ['dm-sans.LICENSE.txt', 'space-grotesk.LICENSE.txt']) {
  const fontLicense = readFileSync(join(distDir, file), 'utf8').replaceAll('</script', '<\\/script')
  const id = file.replace('.LICENSE.txt', '-license')
  html = html.replace('</head>', () => `<script type="text/plain" id="${id}">${fontLicense}</script></head>`)
}

const outPath = join(distDir, '..', 'bundle.html')
writeFileSync(outPath, html)
console.log(`bundle.html ${(html.length / 1024).toFixed(1)} KB`)
