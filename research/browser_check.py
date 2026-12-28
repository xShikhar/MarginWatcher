"""Create an instrumented local copy with visible browser checks. Pass the output path."""
from pathlib import Path
import sys

test=r"""
try{
 const check=(x,msg)=>{if(!x)throw Error(msg)};
 check($('details').textContent.includes('Apollo Tyres'),'initial');
 check($('scenario').textContent.includes('4.25%'),'price');
 check(document.documentElement.scrollWidth<=innerWidth,'India overflow');
 $('lag').value='3';$('lag').dispatchEvent(new Event('input'));
 check($('scenario').textContent.includes('No time'),'lag');
 $('reset').click();
 document.querySelector('[data-i="11"]').click();
 check($('scenario').textContent.includes('loss'),'loss');
 $('add').click();
 [110,105,5,60,100,90,2,50].forEach((v,i)=>$('x'+i).value=v);
 $('entry').requestSubmit();
 check($('details').textContent.includes('My comparison')&&$('details').textContent.includes('9.09%'),'custom');
 $('edit').click();$('x3').value='500';$('entry').requestSubmit();
 check($('err').textContent.length>2,'invalid costs');
 $('cancel').click();
 tabs[1].click();
 check(!$('usa').hidden&&$('compare').hidden,'US tab');
 check(!$('ranking').textContent.includes('Actual margin'),'outcomes hidden');
 check(document.documentElement.scrollWidth<=innerWidth,'Replay overflow');
 $('reveal').click();
 check($('compare').textContent.includes('1,174'),'precision');
 $('subset').value='miss';$('subset').dispatchEvent(new Event('change'));
 check(visible.length===175&&visible.every(z=>z.drop),'misses');
 $('budget').value='50';$('budget').dispatchEvent(new Event('change'));
 $('method').value='2';$('method').dispatchEvent(new Event('change'));
 check($('outcomes').textContent.includes('540'),'model');
 $('subset').value='pairs';$('subset').dispatchEvent(new Event('change'));
 document.querySelector('[data-details]').click();
 check($('breakdown').open&&$('drill').textContent.includes('cost of revenue'),'drilldown');
 $('close').click();
 $('next').click();
 check(page===1,'paging');
 $('find').value='zzzzzzzz';$('find').dispatchEvent(new Event('input'));
 check(!visible.length&&$('exportUS').disabled,'search');
 tabs[2].click();
 check(document.documentElement.scrollWidth<=innerWidth,'Evidence overflow');
 check($('proof').textContent.includes('70.6%'),'evidence');
 tabs[1].click();
 $('period').value='2025-09-30';$('period').dispatchEvent(new Event('change'));
 $('budget').value='20';$('method').value='0';$('reveal').click();
 window.scrollTo(0,0);
 document.querySelector('.brand').insertAdjacentHTML('beforeend','<small style="color:#7de2bf">PASS</small>');
}catch(error){
 document.body.innerText='FAIL — '+error.message;
}
"""
src=Path(__file__).with_name("MarginWatch.html").read_text(encoding="utf-8")
Path(sys.argv[1]).write_text(src.replace('</script>',test+'</script>'),encoding="utf-8")
