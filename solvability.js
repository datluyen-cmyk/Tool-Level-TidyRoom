const TidySolvable = (() => {
  const {verifyPlaytestRoute}=TidyGenerator;
  // Hidden tabs stop producing animation frames. Yield to the task queue instead.
  const taskChannel=new MessageChannel(),waiting=[];
  taskChannel.port1.onmessage=()=>waiting.shift()();
  function yieldToBrowser(){
    return new Promise(resolve=>{
      waiting.push(resolve);
      taskChannel.port2.postMessage(null);
    });
  }

  const solvePolicies=['visible','chain','branch'];
  const solveTrials=solvePolicies.flatMap(policy=>[41,42,43,44].map(seed=>({policy,seed})));

  function betterProof(candidate,best){
    return !!candidate&&(!best||candidate.peak<best.peak||candidate.peak===best.peak&&candidate.waits<best.waits);
  }

  function bestRoute(board,route,selected=null,preferPath){
    if(!route?.path)return selected;
    if(!preferPath&&selected?.proof.peak===board.peak&&selected.proof.waits===0)return selected;
    const proof=verifyPlaytestRoute(board.copy(),route.path);
    const tied=proof&&selected&&proof.peak===selected.proof.peak&&proof.waits===selected.proof.waits;
    return betterProof(proof,selected?.proof)||tied&&preferPath?.(route.path,selected.route.path)?{route,proof}:selected;
  }

  async function searchWinningRoute(board,model,isCurrent,deadline=performance.now()+8_000){
    const search=model.searchRoute({width:24,fanOut:8});
    let step=search.next(),lastFrame=performance.now();
    while(!step.done&&performance.now()<deadline){
      if(performance.now()-lastFrame>=24){
        await yieldToBrowser();
        if(!isCurrent())return null;
        lastFrame=performance.now();
      }
      step=search.next();
    }
    return step.done&&isCurrent()?bestRoute(board,step.value):null;
  }

  async function probeWinningRoute(board,model,peak,maxWaits,deadline,isCurrent,maxNodes=24000){
    const search=model.searchPeak(peak,maxNodes,maxWaits);
    let step=search.next(),yieldAt=performance.now()+20;
    while(!step.done&&isCurrent()&&performance.now()<deadline){
      if(performance.now()>=yieldAt){await yieldToBrowser();yieldAt=performance.now()+20;}
      step=search.next();
    }
    if(!isCurrent())return {};
    const result=step.done?step.value:null;
    const accept=found=>{
      const selected=bestRoute(board,found);
      return selected&&selected.proof.peak<=peak&&selected.proof.waits<=maxWaits?selected:null;
    };
    const selected=accept(result);
    if(selected||result?.exhausted&&!result.path)return {selected,exhausted:!!result?.exhausted};
    if(performance.now()>=deadline)return {};
    const replay=await searchReplayPeak(board,peak,deadline,isCurrent,maxWaits);
    return {selected:accept(replay),exhausted:!!replay.exhausted};
  }

  async function refineWinningRoute(board,model,selected,isCurrent,{searchMs=8_000}={}){
    if(selected?.proof.peak===board.peak&&selected.proof.waits===0)
      return {selected,minimumPeak:true,minimumWaits:true};
    if(!selected)selected=await searchWinningRoute(board,model,isCurrent,performance.now()+searchMs);
    const lastPeak=board.level.rule==='strict'?model.capacity-1:model.capacity;
    let limit=selected?selected.proof.peak-1:lastPeak;
    let minimumPeak=limit<board.peak,exhausted=false;
    const deadline=performance.now()+600;
    for(;limit>=board.peak&&isCurrent()&&performance.now()<deadline;limit--){
      const probe=await probeWinningRoute(board,model,limit,Infinity,deadline,isCurrent);
      if(probe.selected){
        selected=probe.selected;
        limit=selected.proof.peak;
        minimumPeak=limit===board.peak;
      }else if(probe.exhausted){
        exhausted=!selected;
        minimumPeak=!!selected&&limit===selected.proof.peak-1;
        break;
      }
    }
    const waitDeadline=performance.now()+300;
    let minimumWaits=selected?.proof.waits===0;
    while(selected?.proof.waits>0&&isCurrent()&&performance.now()<waitDeadline){
      const probe=await probeWinningRoute(board,model,selected.proof.peak,selected.proof.waits-1,waitDeadline,isCurrent);
      if(!probe.selected){
        minimumWaits=!!probe.exhausted&&minimumPeak;
        break;
      }
      if(probe.selected.proof.peak<selected.proof.peak)minimumPeak=probe.selected.proof.peak===board.peak;
      selected=probe.selected;
      minimumWaits=selected.proof.waits===0;
    }
    return {selected,minimumPeak,minimumWaits,exhausted};
  }

  function sampleRoutes(board,bot=TidyBot.fromPlaytest(board),checkedPath){
    const stored=Offline.proofRoute(board.level);
    let selected=bestRoute(board,{path:stored},bestRoute(board,{path:checkedPath}));
    const runs=solveTrials.map(trial=>{
      const run=bot.run(trial);
      if(run.won)selected=bestRoute(board,run,selected);
      return run;
    });
    return {bot,runs,selected};
  }

  // Keep only turns the HTML Playtest can replay. The losing tap stays available to change.
  function checkpointFor(board,paths){
    let best={points:[],reason:'Bot chưa đi được nước đầu tiên.'};
    for(const path of paths){
      const simulation=board.copy();
      const points=[];
      let reason='Bot dừng ở trạng thái này.';
      for(const uid of path){
        const point=simulation.pointFor(uid);
        if(!point){reason='Bot không thể lấy món ở lượt tiếp theo.';break;}
        const move=simulation.tapAt(...point);
        if(move.j!==uid||!['box','tray'].includes(move.kind)){reason='Lượt bấm tiếp theo không hợp lệ.';break;}
        if(simulation.state==='lose'){
          reason=board.level.rule==='strict'?'Lượt tiếp theo làm đầy khay.':
            'Sau lượt tiếp theo, khay đầy và hết món có thể cho vào hộp đang mở.';
          break;
        }
        points.push(point);
      }
      if(points.length>=best.points.length)best={points,reason};
    }
    return best;
  }

  async function analyze(board,isCurrent,{
    sampleAll=false,checkedPath,checkedPaths=[],preferPath,searchMs=8000,checkpoint=true,
  }={}){
    let selected=null;
    const stored=!board.moves&&Offline.proofRoute(board.level);
    for(const path of new Set([checkedPath,...checkedPaths,stored].filter(Boolean))){
      selected=bestRoute(board,{path},selected,preferPath);
    }
    const canStop=()=>!sampleAll&&selected?.proof.peak===board.peak&&selected.proof.waits===0;
    if(canStop())return {selected,minimumPeak:true,minimumWaits:true};
    const model=TidyBot.fromPlaytest(board),passes=[];
    for(const trial of solveTrials){
      await yieldToBrowser();
      if(!isCurrent())return null;
      const run={policy:trial.policy,...model.run(trial)};
      passes.push(run);
      if(run.won)selected=bestRoute(board,run,selected,preferPath);
      if(canStop())return {selected,minimumPeak:true,minimumWaits:true};
    }
    const refined=await refineWinningRoute(board,model,selected,isCurrent,{searchMs});
    ({selected}=refined);
    if(!isCurrent())return null;
    const summary=solvePolicies.map((policy,i)=>
      `${['Gỡ 1 lớp','Gỡ theo chuỗi','Thử nhánh'][i]} ${passes.filter(run=>run.policy===policy&&run.won).length}/4`).join(' · ');
    if(selected||!checkpoint)return {...refined,summary,model,runs:passes};
    const paths=[...passes].sort((a,b)=>b.picked-a.picked).map(run=>run.path);
    return {...refined,summary,model,runs:passes,checkpoint:checkpointFor(board,paths)};
  }

  // Exhaust only states reachable by real Playtest clicks under the given tray cap.
  async function searchReplayPeak(start,cap,deadline,isCurrent,maxWaits=Infinity){
    const board=start.copy(),seen=new Map(),path=[];
    const frame=waits=>({progress:board.progress(),items:[...board.room],next:0,waits});
    const stack=[frame(0)];
    let attempts=0,uncertain=false,yieldAt=performance.now()+18;
    while(stack.length){
      const now=performance.now();
      if(now>=deadline||!isCurrent())return {};
      if(now>=yieldAt){
        await yieldToBrowser();
        yieldAt=performance.now()+18;
        continue;
      }
      const state=stack.at(-1);
      if(state.next===state.items.length){
        stack.pop();
        if(stack.length){path.pop();board.restoreProgress(stack.at(-1).progress);}
        continue;
      }
      const uid=state.items[state.next++];
      const waits=state.waits+Number(board.box(board.items[uid].group)<0);
      if(waits>state.waits&&(board.tray.length>=cap||waits>maxWaits))continue;
      if(++attempts>18000)return {};
      const point=board.pointFor(uid);
      if(!point){
        if(!board.covered(uid))uncertain=true;
        continue;
      }
      const move=board.tapAt(...point);
      if(move.j!==uid)uncertain=true;
      if(move.j===uid&&board.peak<=cap){
        if(board.state==='win')return {path:[...path,uid]};
        if(board.state==='playing'){
          const key=JSON.stringify([[...board.room],board.tray,board.next,board.boxes]);
          if(waits<(seen.get(key)??Infinity)){
            seen.set(key,waits);
            path.push(uid);
            stack.push(frame(waits));
            continue;
          }
        }
      }
      board.restoreProgress(state.progress);
    }
    return {exhausted:!uncertain};
  }

  return {analyze, sampleRoutes, solveTrials, bestRoute, betterProof, searchWinningRoute, refineWinningRoute, probeWinningRoute, searchReplayPeak, yieldToBrowser};
})();
