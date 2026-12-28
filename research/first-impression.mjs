// Generate a portable, local-only usability exercise from actual browser captures.
import {readFileSync,writeFileSync} from 'node:fs'
import {chromium} from 'playwright-core'
import {pathToFileURL} from 'node:url'
import {resolve} from 'node:path'
import assert from 'node:assert/strict'

const file=resolve(process.argv[2]||'preview/first-impression.html')
const src=name=>'data:image/png;base64,'+readFileSync('preview/home-'+name+'.png').toString('base64')
const page=String.raw`<!doctype html><html lang="en"><head>
<meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; img-src data:; script-src 'unsafe-inline'; style-src 'unsafe-inline'; form-action 'none'; base-uri 'none'">
<title>Five-second study</title>
<style>
*{box-sizing:border-box}body{margin:0;background:#f5f6fb;color:#1b1b30;font:16px/1.5 system-ui,sans-serif}
main{width:min(92%,620px);margin:7vh auto;background:#fff;border:1px solid #e6e5ee;border-radius:20px;padding:clamp(20px,5vw,44px)}
h1{line-height:1.16;font-size:clamp(26px,5vw,36px);letter-spacing:-.04em;margin:10px 0}p{color:#54546c}
button{padding:12px 18px;background:#5c38de;color:white;border:none;border-radius:9px;font:600 15px system-ui;cursor:pointer}
button:disabled{opacity:.55}strong{font-size:12px;text-transform:uppercase;letter-spacing:.1em;color:#5c38de}
#capture{position:fixed;inset:0;width:100vw;height:100dvh;object-fit:contain;background:#f6f7fb}
label{display:block;margin-top:17px;font-size:15px;font-weight:600}textarea{display:block;width:100%;margin:6px 0;padding:8px;border:1px solid #a6a5ba;border-radius:8px;font:16px/1.35 system-ui;resize:vertical}
small{display:block;color:#56566b;margin:14px 0}#again{background:transparent;color:#5341c7}button:focus-visible{outline:3px solid #967fe3;outline-offset:3px}
</style></head>
<body><main id="intro"><strong>First impression</strong><h1>Take a five-second look</h1>
<p>You'll see a website for five seconds. Then answer three questions from memory. We're testing the design, so “I don't know” is useful.</p>
<p>Use a full window on desktop or hold your phone upright. Keep this tab in view.</p>
<small>Answers stay in this tab unless you choose to save a text file. Please leave out personal and confidential information.</small>
<button disabled id="start">Show the website</button></main>
<img id="capture" hidden alt="Website preview">
<main hidden id="response"><strong>From memory</strong><h1 tabindex="-1">What stood out?</h1>
<label>What do you think this website does?<textarea rows="2"></textarea></label>
<label>Who would use it, and what decision could it help them make?<textarea rows="2"></textarea></label>
<label>Where would you click first? What would you expect to see?<textarea rows="2"></textarea></label>
<small>Save your answers if you want to share them with the person running the study. Reset clears the form for the next person.</small>
<button id="save">Save answers</button><button id="again">Reset</button>
<p aria-live="polite" id="status"></p></main>
<script>
const byId=id=>document.getElementById(id), start=byId('start'), capture=byId('capture'), intro=byId('intro'), response=byId('response')
const mobile=matchMedia('(max-aspect-ratio: 4/5)').matches
capture.src=mobile?'${src('mobile')}':'${src('desktop')}'
capture.decode().then(()=>start.disabled=false)
let timer, interrupted=false
start.onclick=()=>{
  intro.hidden=true
  capture.hidden=false
  requestAnimationFrame(()=>{timer=setTimeout(()=>{
    capture.hidden=true
    response.hidden=false
    response.querySelector('h1').focus()
  },5000)})
}
document.addEventListener('visibilitychange',()=>{if(document.hidden&&!capture.hidden)interrupted=true})
byId('save').onclick=()=>{
  const notes=Array.from(document.querySelectorAll('textarea'),t=>t.parentElement.firstChild.textContent+'\n'+(t.value.trim()||'[no answer]'))
  const text=['Five-second study · '+(mobile?'mobile':'desktop'),interrupted?'Interrupted exposure. Exclude this session.':'',...notes].join('\n\n')
  const a=document.createElement('a')
  a.href=URL.createObjectURL(new Blob([text],{type:'text/plain;charset=utf-8'}))
  a.download='first-impression-'+Date.now()+'.txt';a.click();setTimeout(()=>URL.revokeObjectURL(a.href),3000)
  byId('status').textContent='Download requested. No answers have been sent.'
}
byId('again').onclick=()=>{clearTimeout(timer);document.querySelectorAll('textarea').forEach(t=>t.value='');location.reload()}
</script></body></html>`
writeFileSync(file,page)

if(process.argv.includes('--test')){
  const browser=await chromium.launch({channel:'chrome',headless:true})
  try{
    await Promise.all([{width:1366,height:930},{width:390,height:844}].map(async viewport=>{
      const p=await browser.newPage({viewport,acceptDownloads:true})
      const requests=[]
      p.on('request',r=>{if(r.url().startsWith('http'))requests.push(r.url())})
      await p.goto(pathToFileURL(file).href)
      await p.locator('#start').click()
      await p.locator('#capture').waitFor()
      const w=await p.locator('#capture').evaluate(e=>e.naturalWidth)
      assert.equal(w,viewport.width)
      const t=Date.now()
      await p.locator('#response').waitFor({timeout:8500})
      assert.ok(Date.now()-t>4600)
      await p.locator('textarea').first().fill('QA test only')
      const [dl]=await Promise.all([p.waitForEvent('download'),p.locator('#save').click()])
      assert.match(readFileSync(await dl.path(),'utf8'),/QA test only/)
      await dl.delete()
      await p.locator('#again').click()
      await p.locator('#start').waitFor()
      assert.equal(await p.locator('textarea').first().inputValue(),'')
      assert.deepEqual(requests,[])
      console.log('Passed',viewport.width,'timed view, local download, reset, zero network requests')
    }))
  }finally{await browser.close()}
}
