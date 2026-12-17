// 내 악보 편집기: 가져온 사본(hymn-copy-{id})만 고친다. 원본 MusicXML은 읽기만 한다.
const Editor = (() => {
  const KEYS=['C','D♭','D','E♭','E','F','G♭','G','A♭','A','B♭','B'];
  const INSTRUMENTS=[['choir','합창 (원편성)'],['flute','플루트 (선율만)'],['clarinet','B♭ 클라리넷 (선율만)']];
  const NAMES=['전주','절','후렴','간주','엔딩'];
  const HANGUL=/[\uAC00-\uD7A3\u3131-\u318E\u4E00-\u9FFF]/, PUNCT=/[.,!?;:'"·…“”‘’()]/;
  let engineReady, s=null, token=0;

  function loadEngine(){
    if(window.opensheetmusicdisplay)return Promise.resolve();
    if(!engineReady)engineReady=new Promise((resolve,reject)=>{
      const script=document.createElement('script');script.src='parts/osmd.js';script.onload=resolve;
      script.onerror=()=>{engineReady=null;reject(Error('악보 엔진'))};document.head.append(script);
    });
    return engineReady;
  }
  const options=(items,selected)=>items.map(([v,t])=>'<option value="'+esc(v)+'" '+(String(v)===String(selected)?'selected':'')+'>'+esc(t)+'</option>').join('');
  const full=n=>({name:'',start:1,end:n,verse:'',repeat:1});
  // MusicXML 가사 줄 번호(1,3,5…)는 절 순서와 다르다. 화면에는 항상 1절, 2절… 순서로 보여 준다.
  const verseNo=v=>s.info.verses.indexOf(v)+1;
  const verseLabel=v=>v?verseNo(v)+'절':'모든 절';

  function stateFor(id,info){
    const fresh={key:info.key,instrument:'choir',edits:{},texts:{},form:[full(info.bars.length)]};
    const st=store.get(copyKey(id),null);
    const ok=st&&Number.isInteger(st.key)&&st.key>=0&&st.key<12&&['choir','flute','clarinet'].includes(st.instrument)&&st.edits&&typeof st.edits==='object'&&Array.isArray(st.form)&&st.form.length
      &&st.form.every(f=>Number.isInteger(f.start)&&Number.isInteger(f.end)&&f.start>=1&&f.end<=info.bars.length&&f.start<=f.end&&Number.isInteger(f.repeat)&&f.repeat>=1&&f.repeat<=8);
    if(!ok)return fresh;
    if(!st.texts||typeof st.texts!=='object')st.texts={};
    st.form.forEach(f=>{f.name=f.name||'';f.verse=f.verse||''});
    return st;
  }

  // ---------- 가사 ----------
  const source=(b,i,v)=>HymnArrangement.lyricAt(s.mel[b-1][i],v)?.querySelector('text')?.textContent??'';
  const has=(b,i,v)=>Object.prototype.hasOwnProperty.call(s.state.edits[b]?.[i]||{},v);
  const value=(b,i,v)=>has(b,i,v)?s.state.edits[b][i][v]:source(b,i,v);
  function slots(v){
    const out=[];
    s.mel.forEach((notes,bi)=>notes.forEach((_,i)=>{if(source(bi+1,i,v)||has(bi+1,i,v))out.push([bi+1,i])}));
    return out;
  }
  function setLyric(st,b,i,v,text){
    if(text===source(b,i,v)){
      if(st.edits[b]?.[i]){delete st.edits[b][i][v];if(!Object.keys(st.edits[b][i]).length)delete st.edits[b][i];if(!Object.keys(st.edits[b]).length)delete st.edits[b]}
      return;
    }
    if(!st.edits[b])st.edits[b]={};if(!st.edits[b][i])st.edits[b][i]={};
    st.edits[b][i][v]=text;
  }
  // 한 글자(한글·한자)마다 음표 하나. 영문은 단어 하나(하이픈으로 나눔), _ 는 빈 음표, 문장부호는 앞 글자에 붙는다.
  function tokenize(text){
    const out=[];let buf='';
    const flush=()=>{if(buf){out.push({t:buf,end:false});buf=''}};
    let group=null; // [ ] 안의 글자는 띄어쓰기까지 통째로 음표 하나
    for(const ch of text){
      if(group!==null){if(ch===']'){flush();out.push({t:group.trim(),end:false});group=null}else group+=ch;continue}
      if(ch==='['){flush();group='';continue}
      if(/\s/.test(ch)){flush();if(out.length)out[out.length-1].end=true;continue}
      if(ch==='_'){flush();out.push({t:'',end:false});continue}
      if(HANGUL.test(ch)){
        if(/^\d+\.$/.test(buf)){out.push({t:buf+ch,end:false});buf='';continue} // 악보 첫 음의 절 번호(예: 1.주)는 한 음표
        flush();out.push({t:ch,end:false});continue;
      }
      if(ch==='-'){flush();continue}
      if(PUNCT.test(ch)&&!buf){if(out.length&&out[out.length-1].t)out[out.length-1].t+=ch;continue}
      buf+=ch;
    }
    if(group!==null&&group.trim())out.push({t:group.trim(),end:false});
    flush();return out;
  }
  function catalogText(v){
    const lines=s.hymn.verses, body=lines.find(l=>l.startsWith(verseNo(v)+'.')), refrain=lines.find(l=>l.startsWith('(후렴)'));
    const strip=l=>l.replace(/^(\d+\.|\(후렴\))\s*/,'');
    return [body&&strip(body),refrain&&strip(refrain)].filter(Boolean).join(' ');
  }
  // 음표에 들어간 글자를 사람이 읽는 문장으로 되돌린다. 띄어쓰기는 마지막으로 입력한 문장(없으면 원본 가사)을 따른다.
  function sentence(v){
    const syl=slots(v).map(([b,i])=>value(b,i,v)), ref=tokenize(s.state.texts[v]||catalogText(v));
    let out='',j=0;
    syl.forEach(t=>{
      const parts=t===''?1:tokenize(t).length, shown=t===''?'_':parts>1?'['+t+']':t;
      j+=parts;const last=ref[j-1];
      out+=shown+(last?(last.end?' ':''):' ');
    });
    return out.trim();
  }
  function fitMessage(v,text){
    const n=slots(v).length, m=tokenize(text).length;
    if(m===n)return ['ok','글자 '+m+'개가 음표 '+n+'개에 딱 맞습니다.'];
    if(m>n)return ['warn','글자가 '+(m-n)+'개 많습니다. 끝의 '+(m-n)+'글자는 악보에 들어가지 않습니다.'];
    return ['warn','글자가 '+(n-m)+'개 모자랍니다. 마지막 음표 '+(n-m)+'개는 비워 둡니다.'];
  }
  function showFit(text){const [cls,msg]=fitMessage(s.verse,text);el('fit').className='fit '+cls;el('fit').textContent=msg}
  function renderLyrics(){
    const v=s.verse;
    el('tabBody').innerHTML='<div class="chips" role="group" aria-label="절 선택">'+s.info.verses.map(x=>'<button data-verse="'+esc(x)+'" aria-pressed="'+(x===v)+'">'+verseLabel(x)+'</button>').join('')+'</div>'
      +(s.info.verses.length?'<label class="block">'+verseLabel(v)+' 가사를 문장으로 고치기<textarea id="verseText" rows="5" spellcheck="false"></textarea></label><p id="fit" class="fit" role="status"></p><p class="note">띄어쓰기는 자유롭게 쓰세요. 한 글자가 음표 하나에 차례로 들어갑니다. 늘여 부르는 음표는 _ 로 비우고, 한 음표에 여러 글자를 넣으려면 [ ]로 묶으세요.</p><div class="ed-row"><button id="resetVerse">'+verseLabel(v)+' 원래대로</button></div><h4>음표별로 고치기</h4><p class="note">마디마다 음표 순서대로 칸이 있습니다. 점선 칸은 원래 가사가 없는 음표입니다.</p><div id="noteGrid" class="note-grid"></div>':'<p class="note">이 곡의 악보에는 가사가 없습니다.</p>');
    el('tabBody').onclick=e=>{const b=e.target.closest('[data-verse]');if(b){s.verse=b.dataset.verse;renderLyrics()}};
    if(!s.info.verses.length)return;
    const area=el('verseText');area.value=sentence(v);showFit(area.value);
    area.oninput=()=>{
      showFit(area.value);clearTimeout(s.textTimer);
      const text=area.value;
      s.textTimer=setTimeout(()=>{if(!s)return;change(st=>{
        const tokens=tokenize(text);
        slots(v).forEach(([b,i],k)=>setLyric(st,b,i,v,tokens[k]?.t??''));
        st.texts[v]=text;
      },'text'+v);renderGrid()},300);
    };
    el('resetVerse').onclick=()=>{change(st=>{
      for(const b of Object.keys(st.edits))for(const i of Object.keys(st.edits[b])){delete st.edits[b][i][v];if(!Object.keys(st.edits[b][i]).length)delete st.edits[b][i]}
      for(const b of Object.keys(st.edits))if(!Object.keys(st.edits[b]).length)delete st.edits[b];
      delete st.texts[v];
    });renderLyrics()};
    renderGrid();
  }
  function renderGrid(){
    const grid=el('noteGrid');if(!grid)return;const v=s.verse;
    const focus=document.activeElement?.dataset?.b?[document.activeElement.dataset.b,document.activeElement.dataset.i]:null;
    grid.innerHTML=s.mel.map((notes,bi)=>'<div class="bar-box"><span class="bar-no">'+(bi+1)+'</span><div class="bar-notes">'+(notes.length?notes.map((_,i)=>{
      const b=bi+1, slot=source(b,i,v)||has(b,i,v);
      return '<input data-b="'+b+'" data-i="'+i+'" class="'+(slot?'':'extra')+'" value="'+esc(value(b,i,v))+'" aria-label="'+b+'번째 마디 '+(i+1)+'번째 음표 가사">';
    }).join(''):'<span class="rest">쉼</span>')+'</div></div>').join('');
    if(focus){const back=grid.querySelector('[data-b="'+focus[0]+'"][data-i="'+focus[1]+'"]');if(back){back.focus();back.setSelectionRange(back.value.length,back.value.length)}}
    grid.oninput=e=>{
      const t=e.target;if(!t.dataset.b)return;
      const b=Number(t.dataset.b),i=Number(t.dataset.i),text=t.value.trim();
      change(st=>{setLyric(st,b,i,v,text);st.texts[v]=sentence(v)},'grid'+v+'.'+b+'.'+i);
      t.classList.toggle('extra',!(source(b,i,v)||has(b,i,v)));
      const area=el('verseText');area.value=s.state.texts[v];showFit(area.value);
    };
  }

  // ---------- 송폼 ----------
  function snippet(b){const v=s.info.verses[0];if(!v)return '';return s.mel[b-1].map((_,i)=>value(b,i,v)).join('').slice(0,4)}
  function renderForm(){
    const max=s.info.bars.length, form=s.state.form, sel=s.sel;
    const flow=form.map(f=>(f.name||verseLabel(f.verse))+(f.repeat>1?' ×'+f.repeat:''));
    const total=form.reduce((t,f)=>t+(f.end-f.start+1)*f.repeat,0);
    el('tabBody').innerHTML='<div class="flow" aria-label="연주 순서 요약">'+flow.map(t=>'<span>'+esc(t)+'</span>').join('<i>→</i>')+'<small>총 '+total+'마디</small></div>'
      +'<div class="ed-row presets"><span>빠르게 시작</span><button data-preset="orig">원곡 그대로</button>'+(s.info.verses.length>1?'<button data-preset="verses">절마다 한 번씩 ('+s.info.verses.length+'절)</button>':'')+'</div>'
      +'<h4>1. 마디를 눌러 구간 고르기</h4><div class="bar-map" id="barMap">'+s.info.bars.map((_,i)=>{const b=i+1,on=sel&&b>=sel.a&&b<=sel.b;return '<button data-bar="'+b+'" class="'+(on?'sel':'')+'" aria-pressed="'+!!on+'"><b>'+b+'</b><small>'+esc(snippet(b)||'·')+'</small></button>'}).join('')+'</div>'
      +'<p class="note" id="selInfo">'+(sel?(sel.done?'선택한 구간: '+sel.a+'~'+sel.b+'마디':sel.a+'마디부터 시작. 끝 마디를 누르세요.'):'처음 마디와 끝 마디를 차례로 누르세요. 고르지 않으면 곡 전체로 추가합니다.')+'</p>'
      +'<h4>2. 이름을 골라 순서에 추가</h4><div class="ed-row add-row">'+NAMES.map(n=>'<button data-add="'+n+'">+ '+n+'</button>').join('')+'<input id="customName" placeholder="직접 입력" aria-label="구간 이름 직접 입력"><button id="addCustom">추가</button></div>'
      +'<h4>연주 순서 <small class="note">끌어서 순서를 바꿀 수 있습니다</small></h4><ol class="sections" id="sections">'+form.map((f,i)=>'<li class="sec" draggable="true" data-row="'+i+'"><span class="grip" aria-hidden="true">⋮⋮</span><div class="sec-main"><input data-field="name" value="'+esc(f.name)+'" placeholder="'+esc(verseLabel(f.verse))+'" aria-label="구간 이름"><span class="range"><input type="number" min="1" max="'+max+'" data-field="start" value="'+f.start+'" aria-label="시작 마디">~<input type="number" min="1" max="'+max+'" data-field="end" value="'+f.end+'" aria-label="끝 마디">마디</span><select data-field="verse" aria-label="부를 절">'+options([['','모든 절'],...s.info.verses.map(v=>[v,verseLabel(v)])],f.verse)+'</select><span class="stepper"><button data-act="less" aria-label="반복 줄이기" '+(f.repeat<=1?'disabled':'')+'>−</button><b>'+f.repeat+'번</b><button data-act="more" aria-label="반복 늘리기" '+(f.repeat>=8?'disabled':'')+'>+</button></span></div><div class="sec-actions"><button data-act="up" '+(!i?'disabled':'')+' aria-label="위로">↑</button><button data-act="down" '+(i===form.length-1?'disabled':'')+' aria-label="아래로">↓</button><button data-act="dup">복제</button><button data-act="remove" '+(form.length===1?'disabled':'')+'>삭제</button></div><p class="err" role="status"></p></li>').join('')+'</ol>';
    const range=()=>s.sel?[s.sel.a,s.sel.done?s.sel.b:s.sel.a]:[1,max];
    const add=name=>{
      const [a,b]=range();let verse='',label=name;
      if(name==='절'){const k=s.state.form.filter(f=>f.verse).length;verse=s.info.verses[k]||'';label=verse?verseLabel(verse):'절'}
      change(st=>st.form.push({name:label,start:a,end:b,verse,repeat:1}));s.sel=null;renderForm();
    };
    el('barMap').onclick=e=>{const t=e.target.closest('[data-bar]');if(!t)return;const b=Number(t.dataset.bar);
      s.sel=(!s.sel||s.sel.done)?{a:b,b,done:false}:{a:Math.min(s.sel.a,b),b:Math.max(s.sel.a,b),done:true};renderForm()};
    el('tabBody').querySelectorAll('[data-add]').forEach(btn=>btn.onclick=()=>add(btn.dataset.add));
    el('addCustom').onclick=()=>{const n=el('customName').value.trim();if(n)add(n);else el('customName').focus()};
    el('customName').onkeydown=e=>{if(e.key==='Enter')el('addCustom').click()};
    el('tabBody').querySelectorAll('[data-preset]').forEach(btn=>btn.onclick=()=>{
      change(st=>{st.form=btn.dataset.preset==='orig'?[full(max)]:s.info.verses.map(v=>({name:verseLabel(v),start:1,end:max,verse:v,repeat:1}))});renderForm();
    });
    const list=el('sections');
    list.oninput=e=>{
      const key=e.target.dataset.field;if(!key)return;
      const row=e.target.closest('li'),i=Number(row.dataset.row),err=row.querySelector('.err');
      if(key==='start'||key==='end'){
        const a=row.querySelector('[data-field=start]').valueAsNumber,b=row.querySelector('[data-field=end]').valueAsNumber;
        if(!Number.isInteger(a)||!Number.isInteger(b)||a<1||b>max||a>b){err.textContent='1~'+max+' 사이에서 시작 마디가 끝 마디보다 크지 않게 입력하세요. 고칠 때까지 이 값은 저장되지 않습니다.';return}
        err.textContent='';change(st=>{st.form[i].start=a;st.form[i].end=b},'range'+i);
      }else change(st=>{st.form[i][key]=e.target.value},key+i);
      if(key!=='name')renderForm();else updateFlow();
    };
    list.onclick=e=>{
      const act=e.target.closest('[data-act]')?.dataset.act;if(!act)return;
      const i=Number(e.target.closest('li').dataset.row);
      change(st=>{const f=st.form;
        if(act==='less')f[i].repeat=Math.max(1,f[i].repeat-1);
        else if(act==='more')f[i].repeat=Math.min(8,f[i].repeat+1);
        else if(act==='remove')f.splice(i,1);
        else if(act==='dup')f.splice(i+1,0,{...f[i]});
        else{const j=i+(act==='up'?-1:1);[f[i],f[j]]=[f[j],f[i]]}
      });renderForm();
    };
    list.ondragstart=e=>{const li=e.target.closest('li');if(!li)return;s.drag=Number(li.dataset.row);e.dataTransfer.effectAllowed='move';li.classList.add('dragging')};
    list.ondragover=e=>{if(s.drag==null)return;e.preventDefault();list.querySelectorAll('.over').forEach(x=>x.classList.remove('over'));e.target.closest('li')?.classList.add('over')};
    list.ondragend=()=>{s.drag=null;list.querySelectorAll('.over,.dragging').forEach(x=>x.classList.remove('over','dragging'))};
    list.ondrop=e=>{e.preventDefault();const li=e.target.closest('li');if(s.drag==null||!li)return;const from=s.drag,to=Number(li.dataset.row);s.drag=null;
      if(from!==to)change(st=>{const [m]=st.form.splice(from,1);st.form.splice(to,0,m)});renderForm()};
  }
  function updateFlow(){
    const f=el('tabBody').querySelector('.flow');if(!f)return;
    const form=s.state.form,total=form.reduce((t,x)=>t+(x.end-x.start+1)*x.repeat,0);
    f.innerHTML=form.map(x=>'<span>'+esc((x.name||verseLabel(x.verse))+(x.repeat>1?' ×'+x.repeat:''))+'</span>').join('<i>→</i>')+'<small>총 '+total+'마디</small>';
  }

  // ---------- 키·악기 ----------
  function renderKey(){
    const m=s.info.minor?'m':'';
    el('tabBody').innerHTML='<h4>연주 키</h4><div class="chips keys">'+KEYS.map((k,i)=>'<button data-key="'+i+'" aria-pressed="'+(i===s.state.key)+'">'+k+m+(i===s.info.key?'<small>원조</small>':'')+'</button>').join('')+'</div><p class="note">키를 바꾸면 음표와 화음 기호가 함께 옮겨집니다.</p><h4>악기</h4><div class="chips">'+INSTRUMENTS.map(([v,t])=>'<button data-inst="'+v+'" aria-pressed="'+(v===s.state.instrument)+'">'+t+'</button>').join('')+'</div><p class="note">플루트와 클라리넷은 선율만 남기고, 클라리넷은 B♭ 악기에 맞게 한 음 올려 적습니다.</p>';
    el('tabBody').onclick=e=>{
      const k=e.target.closest('[data-key]'),inst=e.target.closest('[data-inst]');
      if(k){change(st=>st.key=Number(k.dataset.key));renderKey()}
      if(inst){change(st=>st.instrument=inst.dataset.inst);renderKey()}
    };
  }

  // ---------- 공통 ----------
  function renderTab(){
    el('tabBody').onclick=null;
    document.querySelectorAll('.tabs [data-tab]').forEach(b=>b.setAttribute('aria-selected',b.dataset.tab===s.tab));
    ({lyrics:renderLyrics,form:renderForm,key:renderKey})[s.tab]();
  }
  function persist(){
    const ok=store.set(copyKey(s.copy.id),s.state);
    s.copy.updated=Date.now();saveCopies();
    el('saveState').textContent=ok?'자동 저장됨':'저장하지 못했습니다 · 이 화면에만 적용됨';
    el('saveState').className='save '+(ok?'':'warn');
  }
  function history(){el('undo').disabled=!s.undo.length;el('redo').disabled=!s.redo.length}
  function change(mutate,merge){
    const now=Date.now();
    if(!(merge&&merge===s.mergeKey&&now-s.mergeAt<1500)){s.undo.push(JSON.stringify(s.state));if(s.undo.length>80)s.undo.shift();s.redo=[]}
    s.mergeKey=merge;s.mergeAt=now;
    mutate(s.state);persist();history();schedulePreview();
  }
  function step(from,to){if(!s||!s[from].length)return;s[to].push(JSON.stringify(s.state));s.state=JSON.parse(s[from].pop());s.mergeKey=null;persist();history();renderTab();schedulePreview()}
  function schedulePreview(){
    clearTimeout(s.timer);s.rev++;const rev=s.rev, me=s;
    el('previewStatus').textContent='악보 갱신 중…';
    s.timer=setTimeout(()=>draw(me,rev),250);
  }
  async function draw(me,rev){
    if(s!==me||rev!==me.rev)return;
    try{
      const doc=HymnArrangement.build(me.doc,me.state);
      const mount=document.createElement('div');el('music').replaceChildren(mount);
      const r=new window.opensheetmusicdisplay.OpenSheetMusicDisplay(mount,{autoResize:false,drawTitle:false,drawComposer:false,drawLyricist:false,backend:'svg'});
      await r.load(doc);
      if(s!==me||rev!==me.rev)return;
      r.render();el('previewStatus').textContent='';
    }catch{if(s===me&&rev===me.rev)el('previewStatus').textContent='악보를 표시하지 못했습니다. 마지막 변경을 되돌려 보세요.'}
  }
  function layout(){
    const h=s.hymn;
    el('panel').innerHTML='<div class="editor"><div class="ed-top"><a href="#mine" class="back">← 내 악보</a><input id="copyName" class="copy-name" value="'+esc(s.copy.name)+'" aria-label="악보 이름"><p class="origin">원본: <a href="#hymn/'+h.n+'">새찬송가 '+h.n+'장 '+esc(h.title)+'</a> · 원본은 바뀌지 않습니다</p><div class="ed-actions"><span id="saveState" class="save">자동 저장</span><button id="undo">되돌리기</button><button id="redo">다시 실행</button><button id="resetAll">처음 가져온 상태로</button></div></div>'
      +'<div class="ed-grid"><section class="ed-side"><div class="tabs" role="tablist"><button role="tab" data-tab="lyrics">가사</button><button role="tab" data-tab="form">송폼</button><button role="tab" data-tab="key">키·악기</button></div><div id="tabBody"></div></section>'
      +'<section class="ed-preview"><div class="preview-head"><h3>미리보기</h3><span id="previewStatus" role="status"></span></div><div id="music"></div><small class="credit">채보 <a href="https://ccm4u.tistory.com/" target="_blank" rel="noopener">깔끔이 CCM</a> · <a href="https://creativecommons.org/licenses/by/4.0/" target="_blank" rel="noopener">CC BY 4.0</a> · <a href="https://github.com/joshuakeum9-cell/hymnal" target="_blank" rel="noopener">MusicXML 출처</a></small></section></div></div>';
    el('copyName').oninput=e=>{s.copy.name=e.target.value.trim()||defaultName(h.n);s.copy.updated=Date.now();saveCopies()};
    el('undo').onclick=()=>step('undo','redo');el('redo').onclick=()=>step('redo','undo');
    el('resetAll').onclick=()=>{if(confirm('이 악보의 키·가사·송폼 변경을 모두 지우고 처음 가져온 상태로 돌릴까요? 되돌리기로 다시 살릴 수 있습니다.')){change(st=>{st.key=s.info.key;st.instrument='choir';st.edits={};st.texts={};st.form=[full(s.info.bars.length)]});renderTab()}};
    document.querySelector('.tabs').onclick=e=>{const t=e.target.closest('[data-tab]');if(t){s.tab=t.dataset.tab;renderTab()}};
  }
  async function open(copy,hymn){
    close();const me=++token;
    el('panel').innerHTML='<p class="note">편집할 악보를 불러오는 중…</p>';
    try{
      const [xml]=await Promise.all([fetch('parts/'+hymn.n+'.xml').then(r=>{if(!r.ok)throw Error('악보 파일');return r.text()}),loadEngine()]);
      if(me!==token)return;
      const doc=new DOMParser().parseFromString(xml,'application/xml'),info=HymnArrangement.sourceInfo(doc);
      s={copy,hymn,doc,info,mel:info.bars.map(HymnArrangement.melody),state:stateFor(copy.id,info),tab:'lyrics',verse:info.verses[0]||'',sel:null,undo:[],redo:[],mergeKey:null,mergeAt:0,timer:0,textTimer:0,rev:0,drag:null};
      layout();renderTab();history();schedulePreview();
    }catch{if(me===token)el('panel').innerHTML='<p class="empty">편집할 악보를 불러오지 못했습니다. <a href="#mine">내 악보</a>로 돌아가 다시 열어 주세요.</p>'}
  }
  function close(){token++;if(s){clearTimeout(s.timer);clearTimeout(s.textTimer)}s=null}
  document.addEventListener('keydown',e=>{
    if(!s||!(e.metaKey||e.ctrlKey)||e.key.toLowerCase()!=='z'||/^(INPUT|TEXTAREA|SELECT)$/.test(document.activeElement?.tagName))return;
    e.preventDefault();e.shiftKey?step('redo','undo'):step('undo','redo');
  });
  return {open,close,isOpen:id=>!!s&&s.copy.id===id};
})();
