const TidyVariant = (() => {
  const {sorted, Playtest, stackLayers, layoutKey, reorderSourceGeometry, fitsBackground} = TidyGame;
  const {solveTrials,bestRoute,betterProof,searchWinningRoute}=TidyGenerator;
  const nextFrame = () => new Promise(resolve => requestAnimationFrame(resolve));
  const boxId = box => `${box.group}:${box.count}`;
  const queue = boxes => {
    const ids=boxes.map(boxId);
    return [...ids.slice(0,2).sort(),...ids.slice(2)].join(',');
  };
  function changedBoxSlots(before,after){
    // Count the first two slots as a set with multiplicity: both boxes open together.
    const opening=before.slice(0,2).map(boxId);
    let changes=0;
    for(const box of after.slice(0,2)){
      const index=opening.indexOf(boxId(box));
      if(index<0)changes++;
      else opening.splice(index,1);
    }
    for(let i=2;i<after.length;i++)if(boxId(before[i])!==boxId(after[i]))changes++;
    return changes;
  }
  const signature = level => JSON.stringify([layoutKey(level.items), sorted(level.items).map(i => i.group), queue(level.boxes)]);
  const pick = (choices, random) => choices[Math.floor(random() * choices.length)];
  const profiles = {
    1:{positions:.20,boxes:.20,layers:.14,clusters:.30},
    2:{positions:.35,boxes:.34,layers:.23,clusters:.45},
    3:{positions:.50,boxes:.45,layers:.32,clusters:.55},
  };
  const searchProfiles={
    quick:{layouts:12,time:10_000,finalists:1,width:12,fanOut:5},
    deep:{layouts:24,time:28_000,finalists:3,width:32,fanOut:8},
    extended:{layouts:42,time:65_000,finalists:5,width:64,fanOut:10},
  };
  // Color variants of the same baked-in fold in the RoomSort and Tidy Room art.
  const drapePoses=new Map([
    ['1-4','arch-pants'],['1-11','arch-pants'],
    ['1-15','hook-pants'],['1-19','hook-pants'],['1-20','hook-pants'],
    ['12-1','hook-towel'],['12-4','edge-towel'],
    ...Array.from({length:8},(_,i)=>[`74-${i+1}`,'rail-towel']),
    ['107-6','edge-pants'],['611-1','draped-cloth'],
  ]);

  function shuffled(items,random) {
    const result=[...items];
    for(let i=result.length-1;i>0;i--){
      const j=Math.floor(random()*(i+1));
      [result[i],result[j]]=[result[j],result[i]];
    }
    return result;
  }

  function spriteFootprint(it) {
    const a=it.angle*Math.PI/180,c=Math.abs(Math.cos(a)),s=Math.abs(Math.sin(a));
    const w=Math.abs(it.width*it.scaleX),h=Math.abs(it.height*it.scaleY);
    return {w,h,hx:(w*c+h*s)/2,hy:(w*s+h*c)/2,size:Math.sqrt(w*h)};
  }

  const closeSize=(a,b)=>Math.max(a,b)<=1.15*Math.min(a,b);
  const closeFootprint=(a,b)=>closeSize(a.w,b.w)&&closeSize(a.h,b.h)&&closeSize(a.hx,b.hx)&&closeSize(a.hy,b.hy);

  function overlap(a,b,extents) {
    const A=extents.get(a.uid),B=extents.get(b.uid);
    const x=Math.min(a.x+A.hx,b.x+B.hx)-Math.max(a.x-A.hx,b.x-B.hx);
    const y=Math.min(a.y+A.hy,b.y+B.hy)-Math.max(a.y-A.hy,b.y-B.hy);
    return x>0&&y>0 ? x*y/(4*Math.min(A.hx*A.hy,B.hx*B.hy)) : 0;
  }

  function inZone({x,y},points) {
    let inside=false;
    for(let i=0,j=points.length-1;i<points.length;j=i++){
      const [a,b]=points[i],[c,d]=points[j];
      if((b>y)!==(d>y)&&x<(c-a)*(y-b)/(d-b)+a)inside=!inside;
    }
    return inside;
  }

  const angleDistance=(a,b)=>Math.abs(((a-b+180)%360+360)%360-180);
  function atEdge(item,frame) {
    const {a,dx,dy,length,normal,angle}=frame;
    if(!length||angleDistance(item.angle,angle)>12)return null;
    const x=item.x-a[0],y=item.y-a[1];
    const t=(x*dx+y*dy)/(length*length);
    const drop=(x*normal[0]+y*normal[1])/Math.abs(item.height*item.scaleY);
    return t>=0&&t<=1&&drop>=-.03&&drop<=.4?{t,drop}:null;
  }
  function nearEdge(item,{a,dx,dy,length},extent){
    if(!length)return false;
    const x=item.x-a[0],y=item.y-a[1];
    const t=Math.max(0,Math.min(1,(x*dx+y*dy)/(length*length)));
    return Math.hypot(x-dx*t,y-dy*t)<1.2*Math.max(extent.hx,extent.hy);
  }

  function placementRules(source,template,rails) {
    const zones=template.zones.map(z=>z.points.map(p=>TidyGenerator.toWorld(p,source.background)));
    const edges=template.edges.map(e=>({asset:e.asset,frame:TidyGenerator.edgeFrame(
      e.points.map(p=>TidyGenerator.toWorld(p,source.background)))}));
    const extents=new Map(source.items.map(it=>[it.uid,spriteFootprint(it)]));
    const order=sorted(source.items);
    const inferred=new Map(rails.flatMap(([index,points])=>{
      const item=order[index],frame=TidyGenerator.edgeFrame(points);
      // Use a bundled rail only while the item still sits at that edge.
      return item&&atEdge(item,frame)?[[item.uid,frame]]:[];
    }));
    const anchors=new Map(source.items.map(it=>[it.uid,zones.filter(z=>inZone(it,z))]));
    const locked=new Set(),mounts=new Map(),protectedLayers=new Set();
    for(const it of source.items){
      const bakedPose=drapePoses.get(it.asset.split('/').at(-1).replace(/\.png$/i,''));
      const nearby=edges.filter(e=>(e.asset===it.asset||bakedPose)&&nearEdge(it,e.frame,extents.get(it.uid)));
      if(!bakedPose&&!nearby.length)continue;
      protectedLayers.add(it.uid);
      const choices=nearby
        .map(e=>({frame:e.frame,attachment:atEdge(it,e.frame)}))
        .filter(e=>e.attachment)
        .sort((a,b)=>Math.abs(a.attachment.drop-.16)-Math.abs(b.attachment.drop-.16));
      if(choices.length||bakedPose)mounts.set(it.uid,{pose:bakedPose,frame:choices[0]?.frame??inferred.get(it.uid)});
      else locked.add(it.uid);
    }
    return {extents,zones,anchors,locked,mounts,protectedLayers};
  }

  function smallPiles(items,masks,rules) {
    const stacks=stackLayers(items,masks);
    const groups=new Map();
    for(const item of items){
      const key=stacks.get(item.uid).stack;
      if(!groups.has(key))groups.set(key,[]);
      groups.get(key).push(item);
    }
    const complete=[...groups.values()].filter(pile=>pile.length>=2&&pile.length<=4);
    const candidates=[...complete];
    const indices=new Map(items.map((item,i)=>[item.uid,i]));
    for(const top of items){
      const chain=[top];
      for(let lower=stacks.get(top.uid).below;lower&&chain.length<4;lower=stacks.get(lower.uid).below){
        chain.unshift(lower);
        candidates.push([...chain]);
      }
    }
    const seen=new Set();
    return candidates.filter(pile=>{
      const key=pile.map(it=>indices.get(it.uid)).join(',');
      if(seen.has(key)||pile.some(it=>rules.protectedLayers.has(it.uid)))return false;
      seen.add(key);return true;
    }).map(items=>{
      const bounds=items.map(TidyGame.itemBounds);
      const left=Math.min(...bounds.map(b=>b.left)),right=Math.max(...bounds.map(b=>b.right));
      const bottom=Math.min(...bounds.map(b=>b.bottom)),top=Math.max(...bounds.map(b=>b.top));
      const x=(left+right)/2,y=bottom;
      return {items,x,y,width:right-left,height:top-bottom,complete:complete.includes(items),appearance:JSON.stringify(items.map(it=>
        [it.asset,it.group,Math.round(it.x-x),Math.round(it.y-y),it.width,it.height,it.angle,it.scaleX,it.scaleY]))};
    });
  }

  function swapPiles(source,rules,piles,random,goal) {
    const live=new Map(source.items.map(it=>[it.uid,it])),moved=new Set();
    const {background}=source,{extents,zones,anchors}=rules;
    let count=0;
    const options=shuffled(piles,random).sort((a,b)=>Number(b.complete)-Number(a.complete));
    for(const [i,a] of options.entries()){
      if(moved.size>=goal)break;
      if(a.items.some(it=>moved.has(it.uid)))continue;
      for(const b of options.slice(i+1)){
        if(b.items.some(it=>moved.has(it.uid)||a.items.includes(it))||a.appearance===b.appearance)continue;
        const dx=b.x-a.x,dy=b.y-a.y,span=Math.max(a.width,b.width,a.height,b.height);
        const distance=Math.hypot(dx,dy);
        if(!closeSize(a.width,b.width)||!closeSize(a.height,b.height)||
          distance<span*.65||distance>span*3.3)continue;
        const sameSize=a.items.length===b.items.length;
        const similar=(it,other)=>closeFootprint(extents.get(it.uid),extents.get(other.uid));
        if(sameSize?!a.items.every((it,j)=>similar(it,b.items[j])):
          !a.items.every(it=>b.items.some(other=>similar(it,other)))||
          !b.items.every(it=>a.items.some(other=>similar(it,other))))continue;
        const place=(from,to,dx,dy)=>from.items.map((it,j)=>({
          item:{...it,x:it.x+dx,y:it.y+dy,layer:sameSize?to.items[j].layer:it.layer},
          replaced:sameSize?to.items[j]:null,
        }));
        const nextA=place(a,b,dx,dy),nextB=place(b,a,-dx,-dy);
        const next=[...nextA,...nextB],moving=new Set(next.map(({item})=>item.uid));
        const outside=[...live.values()].filter(it=>!moving.has(it.uid));
        const valid=(pile,otherPile)=>pile.every(({item,replaced})=>{
          if(!fitsBackground(background,item))return false;
          if(zones.some(zone=>inZone(item,zone)!==anchors.get(item.uid).includes(zone)))return false;
          if(otherPile.some(other=>overlap(item,other.item,extents)>.08))return false;
          let excess=0;
          for(const other of outside){
            const after=overlap(item,other,extents);
            if(after<=.08)continue;
            const before=replaced?overlap(replaced,other,extents):0;
            if((rules.protectedLayers.has(other.uid)||moved.has(other.uid))&&after>before+.02)return false;
            if(after>=.86&&after>before+.18)return false;
            excess+=Math.max(0,after-before-.06);
            if(excess>.24)return false;
          }
          return true;
        });
        if(!valid(nextA,nextB)||!valid(nextB,nextA))continue;
        for(const {item} of next){live.set(item.uid,item);moved.add(item.uid);}
        count+=2;
        break;
      }
    }
    return {live,moved,count};
  }

  function moveLayout(source,profile,rules,random,strategy,piles) {
    const {extents,anchors,locked,mounts}=rules,room=source.background;
    const goal=Math.ceil(source.items.length*profile.positions);
    const available=shuffled(source.items.filter(it=>!locked.has(it.uid)),random);
    const guided=strategy==='group',keepSlot=strategy!=='free';
    const partners=new Map(available.map(it=>[it.uid,[]]));
    const clusterGoal=Math.ceil(goal*profile.clusters);
    const {live,moved,count:wholeClusters}=swapPiles(source,rules,piles,random,clusterGoal);
    const wholeIds=new Set(moved);
    let clusters=0,clusterItems=moved.size,draped=0;

    function compatible(a,b) {
      if(a.asset===b.asset&&a.group===b.group&&a.angle===b.angle&&
        a.width===b.width&&a.height===b.height&&a.scaleX===b.scaleX&&a.scaleY===b.scaleY)return false;
      const A=extents.get(a.uid),B=extents.get(b.uid);
      if(guided&&a.group!==b.group)return false;
      if(!closeFootprint(A,B))return false;
      const mountA=mounts.get(a.uid),mountB=mounts.get(b.uid);
      if(mountA||mountB){
        if(!mountA||!mountB||a.group!==b.group||mountA.pose!==mountB.pose
          || Math.sign(a.scaleX)!==Math.sign(b.scaleX)||Math.sign(a.scaleY)!==Math.sign(b.scaleY))return false;
        const {frame:edgeA}=mountA,{frame:edgeB}=mountB;
        if(edgeA||edgeB){
          if(edgeA&&!atEdge({...b,x:a.x,y:a.y},edgeA))return false;
          if(edgeB&&!atEdge({...a,x:b.x,y:b.y},edgeB))return false;
        }
        if(angleDistance(a.angle,b.angle)>8)return false;
      }
      const from=anchors.get(a.uid),to=anchors.get(b.uid);
      if(!(mountA?.frame&&mountB?.frame)&&(from.length||to.length)&&!from.some(zone=>to.includes(zone)))return false;
      const distance=Math.hypot(a.x-b.x,a.y-b.y),larger=Math.max(A.size,B.size);
      return distance>=Math.max(larger*.67,Math.min(room.width,room.height)*.022)
        &&(mountA?.frame&&mountB?.frame||from.length||distance<=larger*3.3)
        &&fitsBackground(room,{...a,x:b.x,y:b.y})&&fitsBackground(room,{...b,x:a.x,y:a.y});
    }
    for(const [i,a] of available.entries())for(let j=i+1;j<available.length;j++){
      const b=available[j];
      if(!compatible(a,b))continue;
      partners.get(a.uid).push(b);partners.get(b.uid).push(a);
    }

    if(strategy==='slot'){
      available.sort((a,b)=>partners.get(a.uid).length-partners.get(b.uid).length);
      for(const [uid,choices] of partners){
        const group=live.get(uid).group;
        choices.sort((a,b)=>Number(b.group===group)-Number(a.group===group));
      }
    }

    function exchange(pairs) {
      const swaps=pairs.flatMap(([a,b])=>[[a,b],[b,a]]);
      const replaced=new Map(swaps.map(([a,b])=>[b.uid,{...a,x:b.x,y:b.y,layer:keepSlot||mounts.has(a.uid)?b.layer:a.layer}]));
      for(const [,anchor] of swaps){
        const incoming=replaced.get(anchor.uid);
        let addedOverlap=0;
        for(const other of live.values()){
          if(other.uid===anchor.uid)continue;
          const occupant=replaced.get(other.uid)??other;
          const next=overlap(incoming,occupant,extents);
          if(wholeIds.has(occupant.uid)&&next>.08)return false;
          if(rules.protectedLayers.has(occupant.uid)&&!mounts.has(incoming.uid)&&next>.04&&
            (incoming.layer>occupant.layer)!==(anchor.layer>other.layer))return false;
          if(next<.14)continue;
          const before=overlap(anchor,other,extents);
          if(next>=.86&&next-before>.24)return false;
          addedOverlap+=Math.max(0,next-before-.10);
          if(addedOverlap>.53)return false;
        }
      }
      for(const [a,b] of swaps){live.set(a.uid,replaced.get(b.uid));moved.add(a.uid);}
      return true;
    }

    for(const a of available){
      if(moved.size>=goal)break;
      if(!mounts.has(a.uid)||moved.has(a.uid))continue;
      const b=partners.get(a.uid).find(it=>!moved.has(it.uid)&&exchange([[a,it]]));
      if(b)draped+=2;
    }
    for(const a of available){
      if(clusterItems>=clusterGoal||moved.size>=goal)break;
      if(moved.has(a.uid)||mounts.has(a.uid))continue;
      const close=available.filter(it=>it!==a&&!moved.has(it.uid)&&!mounts.has(it.uid)
        &&Math.hypot(it.x-a.x,it.y-a.y)<extents.get(a.uid).size*1.15);
      if(!close.length)continue;
      for(const b of partners.get(a.uid).slice(0,12)){
        if(moved.has(b.uid))continue;
        const dx=b.x-a.x,dy=b.y-a.y,pairs=[[a,b]],used=new Set([a.uid,b.uid]);
        for(const c of close){
          if(used.has(c.uid))continue;
          const size=extents.get(c.uid).size;
          let best=null,bestDistance=size*.66;
          for(const d of partners.get(c.uid)){
            if(used.has(d.uid)||moved.has(d.uid)||Math.hypot(b.x-d.x,b.y-d.y)>extents.get(b.uid).size*1.2)continue;
            const distance=Math.hypot(c.x+dx-d.x,c.y+dy-d.y);
            if(distance<bestDistance){best=d;bestDistance=distance;}
          }
          if(!best)continue;
          pairs.push([c,best]);used.add(c.uid);used.add(best.uid);
          if(pairs.length>=3)break;
        }
        if(pairs.length<2)continue;
        if(exchange(pairs)||(pairs.length===3&&exchange(pairs.slice(0,2)))){
          clusters+=2;clusterItems+=pairs.filter(([c])=>moved.has(c.uid)).length*2;
          break;
        }
      }
    }
    for(const a of available){
      if(moved.size>=goal)break;
      if(moved.has(a.uid)||mounts.has(a.uid))continue;
      for(const b of partners.get(a.uid)){
        if(!moved.has(b.uid)&&exchange([[a,b]]))break;
      }
    }
    return {items:source.items.map(it=>live.get(it.uid)),positions:moved.size,clusters,draped,wholeClusters,wholeIds};
  }

  function reorderBoxes(boxes, swaps, random, span=3, first=0) {
    const result = [...boxes];
    const used = new Set();
    for (let n = 0; n < swaps; n++) {
      const candidates = [];
      for (let a = first; a < result.length; a++) {
        if (used.has(a)) continue;
        for (let b = Math.max(a+1,2); b < Math.min(result.length,a+span+1); b++) {
          if (!used.has(b) && boxId(result[a]) !== boxId(result[b])) candidates.push([a,b]);
        }
      }
      if (!candidates.length) break;
      const [a,b] = pick(candidates,random);
      [result[a],result[b]] = [result[b],result[a]];
      used.add(a);used.add(b);
    }
    return result;
  }

  function reorderItems(order, pairs, swaps, random) {
    const result = [...order], altered = new Set();
    for (let n = 0; n < swaps; n++) {
      const index=new Map(result.map((item,i)=>[item,i]));
      const options=pairs.filter(([a,b])=>!altered.has(a)&&!altered.has(b)&&index.get(a)<index.get(b));
      if (!options.length) break;
      const [lower,upper] = pick(options,random);
      result.splice(result.indexOf(upper),1);
      result.splice(result.indexOf(lower),0,upper);
      altered.add(lower);altered.add(upper);
    }
    // Keep the same layer IDs so only their assignment changes.
    return result.map((it,i) => ({...it,layer:order[i].layer}));
  }

  function layerSections(order,protectedLayers){
    let section=0;
    const result=new Map();
    for(const it of order){
      if(protectedLayers.has(it.uid))section++;
      else result.set(it.uid,section);
    }
    return result;
  }

  function overlappingPairs(order,masks,protectedLayers) {
    const stacks=stackLayers(order,masks);
    const sections=layerSections(order,protectedLayers);
    return order.flatMap(upper=>{
      const lower=stacks.get(upper.uid).below;
      if(!lower||!sections.has(upper.uid)||sections.get(lower.uid)!==sections.get(upper.uid))return [];
      return lower.group!==upper.group||lower.asset!==upper.asset||lower.x!==upper.x||lower.y!==upper.y
        ?[[lower,upper]]:[];
    });
  }

  function tryRoute(board, masks, path) {
    return path && TidyGenerator.verifyRoute(board.level,masks,board.level.boxes,path,board.cache);
  }
  function reorderWithProof(board,masks,sourceBoxes,path,minChanges,random){
    if(!path)return null;
    const playable=boxes=>{
      const game=new Playtest({...board.level,boxes},masks);
      game.cache=board.cache;
      for(const i of path){
        const {kind}=game.tap(i);
        if(kind!=='box'&&kind!=='tray'||game.state==='lose')return false;
      }
      return game.state==='win';
    };
    if(!playable(sourceBoxes))return null;
    const boxes=[...sourceBoxes],positions=()=>changedBoxSlots(sourceBoxes,boxes);
    const pairs=sourceBoxes.flatMap((_,i)=>[i+1,i+2,i+3].filter(j=>j>=2&&j<sourceBoxes.length).map(j=>[i,j]));
    for(const [i,j] of shuffled(pairs,random).slice(0,32)){
      if(boxId(boxes[i])===boxId(boxes[j]))continue;
      const before=positions();
      [boxes[i],boxes[j]]=[boxes[j],boxes[i]];
      if(positions()>before&&playable(boxes)){
        if(positions()>=minChanges)return boxes;
      }else [boxes[i],boxes[j]]=[boxes[j],boxes[i]];
    }
    return null;
  }
  const casualTrials=[41,42,43,44].map(seed=>({policy:'casual',seed}));
  const extraTrials=['casual','visible','chain','branch'].flatMap(policy=>
    [91,257,521,4031].map(seed=>({policy,seed})));

  function sampleRoutes(board,bot=TidyBot.fromPlaytest(board)){
    const stored=Offline.proofRoute(board.level);
    let selected=stored?bestRoute(board,{path:stored}):null;
    const runs=solveTrials.map(trial=>{
      const run=bot.run(trial);
      if(run.won)selected=bestRoute(board,run,selected);
      return run;
    });
    return {bot,runs,selected};
  }

  function measureDifficulty(sample,proof=sample.selected?.proof){
    const {bot,runs}=sample,size=bot.groups.length;
    // Route selection uses the same trials as Playtest. Extra trials measure how often
    // the bots stall or stay near a full tray, even when a good route exists.
    const samples=sample.pressure??=[runs.concat(casualTrials.map(trial=>bot.run(trial))),
      extraTrials.map(trial=>bot.run(trial))];
    let won=0,peak=0,trials=0;
    const panels=samples.map(panel=>{
      let sum=0,panelPeak=0;
      for(const run of panel){
        const pressure=.6*run.waits/size+.4*run.tight/size;
        sum+=.45*(1-run.picked/size)+.22*Number(!run.won)+.10*run.peak/5+.13*pressure;
        won+=Number(run.won);
        panelPeak+=run.peak;
      }
      peak+=panelPeak;
      trials+=panel.length;
      return sum*100/panel.length+2*(proof?.peak??panelPeak/panel.length);
    });
    const score=panels.reduce((a,b)=>a+b,0)/panels.length;
    return {score:Math.round(score*10)/10,won,trials,meanPeak:Math.round(10*peak/trials)/10,winningPeak:proof?.peak??null,panels};
  }

  function scorePlaytest(board,proof){
    const bot=TidyBot.fromPlaytest(board);
    return measureDifficulty({bot,runs:solveTrials.map(trial=>bot.run(trial))},proof);
  }

  function guidedRoute(bot,guide,weight){
    const ranks=new Map(guide.map((uid,i)=>[uid,i]));
    let state=bot.initial;
    const path=[];
    while(bot.choices(state)){
      const moves=bot.rank(state,null,true);
      const score=move=>move.score+weight/(1+Math.max(0,ranks.get(move.uid)-state.picked)/8);
      const best=moves.reduce((a,b)=>score(b)>score(a)?b:a);
      path.push(best.uid);
      state=bot.tap(state,best.uid);
    }
    return bot.won(state)?path:null;
  }

  function difficultyDistance(target,{baseline,measured,delta}){
    const winChange=measured.won-baseline.won;
    const panels=measured.panels.map((value,i)=>value-baseline.panels[i]);
    const peakChange=baseline.winningPeak===null||measured.winningPeak===null?0:measured.winningPeak-baseline.winningPeak;
    if(target==='harder')return Math.max(0,3-delta,-2-Math.min(...panels))+Math.max(0,winChange-4)+4*Math.max(0,-peakChange);
    if(target==='easier')return Math.max(0,3+delta,Math.max(...panels)-2)+Math.max(0,-winChange-4)+4*Math.max(0,peakChange);
    return Math.max(0,Math.abs(delta)-7,...panels.map(value=>Math.abs(value)-9))+Math.max(0,Math.abs(winChange)-8)+
      4*Math.max(0,Math.abs(peakChange)-1);
  }

  // Choose the next existing box when a slot opens, using the current room and tray.
  function adaptQueue(doc,masks,preferred,cache,random,bias,priorities) {
    const boxes=[],remaining=[...preferred],plan={...doc,boxes};
    const game=new Playtest(plan,masks),below=game.items.map(()=>[]);
    game.cache=cache;
    for(const [i] of game.items.entries())for(const {j} of game.coverData(i).covers)below[j].push(i);
    const free=new Set([...game.room].filter(i=>!game.covered(i)));
    const rankByItem=priorities?new Map(priorities.map((i,rank)=>[i,rank])):null;
    game.assign=function(slot){
      const ready=new Map(),waiting=new Map();
      for(const i of free){
        if(!game.room.has(i))continue;
        const group=game.items[i].group;
        ready.set(group,(ready.get(group)??0)+1);
      }
      for(const i of game.tray){
        const group=game.items[i].group;
        waiting.set(group,(waiting.get(group)??0)+1);
      }
      let choice=-1,best=-Infinity;
      const other=game.boxes.find(box=>box!==slot);
      const active=game.order(other)?.group;
      const upcoming=new Map();
      if(priorities)for(const i of priorities){
        if(!game.room.has(i))continue;
        const group=game.items[i].group;
        if(!upcoming.has(group))upcoming.set(group,upcoming.size);
        if(upcoming.size>=12)break;
      }
      for(const [i,order] of remaining.entries()){
        const {group,count}=order,visible=ready.get(group)??0,held=waiting.get(group)??0;
        const chance=(visible+held)/count;
        const score=Math.min(1,chance)*12+Math.min(count,held)*3+(chance>=1?7:0)
          +(group===active?-14:0)-Math.min(i,25)*bias-(priorities?(upcoming.get(group)??12)*1.1:0)+random()*2.8;
        if(score>best){choice=i;best=score;}
      }
      slot.index=choice<0?-1:boxes.length;slot.count=0;
      if(choice>=0){boxes.push(remaining.splice(choice,1)[0]);game.next++;}
    };
    game.boxes.forEach(box=>game.assign(box));
    const path=[];
    while(game.state==='playing'){
      const wanted=new Set(game.boxes.map(b=>game.order(b)?.group));
      const canWait=game.tray.length < (game.level.rule==='strict'?4:5);
      const options=[];
      for(const i of free){
        const group=game.items[i].group,slot=game.box(group);
        if(slot<0&&!canWait)continue;
        const box=game.boxes[slot],order=box&&game.order(box);
        const unlocks=below[i].filter(j=>game.room.has(j)&&!free.has(j)&&wanted.has(game.items[j].group)).length;
        const rank=rankByItem?.get(i)??-1;
        const score=(order?20+5/(order.count-box.count):0)+unlocks*3+(rank<0?0:12*(1-rank/game.items.length))+random();
        options.push({i,score});
      }
      options.sort((a,b)=>b.score-a.score);
      const move=options.find(({i})=>game.pointFor(i));
      if(!move)return null;
      const {i}=move;
      free.delete(i);
      // Expose neighbours before assign() looks for the next box.
      game.room.delete(i);
      for(const j of below[i])if(game.room.has(j)&&!game.covered(j))free.add(j);
      game.room.add(i);
      game.tap(i);
      path.push(i);
    }
    return game.state==='win'?{doc:plan,path}:null;
  }

  function queueProposals(boxes, minChanges, swaps, count, random) {
    const proposals=new Map(),original=queue(boxes),n=boxes.length;
    const add=orders=>{
      const key=queue(orders);
      if(key!==original&&!proposals.has(key)&&changedBoxSlots(boxes,orders)>=minChanges)
        proposals.set(key,orders);
    };
    // Exhaust short queues. For longer queues, include distant moves and move an entire
    // box earlier or later without disturbing the relative order of the other boxes.
    if(n<=5){
      const visit=(head,remaining)=>{
        if(!remaining.length){add(head);return;}
        for(const [i,box] of remaining.entries())visit([...head,box],remaining.filter((_,j)=>i!==j));
      };
      visit([],boxes);
    }else{
      for(let attempt=0;attempt<count*2;attempt++){
        const from=Math.floor(random()*(attempt%2===0?2:n)),to=Math.floor(random()*n);
        if(from===to)continue;
        const moved=[...boxes];
        if(attempt%3===0)[moved[from],moved[to]]=[moved[to],moved[from]];
        else moved.splice(to,0,moved.splice(from,1)[0]);
        add(moved);
        add(reorderBoxes(boxes,swaps,random,attempt%2===0?Math.min(n,12):5));
        if(proposals.size>=count)break;
      }
    }
    return shuffled([...proposals.values()],random);
  }

  function queueFromRoute(boxes,groups,path,weight){
    const turns=new Map(),assigned=new Map();
    for(const [turn,uid] of path.entries()){
      const group=groups[uid];
      if(!turns.has(group))turns.set(group,[]);
      turns.get(group).push(turn);
    }
    return boxes.map(box=>{
      const from=assigned.get(box.group)??0,to=from+box.count-1;
      assigned.set(box.group,to+1);
      const positions=turns.get(box.group);
      return {box,turn:positions[from]+weight*(positions[to]-positions[from])};
    }).sort((a,b)=>a.turn-b.turn).map(({box})=>box);
  }

  async function changeQueue(source,masks,board,sourceSample,options){
    const {difficulty,budget,deadline,boxSwaps,minBoxChanges,tried,report,stopped,random}=options;
    const verify=(doc,path)=>{
      const proof=path&&TidyGenerator.verifyRoute(doc,masks,doc.boxes,path,board.cache);
      return proof?{path,peak:proof.peak,waits:proof.waits}:null;
    };
    const runSearch=async(search,until)=>{
      let step=search.next(),yieldAt=performance.now()+20;
      while(!step.done){
        const now=performance.now();
        if(stopped()||now>=until)return null;
        if(now>=yieldAt){await nextFrame();yieldAt=performance.now()+20;}
        step=search.next();
      }
      return step.value;
    };
    const within=async(entry,limit)=>{
      if(limit<0)return {exhausted:true};
      const search=entry.bot.searchPeak(limit,budget.width*900);
      const result=await runSearch(search,Math.min(deadline,performance.now()+budget.time*.04));
      if(result?.path){
        const clear=verify(entry.doc,result.path);
        return {clear:clear?.peak<=limit?clear:null};
      }
      return {exhausted:!!result?.exhausted};
    };
    const seek=async entry=>{
      const search=entry.bot.searchRoute({width:budget.width,fanOut:budget.fanOut});
      const result=await runSearch(search,Math.min(deadline,performance.now()+budget.time*.12));
      return verify(entry.doc,result?.path);
    };
    const {bot,selected}=sourceSample;
    const original={doc:source,bot,clear:selected?{path:selected.route.path,...selected.proof}:null};
    const fullLimit=source.rule==='strict'?4:5;
    // Establish the strongest baseline the budget can verify before ranking new queues.
    if(!original.clear)original.clear=(await within(original,fullLimit)).clear??await seek(original);
    if(stopped())return {cancelled:true};
    if(!original.clear)return {reason:'Chưa xác minh được đường thắng của màn gốc để so độ khó và đỉnh khay.'};
    while(original.clear.peak>0){
      const lower=await within(original,original.clear.peak-1);
      if(!lower.clear){original.minimum=lower.exhausted;break;}
      original.clear=lower.clear;
    }
    if(stopped())return {cancelled:true};
    const originalPeak=original.clear.peak;
    const baseline=measureDifficulty(sourceSample,original.clear);
    original.minimum ||= originalPeak===0;
    if((difficulty==='easier'&&originalPeak===0)||(difficulty==='harder'&&original.minimum&&originalPeak===fullLimit))
      return {reason:`Đường thắng của màn gốc đã ở đỉnh khay ${originalPeak}/5. Không còn mức ${difficulty==='easier'?'thấp':'cao'} hơn theo luật này.`};
    if(difficulty==='harder'&&originalPeak===fullLimit)
      return {reason:`Đường thắng thấp nhất tìm được của màn gốc đã dùng ${fullLimit}/5 ô. Chưa xác nhận được mức tăng; thử chế độ tìm kỹ hơn.`};

    const proposals=queueProposals(source.boxes,minBoxChanges,boxSwaps,budget.layouts*4,random);
    const candidates=[];
    const desired=difficulty==='harder'?1:difficulty==='easier'?-1:0;
    const inspect=(boxes,guide)=>{
      const boxPositions=changedBoxSlots(source.boxes,boxes);
      if(boxPositions<minBoxChanges)return;
      const doc={...source,boxes},key=signature(doc);
      if(tried.has(key))return;
      tried.add(key);
      const model=bot.withOrders(boxes);
      const runs=['visible','chain'].map(policy=>model.run({policy,seed:41}));
      let clear=verify(doc,guide??original.clear.path);
      for(const run of runs){
        if(!run.won||clear&&run.peak>=clear.peak)continue;
        clear=verify(doc,run.path)??clear;
      }
      const samplePeak=runs.reduce((sum,run)=>sum+run.peak,0)/runs.length;
      const progress=Math.max(...runs.map(run=>run.picked))/source.items.length;
      const peak=clear?.peak??samplePeak,difference=peak-originalPeak;
      const rank=desired?desired*difference+.2*desired*samplePeak:-Math.abs(difference);
      const blocksLowPeak=desired===1&&!model.canCloseWithin(model.initial,originalPeak);
      candidates.push({doc,bot:model,clear,boxPositions,rank:rank+1.2*progress+Number(!!clear)+3*Number(blocksLowPeak)});
    };
    if(desired<=0&&source.boxes.length>5){
      for(const weight of [0,.5,1])inspect(queueFromRoute(source.boxes,bot.groups,original.clear.path,weight));
      for(const bias of [.2,1.3]){
        const adapted=adaptQueue(source,masks,source.boxes,board.cache,random,bias,original.clear.path);
        if(adapted)inspect(adapted.doc.boxes,adapted.path);
      }
    }
    let yieldAt=performance.now()+24;
    const proposalDeadline=performance.now()+Math.max(0,deadline-performance.now())*.45;
    for(const [i,boxes] of proposals.entries()){
      if(stopped())return {cancelled:true};
      if(performance.now()>=proposalDeadline&&i>=5)break;
      if(performance.now()>=yieldAt){
        report('queue',i+1,proposals.length);
        await nextFrame();
        yieldAt=performance.now()+24;
      }
      inspect(boxes);
    }
    const total=Math.min(candidates.length,budget.finalists*5+5);
    let nearest=null,bestDistance=Infinity;
    const sourceLimits=new Map();
    candidates.sort((a,b)=>b.rank-a.rank);
    for(const [i,entry] of candidates.slice(0,total).entries()){
      if(stopped())return {cancelled:true};
      if(performance.now()>=deadline)break;
      report('route',i+1,total);
      await nextFrame();
      let clear=entry.clear;
      const candidateBoard=new Playtest(entry.doc,masks);
      candidateBoard.cache=board.cache;
      const sample=sampleRoutes(candidateBoard,entry.bot);
      const preferred=sample.selected;
      if(betterProof(preferred?.proof,clear))clear={path:preferred.route.path,...preferred.proof};
      const targetLimit=difficulty==='easier'?originalPeak-1:originalPeak;
      const lower=clear?.peak<=targetLimit?{clear}:await within(entry,targetLimit);
      if(lower.clear)clear=lower.clear;
      if(!clear)clear=targetLimit===fullLimit?null:(await within(entry,fullLimit)).clear;
      if(!clear&&i<budget.finalists)clear=await seek(entry);
      if(!clear)continue;

      let confirmed=false;
      if(desired===1)confirmed=clear.peak>originalPeak&&!!lower.exhausted;
      else if(desired===-1&&clear.peak<originalPeak){
        if(original.minimum)confirmed=true;
        else{
          if(!sourceLimits.has(clear.peak))sourceLimits.set(clear.peak,(await within(original,clear.peak)).exhausted);
          confirmed=sourceLimits.get(clear.peak);
        }
      }else if(desired===0&&clear.peak===originalPeak){
        const tighter=await within(entry,originalPeak-1);
        if(tighter.clear)clear=tighter.clear;
        else confirmed=true;
      }
      if(stopped())return {cancelled:true};
      const measured=measureDifficulty(sample,clear);
      const delta=Math.round((measured.score-baseline.score)*10)/10;
      const comparison={baseline,measured,delta,queuePeaks:{before:originalPeak,after:clear.peak}};
      const peakDelta=clear.peak-originalPeak;
      const pressureDelta=measured.meanPeak-baseline.meanPeak;
      const pressureError=desired?Math.max(0,-desired*pressureDelta):Math.max(0,Math.abs(pressureDelta)-.5);
      const distance=difficultyDistance(difficulty,comparison)+pressureError+
        (desired?5*Math.max(0,1-desired*peakDelta):5*Math.abs(peakDelta))+Number(!confirmed)*5;
      if(distance>=bestDistance)continue;
      Offline.validate(entry.doc,true);
      Offline.attachProof(entry.doc,clear.path);
      nearest={doc:entry.doc,boxPositions:entry.boxPositions,peak:clear.peak,difficulty:comparison};
      if(distance===0)return nearest;
      bestDistance=distance;
    }
    if(stopped())return {cancelled:true};
    if(nearest){
      const {queuePeaks,delta}=nearest.difficulty;
      return {fallback:nearest,reason:`Chưa xác nhận được mức độ khó đã chọn. Bản gần nhất có đường thắng ở đỉnh khay ${queuePeaks.before} → ${queuePeaks.after}/5, điểm khó theo bot ${delta>0?'+':''}${delta}.`};
    }
    return {reason:'Chưa tìm được thứ tự hộp khác có đường thắng trong thời gian đã chọn.'};
  }

  async function make(source, masks, {
    mode = 'both', strength = 2, template = {zones:[],edges:[]}, rails = [], exclude = new Set(),
    difficulty = 'same', effort = 'deep', stopped = () => false, progress = () => {}, random = Math.random,
  } = {}) {
    Offline.validate(source,true);
    const canReorderBoxes=source.boxes.length>=3&&new Set(source.boxes.map(box=>box.group)).size>=2;
    const changeBoxes=mode==='boxes'||mode==='both'&&canReorderBoxes;
    const changeLayers=mode==='both'||mode==='layers';
    const onlyPiles=mode==='piles';
    const changePositions=mode==='both'||mode==='positions'||onlyPiles;
    const profile=profiles[strength]??profiles[2];
    const budget=searchProfiles[effort]??searchProfiles.deep;
    const started=performance.now(),deadline=started+budget.time;
    const layoutDeadline=started+budget.time*.7;
    let expired=false;
    const report=(stage,current,total)=>progress({stage,current,total,elapsed:performance.now()-started});
    const order = sorted(source.items), originalQueue = queue(source.boxes);
    const sourceBoard=new Playtest(source,masks);
    const tried = new Set([...exclude,signature(source)]);
    const rules=changePositions||changeLayers?placementRules(source,template,rails):null;
    const polygonSamples=new WeakMap();
    const minimumPositions=onlyPiles?4:changePositions?Math.ceil(order.length*profile.positions):0;
    const piles=onlyPiles||mode==='both'?smallPiles(order,masks,rules):[];
    const pileGoal=onlyPiles?Math.ceil(new Set(piles.flatMap(pile=>pile.items.map(it=>it.uid))).size*profile.positions):0;
    if(onlyPiles&&piles.length<2)return {reason:'Cần hai cụm, mỗi cụm có 2–4 món xếp chồng và nằm ngoài mép vắt.'};
    const boxSwaps=changeBoxes?Math.max(1,Math.ceil(source.boxes.length*profile.boxes/2)):0;
    if(mode==='boxes'&&!canReorderBoxes)
      return {reason:'Cần ít nhất ba hộp và có hộp khác nhau để đổi lượt mở.'};
    const initialPairs=changeLayers?overlappingPairs(order,masks,rules.protectedLayers):[];
    if(!initialPairs.length&&mode==='layers')
      return {reason:'Không có cặp chồng đồ phù hợp để đổi lớp mà vẫn giữ lớp đồ vắt.'};
    report('baseline',0,0);
    await nextFrame();
    if(stopped())return {cancelled:true};
    const sourceSample=sampleRoutes(sourceBoard);
    const minBoxChanges=Math.max(2,Math.ceil(boxSwaps*1.5));
    if(mode==='boxes')return changeQueue(source,masks,sourceBoard,sourceSample,
      {difficulty,budget,deadline,boxSwaps,minBoxChanges,tried,report,stopped,random});
    const original=sourceSample.selected??await searchWinningRoute(sourceBoard,sourceSample.bot,()=>!stopped(),
      Math.min(layoutDeadline,performance.now()+8_000));
    if(stopped())return {cancelled:true};
    if(!original&&difficulty!=='same')return {reason:'Chưa xác minh được đường thắng của màn gốc để so mức tăng hoặc giảm độ khó.'};
    const originalRoute=original?.route.path,baseline=measureDifficulty(sourceSample,original?.proof);
    const originalSlots=new Map(order.map((it,i)=>[`${it.x},${it.y},${it.layer}`,i]));
    if(difficulty==='easier'&&baseline.score<3)
      return {reason:`Điểm khó của màn gốc đã ở mức ${baseline.score}/100. Bot chưa thể xác nhận mức giảm 3 điểm.`};
    const promising = [];
    let nearest=null;
    let nearestEntry=null;
    const sampled=new WeakMap();
    const samplesFor=entry=>{
      if(!sampled.has(entry.board))sampled.set(entry.board,sampleRoutes(entry.board,entry.bot));
      return sampled.get(entry.board);
    };
    const finish = (entry,path,proof) => {
      const {doc, stats} = entry;
      const sample=samplesFor(entry);
      if(betterProof(sample.selected?.proof,proof))({route:{path},proof}=sample.selected);
      const measured=measureDifficulty(sample,proof);
      const delta=Math.round((measured.score-baseline.score)*10)/10;
      const comparison={baseline,measured,delta};
      if(original)comparison.routePeaks={before:original.proof.peak,after:proof.peak};
      const distance=difficultyDistance(difficulty,comparison);
      Offline.validate(doc,true);
      Offline.attachProof(doc,path);
      const result={doc,...stats,peak:proof.peak,difficulty:comparison};
      if(distance===0)return result;
      if(!nearest||distance<difficultyDistance(difficulty,nearest.difficulty)){
        nearest=result;
        nearestEntry=entry;
      }
      return null;
    };
    let largestMove=0,mostBoxChanges=0;
    const countBoxChanges=boxes=>changedBoxSlots(source.boxes,boxes);
    for (let attempt = 0; attempt < budget.layouts; attempt++) {
      await nextFrame();
      if (stopped()) return {cancelled:true};
      if(attempt>=3&&performance.now()>=layoutDeadline){expired=true;break;}
      report('layout',attempt+1,budget.layouts);
      const boxes = changeBoxes ? reorderBoxes(source.boxes,boxSwaps,random) : source.boxes;
      const boxPositions=countBoxChanges(boxes);
      mostBoxChanges=Math.max(mostBoxChanges,boxPositions);
      if (changeBoxes && queue(boxes) === originalQueue) continue;
      if(changeBoxes&&boxPositions<minBoxChanges)continue;
      const strategy=changePositions?['free','group','slot','free'][attempt%4]:'free';
      let moved={items:source.items,positions:0,clusters:0,draped:0};
      if(onlyPiles){
        const goal=Math.max(4,pileGoal);
        const {live,moved:ids,count}=swapPiles(source,rules,piles,random,goal);
        moved={...moved,items:[...live.values()],positions:ids.size,wholeClusters:count};
      }else if(changePositions){
        moved=moveLayout(source,profile,rules,random,strategy,attempt%4===3?piles:[]);
      }
      largestMove=Math.max(largestMove,moved.positions);
      if(moved.positions<minimumPositions)continue;
      const movedOrder=sorted(moved.items);
      let pairs=initialPairs;
      if(changePositions&&changeLayers){
        const protectedLayers=new Set([...rules.protectedLayers,...moved.wholeIds]);
        if(strategy==='slot')pairs=overlappingPairs(movedOrder,masks,protectedLayers);
        else{
          const orderById=new Map(movedOrder.map((it,i)=>[it.uid,i]));
          const sections=layerSections(movedOrder,protectedLayers);
          pairs=initialPairs.map(([a,b])=>[movedOrder[orderById.get(a.uid)],movedOrder[orderById.get(b.uid)]])
            .filter(([a,b])=>orderById.get(a.uid)<orderById.get(b.uid)&&sections.has(a.uid)&&
              sections.get(a.uid)===sections.get(b.uid)&&overlap(a,b,rules.extents)>=.12);
        }
      }
      const varyLayers=pairs.length>0;
      // Disrupt fewer stacks when trying to reuse the original winning route.
      const fraction=strategy!=='free'&&mode==='both' ? .38 : attempt>=4 ? .65 : 1;
      const layerSwaps=Math.max(1,Math.ceil(pairs.length*profile.layers*fraction));
      const items = varyLayers ? reorderItems(movedOrder,pairs,layerSwaps,random) : movedOrder;
      const layerIndex = new Map(sorted(items).map((it,i) => [it.uid,i]));
      const inverted=pairs.filter(([a,b])=>layerIndex.get(a.uid)>layerIndex.get(b.uid));
      if(varyLayers&&!inverted.length)continue;
      const doc = {...source,items,boxes};
      const key = signature(doc);
      if (tried.has(key)) continue;
      tried.add(key);
      if (varyLayers||changePositions) doc.sourceGeometry=reorderSourceGeometry(source,items,polygonSamples);
      const board=new Playtest(doc,masks);
      const changed=inverted.filter(([a,b])=>board.coverData(layerIndex.get(b.uid)).covers
        .some(c=>c.j===layerIndex.get(a.uid)));
      const layerPairs=changed.length,layerItems=new Set(changed.flat().map(it=>it.uid)).size;
      const minLayerItems=Math.min(pairs.length+1,layerSwaps*2,Math.max(2,Math.ceil(order.length*profile.layers*.4)));
      if(varyLayers&&(layerPairs<Math.max(1,Math.floor(layerSwaps*.5))||layerItems<minLayerItems))continue;
      const stats={positions:moved.positions,clusters:moved.clusters,wholeClusters:moved.wholeClusters,draped:moved.draped,
        pinned:(rules?.protectedLayers.size??0)-moved.draped,boxPositions,layerPairs,layerItems};
      const entry = {doc,stats,board};
      const slotItems=new Map(movedOrder.map(it=>[originalSlots.get(`${it.x},${it.y},${it.layer}`),it.uid]));
      let path=originalRoute?.map(i=>layerIndex.get(order[i].uid));
      let proof=tryRoute(board,masks,path);
      if(proof){
        const result=finish(entry,path,proof);
        if(result)return result;
      }
      const slotPath=originalRoute&&slotItems.size===order.length&&!slotItems.has(undefined)
        ?originalRoute.map(i=>layerIndex.get(slotItems.get(i))):null;
      if(slotPath){
        proof=tryRoute(board,masks,slotPath);
        if(proof){
          const result=finish(entry,slotPath,proof);
          if(result)return result;
        }
      }
      const guide=slotPath??path;
      if(changeBoxes&&guide){
        const safe=reorderWithProof(board,masks,source.boxes,guide,minBoxChanges,random);
        if(safe&&queue(safe)!==originalQueue){
          const revised={...doc,boxes:safe},safeKey=signature(revised);
          if(!tried.has(safeKey)){
            tried.add(safeKey);
            const proof=TidyGenerator.verifyRoute(revised,masks,safe,guide,board.cache);
            if(proof){
              const candidate=new Playtest(revised,masks);
              candidate.cache=board.cache;
              const result=finish({doc:revised,board:candidate,stats:{...stats,boxPositions:countBoxChanges(safe)}},guide,proof);
              if(result)return result;
            }
          }
        }
      }
      if(changeBoxes){
        const variants=strategy==='group'||strategy==='slot'
          ?[[source.boxes,3,guide],[boxes,1.5,guide],[boxes,.2,null]]
          :[[boxes,.2,null],[source.boxes,.75,null],[source.boxes,2,guide]];
        for(const [preferred,bias,priorities] of variants){
          const adapted=adaptQueue(doc,masks,preferred,board.cache,random,bias,priorities);
          if(!adapted||queue(adapted.doc.boxes)===originalQueue)continue;
          const adaptedKey=signature(adapted.doc);
          if(adaptedKey!==key&&tried.has(adaptedKey))continue;
          const boxPositions=countBoxChanges(adapted.doc.boxes);
          if(boxPositions<minBoxChanges)continue;
          const proof=TidyGenerator.verifyRoute(adapted.doc,masks,adapted.doc.boxes,adapted.path,board.cache);
          if(proof){
            tried.add(adaptedKey);
            const adaptedBoard=new Playtest(adapted.doc,masks);
            adaptedBoard.cache=board.cache;
            const result=finish({doc:adapted.doc,board:adaptedBoard,stats:{...stats,boxPositions}},adapted.path,proof);
            if(result)return result;
          }
        }
      }
      const {bot,runs,selected}=samplesFor(entry);
      if(selected){
        const result=finish(entry,selected.route.path,selected.proof);
        if(result)return result;
      }else{
        const run=runs.reduce((best,next)=>next.picked>best.picked?next:best);
        promising.push({...entry,bot,run,guide});
        promising.sort((a,b)=>b.run.picked-a.run.picked||a.run.peak-b.run.peak);
        if(promising.length>budget.finalists)promising.pop();
      }
    }
    if(nearest&&changeBoxes){
      const count=budget.finalists*3+3;
      for(let attempt=0;attempt<count&&performance.now()<layoutDeadline;attempt++){
        report('queue',attempt+1,count);
        await nextFrame();
        if(stopped())return {cancelled:true};
        const {doc,stats,board}=nearestEntry;
        const guide=Offline.proofRoute(doc);
        const preferOriginal=attempt%3===0;
        const preferred=preferOriginal?source.boxes:doc.boxes;
        const shift=Math.max(1,Math.ceil(boxSwaps*(attempt%2 ? .5 : 1)));
        const boxes=reorderBoxes(preferred,shift,random,attempt%2?3:6,attempt%3===1?2:0);
        const accept=(candidate,path)=>{
          const boxPositions=countBoxChanges(candidate.boxes);
          if(boxPositions<minBoxChanges||queue(candidate.boxes)===originalQueue)return null;
          const key=signature(candidate);
          if(tried.has(key))return null;
          tried.add(key);
          const candidateBoard=new Playtest(candidate,masks);
          candidateBoard.cache=board.cache;
          const replay=tryRoute(candidateBoard,masks,path);
          return replay?finish({doc:candidate,stats:{...stats,boxPositions},board:candidateBoard},path,replay):null;
        };
        const result=accept({...doc,boxes},guide);
        if(result)return result;
        const adapted=adaptQueue(doc,masks,boxes,board.cache,random,preferOriginal?3:1.7,guide);
        if(adapted){
          const tuned=accept(adapted.doc,adapted.path);
          if(tuned)return tuned;
        }
      }
    }
    for (const [i,entry] of promising.entries()) {
      report('route',i+1,promising.length);
      await nextFrame();
      if (stopped()) return {cancelled:true};
      const targets=promising.length-i;
      const passDeadline=performance.now()+Math.max(0,deadline-performance.now())/targets;
      const {bot,run,guide}=entry,attempts=[];
      if(guide){
        for(const weight of [2,9]){
          const path=guidedRoute(bot,guide,weight);
          const proof=tryRoute(entry.board,masks,path);
          if(proof){
            const result=finish(entry,path,proof);
            if(result)return result;
            break;
          }
        }
      }
      if(budget.finalists>1&&!run.won&&run.picked>order.length*.65){
        const prefix=run.path.slice(0,-Math.max(12,Math.ceil(run.picked*.12)));
        if(prefix.length){
          const first=prefix.reduce((state,i)=>bot.tap(state,i),bot.initial);
          attempts.push({first,prefix,until:(performance.now()+passDeadline)/2});
        }
      }
      attempts.push({until:passDeadline});
      for(const {first,prefix,until} of attempts){
        const search=bot.searchRoute({first,prefix,width:budget.width,fanOut:budget.fanOut,trayCost:difficulty==='harder'?1.8:2.5});
        let step=search.next(),yieldAt=performance.now()+30;
        while(!step.done){
          const now=performance.now();
          if(now>=until){expired=true;break;}
          if(now>=yieldAt){
            report('route',i+1,promising.length);
            await nextFrame();
            if(stopped())return {cancelled:true};
            yieldAt=performance.now()+30;
          }
          step=search.next();
        }
        const path=step.done?step.value?.path:null;
        const proof=tryRoute(entry.board,masks,path);
        if(proof){
          const result=finish(entry,path,proof);
          if(result)return result;
          break;
        }
      }
    }
    if(!nearest&&changeBoxes&&changePositions&&promising.length&&performance.now()<deadline){
      report('repack',1,1);
      await nextFrame();
      if(stopped())return {cancelled:true};
      const entry=promising[0];
      try{
        const maxBox=Math.max(...source.boxes.map(box=>box.count));
        const solved=await TidyGenerator.boxesFromLayout(entry.doc,masks,{maxBox,random});
        if(stopped())return {cancelled:true};
        const doc={...entry.doc,boxes:solved.boxes};
        if(!tried.has(signature(doc))){
          Offline.validate(doc,true);
          const board=new Playtest(doc,masks);
          board.cache=entry.board.cache;
          const sample=sampleRoutes(board);
          const selected=bestRoute(board,{path:solved.order},sample.selected);
          if(!selected)throw Error('Bản chia lại hộp chưa có đường thắng đã kiểm.');
          Offline.attachProof(doc,selected.route.path);
          const measured=measureDifficulty(sample,selected.proof);
          const delta=Math.round((measured.score-baseline.score)*10)/10;
          const comparison={baseline,measured,delta};
          if(original)comparison.routePeaks={before:original.proof.peak,after:selected.proof.peak};
          return {
            fallback:{doc,...entry.stats,repacked:true,
              peak:selected.proof.peak,difficulty:comparison},
            reason:`Chưa tìm được đường thắng khi giữ số chỗ từng hộp. Có bản chia lại hộp đã kiểm đường thắng (${source.boxes.length} → ${solved.boxes.length} hộp).`,
          };
        }
      }catch{
        // The layout can be legal yet have no replay with the available hit points.
      }
    }
    if(nearest){
      const {delta,measured}=nearest.difficulty;
      return {fallback:nearest,reason:`Có bản đã kiểm đường thắng. Điểm khó chênh ${delta>0?'+':''}${delta} và số lượt bot thắng ${baseline.won} → ${measured.won}/${measured.trials}. Hãy xem thử trước khi lưu.`};
    }
    if(promising.length)return {reason:expired?'Hết thời gian tìm. Chưa xác minh được đường thắng ở mức thay đổi đã chọn.':'Chưa xác minh được đường thắng ở mức thay đổi đã chọn.'};
    if(onlyPiles&&largestMove<minimumPositions)
      return {reason:'Chưa có hai cụm tương đương có thể đổi chỗ trong vùng đặt và đủ khoảng trống quanh cụm.'};
    if(largestMove<minimumPositions)
      return {reason:`Chỉ hoán đổi được ${largestMove}/${minimumPositions} món gần cỡ nhau. Thử mức xáo trộn thấp hơn.`};
    if(changeBoxes&&mostBoxChanges<minBoxChanges)
      return {reason:'Hàng đợi hộp chưa đủ đa dạng để xáo trộn ở mức này.'};
    return {reason:'Chưa có phương án mới đạt mức thay đổi đã chọn.'};
  }
  function repairGuard(source,template={zones:[],edges:[]},rails=[]){
    const {zones,anchors,protectedLayers}=placementRules(source,template,rails);
    return (item,next)=>!protectedLayers.has(item.uid)&&
      zones.every(zone=>inZone(next,zone)===anchors.get(item.uid).includes(zone));
  }

  return {make,signature,repairGuard,scorePlaytest};
})();
