const TidyUnityPack = (() => {
  const levelName=/^Level_([1-9]\d{0,8})( Hard)?\.json$/;

  function positions(mode, range, size, current) {
    if (mode==='all')return Array.from({length:size},(_,i)=>i);
    if (mode==='current'&&current>=0&&current<size)return [current];
    const selected=new Set();
    for(const segment of range.trim().split(/[,;\n]+/)){
      const match=/^(\d+)(?:\s*[-–]\s*(\d+))?$/.exec(segment.trim());
      if(!match)throw Error('Nhập số màn hoặc khoảng, ví dụ 1-10, 15, 20-23.');
      const first=Number(match[1]),last=Number(match[2]??match[1]);
      if(first<1||last<first||last>size)throw Error(`Số màn phải từ 1 đến ${size}, với khoảng tăng dần.`);
      for(let n=first;n<=last;n++)selected.add(n-1);
    }
    return [...selected].sort((a,b)=>a-b);
  }

  function indexEntries(levels, template) {
    const proposed=levels.map((doc,i)=>levelName.exec(template?.[i]?.file?.split('/').at(-1)??doc.origin?.unityFilename??''));
    const frequency=new Map();
    for(const match of proposed)if(match)frequency.set(match[1],(frequency.get(match[1])??0)+1);
    const used=new Set([...frequency].filter(([,count])=>count===1).map(([number])=>Number(number)));
    let next=1;
    return levels.map((doc,i)=>{
      const match=proposed[i],hard=!!match?.[2];
      let number;
      if(match&&frequency.get(match[1])===1)number=Number(match[1]);
      else {
        number=i+1;
        if(used.has(number)){
          while(used.has(next))next++;
          number=next;
        }
        used.add(number);
      }
      return {key:doc.key,label:template?.[i]?.label??`${String(number).padStart(3,'0')} · ${doc.name}${hard?' · Hard':''}`,
        source:doc.rule==='strict'?'Happy':'RoomSort',file:`Levels/Level_${number}${hard?' Hard':''}.json`,
        review:template?.[i]?.review??hard};
    });
  }

  function indexNewArt(files) {
    const assets=new Map();
    for(const file of files){
      const parts=file.webkitRelativePath.split('/');
      const [root,kind,name]=parts.slice(-3);
      const isNew=parts.at(-4)==='New'&&(parts.length===4||parts.at(-5)==='Art');
      if(isNew&&root==='RoomSortOffline'&&['Items','Rooms'].includes(kind)&&/\.(png|jpe?g|webp)$/i.test(name)){
        const key=`Art/RoomSortOffline/${kind}/${name}`;
        if(assets.has(key))throw Error(`Thư mục có hai ảnh trùng đường dẫn ${key}.`);
        assets.set(key,file);
      }
    }
    if(!assets.size)throw Error('Chọn thư mục Art/New của tool, có RoomSortOffline/Items và Rooms.');
    return assets;
  }

  function prepare(levels, selected, template, newArt) {
    const index=indexEntries(levels,template),assets=new Map(),missing=new Set();
    const entries=selected.map(i=>{
      const doc=levels[i];
      try{Offline.validate(doc,true);}
      catch(error){throw Error(`Màn ${i+1} · ${doc.name}. ${error.message}`);}
      if(newArt){
        for(const path of Offline.unityAssetPaths(doc)){
          if(newArt.has(path))assets.set(path,newArt.get(path));
          else missing.add(path);
        }
      }
      return {entry:index[i],doc};
    });
    if(missing.size){
      const examples=[...missing].slice(0,5).join(', ');
      throw Error(`Thiếu ${missing.size} ảnh trong Art/New. ${examples}${missing.size>5?'…':''}`);
    }
    return {name:`Tidy Room Unity - ${entries.length} level${newArt?' with Art':''}`,entries,assets};
  }

  const manifest=plan=>Offline.formatJson({levels:plan.entries.map(row=>row.entry)})+'\n';
  const unityJson=doc=>Offline.formatJson(Offline.unity(doc))+'\n';

  async function writeFolder(destination,plan,onProgress) {
    const names=new Set();
    for await(const name of destination.keys())names.add(name.toLowerCase());
    let name=destination.name,root=destination;
    if(['index.json','levels','art'].some(path=>names.has(path))){
      let child=plan.name;
      for(let i=2;names.has(child.toLowerCase());i++)child=`${plan.name} (${i})`;
      root=await destination.getDirectoryHandle(child,{create:true});
      name=`${destination.name}/${child}`;
    }
    const dirs=new Map([['',Promise.resolve(root)]]);
    const folder=path=>{
      if(!dirs.has(path)){
        const slash=path.lastIndexOf('/'),sub=path.slice(slash+1);
        dirs.set(path,folder(slash<0?'':path.slice(0,slash)).then(dir=>dir.getDirectoryHandle(sub,{create:true})));
      }
      return dirs.get(path);
    };
    const total=plan.entries.length+plan.assets.size+1;
    let done=0;
    const write=async(path,data)=>{
      const slash=path.lastIndexOf('/'),dir=await folder(slash<0?'':path.slice(0,slash));
      const file=await dir.getFileHandle(path.slice(slash+1),{create:true});
      const writable=await file.createWritable();
      try{
        await writable.write(data);
        await writable.close();
      }catch(error){await writable.abort().catch(()=>{});throw error;}
      onProgress(++done,total);
    };
    try{
      for(const {entry,doc} of plan.entries)await write(entry.file,unityJson(doc));
      const assets=[...plan.assets];
      for(let i=0;i<assets.length;i+=6){
        const results=await Promise.allSettled(assets.slice(i,i+6).map(([path,data])=>write(path,data)));
        const failure=results.find(result=>result.status==='rejected');
        if(failure)throw failure.reason;
      }
      await write('index.json',manifest(plan));
    }catch(error){throw Error(`Chưa ghi xong thư mục ${name}. ${error.message}`);}
    return name;
  }

  async function makeZip(plan,onProgress) {
    const zip=new JSZip();
    for(const {entry,doc} of plan.entries)zip.file(entry.file,unityJson(doc),{compression:'DEFLATE'});
    for(const [path,file] of plan.assets)zip.file(path,file);
    zip.file('index.json',manifest(plan),{compression:'DEFLATE'});
    return zip.generateAsync({type:'blob',streamFiles:true},state=>onProgress(Math.floor(state.percent),100));
  }

  return {positions,indexNewArt,prepare,writeFolder,makeZip};
})();
