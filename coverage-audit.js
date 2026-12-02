const TidyCoverage = (() => {
  const {sorted, geometry, boundsOverlap, opaquePoints, artCover, coverThreshold, bitCount, fitsBackground, ROUND} = TidyGame;

  function merge(a,b) {
    return a.map((word,i)=>word|b[i]);
  }

  function reaches(bits,count) {
    for(const word of bits){count-=bitCount(word);if(count<=0)return true;}
    return false;
  }

  function profile({points,covers}) {
    const limit=Math.max(1,Math.ceil(points.length*coverThreshold));
    const relations=new Set(),weak=[];
    for(const [id,cover] of [...covers].sort((a,b)=>a[0]-b[0])){
      if(cover.count>=limit)relations.add(String(id));
      else weak.push({id,bits:cover.bits});
    }
    const empty=new Uint32Array(Math.ceil(points.length/32));
    const combined=weak.reduce((all,cover)=>merge(all,cover.bits),empty);
    const blocked=relations.size>0||reaches(combined,limit);
    const limited=weak.length>8&&reaches(combined,limit);
    // Only report a group if every member is necessary to reach the game's threshold.
    const visit=(group,union,next)=>{
      if(reaches(union,limit)){
        if(group.every((_,i)=>!reaches(group.reduce((bits,c,k)=>k===i?bits:merge(bits,c.bits),empty),limit)))
          relations.add(group.map(c=>c.id).join(','));
        return;
      }
      if(limited&&group.length===2)return;
      for(let i=next;i<weak.length;i++)visit([...group,weak[i]],merge(union,weak[i].bits),i+1);
    };
    if(reaches(combined,limit))visit([],empty,0);
    return {relations,blocked,limited};
  }

  class RoomCoverage {
    constructor(doc,masks){
      this.items=sorted(doc.items);
      this.masks=masks;
      this.shapes=this.items.map(it=>geometry(it,masks.get(it.asset)));
      this.rows=this.shapes.map((g,i)=>this.row(i,g));
    }

    row(index,lower){
      const points=opaquePoints(lower),covers=new Map();
      for(let j=index+1;j<this.shapes.length;j++){
        const upper=this.shapes[j];
        const cover=boundsOverlap(lower,upper)&&artCover(points,upper);
        if(cover)covers.set(j,cover);
      }
      const row={points,covers};
      return {...row,profile:profile(row)};
    }

    withMove(index,item){
      const next=geometry(item,this.masks.get(item.asset));
      const changes=new Map([[index,this.row(index,next)]]);
      for(let i=0;i<index;i++){
        const {points,covers}=this.rows[i];
        const overlap=boundsOverlap(this.shapes[i],next)&&artCover(points,next);
        if(!overlap&&!covers.has(index))continue;
        const revised=new Map(covers);
        if(overlap)revised.set(index,overlap);
        else revised.delete(index);
        const row={points,covers:revised};
        changes.set(i,{...row,profile:profile(row)});
      }
      return {index,item,next,changes};
    }

    apply({index,item,next,changes}){
      this.items[index]=item;
      this.shapes[index]=next;
      for(const [i,row] of changes)this.rows[i]=row;
    }
  }

  function difference(index,before,after){
    const added=[...after.relations].filter(key=>!before.relations.has(key));
    const removed=[...before.relations].filter(key=>!after.relations.has(key));
    const issues=new Set([...added.map(key=>'+'+key),...removed.map(key=>'-'+key)]);
    if(before.blocked!==after.blocked)issues.add('blocked');
    return {index,before,after,added,removed,issues};
  }

  function compare(original,current,masks){
    const before=new RoomCoverage(original,masks),after=new RoomCoverage(current,masks);
    return differences(before,after);
  }

  function differences(before,after){
    const rows=[],limited=[];
    for(const [i,{profile:current}] of after.rows.entries()){
      const original=before.rows[i].profile;
      if(original.limited||current.limited)limited.push(i);
      const row=difference(i,original,current);
      if(row.issues.size)rows.push(row);
    }
    return {rows,limited};
  }

  function* nearby(item){
    const limit=Math.min(24,.16*Math.min(Math.abs(item.width*item.scaleX),Math.abs(item.height*item.scaleY)));
    const steps=[...new Set([1,2,4,8,12,18,24].map(step=>Math.min(step,limit)))];
    for(const step of steps)for(let direction=0;direction<8;direction++){
      const angle=direction*Math.PI/4;
      yield {...item,x:ROUND(item.x+step*Math.cos(angle)),y:ROUND(item.y+step*Math.sin(angle))};
    }
  }

  async function repair(original,current,masks,{canMove=()=>true,stopped=()=>false,time=4000}={}){
    const before=new RoomCoverage(original,masks),after=new RoomCoverage(current,masks);
    const start=after.items.slice(),deadline=performance.now()+time;
    let audit=differences(before,after),yieldAt=performance.now()+24;
    for(let pass=0;pass<3&&audit.rows.length;pass++){
      let improved=false;
      const candidates=new Set();
      for(const row of audit.rows){
        candidates.add(row.index);
        for(const key of [...row.added,...row.removed])for(const id of key.split(','))candidates.add(Number(id));
      }
      const priority=i=>Number(before.items[i].asset!==start[i].asset);
      const ordered=[...candidates].sort((a,b)=>priority(b)-priority(a));
      for(const i of ordered){
        if(stopped()||performance.now()>=deadline)return {items:after.items,audit};
        let best=null,bestGain=0;
        for(const next of nearby(start[i])){
          if(performance.now()>=yieldAt){
            await new Promise(resolve=>requestAnimationFrame(resolve));
            if(stopped()||performance.now()>=deadline)return {items:after.items,audit};
            yieldAt=performance.now()+24;
          }
          if(!canMove(start[i],next)||!fitsBackground(current.background,next))continue;
          if(after.items[i].x===next.x&&after.items[i].y===next.y)continue;
          const move=after.withMove(i,next);
          let gain=0,safe=true;
          for(const [j,row] of move.changes){
            const original=before.rows[j].profile,previous=after.rows[j].profile,candidate=row.profile;
            if(original.limited||previous.limited||candidate.limited){safe=false;break;}
            const oldErrors=difference(j,original,previous).issues,newErrors=difference(j,original,candidate).issues;
            if([...newErrors].some(issue=>!oldErrors.has(issue))){safe=false;break;}
            gain+=oldErrors.size-newErrors.size;
          }
          if(safe&&gain>bestGain){bestGain=gain;best=move;}
        }
        if(best){
          after.apply(best);improved=true;
          audit=differences(before,after);
          if(!audit.rows.length)break;
        }
      }
      if(!improved)break;
    }
    return {items:after.items,audit};
  }

  return {compare,repair};
})();
