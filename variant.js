const TidyVariant = (() => {
  const {sorted, Playtest, stackLayers, layoutKey, reorderSourceGeometry, fitsBackground} = TidyGame;
  const {sampleRoutes,bestRoute,betterProof,refineWinningRoute,probeWinningRoute}=TidySolvable;
  // requestAnimationFrame stops in a hidden tab; fall back to a task so a search keeps running.
  const nextFrame = () => new Promise(resolve => {
    requestAnimationFrame(() => resolve());
    if (document.hidden) TidySolvable.yieldToBrowser().then(resolve);
    else setTimeout(resolve, 100);
  });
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
    for(let i=2;i<Math.max(before.length,after.length);i++)
      if(!before[i]||!after[i]||boxId(before[i])!==boxId(after[i]))changes++;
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
  // Difficulty v3. A ladder of player models, from careless to expert, each played on 8 seeds.
  // The random "casual" bot is left out: it almost never wins, so it adds no signal.
  const skillLadder=[
    {policy:'visible',mistake:.1},{policy:'visible'},{policy:'chain',mistake:.15},{policy:'chain',mistake:.05},
    {policy:'chain'},{policy:'branch',mistake:.05},{policy:'branch'},
  ];
  const ladderSeeds=Array.from({length:8},(_,i)=>1000+i*7919);
  // Two panels on disjoint seeds, so the variant search can see whether a change holds on both.
  const ladderPanels=[ladderSeeds.slice(0,4),ladderSeeds.slice(4)].map(seeds=>
    skillLadder.flatMap(player=>seeds.map(seed=>({...player,seed}))));
  // 4: meanPeak counts winning runs only (the score itself is unchanged from 3).
  const difficultyVersion=4;
  const difficultyWeights={loss:40,early:15,slack:30,peak:15};
  // Fixed cut-offs so a tier means the same thing in every pack. On the 137-level GDD pack they
  // give about 10% Super Hard and 15% Hard, close to the Normal/Hard/Super Hard mix of Tidy Room 57.
  // Super Hard: the expert bot wins about 1 run in 20 and a route needs a nearly full tray.
  // Hard: the expert bot wins about 1 in 7. Easy: the expert bot almost always wins.
  const difficultyTiers=[
    {min:88,key:'super-hard',label:'Rất khó',name:'Super Hard'},
    {min:80,key:'hard',label:'Khó',name:'Hard'},
    {min:45,key:'normal',label:'Thường',name:'Normal'},
    {min:-Infinity,key:'easy',label:'Dễ',name:'Easy'},
  ];
  const difficultyTier=score=>Number.isFinite(score)?difficultyTiers.find(tier=>score>=tier.min):null;

  function ladderScore(bot,runs,slack){
    let loss=0,early=0,peak=0;
    for(const run of runs){
      loss+=Number(!run.won);
      // Losing with most of the room left counts more than losing near the end.
      if(!run.won)early+=1-run.picked/bot.groups.length;
      peak+=run.peak/bot.capacity;
    }
    const n=Math.max(1,runs.length),w=difficultyWeights;
    // Slack is 1.2 when no route is known, so an unsolvable layout could pass 100.
    return Math.min(100,w.loss*loss/n+w.early*early/n+w.slack*slack+w.peak*peak/n);
  }

  // Mean tray peak of the winning runs: how full the tray gets when a player clears the room.
  // Losing runs always end on a full tray, so they are left out. Null when no run wins.
  function winningMeanPeak(runs){
    let sum=0,wins=0;
    for(const run of runs)if(run.won){sum+=run.peak;wins++;}
    return wins?sum/wins:null;
  }

  function measureDifficulty(sample,proof=sample.selected?.proof){
    const {bot}=sample;
    const panels=sample.ladder??=ladderPanels.map(trials=>trials.map(trial=>bot.run(trial)));
    const runs=panels.flat();
    // Fewest tray slots a known route needs: the verified proof, or a winning bot run that used fewer.
    let best=proof?.peak??Infinity;
    for(const run of runs)if(run.won)best=Math.min(best,run.peak);
    const slack=best===Infinity?1.2:best/bot.capacity;
    const panelScores=panels.map(panel=>Math.round(10*ladderScore(bot,panel,slack))/10);
    const score=Math.round(10*ladderScore(bot,runs,slack))/10;
    let won=0,tray=0,holding=0,crowded=0;
    for(const run of runs){
      won+=Number(run.won);
      tray+=run.trayLoad/Math.max(1,run.path.length);
      holding+=run.holdingRun;
      crowded+=run.crowdedRun;
    }
    const trials=runs.length;
    // With no winning run, the verified route stands in as the one known win.
    const meanPeak=winningMeanPeak(runs)??proof?.peak??null;
    return {score,tier:difficultyTier(score)?.key,won,trials,meanPeak:meanPeak===null?null:Math.round(10*meanPeak)/10,
      meanTray:Math.round(100*tray/trials)/100,meanHoldingRun:Math.round(holding/trials),meanCrowdedRun:Math.round(crowded/trials),
      bestPeak:best===Infinity?null:best,winningPeak:proof?.peak??null,winningWaits:proof?.waits??null,panels:panelScores};
  }

  async function scorePlaytest(board,proof,analysis,isCurrent=()=>true){
    const bot=analysis?.model??TidyBot.fromPlaytest(board);
    const ladder=[];
    for(const trials of ladderPanels){
      const runs=[];
      for(const [index,trial] of trials.entries()){
        if(index%4===0){
          await TidySolvable.yieldToBrowser();
          if(!isCurrent())return null;
        }
        runs.push(bot.run(trial));
      }
      ladder.push(runs);
    }
    return measureDifficulty({bot,ladder},proof);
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

  // How far the bots' mean tray peak falls short of the requested direction, in tray slots.
  // Harder needs +0.2 slots (or half the room left below a full tray); easier the mirror image.
  // Takes two measurements. With under 3 wins on either side the mean is the checked route's
  // peak or a few runs' noise, so it sets no requirement.
  const meanPeakStep=.2,meanPeakSame=.3,meanPeakWins=3;
  function meanPeakShortfall(target,baseline,measured,capacity=5){
    const before=baseline.meanPeak,after=measured.meanPeak;
    if(before==null||after==null||Math.min(baseline.won,measured.won)<meanPeakWins)return 0;
    const change=Math.round(10*(after-before))/10;
    if(target==='harder')return Math.max(0,Math.min(meanPeakStep,(capacity-before)/2)-change);
    if(target==='easier')return Math.max(0,Math.min(meanPeakStep,before/2)+change);
    return Math.max(0,Math.abs(change)-meanPeakSame);
  }

  function difficultyDistance(target,{baseline,measured,delta}){
    // Win thresholds below were tuned for 32 bot runs.
    const winChange=(measured.won-baseline.won)*32/Math.max(1,measured.trials);
    const panels=measured.panels.map((value,i)=>value-baseline.panels[i]);
    const peakChange=baseline.winningPeak===null||measured.winningPeak===null?0:measured.winningPeak-baseline.winningPeak;
    const meanPeak=10*meanPeakShortfall(target,baseline,measured);
    if(target==='harder')return Math.max(0,3-delta,-2-Math.min(...panels))+Math.max(0,winChange-4)+4*Math.max(0,-peakChange)+meanPeak;
    if(target==='easier')return Math.max(0,3+delta,Math.max(...panels)-2)+Math.max(0,-winChange-4)+4*Math.max(0,peakChange)+meanPeak;
    return Math.max(0,Math.abs(delta)-7,...panels.map(value=>Math.abs(value)-9))+Math.max(0,Math.abs(winChange)-8)+
      4*Math.max(0,Math.abs(peakChange)-1)+meanPeak;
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

  // Cut each group's items into boxes of minBox..maxBox in the order a route picks them up.
  // Items keep their places; only box sizes, the number of boxes and their order change.
  // A box costs the turns it stays open (its span) plus boxCost, so a higher boxCost
  // gives fewer, larger boxes. Returns null when a group cannot be cut into such boxes.
  // sizeWeight adds that many turns per item a box differs from the group's usual size in the
  // original queue, so the new boxes keep sizes close to the original ones.
  function resplitQueue(boxes,groups,path,{minBox=3,maxBox,boxLimit,boxCost=0,sizeWeight=0,capacity=5,width=24,anchor=null}){
    const turns=new Map();
    for(const [turn,uid] of path.entries()){
      const group=groups[uid];
      if(!turns.has(group))turns.set(group,[]);
      turns.get(group).push(turn);
    }
    const template=new Map(boxes.map(box=>[box.group,box])),usual=new Map();
    for(const box of boxes){
      const entry=usual.get(box.group)??{total:0,count:0};
      entry.total+=box.count;entry.count++;
      usual.set(box.group,entry);
    }
    const plans=[];
    for(const [group,positions] of turns){
      const n=positions.length,low=Math.min(minBox,n),high=Math.max(low,maxBox);
      const {total=n,count=1}=usual.get(group)??{},typical=total/count;
      // best[k][i]: cheapest cut of the first i items into k boxes.
      const best=[[0,...Array(n).fill(Infinity)]],from=[[]];
      const byCount=[];
      for(let k=1;k<=Math.floor(n/low);k++){
        best[k]=Array(n+1).fill(Infinity);from[k]=[];
        for(let i=low;i<=n;i++)for(let size=low;size<=Math.min(high,i);size++){
          const cost=best[k-1][i-size]+positions[i-1]-positions[i-size]+sizeWeight*Math.abs(size-typical);
          if(cost<best[k][i]){best[k][i]=cost;from[k][i]=size;}
        }
        if(best[k][n]<Infinity)byCount.push({k,cost:best[k][n]});
      }
      if(!byCount.length)return null;
      const cuts=k=>{
        const sizes=[];
        for(let i=n;k>0;k--){const size=from[k][i];sizes.unshift(size);i-=size;}
        return sizes;
      };
      plans.push({group,positions,byCount,cuts});
    }
    // Pick a box count per group: cheapest total within boxLimit.
    let states=new Map([[0,{cost:0,picks:[]}]]);
    for(const plan of plans){
      const next=new Map();
      for(const [total,state] of states)for(const {k,cost} of plan.byCount){
        if(total+k>boxLimit)continue;
        const value=state.cost+cost+boxCost*k,seen=next.get(total+k);
        if(!seen||value<seen.cost)next.set(total+k,{cost:value,picks:[...state.picks,k]});
      }
      if(!next.size)return null;
      states=next;
    }
    const {picks}=[...states.values()].sort((a,b)=>a.cost-b.cost)[0];
    const ids=plans.map(plan=>plan.group),cuts=plans.map((plan,p)=>plan.cuts(picks[p]));
    // With an anchor, order boxes by when the route reaches them (0: first item, 1: last item).
    // Bots tend to find these queues easy, though the route itself may need a fuller tray.
    if(anchor!==null){
      const placed=[];
      for(const [g,plan] of plans.entries()){
        let start=0;
        for(const count of cuts[g]){
          const first=plan.positions[start],last=plan.positions[start+count-1];
          placed.push({box:{...template.get(ids[g]),count},turn:first+anchor*(last-first)});
          start+=count;
        }
      }
      return placed.sort((a,b)=>a.turn-b.turn).map(({box})=>box);
    }
    const index=new Map(ids.map((group,i)=>[group,i])),route=path.map(uid=>index.get(groups[uid]));
    // A group whose remaining items all wait in the tray counts as due now.
    const nextTurn=(g,turn)=>plans[g].positions.find(value=>value>=turn)??turn;
    // Replay the route with two open boxes. Each time a slot frees, branch on the three most
    // promising next boxes and keep the queues whose tray stays lowest, so the queue matches
    // what the game opens and the route stays playable.
    const open=(state,slot,turn)=>{
      const other=state.slots[1-slot]?.g,choices=[];
      for(let g=0;g<ids.length;g++){
        if(state.used[g]===cuts[g].length)continue;
        const held=state.tray[g];
        choices.push({g,score:held*50-(nextTurn(g,turn)-turn)-(g===other&&held<cuts[g][state.used[g]]?40:0)});
      }
      if(!choices.length){
        const done={...state,slots:[...state.slots]};
        done.slots[slot]=null;
        return [done];
      }
      const result=[];
      for(const {g} of choices.sort((a,b)=>b.score-a.score).slice(0,3)){
        const next={...state,slots:[...state.slots],tray:[...state.tray],used:[...state.used]};
        const count=cuts[g][next.used[g]++],settled=Math.min(next.tray[g],count);
        next.tray[g]-=settled;next.size-=settled;
        next.queue={box:{...template.get(ids[g]),count},previous:state.queue};
        if(settled<count){next.slots[slot]={g,left:count-settled};result.push(next);}
        else result.push(...open(next,slot,turn));
      }
      return result;
    };
    const empty={slots:[null,null],tray:ids.map(()=>0),used:ids.map(()=>0),size:0,peak:0,queue:null};
    let beam=open(empty,0,0).flatMap(state=>open(state,1,0));
    for(const [turn,g] of route.entries()){
      const next=[];
      for(const state of beam){
        const slot=state.slots.findIndex(box=>box?.g===g);
        if(slot<0){
          const held={...state,tray:[...state.tray],size:state.size+1};
          held.tray[g]++;
          held.peak=Math.max(held.peak,held.size);
          if(held.size<=capacity)next.push(held);
          continue;
        }
        const filled={...state,slots:[...state.slots]};
        filled.slots[slot]={g,left:state.slots[slot].left-1};
        if(filled.slots[slot].left)next.push(filled);
        else next.push(...open(filled,slot,turn+1));
      }
      if(!next.length)return null;
      beam=next.sort((a,b)=>a.peak-b.peak||a.size-b.size).slice(0,width);
    }
    const result=[];
    for(let link=beam[0].queue;link;link=link.previous)result.unshift(link.box);
    return result;
  }

  function moveQueuedBox(boxes,from,to){
    if(from===to)return boxes;
    const moved=[...boxes];
    moved.splice(to,0,moved.splice(from,1)[0]);
    return moved;
  }

  function nextBoxChoices(bot,state,from,active,limit){
    const visible=new Map(),waiting=new Map();
    for(const uid of bot.members(state.free)){
      const group=bot.groups[uid];
      visible.set(group,(visible.get(group)??0)+1);
    }
    for(const group of state.tray)waiting.set(group,(waiting.get(group)??0)+1);
    const choices=[],seen=new Set();
    for(let i=from;i<bot.orders.length;i++){
      const box=bot.orders[i],key=boxId(box);
      if(seen.has(key))continue;
      seen.add(key);
      const held=waiting.get(box.group)??0;
      const fill=Math.min(1,((visible.get(box.group)??0)+held)/box.count);
      const score=fill*12+Math.min(box.count,held)*3+(fill>=1?7:0)-(active===box.group?12:0)-i*.012;
      choices.push({i,score});
    }
    return choices.sort((a,b)=>b.score-a.score).slice(0,limit);
  }

  // Branch when a box opens, so later changes can depend on the room and tray at that turn.
  async function searchBoxQueue(model,candidate,isCurrent,deadline){
    const original=queue(model.orders),cap=model.strict?model.capacity-1:model.capacity;
    let beam=[];
    for(const {i} of nextBoxChoices(model,model.initial,0,undefined,8)){
      const first=model.withOrders(moveQueuedBox(model.orders,i,0));
      for(const {i:second} of nextBoxChoices(first,first.initial,1,first.orders[0].group,5)){
        const bot=model.withOrders(moveQueuedBox(first.orders,second,1));
        beam.push({bot,state:bot.initial,path:[]});
      }
    }
    for(let turn=0;turn<model.groups.length&&beam.length;turn++){
      if(turn%3===0)await TidySolvable.yieldToBrowser();
      if(!isCurrent()||performance.now()>=deadline)return null;
      const children=new Map();
      for(const {bot,state,path} of beam){
        for(const {uid,score} of bot.rank(state,null,true).slice(0,5)){
          const box=bot.boxFor(state.boxes,bot.groups[uid]),slot=state.boxes[box];
          const fills=slot&&slot[1]+1===bot.orders[slot[0]].count;
          const tapped=bot.tap(state,uid);
          const otherGroup=fills?bot.orders[state.boxes[1-box][0]]?.group:undefined;
          const choices=fills&&state.next<bot.orders.length
            ?nextBoxChoices(bot,{free:tapped.free,tray:state.tray},state.next,otherGroup,5)
            :[{i:state.next,score:0}];
          for(const {i,score:boxScore} of choices){
            const boxes=moveQueuedBox(bot.orders,i,state.next);
            const reordered=boxes===bot.orders?bot:model.withOrders(boxes);
            const next=reordered===bot?tapped:reordered.tap(state,uid);
            if(reordered.won(next)&&queue(boxes)!==original){
              const plan=candidate(boxes);
              const selected=bestRoute(plan,{path:[...path,uid]});
              if(selected)return {board:plan,selected};
            }
            if(!reordered.choices(next)||next.tray.length>=3&&!reordered.canCloseWithin(next,cap))continue;
            const active=next.boxes.map(([index,count])=>[boxes[index]?boxId(boxes[index]):'-',count]);
            const unopened=boxes.slice(next.next).map(boxId).sort();
            const key=[next.remaining,active,[...next.tray].sort(),unopened].join('|');
            const priority=reordered.value(next,2.6)-next.peak*.8+score*.08+boxScore*.08;
            if(priority>(children.get(key)?.priority??-Infinity)){
              children.set(key,{bot:reordered,state:next,path:[...path,uid],priority});
            }
          }
        }
      }
      beam=[...children.values()].sort((a,b)=>b.priority-a.priority).slice(0,64);
    }
    return null;
  }

  function reducedBoxQueues(boxes,deltas,locked=0){
    if(!deltas.length||deltas.some(({have,want})=>have>=want))return [];
    const extraSlots=deltas.map(({group,have,want})=>[group,want-have]);
    const candidates=new Map();
    for(const [fromEnd,minimums] of [[true,[1,0]],[true,[0]],[false,[0]]]){
      const surplus=new Map(extraSlots);
      const editable=boxes.slice(locked).map(box=>({...box}));
      const order=fromEnd?[...editable].reverse():editable;
      for(const minimum of minimums)for(const box of order){
        const excess=surplus.get(box.group)??0;
        const cut=Math.min(excess,Math.max(0,box.count-minimum));
        box.count-=cut;
        if(cut)surplus.set(box.group,excess-cut);
      }
      if([...surplus.values()].some(Boolean))continue;
      const candidate=[...boxes.slice(0,locked),...editable.filter(box=>box.count>0)];
      const key=queue(candidate);
      if(!candidates.has(key))candidates.set(key,candidate);
    }
    return [...candidates.values()];
  }

  async function repairBoxQueue(source,masks,isCurrent=()=>true,random=Math.random){
    if(source.boxes.length<3||!TidyGame.check(source).ok)return null;
    const board=new Playtest(source,masks);
    const started=performance.now(),deadline=started+5000;
    const original=queue(source.boxes);
    const candidate=boxes=>{
      const plan=new Playtest({...source,boxes},masks,board.coverageRule);
      plan.cache=board.cache;
      return plan;
    };
    for(const bias of [.35,0,1.3,.1,.6,0]){
      await TidySolvable.yieldToBrowser();
      if(!isCurrent())return null;
      if(performance.now()>=started+1200)break;
      const adapted=adaptQueue(source,masks,source.boxes,board.cache,random,bias);
      if(!adapted||queue(adapted.doc.boxes)===original)continue;
      const plan=candidate(adapted.doc.boxes);
      const selected=bestRoute(plan,adapted);
      if(selected)return {board:plan,selected};
    }

    const model=TidyBot.fromPlaytest(board),promising=[];
    const sampleUntil=Math.min(started+1800,performance.now()+700);
    const proposals=queueProposals(source.boxes,2,2,48,random);
    for(const [i,boxes] of proposals.entries()){
      if(i%4===0)await TidySolvable.yieldToBrowser();
      if(!isCurrent()||performance.now()>=sampleUntil)break;
      const bot=model.withOrders(boxes);
      const run=bot.run({policy:i%2?'chain':'visible',seed:41});
      if(run.won){
        const plan=candidate(boxes),selected=bestRoute(plan,run);
        if(selected)return {board:plan,selected};
      }
      promising.push({boxes,bot,picked:run.picked});
    }
    promising.sort((a,b)=>b.picked-a.picked);
    for(const {boxes,bot} of promising.slice(0,6)){
      if(!isCurrent()||performance.now()>=started+2600)break;
      const plan=candidate(boxes),cap=source.rule==='strict'?bot.capacity-1:bot.capacity;
      const until=Math.min(started+2600,performance.now()+160);
      const {selected}=await probeWinningRoute(plan,bot,cap,Infinity,until,isCurrent,5000);
      if(selected)return {board:plan,selected};
    }
    return isCurrent()?searchBoxQueue(model,candidate,isCurrent,deadline):null;
  }

  // Box-queue variants target the v3 score directly. "harder" and "easier" move the level into the
  // neighbouring tier (Normal → Hard, Hard → Super Hard, and back) by at least minStep points.
  // If that tier is out of reach, a change of at least fallbackStep points still counts.
  // "same" stays in its tier within 6 points.
  const minStep=5,fallbackStep=10;
  function difficultyGoal(direction,score){
    const index=difficultyTiers.findIndex(tier=>score>=tier.min);
    const band=i=>({low:i===difficultyTiers.length-1?-Infinity:difficultyTiers[i].min,
      high:i===0?100:difficultyTiers[i-1].min-.1,tier:difficultyTiers[i]});
    if(direction==='harder'){
      if(score>100-minStep)return null;
      if(index>0){
        const goal=band(index-1),low=Math.max(goal.low,score+minStep);
        return {...goal,low,prefer:Math.min((low+goal.high)/2,low+4)};
      }
      return {low:score+minStep,high:100,prefer:Math.min(100,score+8),tier:difficultyTiers[index],within:true};
    }
    if(direction==='easier'){
      if(score<minStep+1)return null;
      if(index<difficultyTiers.length-1){
        const goal=band(index+1),high=Math.min(goal.high,score-minStep);
        return {...goal,high,prefer:goal.low===-Infinity?high-4:Math.max((goal.low+high)/2,high-4)};
      }
      return {low:-Infinity,high:score-minStep,prefer:Math.max(0,score-8),tier:difficultyTiers[index],within:true};
    }
    const own=band(index);
    return {low:Math.max(own.low,score-6),high:Math.min(own.high,score+6),prefer:score,tier:own.tier,within:true};
  }
  const goalGap=(score,goal)=>score<goal.low?goal.low-score:score>goal.high?score-goal.high:0;
  const goalRange=goal=>goal.low===-Infinity?`dưới ${Math.ceil(goal.high)}`:`${Math.ceil(goal.low)}–${Math.floor(goal.high)}`;
  // A few cheap runs to rank many queues before the full ladder. Seeds differ from the ladder's.
  const screenTrials=[{policy:'visible',seed:41},{policy:'visible',mistake:.1,seed:42},
    {policy:'chain',seed:41},{policy:'chain',mistake:.05,seed:42}];
  // Seeds the search never ranks on, to check that a chosen queue was not a lucky pick.
  const holdoutTrials=skillLadder.flatMap(player=>Array.from({length:8},(_,i)=>({...player,seed:4000+i*6151})));

  async function playTrials(bot,trials,until,stopped){
    const runs=[];
    let yieldAt=performance.now()+20;
    for(const trial of trials){
      if(performance.now()>=yieldAt){
        await TidySolvable.yieldToBrowser();
        if(stopped()||performance.now()>=until)return null;
        yieldAt=performance.now()+20;
      }
      runs.push(bot.run(trial));
    }
    return runs;
  }

  async function changeQueue(source,masks,board,sourceSample,originalCheck,options){
    const {difficulty,budget,deadline,boxSwaps,minBoxChanges,tried,report,stopped,random,onBaseline}=options;
    const verify=(doc,path)=>{
      const proof=path&&TidyGenerator.verifyRoute(doc,masks,doc.boxes,path,board.cache);
      return proof?{path,peak:proof.peak,waits:proof.waits}:null;
    };
    const runSearch=async(search,until)=>{
      let step=search.next(),yieldAt=performance.now()+20;
      while(!step.done){
        const now=performance.now();
        if(stopped()||now>=until)return null;
        if(now>=yieldAt){await TidySolvable.yieldToBrowser();yieldAt=performance.now()+20;}
        step=search.next();
      }
      return step.value;
    };
    const {bot}=sourceSample,{selected}=originalCheck;
    const original=selected?{path:selected.route.path,...selected.proof}:null;
    if(!original)return {reason:'Chưa xác minh được đường thắng của màn gốc để so độ khó.'};
    const baseline=measureDifficulty(sourceSample,original);
    onBaseline?.(selected,baseline);
    const goal=difficultyGoal(difficulty,baseline.score);
    if(!goal)return {reason:`Điểm khó của màn gốc là ${baseline.score}/100. Không còn chỗ để ${difficulty==='easier'?'giảm':'tăng'} thêm rõ rệt.`};
    const fullLimit=source.rule==='strict'?4:5;
    const slackOf=(model,runs,peak)=>{
      let best=peak??Infinity;
      for(const run of runs)if(run.won)best=Math.min(best,run.peak);
      return best===Infinity?1.2:best/model.capacity;
    };

    // 1. Screen many queues with cheap runs and rank them by how close they land to the goal.
    const screen=model=>screenTrials.map(trial=>model.run(trial));
    const baseRuns=screen(bot);
    const baseProxy=ladderScore(bot,baseRuns,slackOf(bot,baseRuns,original.peak));
    const baseScreenPeak=winningMeanPeak(baseRuns);
    const desired=difficulty==='harder'?1:difficulty==='easier'?-1:0;
    const candidates=[];
    const inspect=(boxes,guide,repacked=false,splits=0)=>{
      const boxPositions=changedBoxSlots(source.boxes,boxes);
      if(boxPositions<minBoxChanges)return;
      const doc={...source,boxes},key=signature(doc);
      if(tried.has(key))return;
      tried.add(key);
      const model=bot.withOrders(boxes),runs=screen(model);
      let clear=verify(doc,guide??original.path);
      for(const run of runs)if(run.won&&(!clear||run.peak<clear.peak))clear=verify(doc,run.path)??clear;
      const predicted=baseline.score+ladderScore(model,runs,slackOf(model,runs,clear?.peak))-baseProxy;
      const screenPeak=winningMeanPeak(runs);
      const peakMove=screenPeak===null||baseScreenPeak===null?0:screenPeak-baseScreenPeak;
      const peakMiss=desired?Math.max(0,-desired*peakMove):Math.max(0,Math.abs(peakMove)-meanPeakSame);
      // A plain reorder wins a near tie against a re-split queue, and that against extra 3-item boxes.
      const entry={doc,bot:model,clear,boxPositions,repacked,predicted,
        rank:Math.abs(predicted-goal.prefer)+8*peakMiss+(clear?0:12)+(repacked?2:0)+4*splits};
      candidates.push(entry);
      return entry;
    };
    // At most 15% more boxes than the original, so the level does not fill up with 3-item boxes.
    const boxLimit=source.boxes.length+Math.max(1,Math.floor(source.boxes.length*.15));
    if(difficulty!=='harder'&&source.boxes.length>5){
      for(const weight of [0,.5,1])inspect(queueFromRoute(source.boxes,bot.groups,original.path,weight));
      for(const bias of [.2,1.3]){
        const adapted=adaptQueue(source,masks,source.boxes,board.cache,random,bias,original.path);
        if(adapted)inspect(adapted.doc.boxes,adapted.path);
      }
    }
    // Easier: also cut the boxes again (3 items or more each) to follow routes that are easy to play.
    if(difficulty==='easier'){
      const maxBox=Math.max(3,...source.boxes.map(box=>box.count));
      const routes=[original.path,...(sourceSample.runs??[]).filter(run=>run.won).slice(0,3).map(run=>run.path)];
      const walk=board.copy(),below=walk.items.map(()=>[]);
      for(const [i] of walk.items.entries())for(const {j} of walk.coverData(i).covers)below[j].push(i);
      for(let variant=0;variant<3;variant++){
        try{routes.push(TidyGenerator.takeOrder(walk,below,maxBox,random,variant));}catch{}
      }
      // [boxCost, sizeWeight]: every cut leans toward the original box sizes, mildly or strongly.
      const variants=[[0,4],[12,4],[0,12],[12,12]];
      for(const path of routes)for(const [boxCost,sizeWeight] of variants)for(const anchor of [null,0,.5]){
        if(stopped())return {cancelled:true};
        const boxes=resplitQueue(source.boxes,bot.groups,path,{maxBox,boxLimit,boxCost,sizeWeight,capacity:fullLimit,anchor});
        if(boxes)inspect(boxes,path,true);
      }
      await TidySolvable.yieldToBrowser();
    }
    const proposals=queueProposals(source.boxes,minBoxChanges,boxSwaps,budget.layouts*4,random);
    const screenDeadline=performance.now()+Math.max(0,deadline-performance.now())*.3;
    let yieldAt=performance.now()+24;
    for(const [i,boxes] of proposals.entries()){
      if(stopped())return {cancelled:true};
      if(performance.now()>=screenDeadline&&i>=5)break;
      if(performance.now()>=yieldAt){
        report('queue',i+1,proposals.length);
        await TidySolvable.yieldToBrowser();
        yieldAt=performance.now()+24;
      }
      inspect(boxes);
    }
    candidates.sort((a,b)=>a.rank-b.rank);
    // Easier and still short of the goal: split one or two boxes of 6+ items into a 3-item box
    // and the rest. The small box goes in at or ahead of the old box's place, so it fills and
    // frees its slot early.
    const reaches=entry=>goalGap(entry.predicted,goal)===0&&entry.clear;
    if(difficulty==='easier'&&!candidates.slice(0,3).some(reaches)){
      const splitOnce=(boxes,backs)=>{
        const result=[];
        if(boxes.length>=boxLimit)return result;
        for(const [i,box] of boxes.entries()){
          if(box.count<6)continue;
          for(const back of backs){
            const next=[...boxes];
            next.splice(i,1,{...box,count:box.count-3});
            next.splice(Math.max(0,i-back),0,{...box,count:3});
            result.push(next);
          }
        }
        return result;
      };
      const splitDeadline=performance.now()+budget.time*.08,singles=[];
      const bases=[source.boxes,...candidates.slice(0,3).map(entry=>entry.doc.boxes)];
      for(const base of bases)for(const boxes of splitOnce(base,[0,2,5,10])){
        if(stopped())return {cancelled:true};
        if(performance.now()>=splitDeadline)break;
        const entry=inspect(boxes,null,true,1);
        if(entry)singles.push(entry);
      }
      await TidySolvable.yieldToBrowser();
      for(const single of singles.sort((a,b)=>a.rank-b.rank).slice(0,3)){
        for(const boxes of splitOnce(single.doc.boxes,[0,5])){
          if(stopped())return {cancelled:true};
          if(performance.now()>=splitDeadline+budget.time*.04)break;
          inspect(boxes,null,true,2);
        }
      }
      candidates.sort((a,b)=>a.rank-b.rank);
    }

    // 2. Score the closest queues with the full ladder, after a verified winning route.
    let holdoutBase=null,nearest=null,nearestGap=Infinity,nearestModel=null,shaky=0,measuredCount=0;
    const holdoutScore=async(model,runsBest,until)=>{
      const runs=await playTrials(model,holdoutTrials,until,stopped);
      return runs&&{score:ladderScore(model,runs,runsBest===null?1.2:runsBest/model.capacity),
        peak:winningMeanPeak(runs),wins:runs.filter(run=>run.won).length};
    };
    // Score the original and the candidate on the holdout seeds; null when time ran out.
    const holdoutCheck=async(model,measured,until)=>{
      holdoutBase??=await holdoutScore(bot,baseline.bestPeak,until);
      const held=holdoutBase&&await holdoutScore(model,measured.bestPeak,until);
      if(!held)return null;
      // The mean tray peak must not move against the requested direction on these seeds either.
      // A mean over a handful of wins is mostly noise, so the check needs 5 wins on each side
      // and only rejects a clear move the wrong way.
      const enough=Math.min(held.wins,holdoutBase.wins)>=5;
      const peakMove=enough?held.peak-holdoutBase.peak:0;
      return {before:Math.round(10*holdoutBase.score)/10,after:Math.round(10*held.score)/10,moved:held.score-holdoutBase.score,
        peakOk:desired?desired*peakMove>=-.3:Math.abs(peakMove)<=meanPeakSame+.3};
    };
    const total=Math.min(candidates.length,budget.finalists*8+8);
    for(const [i,entry] of candidates.slice(0,total).entries()){
      if(stopped())return {cancelled:true};
      if(performance.now()>=deadline)break;
      report('route',i+1,total);
      await TidySolvable.yieldToBrowser();
      const candidateBoard=new Playtest(entry.doc,masks);
      candidateBoard.cache=board.cache;
      const sample=sampleRoutes(candidateBoard,entry.bot);
      let clear=entry.clear;
      if(betterProof(sample.selected?.proof,clear))clear={path:sample.selected.route.path,...sample.selected.proof};
      if(!clear){
        const probe=await probeWinningRoute(candidateBoard,entry.bot,fullLimit,Infinity,
          Math.min(deadline,performance.now()+budget.time*.04),()=>!stopped(),budget.width*900);
        if(probe.selected)clear={path:probe.selected.route.path,...probe.selected.proof};
      }
      if(!clear&&i<budget.finalists*2){
        const found=await runSearch(entry.bot.searchRoute({width:budget.width,fanOut:budget.fanOut}),
          Math.min(deadline,performance.now()+budget.time*.12));
        clear=verify(entry.doc,found?.path);
      }
      if(!clear)continue;
      const checked=await refineWinningRoute(candidateBoard,entry.bot,{route:{path:clear.path},proof:clear},()=>!stopped());
      if(stopped())return {cancelled:true};
      clear={path:checked.selected.route.path,...checked.selected.proof};
      const until=deadline+budget.time*.15;
      const panels=[];
      for(const trials of ladderPanels){
        const runs=await playTrials(entry.bot,trials,until,stopped);
        if(!runs)break;
        panels.push(runs);
      }
      if(stopped())return {cancelled:true};
      if(panels.length<ladderPanels.length)break;
      measuredCount++;
      const measured=measureDifficulty({bot:entry.bot,ladder:panels},clear);
      const delta=Math.round((measured.score-baseline.score)*10)/10;
      const comparison={baseline,measured,delta,queuePeaks:{before:original.peak,after:clear.peak}};
      const peakShort=meanPeakShortfall(difficulty,baseline,measured,entry.bot.capacity);
      const gap=goalGap(measured.score,goal)+Math.max(0,...measured.panels.map(value=>goalGap(value,goal)-4))/2+10*peakShort;
      const result={doc:entry.doc,boxPositions:entry.boxPositions,repacked:entry.repacked,peak:clear.peak,difficulty:comparison};
      if(gap===0){
        // 3. Accept only if the change also holds on seeds the search did not rank on.
        const held=await holdoutCheck(entry.bot,measured,until);
        if(stopped())return {cancelled:true};
        if(held){
          comparison.holdout={before:held.before,after:held.after};
          const holds=held.peakOk&&goalGap(held.after,goal)<=3&&(!desired||desired*held.moved>=Math.min(3,Math.abs(delta)/2));
          if(holds){
            Offline.validate(entry.doc,true);
            Offline.attachProof(entry.doc,clear.path);
            return {...result,search:{screened:candidates.length,measured:measuredCount}};
          }
          shaky++;
        }
      }
      const rankGap=gap+(gap===0?.5:0);
      if(rankGap<nearestGap){
        Offline.validate(entry.doc,true);
        Offline.attachProof(entry.doc,clear.path);
        nearest=result;nearestGap=rankGap;nearestModel=entry.bot;
      }
    }
    if(stopped())return {cancelled:true};
    // The neighbouring tier was out of reach. A large change that holds on the holdout seeds still counts.
    const peakMet=entry=>!meanPeakShortfall(difficulty,baseline,entry.difficulty.measured);
    if(nearest&&desired&&!nearest.difficulty.holdout&&desired*nearest.difficulty.delta>=fallbackStep&&peakMet(nearest)){
      const held=await holdoutCheck(nearestModel,nearest.difficulty.measured,performance.now()+budget.time*.15);
      if(stopped())return {cancelled:true};
      if(held){
        nearest.difficulty.holdout={before:held.before,after:held.after};
        if(held.peakOk&&desired*held.moved>=fallbackStep/2)return {...nearest,search:{screened:candidates.length,measured:measuredCount,partial:true}};
      }
    }
    const target=goal.within?`${goalRange(goal)} điểm`:`bậc ${goal.tier.label} (${goalRange(goal)} điểm)`;
    if(nearest){
      const {measured}=nearest.difficulty;
      const tier=difficultyTier(measured.score)?.label;
      const note=shaky?' Có bản đạt mục tiêu nhưng không giữ được khi thử bot với lượt ngẫu nhiên khác.':'';
      const peak=` · đỉnh khay trung bình khi thắng ${baseline.meanPeak??'—'} → ${measured.meanPeak??'—'}/5${desired&&!peakMet(nearest)?` (cần ${desired>0?'tăng':'giảm'})`:''}`;
      return {fallback:nearest,reason:`Chưa đưa được màn về ${target} chỉ bằng ${difficulty==='easier'?'đổi thứ tự và chia lại hộp':'đổi thứ tự hộp'}. Bản gần nhất đã kiểm đường thắng: điểm khó ${baseline.score} → ${measured.score}/100 (${tier})${peak}.${note} Thử chế độ tìm lâu hơn hoặc mức xáo trộn khác.`};
    }
    return {reason:`Chưa tìm được thứ tự hộp khác có đường thắng trong thời gian đã chọn (đã xét ${candidates.length} thứ tự).`};
  }

  async function make(source, masks, {
    mode = 'both', strength = 2, template = {zones:[],edges:[]}, rails = [], exclude = new Set(),
    difficulty = 'same', effort = 'deep', stopped = () => false, progress = () => {}, random = Math.random,
    checkedPath, onBaseline,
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
    const originalCheck=await TidySolvable.analyze(sourceBoard,()=>!stopped(),{sampleAll:true,checkedPath,checkpoint:false});
    if(!originalCheck||stopped())return {cancelled:true};
    const sourceSample={bot:originalCheck.model,runs:originalCheck.runs,selected:originalCheck.selected};
    const minBoxChanges=Math.max(2,Math.ceil(boxSwaps*1.5));
    if(mode==='boxes')return changeQueue(source,masks,sourceBoard,sourceSample,originalCheck,
      {difficulty,budget,deadline,boxSwaps,minBoxChanges,tried,report,stopped,random,onBaseline});
    const original=originalCheck.selected;
    if(!original&&difficulty!=='same')return {reason:'Chưa xác minh được đường thắng của màn gốc để so mức tăng hoặc giảm độ khó.'};
    const originalRoute=original?.route.path,baseline=measureDifficulty(sourceSample,original?.proof);
    if(original)onBaseline?.(original,baseline);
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
    const finish = async (entry,path,proof) => {
      const {doc, stats} = entry;
      const sample=samplesFor(entry);
      const seed=betterProof(sample.selected?.proof,proof)?sample.selected:{route:{path},proof};
      const checked=await refineWinningRoute(entry.board,sample.bot,seed,()=>!stopped());
      if(stopped())return null;
      ({route:{path},proof}=checked.selected);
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
        const result=await finish(entry,path,proof);
        if(result)return result;
      }
      const slotPath=originalRoute&&slotItems.size===order.length&&!slotItems.has(undefined)
        ?originalRoute.map(i=>layerIndex.get(slotItems.get(i))):null;
      if(slotPath){
        proof=tryRoute(board,masks,slotPath);
        if(proof){
          const result=await finish(entry,slotPath,proof);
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
              const result=await finish({doc:revised,board:candidate,stats:{...stats,boxPositions:countBoxChanges(safe)}},guide,proof);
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
            const result=await finish({doc:adapted.doc,board:adaptedBoard,stats:{...stats,boxPositions}},adapted.path,proof);
            if(result)return result;
          }
        }
      }
      const {bot,runs,selected}=samplesFor(entry);
      if(selected){
        const result=await finish(entry,selected.route.path,selected.proof);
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
        const accept=async(candidate,path)=>{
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
        const result=await accept({...doc,boxes},guide);
        if(result)return result;
        const adapted=adaptQueue(doc,masks,boxes,board.cache,random,preferOriginal?3:1.7,guide);
        if(adapted){
          const tuned=await accept(adapted.doc,adapted.path);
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
            const result=await finish(entry,path,proof);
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
          const result=await finish(entry,path,proof);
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
          const seed=bestRoute(board,{path:solved.order},sample.selected);
          const {selected}=await refineWinningRoute(board,sample.bot,seed,()=>!stopped());
          if(stopped())return {cancelled:true};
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

  return {make,signature,repairGuard,reducedBoxQueues,repairBoxQueue,scorePlaytest,difficultyVersion,difficultyTier,difficultyTiers};
})();
