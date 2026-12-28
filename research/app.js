const $=id=>document.getElementById(id);
const esc=v=>String(v??'').replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;').replaceAll('"','&quot;');
const fmt=(x,n=2)=>x.toLocaleString('en-IN',{minimumFractionDigits:n,maximumFractionDigits:n});
const pct=(x,n=2)=>x===null?'No time left':fmt(x,n)+'%';
const sign=x=>(x>0?'+':'')+fmt(x);
const tone=x=>x<-1e-7?'neg':x>1e-7?'pos':'';
const pp=x=>sign(x)+' pp';
const money=x=>'₹'+fmt(x)+' cr';
const link=(s,t)=>'<a href="'+esc(s)+'" target="_blank" rel="noopener noreferrer">'+esc(t)+' ↗</a>';
const metric=(title,val,sub='',key=0)=>'<div class="metric"><small>'+title+'</small><b class="'+tone(key)+'">'+val+'</b><small>'+sub+'</small></div>';
const table=(headers,rows)=>'<div class="tbl"><table><thead><tr>'+headers.map(x=>'<th>'+x+'</th>').join('')+'</tr></thead><tbody>'+rows.map(row=>'<tr>'+row.map(x=>'<td>'+x+'</td>').join('')+'</tr>').join('')+'</tbody></table></div>';
function save(name,rows){
  const url=URL.createObjectURL(new Blob([toCSV(rows)],{type:'text/csv;charset=utf-8'}));
  const anchor=document.createElement('a');
  anchor.href=url;anchor.download=name;
  document.body.appendChild(anchor);anchor.click();anchor.remove();
  setTimeout(()=>URL.revokeObjectURL(url),2000);
}
const tabs=document.querySelectorAll('nav button');
function switchTo(key){
  for(const b of tabs){
    const active=b.dataset.view===key;
    b.setAttribute('aria-pressed',active);
    $(b.dataset.view).hidden=!active;
  }
}
tabs.forEach(b=>b.onclick=()=>switchTo(b.dataset.view));
const companies=data.rows;
let active=companies.find(x=>x.company==='Apollo Tyres')||companies[0];
$('overview').textContent=companies.length+' listed companies across '+new Set(companies.map(x=>x.industry)).size+' industries. '+companies.filter(x=>x.growth>0&&x.change_pp<0).length+' grew sales while their margin fell.';
const inputs=['shock','exposure','lag','price'];
const values=()=>inputs.map(id=>Number($(id).value));
function renderScenario(){
  const [shock,exposure,lag,price]=values();
  const r=scenario(active,shock,exposure,lag,price);
  $('bill').textContent=active.custom?'Increase in selected cost':'Increase in '+active.line.toLowerCase()+' expense';
  $('shockOut').value=pct(shock,1);
  $('exposureOut').value=pct(exposure,0);
  $('lagOut').value=lag+(lag===1?' month':' months');
  $('priceOut').value=pct(price);
  const loss=active.profit<0;
  $('scenario').innerHTML='<small>Required increase on sales after the delay</small><div class="twocol">'+
    '<div><b>'+pct(r.keepProfit)+'</b><small>Keep profit in rupees</small></div><div><b>'+pct(r.keepMargin)+'</b><small>Keep '+pct(active.margin)+' margin</small></div></div>'+
    '<div class="rule row between"><span>At your price of +'+pct(price)+'</span><strong>'+pct(r.margin)+' margin</strong></div>'+
    '<p>Extra cost of '+money(r.cost)+' and extra sales of '+money(r.collected)+' leave profit '+(Math.abs(r.delta)<1e-7?'unchanged':money(Math.abs(r.delta))+(r.delta<0?' lower':' higher'))+'.</p>'+
    (loss?'<p class="small">The base is a loss. Keeping the negative margin can increase the rupee loss. Neither target is break-even.</p>':'');
  const timing=[0,1,2].map(k=>scenario(active,shock,exposure,k,price));
  const last=timing.findLastIndex(x=>x.change>=-1e-7);
  $('timing').innerHTML='<h3>'+(r.cost===0?'No extra cost at these settings.':last<0?'Even an immediate increase falls short of the margin target.':
    'To keep the margin at this price, start by month '+(last+1)+'.')+'</h3>'+
    table(['Price starts','Month 1','Month 2','Month 3'],[
    ['Rise needed for margin',...timing.map(x=>pct(x.keepMargin))],
    ['Margin at your price',...timing.map(x=>'<span class="'+tone(x.change)+'">'+pct(x.margin)+'</span>')]]);
}
function renderIndia(){
  const r=active;
  $('companies').innerHTML=companies.map((x,i)=>'<button class="pick" data-i="'+i+'" aria-pressed="'+(x===r)+'"><span>'+esc(x.company)+'<small>'+esc(x.line)+'</small></span><strong class="'+tone(x.change_pp)+'">'+sign(x.change_pp)+'</strong></button>').join('');
  const old=r.custom?'Prior':'Sep ’25',current=r.custom?'Current':'Sep ’26';
  const line=esc(r.line);
  const max=Math.max(.01,Math.abs(r.selected_pp),Math.abs(r.remaining_pp),Math.abs(r.change_pp));
  function bar(title,x){
    const width=50*Math.abs(x)/max;
    return '<div class="bar"><span>'+title+'</span><div class="track"><span style="left:'+(x<0?50-width:50)+'%;width:'+width+'%;background:var(--'+(x<0?'red':'green')+')"></span></div><b class="'+tone(x)+'">'+sign(x)+'</b></div>';
  }
  const series=(t,a,b,c)=>[t,fmt(a),...(r.custom?[]:[fmt(b)]),'<b>'+fmt(c)+'</b>'];
  const s0=100*r.prev_driver/r.prev_sales,s1=100*r.driver/r.sales;
  $('details').innerHTML='<div class="row between"><div><div class="kicker">'+esc(r.industry)+(r.custom?' / ₹ crore':' / India')+'</div><h2>'+esc(r.company)+'</h2></div>'+
    (r.custom?'<button id="edit">Edit figures</button>':link(r.source,'View statement'))+'</div>'+
    '<div class="stats">'+metric('Sales growth',sign(r.growth)+'%',money(r.sales),r.growth)+
    metric('Prior margin',pct(r.prev_margin),old)+metric('Current margin',pct(r.margin),current)+metric('Margin change',pp(r.change_pp),'Percentage points',r.change_pp)+'</div>'+
    '<div class="note '+(r.change_pp<0?'warm':'')+'">'+line+' '+(s1>s0?'took ₹'+fmt(s1-s0)+' more':s1<s0?'took ₹'+fmt(s0-s1)+' less':'took the same amount')+' per ₹100 of sales. Other costs '+(r.remaining_pp>0?'added ':r.remaining_pp<0?'removed ':'contributed ')+fmt(Math.abs(r.remaining_pp))+' points '+(r.remaining_pp>0?'to':'from')+' margin.</div>'+
    '<div class="grid rule"><div><h3>Change in margin <small>· pp</small></h3><div class="bars">'+bar(line,r.selected_pp)+bar('Other costs',r.remaining_pp)+bar('Net change',r.change_pp)+'</div></div>'+
    '<div><h3>Per ₹100 of sales</h3>'+table(['',old,...(r.custom?[]:['Jun ’26']),current],[
      series(line,s0,r.june_share,s1),series('Other costs',100-s0-r.prev_margin,100-r.june_share-r.june_margin,100-s1-r.margin),
      series('Profit proxy',r.prev_margin,r.june_margin,r.margin)])+'</div></div>'+
    '<p class="small">'+esc(r.note)+'</p><details class="rule"><summary>Check the calculation · ₹ crore</summary>'+
    '<p class="small">Profit proxy = revenue from operations − total expenses + finance costs. Margin = profit proxy ÷ sales. Depreciation stays in expenses. Other income is excluded. This can differ from reported operating profit and EBITDA.</p>'+
    table(['Line',old,current],[['Sales',fmt(r.prev_sales),fmt(r.sales)],[line,fmt(r.prev_driver),fmt(r.driver)],['Other nonfinance costs',fmt(r.prev_rest),fmt(r.rest)],['Profit proxy',fmt(r.prev_profit),fmt(r.profit)]])+
    '<p class="small">Change in profit of '+money(r.profit-r.prev_profit)+' = sales growth at the old margin ('+sign(r.sales_effect)+') plus changes in the selected cost share ('+sign(r.selected_effect)+') and the other cost share ('+sign(r.remaining_effect)+'), both applied to current sales. Display values are rounded.</p></details>';
  if(r.custom)$('edit').onclick=()=>showEntry(true);
  renderScenario();
}
$('companies').onclick=e=>{
  const b=e.target.closest('[data-i]');
  if(!b)return;
  const scroll=$('companies').scrollLeft;
  active=companies[Number(b.dataset.i)];renderIndia();
  $('companies').scrollLeft=scroll;
  $('companies').querySelector('[aria-pressed="true"]').focus({preventScroll:true});
};
inputs.forEach(k=>$(k).oninput=renderScenario);
$('reset').onclick=()=>{inputs.forEach(k=>$(k).value=$(k).defaultValue);renderScenario()};
function showEntry(open){
  $('entry').hidden=!open;$('add').setAttribute('aria-expanded',open);
  if(open)$('x4').focus();
}
$('add').onclick=()=>showEntry($('entry').hidden);
$('cancel').onclick=()=>showEntry(false);
$('inputs').innerHTML='<b>₹ crore</b><b>Prior quarter¹</b><b>Current quarter</b>'+
  ['Operating revenue','Total expenses','Finance costs','Selected cost'].map((t,i)=>'<span>'+t+'</span>'+[4,0].map(k=>'<input id="x'+(i+k)+'" aria-label="'+(k?'Prior ':'Current ')+t+'" required type="number" min="'+(i===0?'.000001':'0')+'" step="any">').join('')).join('')+'<small style="grid-column:1/-1">¹ Use the same quarter last year for a year-over-year comparison.</small>';
