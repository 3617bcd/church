const el = id => document.getElementById(id);
const esc = s => String(s).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
let hymns = [], current, pageNum = 1, view = 'library', query = '', theme = '', lastList = 'library';

// 내 악보: 라이브러리 원본을 가져온 개인 사본. 원본(catalog·parts)은 절대 바꾸지 않는다.
const COPIES = 'hymn-copies-v1';
const store = {
  get(key,fallback){try{const v=JSON.parse(localStorage.getItem(key));return v??fallback}catch{return fallback}},
  set(key,value){try{localStorage.setItem(key,JSON.stringify(value));return true}catch{return false}},
  raw(key){try{return localStorage.getItem(key)}catch{return null}},
  remove(key){try{localStorage.removeItem(key)}catch{}}
};
let copies = [];
const uid = () => Date.now().toString(36)+Math.random().toString(36).slice(2,7);
const defaultName = n => n+'장 '+hymns[n-1].title;
const copyKey = id => 'hymn-copy-'+id;
function saveCopies(){return store.set(COPIES,copies)}
function loadCopies(){
  const saved=store.get(COPIES,null);
  if(Array.isArray(saved)){copies=saved.filter(c=>c&&c.id&&(c.kind==='upload'||hymns[c.n-1]));return}
  // 이전 버전의 '서재'와 곡별 편집 내용을 사본으로 옮긴다. 이전 데이터는 지우지 않는다.
  let shelf=store.get('hymn-shelf-v2',null);
  if(!Array.isArray(shelf))shelf=(store.get('hymn-shelf',[])||[]).map(i=>[305,115][i]).filter(Boolean);
  const nums=new Set(shelf.filter(n=>hymns[n-1]));
  try{for(let i=0;i<localStorage.length;i++){const m=/^hymn-arrangement-v1-(\d+)$/.exec(localStorage.key(i)||'');if(m&&hymns[m[1]-1])nums.add(Number(m[1]))}}catch{}
  const now=Date.now();
  copies=[...nums].sort((a,b)=>a-b).map(n=>{
    const c={id:uid(),n,name:defaultName(n),created:now,updated:now};
    const old=store.raw('hymn-arrangement-v1-'+n);
    if(old)try{localStorage.setItem(copyKey(c.id),old)}catch{}
    return c;
  });
  saveCopies();
}
function createCopy(n,fromId){
  const now=Date.now(), from=fromId&&copies.find(c=>c.id===fromId);
  const c=from?{...from,id:uid(),name:from.name+' 사본',created:now,updated:now}:{id:uid(),n,name:defaultName(n),created:now,updated:now};
  if(from){const s=store.raw(copyKey(from.id));if(s)try{localStorage.setItem(copyKey(c.id),s)}catch{}
    if(from.kind==='upload')files.get(from.id).then(r=>r&&files.put(c.id,r))}
  copies.unshift(c);saveCopies();return c;
}
function deleteCopy(id){
  const c=copies.find(x=>x.id===id);if(!c)return false;
  const used=contis.filter(x=>x.items.some(i=>i.copyId===id)).length;
  if(!confirm('‘'+c.name+'’을(를) 내 악보에서 삭제할까요? 라이브러리 원본은 그대로 남습니다.'+(used?' 이 악보가 들어 있는 콘티 '+used+'개에서도 빠집니다.':'')))return false;
  contis.forEach(x=>{x.items=x.items.filter(i=>i.copyId!==id)});saveContis();
  copies=copies.filter(x=>x.id!==id);store.remove(copyKey(id));if(c.kind==='upload')files.del(id);saveCopies();return true;
}
const KEY_NAMES=['C','D♭','D','E♭','E','F','G♭','G','A♭','A','B♭','B'];
const keyIndex = k => ({C:0,Db:1,D:2,Eb:3,E:4,F:5,Gb:6,G:7,Ab:8,A:9,Bb:10,B:11})[k.replace(/m$/,'')];
const FILE_KIND={musicxml:'MusicXML',pdf:'PDF',image:'이미지'};
function copyOrigin(c){return c.kind==='upload'?'직접 올린 악보 · '+FILE_KIND[c.fileType]+' · '+c.file:'원본 새찬송가 '+c.n+'장 · '+hymns[c.n-1].title}
function copySummary(c){
  if(c.kind==='upload'&&c.fileType!=='musicxml')return ['보기 전용'];
  const h=c.kind==='upload'?{key:''}:hymns[c.n-1], s=store.get(copyKey(c.id),null), tags=[];
  if(!s)return ['원본 그대로'];
  const minor=/m$/.test(h.key);
  if(h.key&&Number.isInteger(s.key)&&s.key!==keyIndex(h.key))tags.push('키 '+KEY_NAMES[keyIndex(h.key)]+(minor?'m':'')+' → '+KEY_NAMES[s.key]+(minor?'m':''));
  if(s.instrument==='flute')tags.push('플루트');else if(s.instrument==='clarinet')tags.push('클라리넷');
  if(s.edits&&Object.values(s.edits).some(b=>b&&Object.values(b).some(n=>n&&Object.keys(n).length)))tags.push('가사 수정');
  if(Array.isArray(s.form)&&(s.form.length>1||s.form.some(f=>f.repeat>1||f.name)))tags.push('송폼 '+s.form.length+'구간');
  return tags.length?tags:['원본 그대로'];
}

