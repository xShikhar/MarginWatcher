// Reproducible design review. The cards are prototypes, not company data.
import { chromium } from 'playwright-core'
import { mkdirSync } from 'node:fs'
import assert from 'node:assert/strict'
const browser = await chromium.launch({ channel: process.env.CHROME_CHANNEL || 'chrome' })
try {
  const page = await browser.newPage({ viewport: { width: 1104, height: 810 } })
  mkdirSync('preview', { recursive: true })
  await page.setContent(
    '<style>*{box-sizing:border-box}body{display:grid;grid-template-columns:repeat(6,1fr);font:12px system-ui;background:#edf1ec;color:#24443c;margin:0}section{padding:6px 7px;height:135px;overflow:hidden}article{background:linear-gradient(125deg,#062e28,#105643);border-radius:13px;color:#fff;padding:12px;font-weight:600;margin-top:6px;height:98px;overflow:hidden}svg{width:100%;height:44px}path{stroke:#c8f780;fill:none;stroke-width:2.5px}i{display:inline-block;width:9px;height:9px;border-radius:50%;background:#c8f780;margin-right:7px}b{display:block;background:#73caa2;height:2px;width:55%}</style>',
  )
  const total = await page.evaluate(() => {
    const cases = []
    const add = (label, selector, from, to = {}, via) =>
      cases.push({ label, selector, frames: via ? [from, via, to] : [from, to] })
    const move = (label, sel, t, o = 0.2, mid) =>
      add(
        label,
        sel,
        { opacity: o, transform: t },
        { opacity: 1, transform: 'none' },
        mid ? { opacity: 1, transform: mid } : null,
      )
    const clip = (label, sel, from, to = 'inset(0% 0% 0% 0%)') =>
      add(label, sel, { clipPath: from }, { clipPath: to })
    for (const [label, t] of Object.entries({
      Lift: 'translateY(14px)',
      Slide: 'translateX(-40px)',
      Push: 'scale(.78)',
      Dolly: 'scale(1.18)',
      Tilt: 'perspective(340px) rotateY(48deg)',
      Fold: 'perspective(300px) rotateX(-50deg)',
      Roll: 'rotate(-15deg)',
      Float: 'translateY(-23px)',
      Skew: 'skew(24deg)',
      Settle: 'translateY(7px) scale(.975)',
    }))
      move(label, 'article', t)
    add('Fade', 'article', { opacity: 0 }, { opacity: 1 })
    add('Defocus', 'article', { filter: 'blur(8px)' }, { filter: 'blur(0px)' })
    clip('Wipe', 'article', 'inset(0 100% 0 0)')
    clip('Aperture', 'article', 'circle(0% at 50% 50%)', 'circle(74% at 50% 50%)')
    clip('Curtain', 'article', 'inset(0 50% 0 50%)')
    clip(
      'Diagonal',
      'article',
      'polygon(0 0,0 0,0 0,0 100%)',
      'polygon(0 0,100% 0,100% 100%,0 100%)',
    )
    move('Bounce', 'article', 'translateY(40px)', 0, 'translateY(-10px)')
    move('Spring', 'article', 'scale(.9)', 0.5, 'scale(1.025)')
    clip('Trace mask', 'svg', 'inset(0 100% 0 0)')
    add(
      'Ink stroke',
      'path',
      { strokeDasharray: '1 1', strokeDashoffset: 1 },
      { strokeDasharray: '1 1', strokeDashoffset: 0 },
    )
    add('Line focus', 'path', { strokeWidth: 9, opacity: 0.3 }, { strokeWidth: 2.5, opacity: 1 })
    move('Plot rise', 'svg', 'scaleY(.04)', 0.8)
    move('Plot pan', 'svg', 'translateX(45px)', 0.45)
    clip('Plot open', 'svg', 'inset(50% 0 50% 0)')
    move('Caption rise', 'div', 'translateY(12px)')
    move('Caption slide', 'div', 'translateX(-45px)')
    add('Tracking', 'div', { letterSpacing: '5px' }, { letterSpacing: '0px' })
    clip('Typeset', 'div', 'inset(0 100% 0 0)')
    move('Pin', 'i', 'scale(0)', 0, 'scale(1.5)')
    add('Beacon', 'i', { boxShadow: '0 0 0 0 #bdf589cc' }, { boxShadow: '0 0 0 14px #bdf58900' })
    move('Drop', 'i', 'translateY(-12px)', 0.2, 'translateY(5px)')
    move('Orbit', 'i', 'translateX(104px)', 1)
    move('Tab grow', 'b', 'scaleX(.05)', 0.8)
    move('Tab follow', 'b', 'translateX(65px)', 0.8)
    add(
      'Wash',
      'article',
      { backgroundColor: '#cef988', backgroundImage: 'none', color: '#1a3a31' },
      { backgroundColor: '#063c2c', backgroundImage: 'none', color: '#fff' },
    )
    add(
      'Emphasis',
      'path',
      { stroke: '#fff', strokeWidth: 4 },
      { stroke: '#c8f780', strokeWidth: 2.5 },
    )
    for (const [i, c] of cases.entries()) {
      const panel = document.createElement('section')
      panel.innerHTML =
        i +
        1 +
        ' · ' +
        c.label +
        '<article><div><i></i>Operating margin</div><svg viewBox="0 0 145 40"><path pathLength="1" d="M1 34L30 14L57 20L80 6L108 24L144 18"/></svg><b></b></article>'
      document.body.append(panel)
      const a = panel
        .querySelector(c.selector)
        .animate(c.frames, { duration: 600, easing: 'cubic-bezier(.28,.65,.22,1)', fill: 'both' })
      a.pause()
    }
    return document.getAnimations().length
  })
  assert.equal(total, 36)
  for (const p of [0, 0.18, 0.38, 0.62, 0.85, 1]) {
    const stats = await page.evaluate((t) => {
      for (const a of document.getAnimations()) a.currentTime = 600 * t
      return [...document.querySelectorAll('article')].filter(
        (n) =>
          Number(getComputedStyle(n).opacity) >= 0.85 && n.getBoundingClientRect().width >= 163,
      ).length
    }, p)
    console.log(p, stats, 'of', total, 'cards near full opacity and width')
    if (p === 0.18 || p === 0.62)
      await page.screenshot({ path: 'preview/motion-' + Math.round(p * 100) + '.png' })
    if (p === 1) assert.equal(stats, total)
  }
} finally {
  await browser.close()
}