$('entry').onsubmit=e=>{
  e.preventDefault();
  try{
    const custom=customRow(Array.from({length:8},(_,i)=>$('x'+i).valueAsNumber));
    if(companies[0].custom)companies.shift();
    companies.unshift(custom);active=custom;
    $('err').textContent='';showEntry(false);renderIndia();
    $('companies').scrollLeft=0;
  }catch(err){$('err').textContent=err.message}
};
$('saveIndia').onclick=()=>{
  const a=active,s=values();
  const out=[['field','value'],['periods',a.custom?'User-specified quarters':'Sep 2025 and Sep 2026'],['units','INR crore, %, pp'],
    ...Object.entries(a),...inputs.map((key,i)=>[key+(i===2?'_months':'_pct'),s[i]]),...Object.entries(scenario(a,...s)),
    ['definition','Profit proxy = operating revenue - total expenses + finance costs'],
    ['assumptions','Unchanged quantities, mix and other costs. Even sales, full-quarter cost shock. Blank rate means no time to raise prices.']];
  save('MarginWatch-'+a.company.replaceAll(' ','-')+'.csv',out);
};
const groups=new Map();
for(const values of data.replay.data){
  const r=Object.fromEntries(data.replay.columns.map((c,i)=>[c,values[i]]));
  if(!groups.has(r.end))groups.set(r.end,[]);
  groups.get(r.end).push(r);
}
const all=[...groups.values()];
const methods=['Last margin','Repeat prior YoY change','Logistic model'];
const ruleLabels=['Assume the latest filed margin repeats. Rank the largest declines versus the same quarter last year first.',
  'Assume the latest year-over-year change repeats. Review the largest declines first.',
  'Rank the scores of a 12-feature logistic regression fitted to earlier years. A high rank is a reason to investigate.'];
