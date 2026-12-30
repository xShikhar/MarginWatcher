// An offline, versioned case walkthrough using only the three approved public captures.
// Refresh the observations and the associated narrative together when publishing another case.
import { readFileSync, writeFileSync } from 'node:fs'
const root = new URL('../docs/', import.meta.url)
const embedded = (name) =>
  'data:image/png;base64,' + readFileSync(new URL(name + '.png', root)).toString('base64')
const mark = readFileSync(new URL('../public/mw.svg', import.meta.url), 'utf8')
  .trim()
  .replace('<svg ', '<svg aria-hidden="true" ')
const cases = [
  [
    'Prioritise',
    'Where should I start?',
    'In this local replay, 387 forecasts are pending. The screen keeps 245 companies with at least ₹500 crore in quarterly sales and five comparable quarters. ITC ranks first in the full queue.',
    'home',
    'ITC at the top of the filtered list, with its last five reported margins',
  ],
  [
    'Investigate',
    'What changed at ITC?',
    'For every ₹100 of sales, ITC earned ₹12.59 less operating profit in September 2026 than a year earlier. Other expenses rose by ₹22.82, partly offset by lower costs elsewhere. The broad expense label warrants a check of the filing notes.',
    'company',
    'ITC margin history and signed changes in costs per ₹100 of sales',
  ],
  [
    'Check evidence',
    'Which signals can I trust?',
    'A separate, earlier study tracked four sources. These were commodity prices, management commentary, peer costs and developments between filings. Rechecking the same 694 companies raised complete coverage from 4 to 106. Only 74 of those 106 also had a speaker match. Saved forecasts stay fixed.',
    'signals',
    'Original coverage compared with a later document audit',
  ],
  [
    'Evaluate',
    'Did more data help?',
    'The separate cost experiment ranked 643 observations across 77 unfamiliar tickers. Outcomes were available for 609. Change the reading budget to compare how many declines the two approaches identified. Both uncertainty intervals include zero. The existing ranking remains in use.',
    null,
    '',
  ],
]
const body = cases
  .map(
    ([label, title, description, image, alt], i) => `<section ${i ? 'hidden' : ''}>
<div class="story"><small>0${i + 1} &nbsp; / &nbsp; ${label}</small><h1>${title}</h1><p>${description}</p>
${i === 1 ? `<div class="calc"><b>Try a hypothetical December margin</b><p>December 2025 was 29.72%. A two-point decline sets a threshold of 27.72%.</p><label for="margin">Scenario margin</label><input type="range" id="margin" min="10" max="40" step=".01" value="27.72"><output for="margin" id="out"></output></div>` : ''}
${i === 3 ? `<div class="tabs"><button data-budget="20" aria-pressed="true">Top 20%</button><button data-budget="30" aria-pressed="false">Top 30%</button></div>` : ''}
</div>${image ? `<figure><button class="zoom" aria-label="Enlarge ${label} screenshot"><img src="${embedded(image)}" alt="${alt}"></button><figcaption>Captured screen · Select to enlarge</figcaption></figure>` : `<article aria-live="polite"><small>Precision among observed outcomes</small><div id="bars"></div><p id="verdict"></p><footer>95% paired interval for the difference<br><strong id="interval"></strong></footer></article>`}</section>`,
  )
  .join('')
