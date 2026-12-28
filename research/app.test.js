const test=require('node:test'),assert=require('node:assert/strict');
const {customRow,scenario,ranked,evaluate,toCSV}=require('./logic.js');
const {columns,data}=require('./results/replay.json');
const x=customRow([7968.15,7587.655,94.239,4241.423,6831.09,6294.794,101.046,3168.361]);
const near=(a,b)=>assert.ok(Math.abs(a-b)<1e-6);
test('Apollo and pricing timing',()=>{
  const a=scenario(x,5,100,1,3);
  near(a.cost,212.07115);near(a.margin,5.19255829);near(a.delta,-52.70815);
  near(a.keepProfit,3.99222812);near(a.keepMargin,4.24514968);
  assert.ok(scenario(x,5,100,0,3).change>0);
  assert.equal(scenario(x,5,100,3,3).keepProfit,null);
  assert.equal(scenario(x,5,0,3,3).keepMargin,0);
  near(scenario(x,10,50,1,3).delta,a.delta);
});
test('both targets solve their own equations, including losses',()=>{
  for(const a of [x,customRow([100,130,5,50,90,80,4,40])]){
    for(const lag of [0,1,2]){
      const r=scenario(a,9,80,lag,1);
      near(scenario(a,9,80,lag,r.keepMargin).change,0);
      near(scenario(a,9,80,lag,r.keepProfit).delta,0);
    }
  }
});
test('impossible or missing bills rejected',()=>{
  for(const r of [[0,1,2,3,4,5,6,7],[100,5,4,9,80,10,1,3],[100,30,0,10,80,10,1,NaN],[]])
    assert.throws(()=>customRow(r));
});
test('CSV quotes text and guards spreadsheet formulas',()=>{
  assert.ok(toCSV([['=2+2','a,"b"','a\nb',-1]]).includes('"\'=2+2","a,""b""","a\nb","-1"'));
});
test('the browser replays all methods with the same budget',()=>{
  const t=data.map(v=>Object.fromEntries(columns.map((c,i)=>[c,v[i]])));
  const groups=[...new Set(t.map(x=>x.end))].map(e=>t.filter(x=>x.end===e));
  const last=ranked(groups.at(-1),0);
  assert.equal(last[0].ticker1,'CROX');
  assert.equal(evaluate(groups,2,5).hits,323);
  assert.equal(evaluate(groups,0,5).hits,304);
  assert.equal(groups.filter(g=>evaluate([g],2,5).hits>evaluate([g],0,5).hits).length,6);
  for(const [i,hits] of [1174,1066,1142].entries()){
    const result=evaluate(groups,i,20);
    assert.equal(result.hits,hits);assert.equal(result.review,1630);
    assert.equal(result.drops,2695);
    assert.equal(result.missed+result.hits,result.drops);
    assert.equal(result.falseAlerts+result.hits,result.review);
    const more=evaluate(groups,i,50);
    assert.ok(more.missed<result.missed&&more.review>result.review);
  }
});