function navOn(name){document.querySelectorAll('nav a').forEach(a=>a.classList.toggle('on',a.hash==='#'+name))}
function listing() {
  const term = query.trim().toLowerCase().replace(/\s/g,'');
  const num = term.match(/^(\d+)장?$/);
  if(view==='mine'){
    const rows=copies.filter(c=>!term||(num?c.n===Number(num[1]):(c.name+copyOrigin(c)).toLowerCase().replace(/\s/g,'').includes(term)));
    el('count').textContent=copies.length+'개';
    el('results').innerHTML=rows.map(c=>'<div class="mine-row"><button class="mine-open" data-open="'+c.id+'"><strong>'+esc(c.name)+'</strong><small>'+esc(copyOrigin(c))+' · '+new Date(c.updated).toLocaleDateString('ko-KR')+' 수정</small><span>'+copySummary(c).map(t=>'<span class="tag">'+esc(t)+'</span>').join('')+usageTags(usageOf(c.id))+'</span>'+usageLine(usageOf(c.id))+'</button><div class="row-actions"><button data-dup="'+c.id+'">복제</button><button data-del="'+c.id+'">삭제</button></div></div>').join('')
      || '<p class="empty">'+(copies.length?'조건에 맞는 악보가 없습니다.':'아직 가져온 악보가 없습니다. <a href="#library">악보 라이브러리</a>에서 곡을 골라 ‘내 악보로 가져오기’를 누르거나, 위의 ‘악보 파일 올리기’로 가진 악보를 올리세요.')+'</p>';
    el('pages').innerHTML='';return;
  }
  const results = hymns.filter(h => (!theme || theme === h.theme) && (num ? h.n === Number(num[1]) : [h.title,h.theme,h.key].some(s=>s.toLowerCase().replace(/\s/g,'').includes(term))));
  const total = Math.max(1,Math.ceil(results.length/30));
  pageNum = Math.min(total,pageNum);
  const mineCount=n=>copies.filter(c=>c.n===n).length;
  const ups=term?copies.filter(c=>c.kind==='upload'&&(c.name+c.file).toLowerCase().replace(/\s/g,'').includes(term)):[];
  el('count').textContent = results.length+'곡'+(ups.length?' · 내가 올린 악보 '+ups.length+'곡':'');
  el('results').innerHTML = (ups.length?'<p class="eyebrow up-head">내가 올린 악보 (이 브라우저에만 저장)</p>'+ups.map(c=>'<button class="entry" data-open="'+c.id+'"><span class="no">'+FILE_KIND[c.fileType]+'</span><strong>'+esc(c.name)+usageBadge(usageOf(c.id))+'</strong><small class="theme">직접 올림</small><small>'+esc(c.file)+'</small><small class="meter"></small></button>').join('')+(results.length?'<p class="eyebrow up-head">새찬송가</p>':''):'')+results.slice((pageNum-1)*30,pageNum*30).map(h =>
    '<button class="entry" data-n="'+h.n+'"><span class="no">'+h.n+'장</span><strong>'+esc(h.title)+(mineCount(h.n)?' <em class="mine-badge">내 악보 '+mineCount(h.n)+'</em>':'')+usageBadge(usageOfHymn(h.n))+'</strong><small class="theme">'+esc(h.theme)+'</small><small>'+esc(h.key)+'</small><small class="meter">'+esc(h.meter)+'</small></button>').join('') || (ups.length?'':'<p class="empty">조건에 맞는 곡이 없습니다.</p>');
  el('pages').innerHTML = total===1?'':'<button data-move="-1" '+(pageNum===1?'disabled':'')+'>이전</button><span>'+pageNum+' / '+total+'</span><button data-move="1" '+(pageNum===total?'disabled':'')+'>다음</button>';
}
function render() {
  navOn(view==='conti'?'mine':view);
  if(view==='conti'){el('panel').dataset.ready='1';document.querySelector('.banner').hidden=true;renderConti();return}
  el('panel').dataset.ready='1';
  document.querySelector('.banner').hidden=view!=='library';
  if(view==='guide'){
    el('panel').innerHTML='<h2>서비스 설계</h2>'+[['가져와서 고치기','라이브러리 원본은 그대로 두고, 내 악보로 가져온 사본만 고칩니다. 같은 곡을 여러 번 가져와 예배마다 다르게 편곡할 수 있습니다.'],['자료 수집','곡마다 출처와 편곡·배포 허용 범위를 기록합니다.'],['버전 분류','장 번호와 곡명을 기준으로 원보와 악기별 판본을 연결합니다.'],['디지털화','제목·주제·키·박자·악보·가사를 한 곡으로 관리합니다.'],['조옮김과 악기','MusicXML 판본을 활용해 연주 키와 악기에 맞게 기보합니다. 화음 기호도 함께 옮깁니다.'],['가사','한 절을 문장으로 통째로 고치면 한 글자씩 음표에 자동으로 나뉘어 들어갑니다. 음표별로 한 칸씩 고칠 수도 있습니다.'],['송 폼','마디를 눌러 구간을 고르고 전주·절·후렴 같은 이름을 붙여 연주 순서를 만듭니다.']].map(([h,p])=>'<article class="guide"><h3>'+h+'</h3><p>'+p+'</p></article>').join('');return;
  }
  const mine=view==='mine';
  el('panel').innerHTML=(mine?mineTabs('all'):'')+'<div class="browse"><div><span class="eyebrow">'+(mine?'MY SCORES':'HYMN INDEX')+'</span><h2>'+(mine?'내 악보':'악보 목록')+' <small class="count" id="count"></small></h2></div><div class="browse-controls"><label><input id="search" type="search" placeholder="'+(mine?'이름, 장 번호 검색':'장 번호, 곡명, 키 검색')+'" aria-label="검색"></label>'+(mine?'':'<select id="themes" aria-label="주제 선택"><option value="">전체 주제</option>'+[...new Set(hymns.map(h=>h.theme))].map(t=>'<option>'+esc(t)+'</option>').join('')+'</select>')+'</div></div>'+(mine?'<div class="upload-row"><label class="upload primary">악보 파일 올리기<input type="file" id="upload" accept=".musicxml,.xml,.mxl,.pdf,image/*" multiple hidden></label><span class="note">MusicXML(.musicxml·.xml·.mxl)은 키·가사·송폼까지 편집, PDF·이미지는 보기만 됩니다. 올린 파일은 이 브라우저에만 저장되고 공개되지 않습니다.</span></div><p class="note" id="uploadStatus" role="status"></p><p class="note">라이브러리에서 가져오거나 직접 올린 내 사본입니다. 여기서 고친 내용은 원본에 영향을 주지 않습니다.</p>':'')+'<div class="list" id="results"></div><div class="pages" id="pages"></div>';
  el('search').value=query;
  el('search').oninput=e=>{query=e.target.value;pageNum=1;listing()};
  if(!mine){el('themes').value=theme;el('themes').onchange=e=>{theme=e.target.value;pageNum=1;listing()}}
  else el('upload').onchange=e=>uploadFiles([...e.target.files]).then(()=>{e.target.value=''});
  listing();
}
function updateImport(){
  const mine=copies.filter(c=>c.n===current.n), u=usageOfHymn(current.n);
  el('usage').innerHTML=u.sung.length||u.planned.length?usageLine(u):'';
  el('contiPick').hidden=true;
  el('openMine').hidden=!mine.length;
  el('openMine').textContent='내 악보에서 열기'+(mine.length>1?' (최근 수정본 · 총 '+mine.length+'개)':'');
  el('import').textContent=mine.length?'한 번 더 가져오기':'내 악보로 가져오기';
}
function read(n){
  current=hymns[n-1];if(!current)return;
  el('score').hidden=false;el('words').hidden=false;el('import').hidden=false;el('toConti').hidden=false;el('importNote').hidden=false;
  el('songNumber').textContent='새찬송가 '+n+'장';el('songTitle').textContent=current.title;
  el('facts').innerHTML=[current.theme,current.key,current.meter].map(v=>'<span class="tag">'+esc(v)+'</span>').join('');
  el('score').src='scores/'+n+'.png';el('score').alt=n+'장 '+current.title+' · 가사가 기보된 악보';
  el('verses').innerHTML=current.verses.map(v=>'<p>'+esc(v)+'</p>').join('');
  el('prev').disabled=n===1;el('next').disabled=n===hymns.length;
  const edition=el('edition'), historicChapter=({1:1,5:3})[n];
  edition.replaceChildren(new Option('21세기 새찬송가 · '+n+'장','modern'));
  if(historicChapter)edition.add(new Option('찬송가 1920년판 · '+historicChapter+'장','1920'));
  edition.parentElement.hidden=!historicChapter;
  const source=el('scoreSource');
  source.href='https://github.com/ccmhymn/sheet';source.textContent='악보·가사 출처';
  edition.onchange=()=>{
    if(edition.value==='modern'){read(n);return}
    el('songNumber').textContent='찬송가 1920년판 (원제: 찬숑가) '+historicChapter+'장';
    el('facts').textContent='조선예수교서회 · 원본 13쪽';
    el('score').src='scores/chansyongga-1920-p13.jpg';
    el('score').alt='찬송가 1920년판 원본 13쪽 · 제1장부터 제3장까지';
    el('import').hidden=true;el('openMine').hidden=true;el('toConti').hidden=true;el('contiPick').hidden=true;el('usage').innerHTML='';el('importNote').hidden=true;el('words').hidden=true;
    source.href='https://commons.wikimedia.org/wiki/File:찬숑가_(1920년).pdf';
    source.textContent='원본 전권 294쪽 · 퍼블릭 도메인';
  };
  updateImport();if(!el('reader').open)el('reader').showModal();el('reader').scrollTop=0;
}
function route(){
  const hash=location.hash.slice(1)||'library';
  if(hash==='saved'){location.replace('#mine');return}
  const h=hash.match(/^hymn\/(\d+)$/);
  if(h&&hymns[Number(h[1])-1]){if(!el('panel').dataset.ready){view='library';render()}read(Number(h[1]));return}
  if(el('reader').open)el('reader').close();
  lastList=hash;
  const m=hash.match(/^mine\/([\w-]+)$/);
  if(m){
    const c=copies.find(x=>x.id===m[1]);
    if(!c){location.replace('#mine');return}
    navOn('mine');el('panel').dataset.ready='1';document.querySelector('.banner').hidden=true;
    if(view==='editor'&&Editor.isOpen(c.id))return;
    view='editor';
    if(c.kind!=='upload'){Editor.open(c,hymns[c.n-1]);return}
    Editor.close();el('panel').innerHTML='<p class="note">악보 파일을 여는 중…</p>';
    files.get(c.id).then(rec=>{if(location.hash!=='#mine/'+c.id)return;if(!rec){el('panel').innerHTML='<p class="empty">이 브라우저에서 파일을 찾지 못했습니다. 다른 브라우저나 기기에서 올린 악보일 수 있습니다. <a href="#mine">내 악보</a></p>';return}
      if(c.fileType==='musicxml')Editor.open(c,{n:null,title:c.name,verses:[]},rec.xml);else showFile(c,rec)});return;
  }
  Editor.close();closeFile();
  const w=hash.match(/^conti(?:\/(\d{4}-\d{2}-\d{2}))?$/);
  if(w){contiWeek=w[1]?ymd(sundayOf(parseYmd(w[1]))):thisSunday();if(w[1]&&w[1]!==contiWeek){location.replace('#conti/'+contiWeek);return}view='conti';render();return}
  const next=['mine','guide'].includes(hash)?hash:'library';if(next!==view){query=theme='';pageNum=1}view=next;render();
}
const closeReader=()=>{location.hash=lastList};
el('close').onclick=closeReader;el('reader').oncancel=e=>{e.preventDefault();closeReader()};
el('import').onclick=()=>{const c=createCopy(current.n);lastList='mine/'+c.id;location.hash='mine/'+c.id};
el('toConti').onclick=()=>{const box=el('contiPick');box.hidden=!box.hidden;if(!box.hidden){el('pickWeek').value=thisSunday();fillPick()}};
function fillPick(){
  const wk=ymd(sundayOf(parseYmd(el('pickWeek').value||thisSunday()))),list=contis.filter(c=>c.date===wk);
  el('pickWeekLabel').textContent=weekLabel(wk)+' · '+sundayLabel(wk);
  el('pickConti').innerHTML=list.map(c=>'<option value="'+c.id+'">'+esc(c.title)+' ('+c.items.length+'곡)</option>').join('')+'<option value="">+ 새 콘티 (주일 예배)</option>';
  const mine=copies.filter(c=>c.n===current.n).sort((a,b)=>b.updated-a.updated);
  el('pickCopy').innerHTML=mine.map(c=>'<option value="'+c.id+'">내 악보의 ‘'+esc(c.name)+'’ 사용</option>').join('')+'<option value="">새로 가져와서 사용</option>';
}
el('pickWeek').onchange=fillPick;
el('pickGo').onclick=()=>{
  const wk=ymd(sundayOf(parseYmd(el('pickWeek').value||thisSunday())));contiWeek=wk;
  const copy=copies.find(c=>c.id===el('pickCopy').value)||createCopy(current.n);
  const target=el('pickConti').value||newConti(wk).id;
  addToConti(target,copy.id);lastList='conti/'+wk;location.hash='conti/'+wk;
};
el('openMine').onclick=()=>{const c=copies.filter(x=>x.n===current.n).sort((a,b)=>b.updated-a.updated)[0];if(c){lastList='mine/'+c.id;location.hash='mine/'+c.id}};
el('prev').onclick=()=>location.hash='hymn/'+(current.n-1);el('next').onclick=()=>location.hash='hymn/'+(current.n+1);
el('panel').onclick=e=>{
  if(view==='editor')return;
  const row=e.target.closest('[data-n]'),move=e.target.closest('[data-move]'),open=e.target.closest('[data-open]'),dup=e.target.closest('[data-dup]'),del=e.target.closest('[data-del]');
  if(row)location.hash='hymn/'+row.dataset.n;
  if(move){pageNum+=Number(move.dataset.move);listing();el('panel').scrollIntoView()}
  if(open)location.hash='mine/'+open.dataset.open;
  if(dup){const from=copies.find(c=>c.id===dup.dataset.dup);if(from){createCopy(from.n,from.id);listing()}}
  if(del&&deleteCopy(del.dataset.del))listing();
};
fetch('catalog.json').then(r=>r.json()).then(data=>{hymns=data;loadCopies();route();window.addEventListener('hashchange',route)}).catch(()=>el('panel').textContent='악보 목록을 불러오지 못했습니다. 새로고침해 주세요.');

