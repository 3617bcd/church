const el = id => document.getElementById(id);
let hymns = [], current, pageNum = 1, view = 'library', query = '', theme = '';
let shelf = [];
try {
  const prior = JSON.parse(localStorage.getItem('hymn-shelf') || '[]');
  shelf = JSON.parse(localStorage.getItem('hymn-shelf-v2') || 'null') ?? prior.map(i => [305,115][i]).filter(Boolean);
} catch {}
const esc = s => String(s).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
function listing() {
  const term = query.trim().toLowerCase().replace(/\s/g,'');
  const num = term.match(/^(\d+)장?$/);
  const results = hymns.filter(h => (view !== 'saved' || shelf.includes(h.n)) && (!theme || theme === h.theme) && (num ? h.n === Number(num[1]) : [h.title,h.theme,h.key].some(s=>s.toLowerCase().replace(/\s/g,'').includes(term))));
  const total = Math.max(1,Math.ceil(results.length/30));
  pageNum = Math.min(total,pageNum);
  el('count').textContent = results.length+'곡';
  el('results').innerHTML = results.slice((pageNum-1)*30,pageNum*30).map(h =>
    '<button class="entry" data-n="'+h.n+'"><span class="no">'+h.n+'장</span><strong>'+esc(h.title)+'</strong><small class="theme">'+esc(h.theme)+'</small><small>'+esc(h.key)+'</small><small class="meter">'+esc(h.meter)+'</small></button>').join('') || '<p class="empty">'+(view==='saved'&&!shelf.length?'악보에서 ‘서재에 저장’을 누르세요.':'조건에 맞는 곡이 없습니다.')+'</p>';
  el('pages').innerHTML = total===1?'':'<button data-move="-1" '+(pageNum===1?'disabled':'')+'>이전</button><span>'+pageNum+' / '+total+'</span><button data-move="1" '+(pageNum===total?'disabled':'')+'>다음</button>';
}
function render() {
  document.querySelectorAll('nav a').forEach(a=>a.classList.toggle('on',a.hash==='#'+view));
  document.querySelector('.banner').hidden=view!=='library';
  if(view==='guide'){
    el('panel').innerHTML='<h2>서비스 설계</h2>'+[['자료 수집','곡마다 출처와 편곡·배포 허용 범위를 기록합니다.'],['버전 분류','장 번호와 곡명을 기준으로 원보와 악기별 판본을 연결합니다.'],['디지털화','제목·주제·키·박자·악보·가사를 한 곡으로 관리합니다.'],['조옮김과 악기','MusicXML 판본을 활용해 연주 키와 악기에 맞게 기보합니다.'],['송 폼','마디 범위를 정하고 반복 구간을 표시합니다.']].map(([h,p])=>'<article class="guide"><h3>'+h+'</h3><p>'+p+'</p></article>').join('');return;
  }
  el('panel').innerHTML='<div class="browse"><div><span class="eyebrow">HYMN INDEX</span><h2>'+(view==='saved'?'내 서재':'악보 목록')+' <small class="count" id="count"></small></h2></div><div class="browse-controls"><label><input id="search" type="search" placeholder="장 번호, 곡명, 키 검색" aria-label="장 번호, 곡명, 키 검색"></label><select id="themes" aria-label="주제 선택"><option value="">전체 주제</option>'+[...new Set(hymns.map(h=>h.theme))].map(t=>'<option>'+esc(t)+'</option>').join('')+'</select></div></div><div class="list" id="results"></div><div class="pages" id="pages"></div>';
  el('search').value=query;el('themes').value=theme;
  el('search').oninput=e=>{query=e.target.value;pageNum=1;listing()};
  el('themes').onchange=e=>{theme=e.target.value;pageNum=1;listing()};
  listing();
}
function updateKeep(){const yes=shelf.includes(current.n);el('keep').textContent=yes?'서재에서 제거':'서재에 저장';el('keep').setAttribute('aria-pressed',yes)}
function read(n){
  current=hymns[n-1];if(!current)return;
  closeStudio();el('studio').hidden=true;el('studio').replaceChildren();el('score').hidden=false;el('score').style.display='block';
  el('songNumber').textContent='새찬송가 '+n+'장';el('songTitle').textContent=current.title;
  el('facts').innerHTML=[current.theme,current.key,current.meter].map(v=>'<span class="tag">'+esc(v)+'</span>').join('');
  el('score').src='scores/'+n+'.png';el('score').alt=n+'장 '+current.title+' · 가사가 기보된 악보';
  el('verses').innerHTML=current.verses.map(v=>'<p>'+esc(v)+'</p>').join('');
  el('prev').disabled=n===1;el('next').disabled=n===645;el('arrange').hidden=false;el('arrange').textContent='악보 편집';
  const edition=el('edition'), historicChapter=({1:1,5:3})[n];
  edition.replaceChildren(new Option('21세기 새찬송가 · '+n+'장','modern'));
  if(historicChapter)edition.add(new Option('찬숑가 (1920) · '+historicChapter+'장','1920'));
  const source=el('scoreSource');
  source.href='https://github.com/ccmhymn/sheet';source.textContent='악보·가사 출처';
  edition.onchange=()=>{
    if(edition.value==='modern'){read(n);return}
    closeStudio();
    el('songNumber').textContent='찬숑가 (1920) '+historicChapter+'장';
    el('facts').textContent='조선예수교서회 · 원본 13쪽';
    el('score').src='scores/chansyongga-1920-p13.jpg';
    el('score').alt='찬숑가 원본 13쪽 · 제1장부터 제3장까지';
    el('arrange').hidden=true;el('words').hidden=true;
    source.href='https://commons.wikimedia.org/wiki/File:찬숑가_(1920년).pdf';
    source.textContent='원본 전권 294쪽 · 퍼블릭 도메인';
  };
  updateKeep();if(!el('reader').open)el('reader').showModal();el('reader').scrollTop=0;
}
function route(){
 const hash=location.hash.slice(1), match=hash.match(/^hymn\/(\d+)$/);
 if(match&&hymns[Number(match[1])-1]){if(!el('results'))render();read(+match[1]);return}
 if(el('reader').open){closeStudio();el('reader').close()}
 const next=['saved','guide'].includes(hash)?hash:'library';if(next!==view){query=theme='';pageNum=1}view=next;render();
}
const closeReader=()=>{location.hash=view};
el('close').onclick=closeReader;el('reader').oncancel=e=>{e.preventDefault();closeReader()};
el('keep').onclick=()=>{shelf=shelf.includes(current.n)?shelf.filter(n=>n!==current.n):[...shelf,current.n];localStorage.setItem('hymn-shelf-v2',JSON.stringify(shelf));updateKeep()};
el('prev').onclick=()=>location.hash='hymn/'+(current.n-1);el('next').onclick=()=>location.hash='hymn/'+(current.n+1);
el('panel').onclick=e=>{let row=e.target.closest('[data-n]'),move=e.target.closest('[data-move]');if(row)location.hash='hymn/'+row.dataset.n;if(move){pageNum+=Number(move.dataset.move);listing();el('panel').scrollIntoView()}};
fetch('catalog.json').then(r=>r.json()).then(data=>{hymns=data;route();window.addEventListener('hashchange',route)}).catch(()=>el('panel').textContent='악보 목록을 불러오지 못했습니다. 새로고침해 주세요.');
