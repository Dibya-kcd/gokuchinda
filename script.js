(function(){
var rm=window.matchMedia('(prefers-reduced-motion: reduce)').matches;
var $=function(s,c){return Array.prototype.slice.call((c||document).querySelectorAll(s))};
// service radius comes from serviceArea.config.js (single source of truth)
var SA=window.SERVICE_AREA;
if(SA&&SA.radiusKm){var rk=String(Math.round(SA.radiusKm*10)/10);$('[data-sa-radius]').forEach(function(e){e.textContent=rk});$('[data-sa-count]').forEach(function(e){e.dataset.count=SA.radiusKm})}
// menu
var mb=$('.menu-btn')[0],nav=document.getElementById('nav');
if(mb)mb.addEventListener('click',function(){var o=nav.classList.toggle('open');mb.setAttribute('aria-expanded',o)});
// scroll progress bar + header shadow
var bar=$('.bar')[0],top=$('.top')[0];
function onScroll(){var h=document.documentElement,p=h.scrollTop/Math.max(1,h.scrollHeight-h.clientHeight);if(bar)bar.style.transform='scaleX('+p+')';if(top)top.classList.toggle('sc',h.scrollTop>(top.classList.contains('sc')?8:48))}
addEventListener('scroll',onScroll,{passive:true});onScroll();
// reveal
var io=new IntersectionObserver(function(es){es.forEach(function(e){if(e.isIntersecting){e.target.classList.add('in');io.unobserve(e.target)}})},{threshold:.12,rootMargin:'0px 0px -6% 0px'});
$('.rv').forEach(function(el){io.observe(el)});
// counters
function count(el){var to=+el.dataset.count,pre=el.dataset.pre||'',suf=el.dataset.suf||'',t0=null,d=1500,dec=(String(to).split('.')[1]||'').length;
 if(rm){el.textContent=pre+to.toLocaleString('en-IN')+suf;return}
 function fmt(v){return dec?v.toFixed(dec):Math.round(v).toLocaleString('en-IN')}
 function f(t){if(!t0)t0=t;var p=Math.min((t-t0)/d,1),e=1-Math.pow(1-p,3);el.textContent=pre+fmt(to*e)+suf;if(p<1)requestAnimationFrame(f)}requestAnimationFrame(f)}
var co=new IntersectionObserver(function(es){es.forEach(function(e){if(e.isIntersecting){count(e.target);co.unobserve(e.target)}})},{threshold:.6});
$('[data-count]').forEach(function(el){co.observe(el)});
// hero parallax
var hero=$('.hero')[0];
if(hero&&!rm)document.addEventListener('mousemove',function(e){var r=hero.getBoundingClientRect();if(r.bottom<0)return;hero.style.setProperty('--px',((e.clientX-r.left)/r.width-.5)*2);hero.style.setProperty('--py',((e.clientY-r.top)/Math.max(r.height,1)-.5)*2)},{passive:true});
// 3D tilt cards
if(!rm&&matchMedia('(hover:hover)').matches)$('.tcard').forEach(function(c){var i=c.firstElementChild;
 c.addEventListener('mousemove',function(e){var r=c.getBoundingClientRect(),x=(e.clientX-r.left)/r.width-.5,y=(e.clientY-r.top)/r.height-.5;i.style.transform='rotateY('+(x*12)+'deg) rotateX('+(-y*12)+'deg)'});
 c.addEventListener('mouseleave',function(){i.style.transform=''})});
// timeline progress
var tl=$('.timeline')[0];
if(tl){var prog=tl.querySelector('.prog'),lis=$('li',tl);
 function upd(){var r=tl.getBoundingClientRect(),mid=innerHeight*.58,h=Math.max(0,Math.min(r.height-50,mid-r.top-24));
  prog.style.height=h+'px';lis.forEach(function(li){li.classList.toggle('on',li.getBoundingClientRect().top<mid-10)})}
 addEventListener('scroll',upd,{passive:true});addEventListener('resize',upd);upd()}
// order widget -> WhatsApp message
var sel=$('#cat')[0],go=$('#go')[0];
if(sel&&go){function mk(){var svc=sel.options[sel.selectedIndex].parentNode.label==='Home services',verb=svc?'book':'order';go.href='https://wa.me/917847033450?text='+encodeURIComponent('Hi GO KUCHINDA, I want to '+verb+' '+sel.value+'.');var tn=go.childNodes[go.childNodes.length-1];if(tn&&tn.nodeType===3)tn.textContent=svc?'Book now':'Order now'}sel.addEventListener('change',mk);mk()}
})();