// ---------- 직접 올린 악보 (IndexedDB: 이 브라우저에만 저장, 서버로 보내지 않는다) ----------
const files={
  db:null,
  open(){return this.db||(this.db=new Promise((ok,no)=>{const r=indexedDB.open('hymn-files',1);r.onupgradeneeded=()=>r.result.createObjectStore('files');r.onsuccess=()=>ok(r.result);r.onerror=()=>no(r.error)}))},
  async run(mode,fn){const db=await this.open();return new Promise((ok,no)=>{const t=db.transaction('files',mode),req=fn(t.objectStore('files'));t.oncomplete=()=>ok(req?.result);t.onerror=()=>no(t.error)})},
  get(id){return this.run('readonly',st=>st.get(id)).catch(()=>null)},
  put(id,rec){return this.run('readwrite',st=>st.put(rec,id))},
  del(id){return this.run('readwrite',st=>st.delete(id)).catch(()=>{})}
};
// .mxl(압축 MusicXML)을 푼다. 브라우저 내장 DecompressionStream 사용.
async function unzipMxl(buf){
  const dv=new DataView(buf),bytes=new Uint8Array(buf),dec=new TextDecoder();
  let e=buf.byteLength-22;while(e>=0&&dv.getUint32(e,true)!==0x06054b50)e--;
  if(e<0)throw Error('압축 파일이 아닙니다');
  const entries={};let p=dv.getUint32(e+16,true);
  for(let k=0,n=dv.getUint16(e+10,true);k<n;k++){
    if(dv.getUint32(p,true)!==0x02014b50)break;
    const method=dv.getUint16(p+10,true),size=dv.getUint32(p+20,true),nl=dv.getUint16(p+28,true),xl=dv.getUint16(p+30,true),cl=dv.getUint16(p+32,true),local=dv.getUint32(p+42,true);
    const name=dec.decode(bytes.subarray(p+46,p+46+nl)),start=local+30+dv.getUint16(local+26,true)+dv.getUint16(local+28,true);
    entries[name]={method,start,size};p+=46+nl+xl+cl;
  }
  const read=async name=>{const x=entries[name];if(!x)return null;const raw=bytes.subarray(x.start,x.start+x.size);
    if(x.method===0)return dec.decode(raw);
    return new Response(new Blob([raw]).stream().pipeThrough(new DecompressionStream('deflate-raw'))).text()};
  const container=await read('META-INF/container.xml');
  const root=container&&new DOMParser().parseFromString(container,'application/xml').querySelector('rootfile')?.getAttribute('full-path');
  const name=root||Object.keys(entries).find(n=>!n.startsWith('META-INF')&&/\.(xml|musicxml)$/i.test(n));
  const xml=name&&await read(name);if(!xml)throw Error('악보 파일을 찾지 못했습니다');
  return xml;
}
// 편집기가 다룰 수 있게 정리한다: 첫 파트만 남기고, 성부·조표·박자가 없으면 기본값을 넣는다.
function normalizeXml(text){
  const doc=new DOMParser().parseFromString(text,'application/xml'),root=doc.documentElement;
  if(doc.querySelector('parsererror'))throw Error('MusicXML 형식이 아닙니다');
  if(root.localName!=='score-partwise')throw Error('score-partwise 형식의 MusicXML만 편집할 수 있습니다');
  const parts=[...root.children].filter(c=>c.localName==='part');
  if(!parts.length||!parts[0].querySelector('measure'))throw Error('마디가 없는 악보입니다');
  const first=parts[0],multi=parts.length>1;
  parts.slice(1).forEach(x=>x.remove());
  root.querySelector('part-list')?.querySelectorAll('score-part').forEach(sp=>{if(sp.getAttribute('id')!==first.getAttribute('id'))sp.remove()});
  first.querySelectorAll('note').forEach(n=>{if(!n.querySelector('voice')){const v=doc.createElement('voice');v.textContent='1';n.append(v)}});
  const m1=first.querySelector('measure');let at=[...m1.children].find(c=>c.localName==='attributes');
  if(!at){at=doc.createElement('attributes');m1.prepend(at)}
  const make=(tag,kids)=>{const n=doc.createElement(tag);kids.forEach(([t,v])=>{const c=doc.createElement(t);c.textContent=v;n.append(c)});return n};
  if(!first.querySelector('attributes key')){const k=make('key',[['fifths','0']]),d=at.querySelector('divisions');d?d.after(k):at.prepend(k)}
  if(!at.querySelector('time')){const t=make('time',[['beats','4'],['beat-type','4']]),k=at.querySelector('key');k?k.after(t):at.append(t)}
  return {xml:new XMLSerializer().serializeToString(doc),multi};
}
async function uploadFiles(list){
  const status=el('uploadStatus'),done=[],fail=[];
  for(const f of list){
    const ext=(f.name.split('.').pop()||'').toLowerCase(),base=f.name.replace(/\.[^.]+$/,'');
    try{
      let fileType,rec,note='',title='';
      if(ext==='mxl'||ext==='xml'||ext==='musicxml'){
        const raw=ext==='mxl'?await unzipMxl(await f.arrayBuffer()):await f.text();
        const r=normalizeXml(raw);fileType='musicxml';rec={xml:r.xml};if(r.multi)note=' (여러 파트 중 첫 파트만)';
        title=new DOMParser().parseFromString(r.xml,'application/xml').querySelector('work-title,movement-title')?.textContent?.trim()||'';
      }else if(ext==='pdf'||f.type==='application/pdf'){fileType='pdf';rec={blob:f,type:'application/pdf'}}
      else if(f.type.startsWith('image/')){fileType='image';rec={blob:f,type:f.type}}
      else throw Error('지원하지 않는 파일 형식입니다');
      const now=Date.now(),c={id:uid(),kind:'upload',fileType,file:f.name,name:title||base,created:now,updated:now};
      await files.put(c.id,rec);copies.unshift(c);saveCopies();done.push(f.name+note);
    }catch(err){fail.push(f.name+': '+(err.message||'읽지 못했습니다'))}
  }
  if(status)status.textContent=(done.length?done.length+'개를 올렸습니다: '+done.join(', ')+'. ':'')+(fail.length?'올리지 못한 파일: '+fail.join(' / '):'');
  if(view==='mine')listing();
}
let fileUrl=null;
function closeFile(){if(fileUrl){URL.revokeObjectURL(fileUrl);fileUrl=null}}
function showFile(c,rec){
  closeFile();fileUrl=URL.createObjectURL(rec.blob);
  el('panel').innerHTML='<div class="editor"><div class="ed-top"><a href="#mine" class="back">← 내 악보</a><input id="copyName" class="copy-name" value="'+esc(c.name)+'" aria-label="악보 이름"><p class="origin">직접 올린 악보 · '+esc(c.file)+' · 이 브라우저에만 저장됩니다</p><div class="ed-actions"><a class="action" href="'+fileUrl+'" download="'+esc(c.file)+'">파일 내려받기</a></div></div><p class="note">'+FILE_KIND[c.fileType]+' 파일은 보기만 됩니다. 키·가사·송폼을 고치려면 같은 곡을 MusicXML로 올려 주세요.</p>'
    +(c.fileType==='pdf'?'<iframe class="file-view pdf" src="'+fileUrl+'" title="'+esc(c.name)+'"></iframe>':'<img class="file-view" src="'+fileUrl+'" alt="'+esc(c.name)+' 악보">')+'</div>';
  el('copyName').oninput=e=>{c.name=e.target.value.trim()||c.file;c.updated=Date.now();saveCopies()};
}

