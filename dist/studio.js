// The reader always opens on the original page. Load the engraving engine only on demand.
let engineReady;
function loadEngine() {
  if(!engineReady) engineReady=new Promise((resolve,reject)=>{
    const script=document.createElement('script');script.src='parts/osmd.js';script.onload=resolve;
    script.onerror=()=>{engineReady=null;reject(new Error('engine'))};document.head.append(script);
  });
  return engineReady;
}
el('arrange').onclick=async()=>{
  const container=el('studio'), n=current.n;
  if(!container.hidden){container.hidden=true;el('score').style.display='block';el('arrange').textContent='편곡 열기';return}
  container.hidden=false;el('score').style.display='none';el('arrange').textContent='원보 보기';
  container.textContent='편곡 악보를 불러오는 중…';
  try{
    const [xml]=await Promise.all([fetch('parts/'+n+'.xml').then(r=>{if(!r.ok)throw Error('score');return r.text()}),loadEngine()]);
    if(current.n!==n||container.hidden)return;
    const original=new DOMParser().parseFromString(xml,'application/xml');
    const measures=original.querySelectorAll('part > measure').length;
    const originalKey=n===115?2:7;
    container.innerHTML='<div class="controls"><label>연주 키<select id="key">'+['C','D♭','D','E♭','E','F','G♭','G','A♭','A','B♭','B'].map((v,i)=>'<option value="'+i+'" '+(i===originalKey?'selected':'')+'>'+v+'</option>').join('')+'</select></label><label>악기<select id="inst"><option>합창 원편성</option><option>플루트 선율</option><option>B♭ 클라리넷 선율</option></select></label></div><details><summary>반복 구간 편집</summary><div class="controls"><label>시작 마디 순번<input id="from" type="number" min="1" max="'+measures+'" value="1"></label><label>끝 마디 순번<input id="to" type="number" min="1" max="'+measures+'" value="'+measures+'"></label><label>반복<select id="repeat"><option value="1">원래대로</option><option value="2">2회</option></select></label></div></details><p id="feedback" role="status"></p><div id="music"></div><small>채보 깔끔이 CCM · CC BY 4.0 · <a href="https://github.com/joshuakeum9-cell/hymnal" target="_blank" rel="noopener">MusicXML 출처</a></small>';
    let generation=0;
    async function draw(){
      const seq=++generation,doc=original.cloneNode(true),bars=[...doc.querySelectorAll('part > measure')],inst=el('inst').selectedIndex;
      if(el('repeat').value==='2'){
        const a=el('from').valueAsNumber,b=el('to').valueAsNumber;
        if(!Number.isInteger(a)||!Number.isInteger(b)||a<1||b>measures||a>b){el('feedback').textContent='시작과 끝 마디의 범위를 확인해 주세요.';return}
        for(const [bar,side,dir] of [[bars[a-1],'left','forward'],[bars[b-1],'right','backward']]){
          let edge=bar.querySelector('barline[location="'+side+'"]');if(!edge){edge=doc.createElement('barline');edge.setAttribute('location',side);side==='left'?bar.prepend(edge):bar.append(edge)}
          edge.querySelectorAll('bar-style,repeat').forEach(e=>e.remove());
          const style=doc.createElement('bar-style');style.textContent=side==='left'?'heavy-light':'light-heavy';edge.append(style);
          const rep=doc.createElement('repeat');rep.setAttribute('direction',dir);edge.append(rep);
        }
      }
      if(inst){
        doc.querySelectorAll('note').forEach(note=>{if((note.querySelector('voice')?.textContent||'1')!=='1')note.remove()});
        doc.querySelectorAll('backup,clef[number="2"]').forEach(e=>e.remove());doc.querySelectorAll('staves').forEach(e=>e.textContent='1');
      }
      el('feedback').textContent='';const mount=document.createElement('div');el('music').replaceChildren(mount);
      try{
        const api=window.opensheetmusicdisplay,renderer=new api.OpenSheetMusicDisplay(mount,{autoResize:false,drawTitle:false,drawComposer:false,drawLyricist:false});
        renderer.TransposeCalculator=new api.TransposeCalculator();
        await renderer.load(new XMLSerializer().serializeToString(doc));
        if(seq!==generation||!mount.isConnected)return;
        let offset=(Number(el('key').value)-originalKey+18)%12-6;renderer.Sheet.Transpose=offset+(inst===2?2:0);renderer.updateGraphic();renderer.render();
      }catch{if(mount.isConnected)el('feedback').textContent='편곡 화면을 표시하지 못했습니다. 원보 보기에서 악보와 가사를 확인하세요.'}
    }
    container.onchange=draw;await draw();
  }catch{if(current.n===n)container.textContent='편곡 파일을 불러오지 못했습니다. 원보 보기로 돌아가 주세요.'}
};
