// All indices refer to the unmodified source measures and melody notes.
const HymnArrangement = (() => {
  const children = (node, tag) => Array.from(node.children).filter(child => child.localName === tag);
  const measures = doc => [...doc.querySelectorAll('part > measure')];
  const melody = bar => children(bar,'note').filter(note => note.querySelector('pitch') && !note.querySelector('chord') && note.querySelector('voice')?.textContent === '1');
  const mod = (n,d) => ((n%d)+d)%d;
  const keyNumber = key => mod(Number(key.querySelector('fifths').textContent)*7+(key.querySelector('mode')?.textContent==='minor'?9:0),12);
  const verseOf = lyric => lyric.getAttribute('number') || '1';
  const lyricAt = (note,verse) => children(note,'lyric').find(lyric=>verseOf(lyric)===verse);
  const slotKey = (bar,index,verse) => [bar,index,verse].join('.');
  function sourceInfo(doc){
    const bars=measures(doc), key=doc.querySelector('attributes key');
    const verses=[...new Set([...doc.querySelectorAll('lyric')].map(verseOf))].sort((a,b)=>Number(a)-Number(b));
    return {bars, key:keyNumber(key), minor:key.querySelector('mode')?.textContent==='minor', verses};
  }
  function setText(doc,parent,tag,value){
    let node=children(parent,tag)[0];
    if(!node){node=doc.createElement(tag);parent.append(node)}
    node.textContent=value;
  }
  function editLyrics(doc,bar,index,edits,verse){
    melody(bar).forEach((note,i)=>{
      for(const key of Object.keys(edits[index]?.[i] || {})){
        const value=edits[index][i][key];let lyric=lyricAt(note,key);
        if(!value){lyric?.remove();continue}
        if(!lyric){lyric=doc.createElement('lyric');lyric.setAttribute('number',key);note.append(lyric)}
        setText(doc,lyric,'text',value);
      }
    });
    if(verse) bar.querySelectorAll('lyric').forEach(lyric=>{if(verseOf(lyric)!==verse)lyric.remove()});
  }
  function applyRepeat(doc,bar,side,count){
    let edge=bar.querySelector('barline[location="'+side+'"]');
    if(!edge){edge=doc.createElement('barline');edge.setAttribute('location',side);side==='left'?bar.prepend(edge):bar.append(edge)}
    edge.replaceChildren();setText(doc,edge,'bar-style',side==='left'?'heavy-light':'light-heavy');
    const repeat=doc.createElement('repeat');repeat.setAttribute('direction',side==='left'?'forward':'backward');
    if(side==='right')repeat.setAttribute('times',count);edge.append(repeat);
  }
  function addLabel(doc,bar,label){
    const dir=doc.createElement('direction'),type=doc.createElement('direction-type');
    dir.setAttribute('placement','above');setText(doc,type,'words',label);dir.append(type);
    const anchor=children(bar,'note')[0];bar.insertBefore(dir,anchor||null);
  }
  function transpose(doc,delta){
    if(!delta)return;
    const steps='CDEFGAB', natural=[0,2,4,5,7,9,11], signature=doc.querySelector('key');
    const start=Number(signature.querySelector('fifths').textContent);
    const fifths=mod(start+delta*7+5,12)-5;
    const shift=mod((fifths-start)*4,7);
    for(const node of doc.querySelectorAll('key > fifths'))node.textContent=Number(node.textContent)+fifths-start;
    for(const item of doc.querySelectorAll('harmony > root, harmony > bass')){
      const tag=item.localName, step=item.querySelector(tag+'-step');
      if(!step)continue;
      const old=steps.indexOf(step.textContent), index=(old+shift)%7;
      let alteration=item.querySelector(tag+'-alter');
      const value=mod(natural[old]+Number(alteration?.textContent||0)+delta-natural[index]+6,12)-6;
      step.textContent=steps[index];
      if(value){
        if(!alteration){alteration=doc.createElement(tag+'-alter');item.append(alteration)}
        alteration.textContent=value;
      }else alteration?.remove();
    }
    for(const pitch of doc.querySelectorAll('pitch')){
      const step=pitch.querySelector('step'),oct=pitch.querySelector('octave');
      const old=steps.indexOf(step.textContent),index=(old+shift)%7;
      const chrom=Number(oct.textContent)*12+natural[old]+Number(pitch.querySelector('alter')?.textContent||0)+delta;
      const alter=mod(chrom-natural[index]+6,12)-6;
      step.textContent=steps[index];oct.textContent=(chrom-natural[index]-alter)/12;
      let a=pitch.querySelector('alter');
      if(alter){if(!a){a=doc.createElement('alter');pitch.insertBefore(a,oct)}a.textContent=alter}else a?.remove();
    }
    doc.querySelectorAll('note > accidental').forEach(a=>a.remove());
  }
  function build(source,state){
    const doc=source.cloneNode(true), part=doc.querySelector('part'), bars=measures(doc);
    // MusicXML 가사 줄 번호(1,3,5…)를 사람이 부르는 절 순서(1,2,3…)로 바꿔 표시한다.
    const verseOrder=sourceInfo(source).verses;
    const originalKey=keyNumber(doc.querySelector('key'));
    const times=[];let time;
    bars.forEach(bar=>{time=bar.querySelector('attributes > time')||time;times.push(time)});
    const origin=bars[0].querySelector('attributes').cloneNode(true);
    const result=doc.createDocumentFragment();
    let index=0;
    for(const section of state.form){
      const custom=state.form.length!==1||section.start!==1||section.end!==bars.length||section.repeat!==1;
      for(let n=section.start;n<=section.end;n++){
        const bar=bars[n-1].cloneNode(true);
        editLyrics(doc,bar,n,state.edits,section.verse);
        if(n===section.start){
          if(index===0&&n!==1){bar.querySelector('attributes')?.remove();const attrs=origin.cloneNode(true);attrs.querySelector('time').replaceWith(times[n-1].cloneNode(true));bar.prepend(attrs)}
          else if(index>0&&!bar.querySelector('attributes > time')){
            let attrs=bar.querySelector('attributes');if(!attrs){attrs=doc.createElement('attributes');bar.prepend(attrs)}
            attrs.append(times[n-1].cloneNode(true));
          }
        }
        if(custom){
          bar.querySelectorAll('barline').forEach(e=>e.remove());
          if(n===section.start){
            addLabel(doc,bar,(section.name||(section.verse?(verseOrder.indexOf(section.verse)+1)+'절':(section.start===1&&section.end===bars.length?'곡 전체':section.start+'~'+section.end+'마디')))+(section.repeat>1?' × '+section.repeat:''));
            if(section.repeat>1)applyRepeat(doc,bar,'left',section.repeat);
          }
          if(n===section.end&&section.repeat>1)applyRepeat(doc,bar,'right',section.repeat);
          bar.setAttribute('number',String(index+1));
        }else if(n===section.start&&section.name)addLabel(doc,bar,section.name);
        result.append(bar);index++;
      }
    }
    part.replaceChildren(result);
    if(state.instrument!=='choir'){
      // Each source interleaves voices and resets its cursor with backup elements.
      doc.querySelectorAll('note').forEach(note=>{if(note.querySelector('voice')?.textContent!=='1')note.remove()});
      doc.querySelectorAll('backup,forward,clef[number="2"]').forEach(e=>e.remove());
      doc.querySelectorAll('staves').forEach(e=>e.textContent='1');
    }
    const concertShift=mod(state.key-originalKey+6,12)-6;
    transpose(doc,concertShift+(state.instrument==='clarinet'?2:0));
    return doc;
  }
  return {build,sourceInfo,melody,lyricAt,slotKey};
})();