// ---------- 주차별 콘티 ----------
// 콘티는 '내 악보' 사본을 가리키는 순서 목록이다. 콘티에서 빼도 사본은 지워지지 않는다.
const CONTIS='hymn-contis-v1';
let contis=store.get(CONTIS,[]);if(!Array.isArray(contis))contis=[];
const saveContis=()=>store.set(CONTIS,contis);
const pad=n=>String(n).padStart(2,'0');
const ymd=d=>d.getFullYear()+'-'+pad(d.getMonth()+1)+'-'+pad(d.getDate());
const parseYmd=s=>{const [y,m,d]=s.split('-').map(Number);return new Date(y,m-1,d)};
// 월요일부터 주일까지를 한 주로 보고, 그 주의 주일 날짜로 주차를 부른다.
const sundayOf=d=>{const x=new Date(d.getFullYear(),d.getMonth(),d.getDate());x.setDate(x.getDate()+(7-x.getDay())%7);return x};
const thisSunday=()=>ymd(sundayOf(new Date()));
const shiftWeek=(s,n)=>{const d=parseYmd(s);d.setDate(d.getDate()+7*n);return ymd(d)};
const ORD=['첫째','둘째','셋째','넷째','다섯째'];
const weekLabel=s=>{const d=parseYmd(s);return d.getFullYear()+'년 '+(d.getMonth()+1)+'월 '+ORD[Math.ceil(d.getDate()/7)-1]+' 주'};
const sundayLabel=s=>{const d=parseYmd(s);return (d.getMonth()+1)+'월 '+d.getDate()+'일 주일'};
let contiWeek=thisSunday(), activeConti=null, contiQuery='';
function newConti(date,from){
  const now=Date.now(),c={id:uid(),date,title:from?from.title:'주일 예배',memo:'',items:from?from.items.map(i=>({...i})):[],created:now,updated:now};
  contis.push(c);saveContis();activeConti=c.id;return c;
}
function addToConti(contiId,copyId,at){
  let c=contis.find(x=>x.id===contiId);
  if(!c){c=contis.find(x=>x.date===contiWeek)||newConti(contiWeek)}
  c.items.splice(at==null?c.items.length:at,0,{copyId,note:''});c.updated=Date.now();activeConti=c.id;saveContis();return c;
}
function mineTabs(active){return '<div class="mine-tabs" role="tablist"><a href="#mine" role="tab" aria-selected="'+(active==='all')+'">전체 악보</a><a href="#conti/'+contiWeek+'" role="tab" aria-selected="'+(active==='conti')+'">주차별 콘티</a></div>'}
function renderConti(){
  const week=contis.filter(c=>c.date===contiWeek), prev=contis.filter(c=>c.date<contiWeek).sort((a,b)=>b.date.localeCompare(a.date)), last=prev.length?prev[0].date:null;
  const weeks=[...new Set(contis.map(c=>c.date))].sort().reverse();
  if(!week.some(c=>c.id===activeConti))activeConti=week[0]?.id||null;
  const item=(c,it,k)=>{const cp=copies.find(x=>x.id===it.copyId);
    return '<li class="citem" draggable="true" data-conti="'+c.id+'" data-k="'+k+'"><span class="num">'+(k+1)+'</span><div class="cmain">'+(cp?'<a href="#mine/'+cp.id+'"><strong>'+esc(cp.name)+'</strong></a><small>'+esc(copyOrigin(cp))+'</small><span>'+copySummary(cp).map(t=>'<span class="tag">'+esc(t)+'</span>').join('')+'</span>':'<strong class="gone">삭제된 악보</strong><small>내 악보에서 지워진 곡입니다</small>')+'<input class="cnote" data-note="'+k+'" value="'+esc(it.note)+'" placeholder="메모 (예: 전주 4마디, 2절 생략)" aria-label="곡 메모"></div><div class="cact"><button data-cmove="-1" aria-label="위로" '+(!k?'disabled':'')+'>↑</button><button data-cmove="1" aria-label="아래로" '+(k===c.items.length-1?'disabled':'')+'>↓</button><button data-cdel aria-label="콘티에서 빼기">빼기</button></div></li>'};
  el('panel').innerHTML='<div id="contiRoot">'+mineTabs('conti')
    +'<div class="week-nav"><button data-week="-1">← 지난 주</button><div class="week-title"><h2>'+weekLabel(contiWeek)+'</h2><small>'+sundayLabel(contiWeek)+(contiWeek===thisSunday()?' · 이번 주':'')+'</small></div><button data-week="1">다음 주 →</button>'+(contiWeek!==thisSunday()?'<button data-week="0">이번 주</button>':'')+'<label class="pick-date">날짜로 이동 <input type="date" id="weekDate" value="'+contiWeek+'"></label></div>'
    +'<div class="conti-wrap"><aside class="picker"><h3>내 악보에서 넣기</h3><p class="note">끌어서 콘티에 놓거나 + 를 누르세요.</p><input type="search" id="pickSearch" placeholder="이름, 장 번호 검색" value="'+esc(contiQuery)+'" aria-label="내 악보 검색"><ul id="pickList" class="pick-list"></ul><a class="note" href="#library">라이브러리에서 더 찾기 →</a></aside>'
    +'<section class="contis">'+(week.length?week.map(c=>'<article class="conti'+(c.id===activeConti?' active':'')+'" data-conti="'+c.id+'"><div class="conti-head"><input class="ctitle" data-ctitle value="'+esc(c.title)+'" aria-label="콘티 이름"><span class="note">'+c.items.length+'곡</span><button data-cdup>복제</button><button data-cremove>콘티 삭제</button></div><textarea class="cmemo" data-cmemo rows="1" placeholder="콘티 메모 (예: 설교 본문, 인도자, 연습 시간)" aria-label="콘티 메모">'+esc(c.memo)+'</textarea><ol class="citems">'+c.items.map((it,k)=>item(c,it,k)).join('')+'<li class="cdrop">여기로 악보를 끌어 놓으세요</li></ol></article>').join(''):'<div class="empty"><p>'+sundayLabel(contiWeek)+' 콘티가 아직 없습니다.</p></div>')
    +'<div class="conti-new"><button class="primary" data-cnew>+ 새 콘티</button>'+(last?'<button data-ccopy="'+last+'">'+sundayLabel(last)+' 콘티 복사해 오기</button>':'')+'</div></section></div>'
    +(weeks.length?'<section class="weeks"><h3>콘티가 있는 주</h3><div class="chips">'+weeks.map(w=>'<a class="chip'+(w===contiWeek?' on':'')+'" href="#conti/'+w+'">'+sundayLabel(w)+' <small>'+contis.filter(c=>c.date===w).length+'</small></a>').join('')+'</div></section>':'')+'</div>';
  renderPicker();
  const panel=el('contiRoot');
  el('pickSearch').oninput=e=>{contiQuery=e.target.value;renderPicker()};
  el('weekDate').onchange=e=>{if(e.target.value)location.hash='conti/'+ymd(sundayOf(parseYmd(e.target.value)))};
  panel.onclick=e=>{
    const t=e.target,wk=t.closest('[data-week]'),card=t.closest('article.conti'),c=card&&contis.find(x=>x.id===card.dataset.conti);
    if(card)activeConti=card.dataset.conti;
    if(wk){const n=Number(wk.dataset.week);location.hash='conti/'+(n?shiftWeek(contiWeek,n):thisSunday());return}
    if(t.closest('[data-cnew]')){newConti(contiWeek);renderConti();panel.querySelector('article.active .ctitle')?.select();return}
    const cc=t.closest('[data-ccopy]');if(cc){contis.filter(x=>x.date===cc.dataset.ccopy).forEach(x=>newConti(contiWeek,x));renderConti();return}
    const add=t.closest('[data-padd]');if(add){addToConti(activeConti,add.dataset.padd);renderConti();return}
    if(!c)return;
    if(t.closest('[data-cdup]')){newConti(contiWeek,c).title=c.title+' 사본';saveContis();renderConti();return}
    if(t.closest('[data-cremove]')){if(confirm('‘'+c.title+'’ 콘티를 삭제할까요? 들어 있던 악보는 내 악보에 그대로 남습니다.')){contis=contis.filter(x=>x!==c);saveContis();renderConti()}return}
    const li=t.closest('li.citem');if(!li)return;const k=Number(li.dataset.k);
    const mv=t.closest('[data-cmove]');if(mv){const j=k+Number(mv.dataset.cmove);[c.items[k],c.items[j]]=[c.items[j],c.items[k]];c.updated=Date.now();saveContis();renderConti();return}
    if(t.closest('[data-cdel]')){c.items.splice(k,1);c.updated=Date.now();saveContis();renderConti()}
  };
  panel.oninput=e=>{
    const t=e.target,card=t.closest('article.conti');if(!card)return;const c=contis.find(x=>x.id===card.dataset.conti);
    if(t.dataset.ctitle!=null)c.title=t.value;else if(t.dataset.cmemo!=null)c.memo=t.value;else if(t.dataset.note!=null)c.items[Number(t.dataset.note)].note=t.value;else return;
    c.updated=Date.now();saveContis();
  };
  // 끌어 놓기: 내 악보 목록에서 콘티로(복사), 콘티 안·콘티 사이에서 곡 이동
  panel.ondragstart=e=>{
    const p=e.target.closest('[data-pick]'),li=e.target.closest('li.citem');
    if(p){e.dataTransfer.setData('text/x-copy-id',p.dataset.pick);e.dataTransfer.effectAllowed='copy'}
    else if(li){e.dataTransfer.setData('text/x-conti-item',JSON.stringify({conti:li.dataset.conti,k:Number(li.dataset.k)}));e.dataTransfer.effectAllowed='move';li.classList.add('dragging')}
  };
  const target=e=>{const card=e.target.closest('article.conti');if(!card)return null;const li=e.target.closest('li.citem');
    if(!li)return {card,at:contis.find(x=>x.id===card.dataset.conti).items.length};const r=li.getBoundingClientRect();return {card,li,at:Number(li.dataset.k)+(e.clientY>r.top+r.height/2?1:0),after:e.clientY>r.top+r.height/2}};
  const clear=()=>panel.querySelectorAll('.before,.after,.dropping').forEach(n=>n.classList.remove('before','after','dropping'));
  panel.ondragover=e=>{const types=[...e.dataTransfer.types];if(!types.includes('text/x-copy-id')&&!types.includes('text/x-conti-item'))return;const tg=target(e);if(!tg)return;e.preventDefault();clear();tg.card.classList.add('dropping');(tg.li?tg.li.classList.add(tg.after?'after':'before'):tg.card.querySelector('.cdrop').classList.add('before'))};
  panel.ondragend=()=>{clear();panel.querySelectorAll('.dragging').forEach(n=>n.classList.remove('dragging'))};
  panel.ondrop=e=>{const tg=target(e);clear();if(!tg)return;e.preventDefault();const c=contis.find(x=>x.id===tg.card.dataset.conti);
    const id=e.dataTransfer.getData('text/x-copy-id');
    if(id){addToConti(c.id,id,tg.at);renderConti();return}
    const mv=e.dataTransfer.getData('text/x-conti-item');if(!mv)return;const {conti,k}=JSON.parse(mv),from=contis.find(x=>x.id===conti);
    const [it]=from.items.splice(k,1);let at=tg.at;if(from===c&&at>k)at--;c.items.splice(at,0,it);from.updated=c.updated=Date.now();activeConti=c.id;saveContis();renderConti()};
}
function renderPicker(){
  const term=contiQuery.trim().toLowerCase().replace(/\s/g,''),num=term.match(/^(\d+)장?$/);
  const rows=copies.filter(c=>!term||(num?c.n===Number(num[1]):(c.name+copyOrigin(c)).toLowerCase().replace(/\s/g,'').includes(term)));
  el('pickList').innerHTML=rows.map(c=>'<li draggable="true" data-pick="'+c.id+'"><span class="grip" aria-hidden="true">⠿</span><span class="pname"><b>'+esc(c.name)+'</b><small>'+esc(copyOrigin(c))+'</small></span><button data-padd="'+c.id+'" aria-label="'+esc(c.name)+' 콘티에 넣기">+</button></li>').join('')||'<li class="note">'+(copies.length?'검색 결과가 없습니다.':'내 악보가 비어 있습니다. 라이브러리에서 가져오거나 파일을 올려 주세요.')+'</li>';
}

