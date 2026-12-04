const TidyCoverage = (() => {
  const {sorted, coverGeometry, boundsOverlap, opaquePoints, artCover, coverThreshold, bitCount, fitsBackground, ROUND, getCoverageRule} = TidyGame;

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
    return {relations,blocked,limited,contributors:blocked&&!relations.size?weak.map(cover=>cover.id):[]};
  }

  class RoomCoverage {
    constructor(doc,masks,rule){
      this.items=sorted(doc.items);
      this.masks=masks;
      this.rule=rule;
      this.shapes=this.items.map(it=>coverGeometry(it,masks.get(it.asset),rule));
      this.rows=this.shapes.map((g,i)=>this.row(i,g));
    }

    overlap(lower,points,upper){
      if(!boundsOverlap(lower,upper))return null;
      if(this.rule==='unity')return UnityCoverage.covers(lower,upper)?{count:1,bits:[1]}:null;
      return artCover(points,upper);
    }

    describe(points,covers){
      if(this.rule==='unity'){
        return {relations:new Set([...covers.keys()].map(String)),blocked:covers.size>0,limited:false,contributors:[]};
      }
      return profile({points,covers});
    }

    row(index,lower,shapes=this.shapes){
      const points=this.rule==='unity'?null:opaquePoints(lower),covers=new Map();
      for(let j=index+1;j<shapes.length;j++){
        const cover=this.overlap(lower,points,shapes[j]);
        if(cover)covers.set(j,cover);
      }
      return {points,covers,profile:this.describe(points,covers)};
    }

    withMoves(placements){
      const moves=new Map(placements.map(([index,item])=>[index,{item,next:coverGeometry(item,this.masks.get(item.asset),this.rule)}]));
      const shapes=this.shapes.slice();
      for(const [index,{next}] of moves)shapes[index]=next;
      const changes=new Map(),top=Math.max(...moves.keys());
      for(let i=0;i<=top;i++){
        if(moves.has(i)){
          changes.set(i,this.row(i,shapes[i],shapes));
          continue;
        }
        const {points,covers}=this.rows[i];
        let revised;
        for(const [upper,{next}] of moves){
          if(upper<=i)continue;
          const overlap=this.overlap(shapes[i],points,next);
          if(!overlap&&!covers.has(upper))continue;
          revised??=new Map(covers);
          if(overlap)revised.set(upper,overlap);
          else revised.delete(upper);
        }
        if(revised)changes.set(i,{points,covers:revised,profile:this.describe(points,revised)});
      }
      return {moves,changes};
    }

    apply({moves,changes}){
      for(const [index,{item,next}] of moves){
        this.items[index]=item;
        this.shapes[index]=next;
      }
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

  function compareRules(unity,room){
    const result=(board,index)=>{
      const blocked=board.covered(index);
      const point=blocked?null:board.pointFor(index);
      const clickable=!!point&&board.itemAt(...point)===index;
      return {state:blocked?'blocked':clickable?'clickable':'no-point',point:clickable?point:null};
    };
    return unity.items.flatMap((item,index)=>{
      const sourceOverlaps=new Set(room.source?room.coverData(index).covers.map(({j})=>j):[]);
      const upper=unity.geom.slice(index+1).flatMap((shape,offset)=>
        sourceOverlaps.has(index+1+offset)||boundsOverlap(unity.geom[index],shape)?[index+1+offset]:[]);
      if(!upper.length)return [];
      return [{index,item,upper,unity:result(unity,index),roomsort:result(room,index)}];
    });
  }

  function sourceCoverRatio(board,index){
    const {all,covers,pairs}=board.coverData(index);
    if(!covers.length)return 0;
    if(covers.length===1)return covers[0].ratio;
    if(covers.length===2){
      const ids=new Set(covers.map(({j})=>j));
      const pair=pairs.find(({a,b})=>ids.has(a)&&ids.has(b));
      return Math.max(...covers.map(({ratio})=>ratio),pair?.ratio??0);
    }
    const union=new Uint32Array(Math.ceil(all/32));
    for(const {bits} of covers)for(let i=0;i<bits.length;i++)union[i]|=bits[i];
    return union.reduce((sum,bits)=>sum+bitCount(bits),0)/Math.max(1,all);
  }

  function compare(original,current,masks,afterMasks=masks,rule=getCoverageRule()){
    const before=new RoomCoverage(original,masks,rule),after=new RoomCoverage(current,afterMasks,rule);
    if(before.items.length===after.items.length&&before.items.every((item,i)=>item.uid===after.items[i].uid))
      return differences(before,after);
    const oldIndices=new Map(before.items.map((item,i)=>[item.uid,i]));
    const indices=new Map(after.items.map((item,i)=>[item.uid,i]));
    const removed=before.items.filter(item=>!indices.has(item.uid));
    for(const item of removed)indices.set(item.uid,indices.size);
    const remap=i=>indices.get(before.items[i].uid);
    const rows=[],limited=[];
    for(const [index,item] of after.items.entries()){
      if(!oldIndices.has(item.uid))continue;
      const source=before.rows[oldIndices.get(item.uid)].profile,current=after.rows[index].profile;
      const original={...source,contributors:source.contributors.map(remap),
        relations:new Set([...source.relations].map(key=>key.split(',').map(remap).sort((a,b)=>a-b).join(',')))};
      if(original.limited||current.limited)limited.push(index);
      const row=difference(index,original,current);
      if(row.issues.size)rows.push(row);
    }
    return {rows,limited,removed,added:after.items.filter(item=>!oldIndices.has(item.uid))};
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

  const shift=(item,dx,dy)=>({...item,x:ROUND(item.x+dx),y:ROUND(item.y+dy)});
  const distance=(a,b)=>Math.hypot(a.x-b.x,a.y-b.y);
  const samePosition=(a,b)=>a.x===b.x&&a.y===b.y;
  const moveLimit=(item,bg)=>Math.min(20,.015*Math.min(bg.width,bg.height),
    .18*Math.min(Math.abs(item.width*item.scaleX),Math.abs(item.height*item.scaleY)));
  const directions=Array.from({length:12},(_,i)=>i*Math.PI/6);

  function routeTurns(order,size){
    const turns=new Int32Array(size).fill(size);
    order.forEach((index,turn)=>{turns[index]=turn;});
    return turns;
  }

  function blockedOnTurn({points,covers},index,turns,rule){
    const turn=turns[index];
    if(rule==='unity')return [...covers.keys()].some(upper=>turns[upper]>turn);
    const combined=new Uint32Array(Math.ceil(points.length/32));
    for(const [upper,cover] of covers){
      if(turns[upper]<=turn)continue;
      for(let i=0;i<combined.length;i++)combined[i]|=cover.bits[i];
    }
    return reaches(combined,Math.max(1,Math.ceil(points.length*coverThreshold)));
  }

  function movementTargets(audit,before,after,turns){
    const weight=new Map(),priority=new Map(),pairs=new Map(),fallback=after.items.length;
    const add=(i,turn)=>{
      weight.set(i,(weight.get(i)??0)+1);
      priority.set(i,Math.min(priority.get(i)??fallback,turn));
    };
    for(const row of audit.rows){
      const turn=turns&&blockedOnTurn(after.rows[row.index],row.index,turns,after.rule)?turns[row.index]:fallback;
      add(row.index,turn);
      const blockers=new Set([...row.added,...row.removed].flatMap(key=>key.split(',').map(Number))
        .concat(row.before.contributors,row.after.contributors));
      for(const i of blockers){
        add(i,turn);
        pairs.set(`${row.index},${i}`,{indices:[row.index,i],turn});
      }
    }
    const changed=i=>Number(before.shapes[i].mask!==after.shapes[i].mask);
    return {items:[...weight.keys()].sort((a,b)=>priority.get(a)-priority.get(b)||weight.get(b)-weight.get(a)||changed(b)-changed(a)),
      pairs:[...pairs.values()].sort((a,b)=>a.turn-b.turn).map(pair=>pair.indices)};
  }

  function sameCoverage(a,b){
    return a.points.length===b.points.length&&a.covers.size===b.covers.size&&
      [...a.covers].every(([i,cover])=>{
        const other=b.covers.get(i);
        return other&&cover.count===other.count&&cover.bits.every((word,j)=>word===other.bits[j]);
      });
  }

  function alignmentGroups(before,after,audit,targets,guides){
    const parent=after.items.map((_,i)=>i);
    const root=i=>{
      while(parent[i]!==i){parent[i]=parent[parent[i]];i=parent[i];}
      return i;
    };
    const links=after.rows.map((row,i)=>new Set([...row.covers.keys(),...before.rows[i].covers.keys()]));
    for(const [i,neighbors] of links.entries()){
      for(const j of neighbors)parent[root(j)]=root(i);
    }
    const components=new Map(targets.items.map(i=>[root(i),[]]));
    for(const [i,guide] of guides.entries())if(guide)components.get(root(i))?.push(i);
    const groups=new Map();
    const add=indices=>{
      const guided=indices.filter(i=>guides[i]).sort((a,b)=>a-b);
      if(guided.length)groups.set(guided.join(','),guided);
    };
    for(const indices of components.values())add(indices);
    for(const {index} of audit.rows)add([index,...links[index]]);
    for(const pair of targets.pairs)add(pair);
    for(const i of targets.items)add([i]);
    return groups.values();
  }

  function levelAlignment(item,offset,limit){
    if(!offset)return null;
    const angle=item.angle*Math.PI/180,c=Math.cos(angle),s=Math.sin(angle);
    const x=offset[0]*item.width*item.scaleX,y=offset[1]*item.height*item.scaleY;
    const dx=x*c-y*s,dy=x*s+y*c,length=Math.hypot(dx,dy);
    if(!length)return null;
    const fraction=Math.min(1,limit/length);
    return {dx:dx*fraction,dy:dy*fraction,length:length*fraction};
  }

  async function repair(original,current,masks,{
    afterMasks=masks,rule=getCoverageRule(),referenceOrder,protectedPaths=[],align,canMove=()=>true,stopped=()=>false,time=4000,
  }={}){
    const before=new RoomCoverage(original,masks,rule),after=new RoomCoverage(current,afterMasks,rule);
    const start=after.items.slice(),deadline=performance.now()+time;
    const limits=start.map(item=>moveLimit(item,current.background));
    const guides=start.map((item,i)=>levelAlignment(item,align?.(before.items[i],item),limits[i]));
    const issues=after.rows.map((row,i)=>difference(i,before.rows[i].profile,row.profile).issues);
    const reference=referenceOrder&&routeTurns(referenceOrder,start.length);
    const guards=protectedPaths.map(path=>routeTurns(path,start.length));
    let audit=differences(before,after),yieldAt=performance.now()+24;
    const expired=()=>stopped()||performance.now()>=deadline;
    const result=()=>({items:after.items,audit,
      aligned:guides.reduce((count,guide,i)=>count+Number(!!guide&&!samePosition(start[i],after.items[i])),0)});
    const allowed=(i,next)=>!samePosition(after.items[i],next)&&distance(start[i],next)<=limits[i]+.001&&
      canMove(start[i],next)&&fitsBackground(current.background,next);
    const assess=(placements,minGain=1)=>{
      if(!placements.length||placements.some(([i,next])=>!allowed(i,next)))return null;
      const plan=after.withMoves(placements),nextIssues=new Map();
      let gain=0,routeGain=0;
      for(const [i,row] of plan.changes){
        const original=before.rows[i].profile;
        if(guards.some(turns=>turns[i]<start.length&&blockedOnTurn(row,i,turns,rule)))return null;
        if(reference&&reference[i]<start.length){
          const wasBlocked=blockedOnTurn(after.rows[i],i,reference,rule),blocked=blockedOnTurn(row,i,reference,rule);
          if(blocked&&!wasBlocked)return null;
          if(wasBlocked&&!blocked)routeGain++;
        }
        if(original.limited||after.rows[i].profile.limited||row.profile.limited){
          if(!sameCoverage(after.rows[i],row))return null;
          continue;
        }
        const remaining=difference(i,original,row.profile).issues;
        if([...remaining].some(issue=>!issues[i].has(issue)))return null;
        gain+=issues[i].size-remaining.size;
        nextIssues.set(i,remaining);
      }
      if(gain<minGain)return null;
      return {...plan,placements,nextIssues,gain,routeGain,total:placements.reduce((sum,[i,item])=>sum+distance(start[i],item),0)};
    };
    const commit=plan=>{
      after.apply(plan);
      for(const [i,remaining] of plan.nextIssues)issues[i]=remaining;
      audit=differences(before,after);
    };
    const better=(candidate,best)=>candidate&&(!best||candidate.routeGain>best.routeGain||
      candidate.routeGain===best.routeGain&&(candidate.gain>best.gain||candidate.gain===best.gain&&candidate.total<best.total));
    const pause=async()=>{
      if(performance.now()<yieldAt)return;
      await new Promise(resolve=>requestAnimationFrame(resolve));
      yieldAt=performance.now()+24;
    };
    const guidedPosition=(i,fraction)=>{
      const {dx,dy}=guides[i];
      return shift(start[i],dx*fraction,dy*fraction);
    };
    const refine=(plan,anchors)=>{
      let best=plan,low=0,high=1;
      for(let attempt=0;attempt<6&&!expired();attempt++){
        const fraction=(low+high)/2;
        const placements=plan.placements.map(([i,next],j)=>{
          const point=anchors[j];
          return [i,shift(point,(next.x-point.x)*fraction,(next.y-point.y)*fraction)];
        });
        const candidate=assess(placements,plan.gain);
        if(better(candidate,best)){best=candidate;high=fraction;}
        else low=fraction;
      }
      return best;
    };
    const findPlan=async(indices,radius)=>{
      let best=null;
      for(const angle of directions){
        if(performance.now()>=yieldAt)await pause();
        if(expired())break;
        const placements=indices.map((i,j)=>{
          if(guides[i])return [i,guidedPosition(i,Math.min(1,radius/guides[i].length))];
          const step=Math.min(limits[i],radius)*(j===0?1:-1);
          return [i,shift(start[i],step*Math.cos(angle),step*Math.sin(angle))];
        });
        const candidate=assess(placements);
        if(better(candidate,best))best=candidate;
      }
      return best&&refine(best,indices.map(i=>after.items[i]));
    };
    if(audit.rows.length&&guides.some(Boolean)){
      const targets=movementTargets(audit,before,after,reference);
      for(const group of alignmentGroups(before,after,audit,targets,guides)){
        if(performance.now()>=yieldAt)await pause();
        if(!audit.rows.length||expired())break;
        let best=null;
        for(const fraction of [1,.75,.5,.25]){
          if(expired())break;
          const placements=group.map(i=>[i,guidedPosition(i,fraction)]).filter(([i,next])=>allowed(i,next));
          const candidate=assess(placements);
          if(better(candidate,best))best=candidate;
        }
        if(best&&!stopped())commit(best);
      }
    }
    for(const radius of [1,2,4,6,9,13,17,20]){
      if(!audit.rows.length||expired())break;
      const targets=movementTargets(audit,before,after,reference);
      let improved=false;
      for(const i of targets.items){
        if(expired())return result();
        if(guides[i])continue;
        const plan=await findPlan([i],radius);
        if(!plan||stopped())continue;
        commit(plan);improved=true;
        if(!audit.rows.length)break;
      }
      if(improved||!audit.rows.length||radius<2)continue;
      for(const pair of targets.pairs){
        if(expired())return result();
        if(pair.every(i=>guides[i]))continue;
        const plan=await findPlan(pair,radius*.55);
        if(!plan||stopped())continue;
        commit(plan);
        if(!audit.rows.length)break;
      }
    }
    // Later moves can make an earlier nudge unnecessary. Try to reduce it before previewing.
    for(const [i,from] of start.entries()){
      if(expired())break;
      const moved=after.items[i];
      if(samePosition(from,moved))continue;
      const reverted=assess([[i,from]],0);
      if(reverted){commit(reverted);continue;}
      const live={placements:[[i,moved]],gain:0,routeGain:0,total:distance(from,moved)};
      const smaller=refine(live,[from]);
      if(smaller!==live)commit(smaller);
    }
    return result();
  }

  return {compare,compareRules,sourceCoverRatio,repair};
})();
