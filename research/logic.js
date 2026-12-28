function scenario(r,shock,exposure,lag,price){
  const cost=r.driver*shock/100*exposure/100, active=(3-lag)/3;
  const collected=r.sales*price/100*active, delta=collected-cost;
  const need=den=>cost===0?0:active===0||den<=0?null:100*cost/(den*active);
  const keepProfit=need(r.sales),keepMargin=need(r.driver+r.rest);
  const margin=100*(r.profit+delta)/(r.sales+collected);
  return {cost,collected,delta,keepProfit,keepMargin,margin,change:margin-r.margin};
}
function customRow(arr){
  if(arr.length!==8||arr.some(x=>!Number.isFinite(x)||x<0||x>1e12))
    throw new Error('Enter eight nonnegative, finite amounts up to 10¹² crore.');
  const [s,e,f,d,t,g,h,k]=arr;
  if(s<=0||t<=0||e-f<d-1e-8||g-h<k-1e-8)
    throw new Error('Sales must be positive and expenses must cover finance costs plus the selected bill.');
  const rest=Math.max(e-f-d,0),pr=Math.max(g-h-k,0);
  const margin=100*(1-(d+rest)/s),prev=100*(1-(k+pr)/t);
  const selected=100*(k/t-d/s),remaining=100*(pr/t-rest/s);
  return {company:'My comparison',industry:'Private entry',line:'Selected cost',custom:true,
    sales:s,prev_sales:t,driver:d,prev_driver:k,rest,prev_rest:pr,profit:s-d-rest,prev_profit:t-k-pr,
    growth:100*(s/t-1),margin,prev_margin:prev,selected_pp:selected,remaining_pp:remaining,
    change_pp:margin-prev,sales_effect:(s-t)*prev/100,selected_effect:selected*s/100,remaining_effect:remaining*s/100,
    note:'Your entries are in ₹ crore. Check that both columns use comparable periods, cost definitions and reporting units.'};
}
function ranked(rows,method){
  const key='order'+method;
  return [...rows].sort((a,b)=>a[key]-b[key]);
}
function evaluate(groups,method,budget){
  const totals={n:0,review:0,hits:0,drops:0};
  for(const group of groups){
    const n=Math.ceil(group.length*budget/100);
    totals.n+=group.length;
    totals.review+=n;
    for(const row of group){
      totals.drops+=row.drop;
      if(row['order'+method]<=n)totals.hits+=row.drop;
    }
  }
  return {...totals,precision:100*totals.hits/totals.review,recall:100*totals.hits/totals.drops,
    missed:totals.drops-totals.hits,falseAlerts:totals.review-totals.hits};
}
function toCSV(rows){
  return '\uFEFF'+rows.map(r=>r.map(v=>{
    const s=String(v??'');
    const guard=typeof v==='string'&&/^\s*[=+@\-\t\r]/.test(s)?"'":'';
    return '"'+guard+s.replaceAll('"','""')+'"';
  }).join(',')).join('\r\n');
}
if(typeof module!=='undefined')module.exports={scenario,customRow,ranked,evaluate,toCSV};
