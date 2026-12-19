/**
 * Genera tutte le icone dell'app da brand/icon.svg:
 * build/icon.png (1024), build/icon.icns (macOS), build/icon.ico (Windows),
 * build/icons/<n>x<n>.png (Linux) e la favicon della pagina web.
 */
import { execFileSync } from 'node:child_process'
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync, copyFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { Resvg } from '@resvg/resvg-js'
import pngToIco from 'png-to-ico'

const root = resolve(import.meta.dirname, '../..')
const svg = readFileSync(join(root, 'brand/icon.svg'))
const build = join(root, 'app/build')
mkdirSync(join(build, 'icons'), { recursive: true })

const render = (size) => new Resvg(svg, { fitTo: { mode: 'width', value: size } }).render().asPng()

writeFileSync(join(build, 'icon.png'), render(1024))
for (const s of [16, 32, 48, 64, 128, 256, 512, 1024]) writeFileSync(join(build, 'icons', `${s}x${s}.png`), render(s))

writeFileSync(join(build, 'icon.ico'), await pngToIco([16, 24, 32, 48, 64, 128, 256].map(render)))

if (process.platform === 'darwin') {
  const dir = join(mkdtempSync(join(tmpdir(), 'peerview-')), 'icon.iconset')
  mkdirSync(dir)
  for (const s of [16, 32, 128, 256, 512]) {
    writeFileSync(join(dir, `icon_${s}x${s}.png`), render(s))
    writeFileSync(join(dir, `icon_${s}x${s}@2x.png`), render(s * 2))
  }
  execFileSync('iconutil', ['-c', 'icns', dir, '-o', join(build, 'icon.icns')])
  rmSync(dir, { recursive: true, force: true })
} else {
  console.warn('icon.icns si genera solo su macOS: electron-builder userà icon.png')
}

// Pagina web e finestra dell'app in sviluppo
const web = join(root, 'viewer-web/public')
mkdirSync(web, { recursive: true })
copyFileSync(join(root, 'brand/icon.svg'), join(web, 'favicon.svg'))
writeFileSync(join(web, 'apple-touch-icon.png'), render(180))
mkdirSync(join(root, 'app/resources'), { recursive: true })
writeFileSync(join(root, 'app/resources/icon.png'), render(512))
console.log('Icone generate')