// ---------- 부른 기록 ----------
// 콘티에 들어간 주(主日)를 기록으로 쓴다. 이번 주까지는 '부름', 그 뒤는 '예정'.
function usageFrom(pred){
  const now=thisSunday(),sung=[],planned=[];
  contis.forEach(c=>{if(c.items.some(i=>pred(copies.find(x=>x.id===i.copyId)||{id:i.copyId})))(c.date<=now?sung:planned).push({date:c.date,title:c.title})});
  const uniq=a=>[...new Map(a.sort((x,y)=>x.date.localeCompare(y.date)).map(x=>[x.date,x])).values()];
  return {sung:uniq(sung),planned:uniq(planned)};
}
const usageOf=id=>usageFrom(c=>c.id===id);
const usageOfHymn=n=>usageFrom(c=>c.n===n&&c.kind!=='upload');
const shortDate=s=>{const d=parseYmd(s);return (d.getFullYear()!==new Date().getFullYear()?d.getFullYear()+'. ':'')+(d.getMonth()+1)+'/'+d.getDate()};
function usageTags(u){return (u.sung.length?'<span class="tag sung">'+u.sung.length+'번 부름</span>':'')+(u.planned.length?'<span class="tag plan">예정 '+u.planned.length+'</span>':'')}
function usageBadge(u){return u.sung.length?' <em class="mine-badge sung">'+u.sung.length+'번 부름</em>':''}
function usageLine(u){
  if(!u.sung.length&&!u.planned.length)return '';
  return '<small class="usage">'+(u.sung.length?'부른 날: '+u.sung.map(x=>shortDate(x.date)).join(', ')+' (총 '+u.sung.length+'번)':'')+(u.planned.length?(u.sung.length?' · ':'')+'예정: '+u.planned.map(x=>shortDate(x.date)).join(', '):'')+'</small>';
}
