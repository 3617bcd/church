// 내 악보 편집기: 가져온 사본(hymn-copy-{id})만 고친다. 원본 MusicXML은 읽기만 한다.
const Editor = (() => {
  const KEYS=['C','D♭','D','E♭','E','F','G♭','G','A♭','A','B♭','B'];
  const INSTRUMENTS=[['choir','합창 (원편성)'],['flute','플루트 (선율만)'],['clarinet','B♭ 클라리넷 (선율만)']];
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
    const fresh={key:info.key,instrument:'choir',edits:{},texts:{},clips:[],form:[full(info.bars.length)]};
    const st=store.get(copyKey(id),null);
    const ok=st&&Number.isInteger(st.key)&&st.key>=0&&st.key<12&&['choir','flute','clarinet'].includes(st.instrument)&&st.edits&&typeof st.edits==='object'&&Array.isArray(st.form)&&st.form.length
      &&st.form.every(f=>Number.isInteger(f.start)&&Number.isInteger(f.end)&&f.start>=1&&f.end<=info.bars.length&&f.start<=f.end&&Number.isInteger(f.repeat)&&f.repeat>=1&&f.repeat<=8);
    if(!ok)return fresh;
    if(!st.texts||typeof st.texts!=='object')st.texts={};
    st.clips=(Array.isArray(st.clips)?st.clips:[]).filter(c=>c&&typeof c.name==='string'&&Number.isInteger(c.start)&&Number.isInteger(c.end)&&c.start>=1&&c.end<=info.bars.length&&c.start<=c.end);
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
  // s·e 는 문장 안의 글자 위치(커서와 음표를 잇는 데 쓴다).
  function tokenize(text){
    const out=[];let buf='',bs=0,group=null,gs=0,pos=0;
    const flush=()=>{if(buf){out.push({t:buf,end:false,s:bs,e:pos});buf=''}};
    for(const ch of text){
      const at=pos;pos+=ch.length;
      if(group!==null){if(ch===']'){out.push({t:group.trim(),end:false,s:gs,e:pos});group=null}else group+=ch;continue} // [ ] 안은 통째로 음표 하나
      const fl=()=>{const p=pos;pos=at;flush();pos=p};
      if(ch==='['){fl();group='';gs=at;continue}
      if(/\s/.test(ch)){fl();if(out.length)out[out.length-1].end=true;continue}
      if(ch==='_'){fl();out.push({t:'',end:false,s:at,e:pos});continue}
      if(HANGUL.test(ch)){
        if(/^\d+\.$/.test(buf)){out.push({t:buf+ch,end:false,s:bs,e:pos});buf='';continue} // 악보 첫 음의 절 번호(예: 1.주)는 한 음표
        fl();out.push({t:ch,end:false,s:at,e:pos});continue;
      }
      if(ch==='-'){fl();continue}
      if(PUNCT.test(ch)&&!buf){const last=out[out.length-1];if(last&&last.t){last.t+=ch;last.e=pos}continue}
      if(!buf)bs=at;buf+=ch;
    }
    if(group!==null&&group.trim())out.push({t:group.trim(),end:false,s:gs,e:pos});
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

  // ---------- 악보 위 편집 레이어 ----------
  // 원곡 보기(곡 전체 한 번)에서는 렌더된 마디 i가 원본 마디 i+1과 같다. 그 위에 입력칸·마디 상자를 겹친다.
  function overlayFrame(){
    const mount=el('music').firstElementChild, svg=mount?.querySelector('svg');
    if(!svg||!s.osmd)return null;
    const scale=svg.getBoundingClientRect().width/Number(svg.getAttribute('width')||svg.getBoundingClientRect().width);
    const U=10*(s.osmd.zoom||1)*scale;
    const layer=document.createElement('div');layer.className='layer';mount.append(layer);
    return {layer,U,list:s.osmd.GraphicSheet.MeasureList};
  }
  const melodyEntries=staff=>{
    const out=[];
    for(const se of staff.staffEntries)for(const g of se.graphicalVoiceEntries){
      const ve=g.parentVoiceEntry;
      if(ve.ParentVoice.VoiceId!==1||ve.IsGrace||!g.notes.length||g.notes[0].sourceNote.isRest())continue;
      out.push({se,g});
    }
    return out;
  };
  // 악보 위 가사: 음표마다 글자 칸(보기용)을 깔고, 칸을 누르면 그 절 전체를 한 줄 문장으로 이어서 고친다.
  // 입력하는 동안(한글 조합 중 포함) 글자가 음표에 실시간으로 다시 나뉘어 칸에 보인다.
  function lyricLayer(){
    const f=overlayFrame();if(!f)return;
    const {layer,U,list}=f, verses=s.info.verses;
    if(list.length!==s.info.bars.length){layer.remove();return}
    const rows=new Map();
    list.forEach(m=>{const st=m[0],sys=st.ParentMusicSystem;if(!rows.has(sys))rows.set(sys,{});const r=rows.get(sys);
      for(const se of st.staffEntries)for(const l of se.LyricsEntries||[]){const v=String(l.LyricsEntry.VerseNumber);r[v]=Math.max(r[v]||0,l.GraphicalLabel.PositionAndShape.AbsolutePosition.y)}});
    let html='';
    list.forEach((m,bi)=>{
      const b=bi+1,staff=m[0],entries=melodyEntries(staff);
      // 꾸밈음은 악보 엔진이 따로 그리므로 칸을 두지 않고, 나머지 음표 순서로 맞춘다.
      const idx=s.mel[bi].map((n,i)=>n.querySelector('grace')?-1:i).filter(i=>i>=0);
      if(entries.length!==idx.length)return;
      const r=rows.get(staff.ParentMusicSystem), base=staff.PositionAndShape.AbsolutePosition.y+staff.PositionAndShape.BorderBottom+3;
      const known=verses.map(v=>r[v]).filter(Boolean);
      const yOf=(v,k)=>r[v]||(known.length?Math.max(...known)+2.5*(k-verses.filter(x=>r[x]).length+1):base+2.5*k);
      entries.forEach(({se,g},k)=>{
        const i=idx[k], head=g.notes[0].PositionAndShape.AbsolutePosition, cx=head.x+0.6;
        const lastY=yOf(verses[verses.length-1],verses.length-1);
        html+='<i class="gl" data-g="'+b+'.'+i+'" style="left:'+(cx*U)+'px;top:'+((head.y+1)*U)+'px;height:'+((lastY-head.y-2.6)*U)+'px"></i>';
        verses.forEach((v,vk)=>{
          const lab=(se.LyricsEntries||[]).find(l=>String(l.LyricsEntry.VerseNumber)===v)?.GraphicalLabel.PositionAndShape;
          const w=Math.max(2.4,lab?(lab.BorderRight-lab.BorderLeft)+0.8:2.4), y=yOf(v,vk);
          html+='<span class="ly" role="button" tabindex="-1" data-b="'+b+'" data-i="'+i+'" data-v="'+esc(v)+'" style="left:'+((cx-w/2)*U)+'px;top:'+((y-2.05)*U)+'px;min-width:'+(w*U)+'px;height:'+(2.3*U)+'px;line-height:'+(2.3*U)+'px;font-size:'+(1.6*U)+'px" aria-label="'+verseLabel(v)+' '+b+'번째 마디 '+(i+1)+'번째 음표">'+esc(value(b,i,v))+'</span>';
        });
      });
    });
    layer.innerHTML=html;
    layer.onclick=e=>{const t=e.target.closest('.ly');if(t)openLine(t.dataset.v,Number(t.dataset.b),Number(t.dataset.i))};
    if(s.line)openLine(s.line.v,null,null,true);
  }
  const lineLabels=v=>{const m=new Map();el('music').querySelectorAll('.ly[data-v="'+v+'"]').forEach(n=>m.set(n.dataset.b+'.'+n.dataset.i,n));return m};
  // 한 절 문장 편집 줄을 연다. 누른 음표의 글자가 선택된 상태로 시작해 그대로 이어서 치면 된다.
  function openLine(v,b,i,keep){
    const bar=el('lineEdit');if(!bar)return;
    const reopen=keep&&s.line&&s.line.v===v;
    const text=reopen?el('lineInput').value:(s.state.texts[v]||sentence(v));
    s.line={v,slots:reopen?s.line.slots:slots(v)};
    bar.hidden=false;
    bar.querySelector('.line-verses').innerHTML=s.info.verses.map(x=>'<button data-lv="'+esc(x)+'" aria-pressed="'+(x===v)+'">'+verseLabel(x)+'</button>').join('');
    const input=el('lineInput');input.value=text;fitHeight(input);
    let at=0;
    if(b!=null){const k=s.line.slots.findIndex(([x,y])=>x===b&&y===i),tok=tokenize(text)[k];if(tok){input.focus();input.setSelectionRange(tok.s,tok.e);at=k}}
    if(!reopen&&b==null)input.focus();
    paintLine(at);
  }
  function fitHeight(t){t.style.height='auto';t.style.height=Math.min(t.scrollHeight+2,140)+'px'}
  function caretToken(input){
    const toks=tokenize(input.value),c=input.selectionStart;
    let k=toks.findIndex(t=>c<=t.e);return k<0?toks.length-1:k;
  }
  function paintLine(cur){
    if(!s.line)return;
    const {v,slots:sl}=s.line,input=el('lineInput'),toks=tokenize(input.value),labels=lineLabels(v);
    el('music').querySelectorAll('.ly.on,.ly.cur,.ly.over,.gl.on').forEach(n=>n.classList.remove('on','cur','over'));
    sl.forEach(([b,i],k)=>{const n=labels.get(b+'.'+i);if(!n)return;n.textContent=toks[k]?.t??'';n.classList.add('on');n.classList.toggle('over',k>=toks.length)});
    const [cb,ci]=sl[Math.min(cur,sl.length-1)]||[];
    const curLabel=labels.get(cb+'.'+ci);
    if(curLabel){curLabel.classList.add('cur');el('music').querySelector('.gl[data-g="'+cb+'.'+ci+'"]')?.classList.add('on');
      const r=curLabel.getBoundingClientRect(),box=el('music').closest('.ed-preview').getBoundingClientRect();
      if(r.top<box.top+80||r.bottom>box.bottom-10)curLabel.scrollIntoView({block:'center'})}
    const n=sl.length,m=toks.length,fit=el('lineFit');
    fit.className='fit '+(m===n?'ok':'warn');
    fit.textContent=(cur+1>n?'음표 밖':(Math.min(cur,n-1)+1)+'/'+n+'번째 음표')+' · '+(m===n?'글자 수가 딱 맞습니다':m>n?'글자가 '+(m-n)+'개 많습니다(끝 글자는 들어가지 않음)':'글자가 '+(n-m)+'개 모자랍니다(마지막 음표는 빈칸)');
  }
  function applyLine(){
    if(!s.line)return;const {v,slots:sl}=s.line,text=el('lineInput').value,toks=tokenize(text);
    change(st=>{sl.forEach(([b,i],k)=>setLyric(st,b,i,v,toks[k]?.t??''));st.texts[v]=text},'line'+v,true);
    s.layerDirty=true;syncSide(v);
  }
  function closeLine(){
    if(!s.line)return;s.line=null;const bar=el('lineEdit');if(bar)bar.hidden=true;
    el('music').querySelectorAll('.ly.on,.ly.cur,.ly.over,.gl.on').forEach(n=>n.classList.remove('on','cur','over'));
    if(s.layerDirty){s.layerDirty=false;schedulePreview(0)}
  }
  function bindLine(){
    const input=el('lineInput'),bar=el('lineEdit');
    const update=()=>{if(!s?.line)return;fitHeight(input);applyLine();paintLine(caretToken(input))};
    input.oninput=update; // 한글 조합 중에도 input 이벤트가 오므로 칸이 실시간으로 바뀐다
    input.onkeyup=input.onclick=()=>{if(s?.line)paintLine(caretToken(input))};
    input.onkeydown=e=>{
      if(e.isComposing)return;
      if(e.key==='Escape'||e.key==='Enter'&&!e.shiftKey){e.preventDefault();closeLine()}
      else if(e.key==='ArrowDown'||e.key==='ArrowUp'){
        const k=s.info.verses.indexOf(s.line.v)+(e.key==='ArrowDown'?1:-1),v=s.info.verses[k];if(!v)return;
        e.preventDefault();const [b,i]=s.line.slots[caretToken(input)]||[];openLine(v,b??null,i??null);
      }
    };
    bar.onclick=e=>{const lv=e.target.closest('[data-lv]');if(lv){openLine(lv.dataset.lv,null,null);el('lineInput').focus();return}
      if(e.target.closest('[data-line=done]'))closeLine()};
  }
  function measureLayer(){
    const f=overlayFrame();if(!f)return;
    const {layer,U,list}=f;
    if(list.length!==s.info.bars.length){layer.remove();return}
    let html='';
    list.forEach((m,bi)=>{
      const top=m[0].PositionAndShape, bottom=m[m.length-1].PositionAndShape;
      let low=bottom.AbsolutePosition.y+bottom.BorderBottom;
      for(const se of m[0].staffEntries)for(const l of se.LyricsEntries||[])low=Math.max(low,l.GraphicalLabel.PositionAndShape.AbsolutePosition.y+0.8);
      const x=top.AbsolutePosition.x,y=top.AbsolutePosition.y+top.BorderTop-1.5;
      html+='<div class="mbox" data-bar="'+(bi+1)+'" style="left:'+(x*U)+'px;top:'+(y*U)+'px;width:'+((top.BorderRight-top.BorderLeft)*U)+'px;height:'+((low-y+0.6)*U)+'px"><span>'+(bi+1)+'</span></div>';
    });
    html+='<div class="selbar" id="selbar" hidden draggable="true"></div>';
    layer.innerHTML=html;layer.classList.add('measures');
    paintSelection();
    const barAt=(x,y)=>document.elementsFromPoint(x,y).find(n=>n.classList?.contains('mbox'));
    layer.onpointerdown=e=>{
      const box=e.target.closest('.mbox');if(!box||e.button>0)return;
      const b=Number(box.dataset.bar);
      if(e.pointerType==='mouse'){e.preventDefault();s.sel={a:b,b,anchor:b,done:false};s.dragging=true;paintSelection()}
      else s.tap={b,x:e.clientX,y:e.clientY};
    };
    layer.onpointermove=e=>{if(!s.dragging)return;const box=barAt(e.clientX,e.clientY);if(!box)return;const b=Number(box.dataset.bar);s.sel={a:Math.min(s.sel.anchor,b),b:Math.max(s.sel.anchor,b),anchor:s.sel.anchor,done:false};paintSelection()};
    layer.onpointerup=e=>{
      if(s.dragging){s.dragging=false;s.sel.done=true;paintSelection();return}
      if(s.tap&&Math.hypot(e.clientX-s.tap.x,e.clientY-s.tap.y)<10){const b=s.tap.b; // 터치: 처음 마디, 끝 마디를 차례로 탭
        s.sel=(!s.sel||s.sel.done&&s.sel.a!==s.sel.b||s.sel.anchor==null)?{a:b,b,anchor:b,done:true}:{a:Math.min(s.sel.anchor,b),b:Math.max(s.sel.anchor,b),anchor:null,done:true};paintSelection()}
      s.tap=null;
    };
    const bar=el('selbar');
    bar.ondragstart=e=>{if(!s.sel)return;e.dataTransfer.setData('text/x-hymn-range',JSON.stringify({start:s.sel.a,end:s.sel.b,name:''}));e.dataTransfer.effectAllowed='copy'};
    bar.onclick=e=>{const a=e.target.closest('[data-sel]')?.dataset.sel;if(!a||!s.sel)return;
      if(a==='copy')copySel();
      else if(a==='add'){addSection({name:'',start:s.sel.a,end:s.sel.b});toast(s.sel.a+'~'+s.sel.b+'마디를 연주 순서 끝에 넣었습니다.')}
      else if(a==='clear'){s.sel=null;paintSelection()}
      else{saveClip(a==='custom'?(prompt('구간 이름','')||'').trim():a)}
    };
  }
  function paintSelection(){
    const layer=el('music').querySelector('.layer.measures');if(!layer)return;
    layer.querySelectorAll('.mbox').forEach(m=>{const b=Number(m.dataset.bar);m.classList.toggle('sel',!!s.sel&&b>=s.sel.a&&b<=s.sel.b)});
    const bar=el('selbar');
    if(!s.sel||!s.sel.done){bar.hidden=true;return}
    const last=layer.querySelector('.mbox[data-bar="'+s.sel.b+'"]');
    bar.hidden=false;
    bar.innerHTML='<b title="끌어서 연주 순서나 보관함에 놓으세요">⠿ '+s.sel.a+'~'+s.sel.b+'마디</b>'+['전주','후렴','간주','엔딩'].map(n=>'<button data-sel="'+n+'">'+n+'</button>').join('')+'<button data-sel="custom">이름…</button><button data-sel="add">순서에 추가</button><button data-sel="copy">복사</button><button data-sel="clear" aria-label="선택 해제">×</button>';
    bar.style.left=Math.max(0,Math.min(last.offsetLeft,layer.clientWidth-bar.offsetWidth))+'px';
    bar.style.top=(last.offsetTop+last.offsetHeight+4)+'px';
  }

  // ---------- 가사 (옆 패널: 문장으로 고치기) ----------
  function syncSide(v){const area=el('verseText');if(area&&s.verse===v&&document.activeElement!==area){area.value=s.state.texts[v]||sentence(v);showFit(area.value)}}
  function renderSideLyrics(){
    const v=s.verse;
    el('tabBody').innerHTML='<p class="lead">악보의 가사 글자를 누르고 그대로 이어서 치세요.</p><ul class="tips"><li>누른 글자가 선택된 채로 그 절 전체가 한 줄로 열립니다. 문장 쓰듯 계속 치면 글자가 음표마다 나뉘어 악보에 바로 보입니다.</li><li>지금 커서가 있는 음표는 진한 칸과 세로 보조선으로 표시됩니다.</li><li>↑ ↓ 로 다른 절, Enter 나 완료로 마칩니다.</li></ul>'
      +(s.info.verses.length?'<details class="bulk"'+(s.bulkOpen?' open':'')+'><summary>한 절을 문장으로 통째로 고치기</summary><div class="chips" role="group" aria-label="절 선택">'+s.info.verses.map(x=>'<button data-verse="'+esc(x)+'" aria-pressed="'+(x===v)+'">'+verseLabel(x)+'</button>').join('')+'</div><textarea id="verseText" rows="5" spellcheck="false" aria-label="'+verseLabel(v)+' 가사"></textarea><p id="fit" class="fit" role="status"></p><p class="note">한 글자가 음표 하나에 차례로 들어갑니다. 늘여 부르는 음표는 _ 로 비우고, 한 음표에 여러 글자를 넣으려면 [ ]로 묶으세요.</p><div class="ed-row"><button id="resetVerse">'+verseLabel(v)+' 원래대로</button></div></details>':'<p class="note">이 곡의 악보에는 가사가 없습니다.</p>');
    if(!s.info.verses.length)return;
    el('tabBody').querySelector('details').ontoggle=e=>{s.bulkOpen=e.target.open};
    el('tabBody').onclick=e=>{const b=e.target.closest('[data-verse]');if(b){s.verse=b.dataset.verse;renderSideLyrics()}};
    const area=el('verseText');area.value=s.state.texts[v]||sentence(v);showFit(area.value);
    area.oninput=()=>{
      showFit(area.value);clearTimeout(s.textTimer);const text=area.value;
      s.textTimer=setTimeout(()=>{if(!s)return;change(st=>{
        const tokens=tokenize(text);
        slots(v).forEach(([b,i],k)=>setLyric(st,b,i,v,tokens[k]?.t??''));
        st.texts[v]=text;
      },'text'+v)},300);
    };
    el('resetVerse').onclick=()=>{change(st=>{
      for(const b of Object.keys(st.edits))for(const i of Object.keys(st.edits[b])){delete st.edits[b][i][v];if(!Object.keys(st.edits[b][i]).length)delete st.edits[b][i]}
      for(const b of Object.keys(st.edits))if(!Object.keys(st.edits[b]).length)delete st.edits[b];
      delete st.texts[v];
    });renderSideLyrics()};
  }

  // ---------- 송폼 ----------
  const rangeLabel=f=>f.start+'~'+f.end+'마디';
  const secLabel=f=>f.name||(f.verse?verseLabel(f.verse):f.start===1&&f.end===s.info.bars.length?'곡 전체':rangeLabel(f));
  function addSection(sec,at){
    const f={name:sec.name||'',start:sec.start,end:sec.end,verse:sec.verse||'',repeat:sec.repeat||1};
    change(st=>{const k=at==null?st.form.length:at;st.form.splice(k,0,f)});
    if(s.tab==='form')renderForm();
  }
  function saveClip(name){
    if(!s.sel||!name)return;
    change(st=>{st.clips=st.clips||[];st.clips.push({name,start:s.sel.a,end:s.sel.b})});
    toast('‘'+name+'’('+s.sel.a+'~'+s.sel.b+'마디)를 구간 보관함에 담았습니다. 연주 순서로 끌어 놓으세요.');
    s.sel=null;paintSelection();if(s.tab==='form')renderForm();
  }
  function copySel(){if(!s.sel)return;s.clipboard={name:'',start:s.sel.a,end:s.sel.b};toast(s.sel.a+'~'+s.sel.b+'마디를 복사했습니다. 연주 순서를 누르고 ⌘V(Ctrl+V)로 붙여넣으세요.')}
  function paste(){if(!s.clipboard)return;const at=s.activeRow==null?null:s.activeRow+1;addSection(s.clipboard,at);toast(rangeLabel(s.clipboard)+'를 '+(at==null?'끝에':(at)+'번째 뒤에')+' 붙여넣었습니다.')}
  function toast(msg){const t=el('toast');if(!t)return;t.textContent=msg;t.hidden=false;clearTimeout(s.toastTimer);s.toastTimer=setTimeout(()=>{t.hidden=true},3200)}
  function renderForm(){
    const max=s.info.bars.length, form=s.state.form, clips=s.state.clips||[];
    const total=form.reduce((t,f)=>t+(f.end-f.start+1)*f.repeat,0);
    el('tabBody').innerHTML='<div class="flow" aria-label="연주 순서 요약">'+form.map(f=>'<span>'+esc(secLabel(f)+(f.repeat>1?' ×'+f.repeat:''))+'</span>').join('<i>→</i>')+'<small>총 '+total+'마디</small></div>'
      +'<ol class="steps"><li><b>원곡</b> 악보에서 마디를 끌어 고릅니다. (터치는 처음·끝 마디를 차례로 탭)</li><li>이름을 붙여 <b>구간 보관함</b>에 담거나, 선택 막대를 바로 <b>연주 순서</b>로 끌어 놓습니다.</li><li>보관함 구간은 몇 번이든 끌어 놓을 수 있습니다. ⌘C·⌘V 복사 붙여넣기도 됩니다.</li></ol>'
      +'<h4>구간 보관함</h4><div class="clips" id="clips">'+[{name:'곡 전체',start:1,end:max,fixed:true},...clips].map((c,i)=>'<div class="clip" draggable="true" data-clip="'+(c.fixed?-1:i-1)+'"><span class="grip" aria-hidden="true">⠿</span><b>'+esc(c.name)+'</b><small>'+rangeLabel(c)+'</small><button data-cact="add" aria-label="'+esc(c.name)+' 순서 끝에 추가">+</button>'+(c.fixed?'':'<button data-cact="del" aria-label="'+esc(c.name)+' 보관함에서 빼기">×</button>')+'</div>').join('')+'</div>'
      +'<div class="ed-row presets"><span>빠르게 시작</span><button data-preset="orig">원곡 그대로</button>'+(s.info.verses.length>1?'<button data-preset="verses">절마다 한 번씩 ('+s.info.verses.length+'절)</button>':'')+'</div>'
      +'<h4>연주 순서 <small class="note">여기로 끌어 놓기 · 끌어서 순서 바꾸기</small></h4><ol class="sections" id="sections" tabindex="0" aria-label="연주 순서">'+form.map((f,i)=>'<li class="sec'+(s.activeRow===i?' active':'')+'" draggable="true" data-row="'+i+'"><span class="grip" aria-hidden="true">⋮⋮</span><div class="sec-main"><input data-field="name" value="'+esc(f.name)+'" placeholder="'+esc(secLabel({...f,name:''}))+'" aria-label="구간 이름"><span class="range"><input type="number" min="1" max="'+max+'" data-field="start" value="'+f.start+'" aria-label="시작 마디">~<input type="number" min="1" max="'+max+'" data-field="end" value="'+f.end+'" aria-label="끝 마디">마디</span><select data-field="verse" aria-label="부를 절">'+options([['','모든 절'],...s.info.verses.map(v=>[v,verseLabel(v)])],f.verse)+'</select><span class="stepper"><button data-act="less" aria-label="반복 줄이기" '+(f.repeat<=1?'disabled':'')+'>−</button><b>'+f.repeat+'번</b><button data-act="more" aria-label="반복 늘리기" '+(f.repeat>=8?'disabled':'')+'>+</button></span></div><div class="sec-actions"><button data-act="show">악보에서 보기</button><button data-act="dup">복제</button><button data-act="remove" '+(form.length===1?'disabled':'')+'>삭제</button></div><p class="err" role="status"></p></li>').join('')+'<li class="drop-end" aria-hidden="true">여기에 놓으면 맨 끝에 추가</li></ol>';
    const clipsEl=el('clips'),list=el('sections');
    const clipOf=i=>i<0?{name:'',start:1,end:max}:{...(s.state.clips[i])};
    clipsEl.ondragstart=e=>{const c=e.target.closest('[data-clip]');if(!c)return;e.dataTransfer.setData('text/x-hymn-range',JSON.stringify(clipOf(Number(c.dataset.clip))));e.dataTransfer.effectAllowed='copy'};
    clipsEl.onclick=e=>{const c=e.target.closest('[data-clip]');if(!c)return;const i=Number(c.dataset.clip),act=e.target.closest('[data-cact]')?.dataset.cact;
      if(act==='add'){addSection(clipOf(i));return}
      if(act==='del'){change(st=>st.clips.splice(i,1));renderForm();return}
      const r=clipOf(i);s.sel={a:r.start,b:r.end,anchor:null,done:true};showSource();};
    // 보관함·악보 선택은 복사(copy), 순서 안의 이동은 move
    const slot=e=>{const li=e.target.closest('li.sec');if(!li)return s.state.form.length;const r=li.getBoundingClientRect();return Number(li.dataset.row)+(e.clientY>r.top+r.height/2?1:0)};
    list.ondragstart=e=>{const li=e.target.closest('li.sec');if(!li)return;s.drag=Number(li.dataset.row);e.dataTransfer.setData('text/x-hymn-row',li.dataset.row);e.dataTransfer.effectAllowed='move';li.classList.add('dragging')};
    list.ondragover=e=>{const types=[...e.dataTransfer.types];if(!types.includes('text/x-hymn-range')&&!types.includes('text/x-hymn-row'))return;e.preventDefault();e.dataTransfer.dropEffect=types.includes('text/x-hymn-row')?'move':'copy';
      list.querySelectorAll('.before,.after').forEach(x=>x.classList.remove('before','after'));const li=e.target.closest('li.sec');
      if(li){const r=li.getBoundingClientRect();li.classList.add(e.clientY>r.top+r.height/2?'after':'before')}else list.querySelector('.drop-end').classList.add('before');list.classList.add('dropping')};
    list.ondragleave=e=>{if(!list.contains(e.relatedTarget)){list.classList.remove('dropping');list.querySelectorAll('.before,.after').forEach(x=>x.classList.remove('before','after'))}};
    list.ondragend=()=>{s.drag=null;list.classList.remove('dropping')};
    list.ondrop=e=>{e.preventDefault();list.classList.remove('dropping');const at=slot(e),range=e.dataTransfer.getData('text/x-hymn-range');
      if(range){const r=JSON.parse(range);addSection(r,at);toast(rangeLabel(r)+'를 연주 순서에 넣었습니다.');return}
      const from=s.drag;s.drag=null;if(from==null)return;
      change(st=>{const [m]=st.form.splice(from,1);st.form.splice(at>from?at-1:at,0,m)});renderForm()};
    list.onfocusin=e=>{const li=e.target.closest('li.sec');if(li)s.activeRow=Number(li.dataset.row)};
    list.oninput=e=>{
      const key=e.target.dataset.field;if(!key)return;
      const row=e.target.closest('li'),i=Number(row.dataset.row),err=row.querySelector('.err');
      if(key==='start'||key==='end'){
        const a=row.querySelector('[data-field=start]').valueAsNumber,b=row.querySelector('[data-field=end]').valueAsNumber;
        if(!Number.isInteger(a)||!Number.isInteger(b)||a<1||b>max||a>b){err.textContent='1~'+max+' 사이에서 시작 마디가 끝 마디보다 크지 않게 입력하세요. 고칠 때까지 이 값은 저장되지 않습니다.';return}
        err.textContent='';change(st=>{st.form[i].start=a;st.form[i].end=b},'range'+i);
      }else change(st=>{st.form[i][key]=e.target.value},key+i);
      if(key==='verse')renderForm();else updateFlow();
    };
    list.onclick=e=>{
      const li=e.target.closest('li.sec');if(li){s.activeRow=Number(li.dataset.row);list.querySelectorAll('.active').forEach(x=>x.classList.remove('active'));li.classList.add('active')}
      const act=e.target.closest('[data-act]')?.dataset.act;if(!act)return;
      const i=Number(li.dataset.row);
      if(act==='show'){const f=s.state.form[i];s.sel={a:f.start,b:f.end,anchor:null,done:true};showSource();return}
      change(st=>{const f=st.form;
        if(act==='less')f[i].repeat=Math.max(1,f[i].repeat-1);
        else if(act==='more')f[i].repeat=Math.min(8,f[i].repeat+1);
        else if(act==='remove'){f.splice(i,1);s.activeRow=null}
        else if(act==='dup')f.splice(i+1,0,{...f[i]});
      });renderForm();
    };
    el('tabBody').querySelectorAll('[data-preset]').forEach(btn=>btn.onclick=()=>{
      change(st=>{st.form=btn.dataset.preset==='orig'?[full(max)]:s.info.verses.map(v=>({name:verseLabel(v),start:1,end:max,verse:v,repeat:1}))});renderForm();
    });
  }
  function updateFlow(){
    const f=el('tabBody').querySelector('.flow');if(!f)return;
    const form=s.state.form,total=form.reduce((t,x)=>t+(x.end-x.start+1)*x.repeat,0);
    f.innerHTML=form.map(x=>'<span>'+esc(secLabel(x)+(x.repeat>1?' ×'+x.repeat:''))+'</span>').join('<i>→</i>')+'<small>총 '+total+'마디</small>';
  }
  function showSource(){if(s.view!=='source'){s.view='source';viewButtons();schedulePreview(0)}else{paintSelection();el('music').querySelector('.mbox.sel')?.scrollIntoView({block:'center',behavior:'smooth'})}}

  // ---------- 키·악기 ----------
  // 키마다 선율(1성부)의 가장 낮은 음과 가장 높은 음. 조옮김과 같은 규칙(가까운 쪽으로 옮김)으로 계산한다.
  const NAT={C:0,D:2,E:4,F:5,G:7,A:9,B:11}, SHARP=['C','C♯','D','D♯','E','F','F♯','G','G♯','A','A♯','B'], FLAT=['C','D♭','D','E♭','E','F','G♭','G','A♭','A','B♭','B'];
  // 회중이 무리 없이 부르는 음역의 참고값: 낮은 B♭3(A♯3) ~ 높은 D5
  const SAFE_LOW=58, SAFE_HIGH=74;
  function melodyRange(){
    let lo=Infinity,hi=-Infinity;
    s.mel.forEach(bar=>bar.forEach(n=>{const p=n.querySelector('pitch');if(!p||n.querySelector('grace'))return;
      const m=(Number(p.querySelector('octave').textContent)+1)*12+NAT[p.querySelector('step').textContent]+Number(p.querySelector('alter')?.textContent||0);
      lo=Math.min(lo,m);hi=Math.max(hi,m)}));
    return lo<=hi?[lo,hi]:null;
  }
  const noteName=(m,key)=>([5,10,3,8,1,6].includes(key)?FLAT:SHARP)[((m%12)+12)%12]+(Math.floor(m/12)-1);
  function renderKey(){
    const m=s.info.minor?'m':'', base=melodyRange();
    const shiftFor=i=>((i-s.info.key+6)%12+12)%12-6;
    const rangeOf=i=>base&&[base[0]+shiftFor(i),base[1]+shiftFor(i)];
    const cur=rangeOf(s.state.key);
    el('tabBody').innerHTML='<h4>연주 키</h4>'
      +(base?'<p class="range-now">'+KEYS[s.state.key]+m+' 키의 선율 음역 <b>'+noteName(cur[0],s.state.key)+' ~ '+noteName(cur[1],s.state.key)+'</b> <small>('+(cur[1]-cur[0])+'반음)</small></p>':'')
      +'<div class="key-table" role="group" aria-label="키 선택">'+KEYS.map((k,i)=>{const r=rangeOf(i),safe=r&&r[0]>=SAFE_LOW&&r[1]<=SAFE_HIGH,low=r&&r[0]<SAFE_LOW,high=r&&r[1]>SAFE_HIGH;
        return '<button data-key="'+i+'" aria-pressed="'+(i===s.state.key)+'" class="'+(safe?'fit':'')+'"><span class="kname">'+k+m+(i===s.info.key?' <small>원조</small>':'')+'</span>'+(r?'<span class="krange"><span class="'+(low?'warn':'')+'">'+noteName(r[0],i)+'</span> ~ <span class="'+(high?'warn':'')+'">'+noteName(r[1],i)+'</span></span><span class="ksolfa">'+(high?'높음':low?'낮음':'적당')+'</span>':'')+'</button>'}).join('')+'</div>'
      +'<p class="note">가장 낮은 음 ~ 가장 높은 음 (가온 도 = C4). 초록 칸은 회중이 부르기 편한 참고 음역(B♭3 ~ D5) 안에 드는 키, 주황 글자는 그 범위를 벗어나는 음입니다. 키를 바꾸면 음표와 화음 기호가 함께 옮겨집니다.</p>'
      +'<h4>악기</h4><div class="chips">'+INSTRUMENTS.map(([v,t])=>'<button data-inst="'+v+'" aria-pressed="'+(v===s.state.instrument)+'">'+t+'</button>').join('')+'</div><p class="note">플루트와 클라리넷은 선율만 남기고, 클라리넷은 B♭ 악기에 맞게 한 음 올려 적습니다. 위 음역은 실제로 소리 나는 음 기준입니다.</p>';
    el('tabBody').onclick=e=>{
      const k=e.target.closest('[data-key]'),inst=e.target.closest('[data-inst]');
      if(k){change(st=>st.key=Number(k.dataset.key));renderKey()}
      if(inst){change(st=>st.instrument=inst.dataset.inst);renderKey()}
    };
  }

  // ---------- 공통 ----------
  // 가사·송폼 편집은 원곡(곡 전체 한 번) 위에서, 결과 미리보기는 송폼대로 펼친 악보로 본다.
  function viewButtons(){
    document.querySelectorAll('[data-view]').forEach(b=>b.setAttribute('aria-pressed',b.dataset.view===s.view));
    el('viewHint').textContent=s.view==='source'?(s.tab==='lyrics'?'가사 글자를 누르고 이어서 치세요':s.tab==='form'?'마디를 끌어 구간을 고르세요':''):'송폼대로 펼친 악보입니다';
  }
  function renderTab(){
    el('tabBody').onclick=null;
    document.querySelectorAll('.tabs [data-tab]').forEach(b=>b.setAttribute('aria-selected',b.dataset.tab===s.tab));
    ({lyrics:renderSideLyrics,form:renderForm,key:renderKey})[s.tab]();
  }
  function setTab(tab){
    if(s.line)closeLine();
    const prevView=s.view;s.tab=tab;
    if(tab!=='key'&&s.view!=='source')s.view='source';
    if(tab==='key')s.view='result';
    renderTab();viewButtons();
    if(prevView!==s.view)schedulePreview(0);else redrawLayer();
  }
  function persist(){
    const ok=store.set(copyKey(s.copy.id),s.state);
    s.copy.updated=Date.now();saveCopies();
    el('saveState').textContent=ok?'자동 저장됨':'저장하지 못했습니다 · 이 화면에만 적용됨';
    el('saveState').className='save '+(ok?'':'warn');
  }
  function history(){el('undo').disabled=!s.undo.length;el('redo').disabled=!s.redo.length}
  function change(mutate,merge,quiet){
    const now=Date.now();
    if(!(merge&&merge===s.mergeKey&&now-s.mergeAt<1500)){s.undo.push(JSON.stringify(s.state));if(s.undo.length>80)s.undo.shift();s.redo=[]}
    s.mergeKey=merge;s.mergeAt=now;
    mutate(s.state);persist();history();if(!quiet)schedulePreview();
  }
  function step(from,to){if(!s||!s[from].length)return;if(s.line){s.line=null;el('lineEdit').hidden=true}s[to].push(JSON.stringify(s.state));s.state=JSON.parse(s[from].pop());s.mergeKey=null;persist();history();renderTab();s.refocus=true;schedulePreview(0)}
  function schedulePreview(wait=250){
    clearTimeout(s.timer);s.rev++;const rev=s.rev, me=s;
    el('previewStatus').textContent='악보 갱신 중…';
    s.timer=setTimeout(()=>draw(me,rev),wait);
  }
  function redrawLayer(){el('music').querySelector('.layer')?.remove();if(s.view!=='source')return;if(s.tab==='lyrics')lyricLayer();else if(s.tab==='form')measureLayer()}
  async function draw(me,rev){
    if(s!==me||rev!==me.rev)return;
    try{
      const state=me.view==='source'?{...me.state,form:[full(me.info.bars.length)]}:me.state;
      const doc=HymnArrangement.build(me.doc,state);
      const mount=document.createElement('div');mount.className='score-mount';
      const r=new window.opensheetmusicdisplay.OpenSheetMusicDisplay(mount,{autoResize:false,drawTitle:false,drawComposer:false,drawLyricist:false,backend:'svg'});
      el('music').replaceChildren(mount);
      await r.load(doc);
      if(s!==me||rev!==me.rev)return;
      r.zoom=el('music').clientWidth<520?0.7:1; // 좁은 화면에서는 줄여서 음표 간격을 확보한다
      r.render();me.osmd=r;el('previewStatus').textContent='';
      redrawLayer();
    }catch(err){console.error(err);if(s===me&&rev===me.rev)el('previewStatus').textContent='악보를 표시하지 못했습니다. 마지막 변경을 되돌려 보세요.'}
  }
  function layout(){
    const h=s.hymn;
    el('panel').innerHTML='<div class="editor"><div class="ed-top"><a href="#mine" class="back">← 내 악보</a><input id="copyName" class="copy-name" value="'+esc(s.copy.name)+'" aria-label="악보 이름"><p class="origin">'+(h.n?'원본: <a href="#hymn/'+h.n+'">새찬송가 '+h.n+'장 '+esc(h.title)+'</a> · 원본은 바뀌지 않습니다':'직접 올린 악보 · '+esc(s.copy.file)+' · 이 브라우저에만 저장됩니다')+'</p>'+usageLine(usageOf(s.copy.id))+'<div class="ed-actions"><span id="saveState" class="save">자동 저장</span><button id="undo">되돌리기</button><button id="redo">다시 실행</button><button id="resetAll">처음 가져온 상태로</button></div></div>'
      +'<div class="ed-grid"><section class="ed-side"><div class="tabs" role="tablist"><button role="tab" data-tab="lyrics">가사</button><button role="tab" data-tab="form">송폼</button><button role="tab" data-tab="key">키·악기</button></div><div id="tabBody"></div></section>'
      +'<section class="ed-preview"><div class="preview-head"><div class="views" role="group" aria-label="악보 보기"><button data-view="source">원곡에서 편집</button><button data-view="result">결과 미리보기</button></div><span id="viewHint" class="note"></span><span id="previewStatus" role="status"></span></div><div id="lineEdit" class="line-edit" hidden><div class="line-head"><span class="line-verses" role="group" aria-label="절 선택"></span><span id="lineFit" class="fit" role="status"></span><button data-line="done">완료</button></div><textarea id="lineInput" rows="2" autocomplete="off" spellcheck="false" aria-label="이 절 가사를 이어서 고치기"></textarea><p class="note">그대로 이어서 치세요. 글자가 음표에 차례로 나뉘어 악보에 바로 보입니다. 띄어쓰기는 자유, 늘여 부르는 음표는 _ , 한 음표에 여러 글자는 [ ]. ↑↓ 다른 절 · Enter 완료</p></div><div id="music"></div><small class="credit">채보 <a href="https://ccm4u.tistory.com/" target="_blank" rel="noopener">깔끔이 CCM</a> · <a href="https://creativecommons.org/licenses/by/4.0/" target="_blank" rel="noopener">CC BY 4.0</a> · <a href="https://github.com/joshuakeum9-cell/hymnal" target="_blank" rel="noopener">MusicXML 출처</a></small></section></div><div id="toast" class="toast" role="status" hidden></div></div>';
    el('copyName').oninput=e=>{s.copy.name=e.target.value.trim()||(h.n?defaultName(h.n):s.copy.file);s.copy.updated=Date.now();saveCopies()};
    el('undo').onclick=()=>step('undo','redo');el('redo').onclick=()=>step('redo','undo');
    el('resetAll').onclick=()=>{if(confirm('이 악보의 키·가사·송폼 변경을 모두 지우고 처음 가져온 상태로 돌릴까요? 되돌리기로 다시 살릴 수 있습니다.')){change(st=>{st.key=s.info.key;st.instrument='choir';st.edits={};st.texts={};st.clips=[];st.form=[full(s.info.bars.length)]});renderTab()}};
    document.querySelector('.tabs').onclick=e=>{const t=e.target.closest('[data-tab]');if(t)setTab(t.dataset.tab)};
    bindLine();
    document.querySelector('.views').onclick=e=>{const b=e.target.closest('[data-view]');if(!b||b.dataset.view===s.view)return;s.view=b.dataset.view;viewButtons();schedulePreview(0)};
  }
  async function open(copy,hymn,xmlText){
    close();const me=++token;
    el('panel').innerHTML='<p class="note">편집할 악보를 불러오는 중…</p>';
    try{
      const [xml]=await Promise.all([xmlText!=null?xmlText:fetch('parts/'+hymn.n+'.xml').then(r=>{if(!r.ok)throw Error('악보 파일');return r.text()}),loadEngine()]);
      if(me!==token)return;
      const doc=new DOMParser().parseFromString(xml,'application/xml'),info=HymnArrangement.sourceInfo(doc);
      s={copy,hymn,doc,info,mel:info.bars.map(HymnArrangement.melody),state:stateFor(copy.id,info),tab:'lyrics',view:'source',verse:info.verses[0]||'',sel:null,undo:[],redo:[],mergeKey:null,mergeAt:0,timer:0,textTimer:0,rev:0,drag:null,activeRow:null,clipboard:null};
      layout();renderTab();viewButtons();history();schedulePreview(0);
    }catch{if(me===token)el('panel').innerHTML='<p class="empty">편집할 악보를 불러오지 못했습니다. <a href="#mine">내 악보</a>로 돌아가 다시 열어 주세요.</p>'}
  }
  function close(){token++;if(s){clearTimeout(s.timer);clearTimeout(s.textTimer);clearTimeout(s.toastTimer)}s=null}
  let resizeTimer;
  document.addEventListener('selectionchange',()=>{if(s?.line&&document.activeElement?.id==='lineInput')paintLine(caretToken(el('lineInput')))});
  document.addEventListener('focusout',e=>{if(!s?.line||e.target.id!=='lineInput')return;const to=e.relatedTarget;if(to&&(to.closest('#lineEdit')||to.closest('.layer')))return;setTimeout(()=>{if(s?.line&&!document.activeElement?.closest?.('#lineEdit'))closeLine()},150)});
  window.addEventListener('resize',()=>{if(!s)return;clearTimeout(resizeTimer);resizeTimer=setTimeout(()=>{if(s)schedulePreview(0)},300)});
  document.addEventListener('keydown',e=>{
    if(!s||!(e.metaKey||e.ctrlKey))return;
    const typing=/^(INPUT|TEXTAREA|SELECT)$/.test(document.activeElement?.tagName);
    const k=e.key.toLowerCase();
    if(k==='z'&&!typing){e.preventDefault();e.shiftKey?step('redo','undo'):step('undo','redo')}
    else if(s.tab==='form'&&k==='c'&&!typing&&s.sel?.done&&!String(getSelection())){e.preventDefault();copySel()}
    else if(s.tab==='form'&&k==='v'&&!typing&&s.clipboard){e.preventDefault();paste()}
  });
  return {open,close,isOpen:id=>!!s&&s.copy.id===id};
})();
