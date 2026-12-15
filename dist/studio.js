const editorKeys=['C','D♭','D','E♭','E','F','G♭','G','A♭','A','B♭','B'];
let engineReady,session,requestNumber=0;
function loadEngine(){
  if(!engineReady)engineReady=new Promise((resolve,reject)=>{
    const script=document.createElement('script');script.src='parts/osmd.js';script.onload=resolve;
    script.onerror=()=>{engineReady=null;reject(Error('악보 엔진'))};document.head.append(script);
  });
  return engineReady;
}
function closeStudio(){
  requestNumber++;
  if(session){clearTimeout(session.timer);session=null}
  el('studio').hidden=true;el('studio').replaceChildren();
  el('words').hidden=false;el('score').style.display='block';el('arrange').textContent='악보 편집';
}
function options(items,selected){
  return items.map(([value,text])=>'<option value="'+esc(value)+'" '+(String(value)===String(selected)?'selected':'')+'>'+esc(text)+'</option>').join('');
}
function section(end){return {name:'',start:1,end,verse:'',repeat:1}}
function stateFor(id,info){
  const fallback={key:info.key,instrument:'choir',edits:{},form:[section(info.bars.length)]};
  try{
    const s=JSON.parse(localStorage.getItem(id));
    if(s&&Number.isInteger(s.key)&&s.key>=0&&s.key<12&&['choir','flute','clarinet'].includes(s.instrument)&&s.edits&&Array.isArray(s.form)&&s.form.length&&s.form.every(f=>Number.isInteger(f.start)&&Number.isInteger(f.end)&&f.start>=1&&f.end<=info.bars.length&&f.start<=f.end&&Number.isInteger(f.repeat)&&f.repeat>=1&&f.repeat<=8))return s;
  }catch{}
  return fallback;
}
function saveAndPreview(s){
  if(session!==s)return;
  try{localStorage.setItem(s.id,JSON.stringify(s.state));el('saveState').textContent='이 브라우저에 저장됨'}
  catch{el('saveState').textContent='브라우저 저장 불가 · 현재 화면에만 적용됨'}
  schedulePreview(s);
}
function schedulePreview(s){
  clearTimeout(s.timer);
  s.revision++;el('previewStatus').textContent='악보 갱신 중…';
  s.timer=setTimeout(()=>draw(s,s.revision),220);
}
async function draw(s,rev){
  if(session!==s||rev!==s.revision)return;
  try{
    const doc=HymnArrangement.build(s.doc,s.state);
    const mount=document.createElement('div');el('music').replaceChildren(mount);
    const renderer=new window.opensheetmusicdisplay.OpenSheetMusicDisplay(mount,{autoResize:false,drawTitle:false,drawComposer:false,drawLyricist:false,backend:'svg'});
    await renderer.load(doc);
    if(session!==s||rev!==s.revision)return;
    renderer.render();el('previewStatus').textContent='';
  }catch{if(session===s&&rev===s.revision)el('previewStatus').textContent='악보를 표시하지 못했습니다. 편집기를 다시 열어 주세요.'}
}
function renderLyrics(s){
  const notes=HymnArrangement.melody(s.info.bars[s.bar-1]);
  const verseList=s.info.verses.map((v,i)=>[v,(i+1)+'절']);
  el('lyricPanel').innerHTML='<div class="controls"><label>원보 마디 순번<select id="lyricBar">'+options(s.info.bars.map((_,i)=>[i+1,i+1+'번째 마디']),s.bar)+'</select></label><label>가사 절<select id="lyricVerse">'+options(verseList,s.verse)+'</select></label></div><div class="syllables">'+notes.map((note,i)=>{
    const pitch=note.querySelector('pitch'),alter=Number(pitch.querySelector('alter')?.textContent||0);
    const name=pitch.querySelector('step').textContent+({'-2':'♭♭','-1':'♭',1:'♯',2:'𝄪'}[alter]||'')+pitch.querySelector('octave').textContent;
    const value=s.state.edits[s.bar]?.[i]?.[s.verse]??HymnArrangement.lyricAt(note,s.verse)?.querySelector('text')?.textContent??'';
    return '<label>'+String(i+1)+'음 · '+esc(name)+'<input data-note="'+i+'" aria-label="'+s.bar+'번째 마디 '+(i+1)+'번째 음 가사" value="'+esc(value)+'"></label>';
  }).join('')+'</div>'+(!notes.length?'<p>이 마디에는 선율 음표가 없습니다.</p>':'');
  el('lyricBar').onchange=e=>{s.bar=Number(e.target.value);renderLyrics(s)};
  el('lyricVerse').onchange=e=>{s.verse=e.target.value;renderLyrics(s)};
  el('lyricPanel').oninput=e=>{
    if(!e.target.hasAttribute('data-note'))return;
    const index=e.target.dataset.note,edits=s.state.edits;
    if(!edits[s.bar])edits[s.bar]={};if(!edits[s.bar][index])edits[s.bar][index]={};
    edits[s.bar][index][s.verse]=e.target.value;saveAndPreview(s);
  };
}
function renderForm(s){
  const max=s.info.bars.length, verses=[['','모든 절'],...s.info.verses.map((v,i)=>[v,(i+1)+'절'])];
  el('formRows').innerHTML=s.state.form.map((f,i)=>'<fieldset data-row="'+i+'"><legend>구간 '+(i+1)+'</legend><div class="controls"><label>구간명<input data-field="name" value="'+esc(f.name)+'" placeholder="예: 후렴"></label><label>시작 마디<input type="number" min="1" max="'+max+'" data-field="start" value="'+f.start+'"></label><label>끝 마디<input type="number" min="1" max="'+max+'" data-field="end" value="'+f.end+'"></label><label>부를 절<select data-field="verse">'+options(verses,f.verse)+'</select></label><label>반복 횟수<select data-field="repeat">'+options(Array.from({length:8},(_,j)=>[j+1,(j+1)+'회']),f.repeat)+'</select></label></div><div class="rowActions"><button data-act="up" '+(!i?'disabled':'')+'>위로</button><button data-act="down" '+(i===s.state.form.length-1?'disabled':'')+'>아래로</button><button data-act="remove" '+(s.state.form.length===1?'disabled':'')+'>구간 삭제</button></div></fieldset>').join('');
  el('formRows').oninput=e=>{
    const key=e.target.dataset.field;if(!key)return;
    const row=e.target.closest('fieldset'),f=s.state.form[Number(row.dataset.row)];
    const a=row.querySelector('[data-field=start]'),b=row.querySelector('[data-field=end]');
    if(!Number.isInteger(a.valueAsNumber)||!Number.isInteger(b.valueAsNumber)||a.valueAsNumber<1||b.valueAsNumber>max||a.valueAsNumber>b.valueAsNumber){
      el('formError').textContent='1–'+max+' 범위에서 시작 마디와 끝 마디를 확인하세요. 이 구간의 변경은 아직 저장되지 않았습니다.';return;
    }
    el('formError').textContent='';f.start=a.valueAsNumber;f.end=b.valueAsNumber;
    f.name=row.querySelector('[data-field=name]').value;f.verse=row.querySelector('[data-field=verse]').value;f.repeat=Number(row.querySelector('[data-field=repeat]').value);saveAndPreview(s);
  };
  el('formRows').onclick=e=>{
    const act=e.target.dataset.act;if(!act)return;
    const i=Number(e.target.closest('fieldset').dataset.row),form=s.state.form;
    if(act==='remove')form.splice(i,1);
    else{const j=i+(act==='up'?-1:1);[form[i],form[j]]=[form[j],form[i]]}
    el('formError').textContent='';renderForm(s);saveAndPreview(s);
  };
}
async function openStudio(){
  if(!el('studio').hidden){closeStudio();return}
  const req=++requestNumber,n=current.n;
  el('studio').hidden=false;el('score').style.display='none';el('words').hidden=true;el('arrange').textContent='원보 보기';
  el('studio').textContent='편집 악보를 불러오는 중…';
  try{
    const [xml]=await Promise.all([fetch('parts/'+n+'.xml').then(r=>{if(!r.ok)throw Error('악보 파일');return r.text()}),loadEngine()]);
    if(req!==requestNumber)return;
    const doc=new DOMParser().parseFromString(xml,'application/xml'), info=HymnArrangement.sourceInfo(doc);
    const id='hymn-arrangement-v1-'+n;
    const s={id,doc,info,state:stateFor(id,info),bar:1,verse:info.verses[0],revision:0};
    session=s;
    el('studio').innerHTML='<div class="editHeading"><h3>악보 편집</h3><small id="saveState">이 브라우저에 자동 저장</small></div><div class="controls"><label>연주 키<select id="key">'+options(editorKeys.map((k,i)=>[i,k+(info.minor?'m':'')]),s.state.key)+'</select></label><label>악기<select id="inst">'+options([['choir','합창 원편성'],['flute','플루트 선율'],['clarinet','B♭ 클라리넷 선율']],s.state.instrument)+'</select></label></div><details><summary>가사 편집</summary><p class="note">마디와 절을 고른 뒤 각 음표 아래에 부를 가사를 입력하세요.</p><div id="lyricPanel"></div></details><details><summary>송폼 편집</summary><p class="note">못갖춘마디를 포함한 원보 순번으로 구간을 지정하세요. 구간을 위에서 아래로 연주합니다.</p><div id="formRows"></div><button id="addSection">구간 추가</button><p id="formError" role="status"></p></details><p id="previewStatus" role="status"></p><div id="music"></div><small>채보 <a href="https://ccm4u.tistory.com/" target="_blank" rel="noopener">깔끔이 CCM</a> · <a href="https://creativecommons.org/licenses/by/4.0/" target="_blank" rel="noopener">CC BY 4.0</a> · <a href="https://github.com/joshuakeum9-cell/hymnal" target="_blank" rel="noopener">MusicXML 출처</a></small>';
    el('key').onchange=e=>{s.state.key=Number(e.target.value);saveAndPreview(s)};
    el('inst').onchange=e=>{s.state.instrument=e.target.value;saveAndPreview(s)};
    el('addSection').onclick=()=>{s.state.form.push(section(info.bars.length));renderForm(s);saveAndPreview(s)};
    renderLyrics(s);renderForm(s);schedulePreview(s);
  }catch{if(req===requestNumber)el('studio').textContent='편집 악보를 불러오지 못했습니다. 원보 보기로 돌아간 뒤 다시 열어 주세요.'}
}
el('arrange').onclick=openStudio;