const opt=(v,s)=>'<option value="'+v+'">'+s+'</option>';
$('period').innerHTML=[...groups.keys()].reverse().map(x=>opt(x,x)).join('');
$('budget').innerHTML=[5,10,15,20,25,30,40,50].map(v=>opt(v,v+'% of companies')).join('');
$('budget').value='20';
let page=0,revealed=false,visible=[],reviewCount=0;
const limit=12;
const selection=()=>[groups.get($('period').value),+$('method').value,+$('budget').value];
function archive(r,k=''){
  const a=r['adsh'+k];
  return /^\d{10}-\d{2}-\d{6}$/.test(a)&&Number.isInteger(r.cik)?'https://www.sec.gov/Archives/edgar/data/'+r.cik+'/'+a.replaceAll('-','')+'/'+a+'-index.htm':'';
}
function statement(r,k){
  const url=archive(r,k);
  return url?link(url,r['file'+k]):esc(r['file'+k]);
}
function list(){
  const [group,m]=selection();
  const filter=$('subset').value,query=$('find').value.trim().toLowerCase();
  const rank='order'+m;
  visible=ranked(group,m).filter(r=>{
    const chosen=r[rank]<=reviewCount;
    return (filter==='all'||(filter==='queue'&&chosen)||(revealed&&((filter==='miss'&&!chosen&&r.drop)||(filter==='false'&&chosen&&!r.drop)||(filter==='pairs'&&r.bill!=null))))&&
      [r.ticker1,r.name1,r.cik].some(x=>String(x??'').toLowerCase().includes(query));
  });
  const start=page*limit;
  $('ranking').innerHTML='<table><thead><tr><th>Rank</th><th style="text-align:left">Company</th><th>Latest margin</th><th>Year-ago target</th>'+
    (m===1?'<th>Latest YoY</th>':'')+(revealed?'<th>Actual margin</th><th>YoY change</th><th>Outcome</th>':'<th>Watchlist</th>')+
    '</tr></thead><tbody>'+visible.slice(start,start+limit).map((r,index)=>{
      const chosen=r[rank]<=reviewCount;
      return '<tr><td>'+r[rank]+'</td><td class="name"><b>'+esc(r.ticker1||'CIK '+r.cik)+'</b><small>'+esc(r.name1)+'</small>'+
      (Math.abs(r.m1-r.m5)>=15?'<small class="neg">Check unusual items · '+pp(r.m1-r.m5)+' YoY</small>':'')+
      (revealed&&r.bill!=null?'<button class="drill" data-details="'+(start+index)+'">Inspect costs ↗</button>':'')+'</td>'+
      '<td>'+pct(r.m1)+'<br><small>'+statement(r,'1')+'</small></td><td>'+pct(r.m4)+'<br><small>'+statement(r,'4')+'</small></td>'+
      (m===1?'<td>'+pp(r.m1-r.m5)+'</td>':'')+
      (revealed?'<td>'+pct(r.m)+'<br><small>'+statement(r,'')+'</small></td><td class="'+tone(r.m-r.m4)+'">'+pp(r.m-r.m4)+'</td><td>'+
        (chosen?(r.drop?'<b class="pos">Caught</b>':'False alert'):(r.drop?'<b class="neg">Missed</b>':'No alert'))+'</td>':'<td>'+(chosen?'Review':'Outside budget')+'</td>')+'</tr>';
    }).join('')+'</tbody></table>';
  $('range').textContent=visible.length?(start+1)+'–'+Math.min(visible.length,start+limit)+' of '+visible.length+' matches · Dates link to filings':'No matches. Clear the search or change the list.';
  $('back').disabled=page===0;$('next').disabled=start+limit>=visible.length;$('exportUS').disabled=!visible.length;
}
function performance(b,selected){
  const rows=methods.map((name,i)=>{
    const s=evaluate(all,i,b);
    return [i===selected?'<b>'+name+' ✓</b>':name,fmt(s.review,0),fmt(s.hits,0),pct(s.precision,1),pct(s.recall,1),fmt(s.falseAlerts,0),fmt(s.missed,0)];
  });
  return table(['Ranking rule','Reviewed','Caught','Precision','Recall','False alerts','Missed'],rows);
}
function replay(){
  const [group,m,b]=selection();
  reviewCount=Math.ceil(group.length*b/100);
  $('reveal').textContent=revealed?'Hide results':'Reveal results';
  $('ruleText').textContent=ruleLabels[m]+' A prior year-over-year swing of 15 points or more prompts a check for unusual items.';
  $('listTitle').textContent='Review list · '+group[0].cut;
  $('pairs').disabled=$('misses').disabled=$('false').disabled=!revealed;
  $('compare').hidden=!revealed;
  if(revealed){
    const s=evaluate([group],m,b);
    $('outcomes').innerHTML='<div class="stats">'+metric('Precision',pct(s.precision,1),s.hits+' of '+s.review+' alerts correct')+metric('Recall',pct(s.recall,1),s.hits+' of '+s.drops+' drops found')+metric('False alerts',s.falseAlerts,'Reviewed without a drop')+metric('Missed drops',s.missed,'Outside the shortlist')+'</div><div class="note">Across all '+group.length+' eligible companies, '+pct(100*s.drops/s.n,1)+' had a qualifying drop. Change the results filter to examine missed cases.</div>';
    const base=evaluate(all,0,b),ml=evaluate(all,2,b);
    const wins=all.filter(g=>evaluate([g],2,b).hits>evaluate([g],0,b).hits).length;
    const diff=ml.hits-base.hits;
    $('compare').innerHTML='<h2>All eight quarters · '+b+'% review budget</h2><p class="small">2022–2025 · Each shortlist rounds up within its quarter. Precision is the share of alerts that were right. Recall is the share of actual drops caught.</p>'+performance(b,m)+
      '<div class="note">At this workload the model caught '+Math.abs(diff)+(diff<0?' fewer':' more')+' drops than the last-margin rule. It led in '+wins+' of 8 quarters. Try '+(b===5?'20%':'5%')+' to see how the comparison changes.</div><p class="small">20% was the main evaluation. Other budgets are exploratory. Compare on new filings before choosing a model.</p>';
  }else{
    $('outcomes').innerHTML='<p class="note">Review '+reviewCount+' of '+group.length+' companies using filings available by '+group[0].cut+'. The results are hidden until you reveal them.</p>';
    $('compare').innerHTML='';
  }
  page=0;list();
}
$('ranking').onclick=e=>{
  const button=e.target.closest('[data-details]');
  if(!button||!revealed)return;
  const r=visible[Number(button.dataset.details)];
  const old=r.bill4/r.sales4*100,now=r.bill/r.sales*100;
  const line=old-now,change=r.m-r.m4;
  $('drill').innerHTML='<h2>'+esc(r.name1)+'</h2><p>'+r.end+' · Sales changed by '+sign(100*(r.sales/r.sales4-1))+'% year over year. Operating margin moved '+pp(change)+'.</p>'+
    table(['USD millions','Year ago','Reported'],[['Sales',fmt(r.sales4),fmt(r.sales)],['Cost of revenue',fmt(r.bill4),fmt(r.bill)],['Filing',statement(r,'4'),statement(r,'')]])+
    '<p class="note">For every $100 of sales, cost of revenue went from $'+fmt(old)+' to $'+fmt(now)+'. That contributed '+pp(line)+' to the margin change. All other operating items contributed '+pp(change-line)+'.</p>'+
    '<p>At unchanged volumes, an extra 5% on this entire bill would cost $'+fmt(.05*r.bill)+' million, or '+fmt(.05*now)+' points of margin before any price response.</p>'+
    '<p class="small">Available when sales less cost of revenue agrees with gross profit within 0.01% of sales in both quarters. Other items can include one-time charges. Check the filings before inferring a cause.</p>';
  if(r.cik===1334036&&r.end==='2025-09-30'){
    $('drill').innerHTML+='<div class="note warm">Why check the prior quarter? Crocs recorded $737 million in impairment charges in June. The screen correctly flagged a decline in September, but repeating the June loss would have been a poor estimate of September profit. '+link('https://investors.crocs.com/news-and-events/press-releases/press-release-details/2025/Crocs-Inc--Reports-Solid-Second-Quarter-2025-Results-Led-By-Both-Brands/default.aspx','Crocs Q2 results')+'</div>';
  }
  $('breakdown').showModal();
};
$('close').onclick=()=>$('breakdown').close();
$('reveal').onclick=()=>{revealed=!revealed;$('subset').value='queue';replay()};
$('period').onchange=()=>{revealed=false;$('subset').value='queue';$('find').value='';replay()};
$('method').onchange=$('budget').onchange=replay;
$('subset').onchange=$('find').oninput=()=>{page=0;list()};
$('next').onclick=()=>{page++;list()};
$('back').onclick=()=>{page--;list()};
$('exportUS').onclick=()=>{
  const [group,m,b]=selection();
  const cols=['cik','ticker1','name1','end','cut','file1','file4','m1','m4','m5'];
  if(revealed)cols.push('file','m','drop','sales','bill','sales4','bill4');
  save('MarginWatch-US-'+group[0].end+'.csv',[[...cols,'method','budget_pct','rank','shortlisted','latest_link','comparison_link',...(revealed?['outcome_link']:[]),'source'],
    ...visible.map(r=>[...cols.map(k=>r[k]),methods[m],b,r['order'+m],r['order'+m]<=reviewCount,archive(r,'1'),archive(r,'4'),...(revealed?[archive(r)]:[]),'Adapted from ttchopper/openfundex CC BY 4.0 https://huggingface.co/datasets/ttchopper/openfundex'])]);
};
const c=data.coverage,d=data.dated;
$('coverage').innerHTML=table(['Separate dataset check','Rows','Names'],[['Raw sample',c.raw],['Sales and EBITDA',c.positive_sales_with_EBITDA],['Consolidated',c.consolidated],['Year-over-year pairs',c.year_comparisons]].map(([k,z])=>[k,fmt(z.rows,0),z.names]))+
  '<p>Of the '+c.consolidated.rows+' consolidated rows, '+c.same_or_earlier_report_date.rows+' have a report date on or before the period end. The sample has '+c.continuous_eight+' complete eight-quarter runs under these filters.</p>';