writeFileSync(
  new URL('tour.html', root),
  `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>MarginWatch · An earnings review in four steps</title>
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; script-src 'unsafe-inline'; style-src 'unsafe-inline'; img-src data:">
<style>
*{box-sizing:border-box}body{margin:0;padding:0 5vw;font:16px/1.55 system-ui,sans-serif;color:#0c1833;background:radial-gradient(ellipse at 80% 25%,#dfe8ff,transparent 65%),#f6f8fc;min-height:100svh}
main{max-width:1450px;margin:auto}header,nav,.tabs,.line{display:flex;align-items:center;justify-content:space-between;gap:12px}
header{padding:25px 0 20px;border-bottom:1px solid #23427327}header b{font-size:23px;letter-spacing:-1.2px}header b{display:flex;align-items:center;gap:9px}header b svg{width:38px}
small,figcaption,header span{font-size:12px;font-weight:650;color:#274ecc}small{text-transform:uppercase;letter-spacing:1.5px}figcaption{margin-top:12px;text-align:center}section{min-height:65vh;display:grid;grid-template-columns:minmax(270px,.8fr) minmax(0,1.65fr);align-items:center;gap:5vw;padding:36px 0}section[hidden]{display:none}
h1{font:650 clamp(42px,4.55vw,74px)/1.03 system-ui,sans-serif;letter-spacing:-.055em;margin:18px 0}p{color:#405373;text-wrap:pretty}figure{margin:0}img{display:block;width:100%;height:auto;border-radius:14px}
button{cursor:pointer;border:0;font:600 14px system-ui;border-radius:50px;padding:13px 20px;background:#e3ebfc;color:#162e5d}button:focus-visible,input:focus-visible{outline:3px solid #ac4d0a;outline-offset:3px}button:hover{box-shadow:0 6px 17px #143c971a}button:disabled{opacity:.4;cursor:default}.zoom{cursor:zoom-in;border-radius:18px;border:1px solid #ccd7ea;background:#fff;padding:5px;box-shadow:0 24px 55px -18px #142a7c33}
nav{padding:21px 0;border-top:1px solid #23427327}nav span{font-size:13px;color:#516380}#next,[aria-pressed=true]{background:#244cdf;color:white}.calc,article{padding:21px;border-radius:21px;background:white;border:1px solid #d7e1f1}.calc{font-size:14px}.calc p{margin:5px 0 12px}input{width:100%;margin:9px 0;accent-color:#315bff}output{font-weight:650;display:block}.tabs{justify-content:start}article{background:#0c1833;color:white;padding:clamp(22px,4vw,64px)}article p,article small{color:#cedbff}article footer{border-top:1px solid #ffffff3b;padding-top:18px}article strong{font-size:22px;color:#89baff}.line{margin:27px 0 8px}.track{height:10px;background:#ffffff24;border-radius:7px}.track i{display:block;height:100%;background:#89baff;border-radius:inherit}.track:last-child i{background:#ff995d}
dialog{border:none;border-radius:18px;padding:10px;max-width:96vw;max-height:94vh}dialog::backdrop{background:#050f2bd4}dialog button{display:block;margin:0 0 8px auto}dialog img{max-height:80vh;object-fit:contain;width:auto;max-width:100%}
@media(max-width:850px){section{grid-template-columns:1fr;gap:18px;min-height:0;padding:22px 0}header span{text-align:right;font-size:11px;max-width:145px}header b{font-size:17px}header b svg{width:24px}header{padding:15px 0}h1{font-size:42px;margin:10px 0}p{font-size:15px;margin:10px 0}nav{padding:15px 0}nav button{padding:12px 16px}figure img{border-radius:10px}figcaption{margin-top:7px}dialog img{max-width:none;width:1050px;max-height:none}dialog button{position:sticky;left:0;top:0}}
@media(prefers-reduced-motion:no-preference){section:not([hidden])>*{animation:lift .42s cubic-bezier(.15,.68,.24,1) backwards}section figure{animation-delay:.065s}.track i{animation:grow .5s ease-out;transform-origin:left}@keyframes lift{from{opacity:.25;transform:translateY(10px)}}@keyframes grow{from{transform:scaleX(0)}}}
</style></head><body><main><header><b>${mark}MarginWatch</b><span>Offline case study · December 2026</span></header>
${body}
<nav aria-label="Walkthrough"><button id="prev" disabled>← Back</button><span aria-live="polite" id="step">1 of 4</span><button id="next">Next →</button></nav></main>
<dialog aria-label="Enlarged screen"><button id="close">Close ×</button><img alt=""></dialog>
<script>
const get=id=>document.getElementById(id),sections=[...document.querySelectorAll('section')],modal=document.querySelector('dialog')
let active=0
function move(to){
 active=(to+4)%4
 sections.forEach((s,i)=>s.hidden=active!==i)
 get('prev').disabled=!active
 get('step').textContent=(active+1)+' of 4'
 get('next').textContent=active===3?'Restart ↻':'Next →'
 window.scrollTo(0,0)
}
get('prev').onclick=()=>move(active-1)
get('next').onclick=()=>move(active+1)
document.addEventListener('keydown',e=>{if(modal.open||e.target.tagName==='INPUT')return
 if(e.key==='ArrowRight')move(active+1)
 if(e.key==='ArrowLeft'&&active)move(active-1)})
document.querySelectorAll('.zoom').forEach(b=>b.onclick=()=>{const img=modal.querySelector('img');img.src=b.firstChild.src;img.alt=b.firstChild.alt;modal.showModal()})
get('close').onclick=()=>modal.close()
function update(){const n=Math.round(Number(get('margin').value)*100);get('out').textContent=(n/100).toFixed(2)+'% · '+(n<=2772?'Meets decline threshold':'Above threshold')}
get('margin').oninput=update;update()
function budget(k){
 const small=k===20
 document.querySelectorAll('[data-budget]').forEach(b=>b.setAttribute('aria-pressed',Number(b.dataset.budget)===k))
 get('bars').innerHTML=(small?[[83,124],[83,126]]:[[115,185],[117,187]]).map(([hits,n],i)=>{
 const pct=(100*hits/n).toFixed(1)
 return '<div class="line"><b>'+(i?'Last margin':'Cost experiment')+'</b><span>'+hits+' / '+n+' · '+pct+'%</span></div><div class="track"><i style="width:'+pct+'%"></i></div>'
 }).join('')
 get('verdict').textContent=small?'Both methods found 83 declines. The candidate has fewer observed outcomes, so its precision is slightly higher.':'The simple baseline found two additional declines. The experiment did not improve results consistently.'
 get('interval').textContent=(small?'−2.74 to +4.73':'−2.86 to +2.44')+' percentage points'
}
document.querySelectorAll('[data-budget]').forEach(b=>b.onclick=()=>budget(Number(b.dataset.budget)));budget(20)
</script></body></html>`,
)
