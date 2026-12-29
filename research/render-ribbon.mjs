// Run manually after editing the curves. Home ships only the raster assets.
import { chromium } from 'playwright-core'
import { writeFileSync } from 'node:fs'

const bands = [
  {
    a: [420, 235, 440, 340, 420, 470, 357, 675, 231, 722, -44, 1080, -70],
    b: [510, 350, 495, 522, 615, 651, 388, 817, 99, 825, 307, 1080, 24],
    palette: ['#132892', '#1c329d', '#254dff', '#83acff', '#345aff', '#162fbc', '#2b5fef'],
    shine: '#98c7ff',
    lines: 172,
  },
  {
    a: [434, 230, 410, 323, 299, 455, 252, 601, 200, 679, 361, 1080, -100],
    b: [474, 278, 490, 400, 230, 552, 337, 713, 457, 822, 427, 1080, 70],
    palette: ['#131552', '#2847f5', '#7199ff', '#3252eb', '#13299c', '#4d8aff', '#93e7fe'],
    shine: '#ceddff',
    lines: 134,
  },
  {
    a: [523, 251, 636, 381, 527, 518, 239, 681, -96, 765, 49, 1080, 280],
    b: [443, 275, 473, 373, 610, 540, 372, 675, 183, 794, 54, 1080, 380],
    palette: ['#0e1752', '#1234c4', '#214bfe', '#a3defe', '#395fff', '#0a2092', '#3970ff'],
    shine: '#b7e7ff',
    lines: 192,
  },
  {
    a: [460, 205, 383, 383, 389, 526, 460, 746, 574, 900, 271, 1080, 90],
    b: [489, 320, 413, 401, 463, 553, 493, 727, 530, 971, 309, 1080, 293],
    palette: ['#0e287a', '#3333ae', '#f3956b', '#ff9e62', '#6987ff', '#417aff', '#2549ec'],
    shine: '#ffdfc1',
    lines: 56,
  },
]
function paint({ width, height, bands }) {
  const el = document.createElement('canvas')
  el.width = width
  el.height = height
  const c = el.getContext('2d')
  if (!c) return
  c.scale(width / 1000, height / 470)
  for (const { a, b, palette, shine, lines } of bands) {
    const gradient = c.createLinearGradient(270, 0, 1050, 0)
    palette.forEach((s, i) => gradient.addColorStop(i / (palette.length - 1), s))
    const draw = (t) => {
      const [y, x1, y1, x2, y2, x3, y3, x4, y4, x5, y5, x6, y6] = a.map(
        (v, k) => v + (b[k] - v) * t,
      )
      c.beginPath()
      c.moveTo(-45, y)
      c.bezierCurveTo(x1, y1, x2, y2, x3, y3)
      c.bezierCurveTo(x4, y4, x5, y5, x6, y6)
      c.stroke()
    }
    c.globalCompositeOperation = 'source-over'
    for (let i = lines; i >= 0; i--) {
      const t = i / lines
      c.lineWidth = 1.7
      c.strokeStyle = gradient
      c.globalAlpha = (0.62 - 0.32 * t) * (0.5 + 0.5 * Math.cos(6.8 * t + 0.55))
      draw(t)
    }
    c.globalCompositeOperation = 'screen'
    for (let i = 0; i <= lines; i += 2) {
      const t = i / lines
      c.lineWidth = i % 12 === 0 ? 0.78 : 0.43
      c.strokeStyle = i % 12 === 0 ? shine : gradient
      c.globalAlpha = (0.3 + 0.55 * Math.cos(5.4 * t) * Math.cos(5.4 * t)) * (1 - t * 0.69)
      draw(t)
    }
    c.globalAlpha = 0.76
    c.lineWidth = 1.3
    c.strokeStyle = shine
    draw(0)
  }
  // Flatten the ink onto the navy field so the browser never has to blend
  // thousands of translucent line crossings. WebP can also omit its alpha plane.
  c.globalAlpha = 1
  c.globalCompositeOperation = 'destination-over'
  const field = c.createRadialGradient(730, 382, 0, 730, 382, 525)
  field.addColorStop(0, '#193785')
  field.addColorStop(0.51, '#0d1d52')
  field.addColorStop(1, '#091534')
  c.fillStyle = field
  c.fillRect(-1, -1, 1002, 472)
  return el.toDataURL('image/webp', 0.89).split(',')[1]
}

const browser = await chromium.launch({ channel: process.env.CHROME_CHANNEL || 'chrome' })
try {
  const page = await browser.newPage()
  for (const [width, height] of [
    [1120, 520],
    [2140, 764],
  ]) {
    const bytes = Buffer.from(await page.evaluate(paint, { width, height, bands }), 'base64')
    if (bytes.toString('ascii', 8, 12) !== 'WEBP') throw Error('WebP unavailable')
    writeFileSync(new URL('../src/ribbon-' + width + '.webp', import.meta.url), bytes)
    console.log(width, height, bytes.length)
  }
} finally {
  await browser.close()
}