$('study').innerHTML='<p>Trained on '+fmt(d.training,0)+' observations in 2012–19. Tested on '+fmt(d.test,0)+' observations from '+fmt(d.metrics[0].firms,0)+' issuers in '+d.sectors+' two-digit industry groups across eight quarters in 2022–25. '+pct(d.metrics[0].base_pct,1)+' of cases had a margin drop of at least 2 pp. The following comparison uses a 20% review budget.</p>'+performance(20,-1)+
  '<p>At 45 days before quarter-end, the last-margin rule achieved '+pct(d.sensitivity[0].precision_pct,1)+' precision on '+fmt(d.sensitivity[0].n,0)+' eligible cases. The eligible sample changes with the filing cutoff.</p>';
const u=d.prior_only[0];
$('study').innerHTML+='<h3>Does the model help a smaller team?</h3><p>When the review budget falls to 5%, the order changes. The model caught 19 additional drops in 410 reviews and led in six of eight quarters. This was one of several budgets checked after the main test. It needs fresh data for confirmation.</p>'+performance(5,-1);
$('study').innerHTML+='<h3>What if the next report is missing?</h3><p>Rebuilding the list from past filings alone gives '+fmt(u.cases,0)+' candidates, including '+u.missing+' with no usable outcome. Of the '+fmt(u.reviewed,0)+' last-margin alerts, '+fmt(u.hits,0)+' were confirmed and '+u.unknown+' remain unknown. That puts precision between '+pct(u.precision_min,1)+' and '+pct(u.precision_max,1)+' even if every unknown case goes the same way. These are bounds, not confidence intervals.</p>'+
  '<p>After release, '+fmt(d.cost_pairs,0)+' company-quarter pairs have comparable cost of revenue and a gross profit cross-check in both periods. Click Inspect costs in the replay to review the change per $100 of sales.</p>';
renderIndia();replay();
