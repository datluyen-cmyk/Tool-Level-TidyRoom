const TidyLiveArt=(()=>{
  const concurrency=6;
  const missing=error=>error.name==='NotFoundError'||error.name==='TypeMismatchError';
  const fromUrl=url=>url.slice('./Art/'.length).split('/').map(decodeURIComponent);

  async function open(directory){
    try{
      const root=directory.name==='Art'?directory:await directory.getDirectoryHandle('Art');
      await Promise.all(['New','Original'].map(async mode=>{
        const folder=await root.getDirectoryHandle(mode);
        const assets=await folder.getDirectoryHandle('RoomSortOffline');
        await assets.getDirectoryHandle('Items');
      }));
      return root;
    }catch(error){
      if(!missing(error))throw error;
      throw Error('Chọn thư mục Art của tool, nơi có cả New và Original.');
    }
  }

  function fileReader(root){
    const directories=new Map([['',Promise.resolve(root)]]);
    function folderAt(parts){
      const key=parts.join('/');
      if(!directories.has(key)){
        directories.set(key,folderAt(parts.slice(0,-1)).then(folder=>folder.getDirectoryHandle(parts.at(-1))));
      }
      return directories.get(key);
    }
    return async parts=>{
      try{
        const folder=await folderAt(parts.slice(0,-1));
        return await (await folder.getFileHandle(parts.at(-1))).getFile();
      }catch(error){
        if(!missing(error))throw error;
        return null;
      }
    };
  }

  const dimension=(w,h)=>w+'×'+h;
  function hash(bytes){
    let a=2166136261,b=0x9e3779b9;
    for(const value of bytes){
      a=Math.imul(a^value,16777619);
      b=Math.imul(b^value,0x85ebca6b);
    }
    return (a>>>0).toString(36)+':'+(b>>>0).toString(36);
  }

  async function decodePng(file,asset,mode){
    const bitmap=await createImageBitmap(file);
    const {width,height}=bitmap;
    try{
      const canvas=document.createElement('canvas');
      canvas.width=width;canvas.height=height;
      const context=canvas.getContext('2d',{willReadFrequently:true});
      context.drawImage(bitmap,0,0);
      const rgba=context.getImageData(0,0,width,height).data;
      const baked=await Offline.previewUnityShape(asset,mode).catch(()=>null);
      const pixels=baked?.unityPixels;
      let equalsBaked=pixels?.width===width&&pixels.height===height;
      const bytes=new Uint8Array(width*height);
      for(let y=0;y<height;y++){
        const src=(height-y-1)*width,dst=y*width;
        for(let x=0;x<width;x++){
          const value=rgba[(src+x)*4+3];
          bytes[dst+x]=value;
          if(equalsBaked&&pixels.alpha(x,y)!==value)equalsBaked=false;
        }
      }
      if(equalsBaked)return null;
      const factor=Math.min(1,40/Math.max(width,height));
      const maskW=Math.max(1,Math.round(width*factor)),maskH=Math.max(1,Math.round(height*factor));
      canvas.width=maskW;canvas.height=maskH;
      context.imageSmoothingQuality='high';
      context.drawImage(bitmap,0,0,maskW,maskH);
      const thumbnail=context.getImageData(0,0,maskW,maskH).data;
      const alpha=new Uint8Array(maskW*maskH);
      for(let i=0;i<alpha.length;i++)alpha[i]=Number(thumbnail[i*4+3]>32);
      const tapKey=dimension(maskW,maskH)+':'+hash(alpha);
      const unityKey=tapKey+'/'+dimension(width,height)+':'+hash(bytes);
      return {shape:{maskW,maskH,alpha,artAlpha:true,unityPixels:UnityCoverage.alphaPixels(width,height,bytes)},tapKey,unityKey};
    }finally{bitmap.close();}
  }

  function create(root){
    const modes={new:new Map(),original:new Map()};
    const mask=(asset,mode)=>modes[mode].get(Offline.artURL(asset,mode))?.mask;
    function imageURL(asset,mode){
      const record=modes[mode].get(Offline.artURL(asset,mode));
      if(record?.file)return record.imageURL??=URL.createObjectURL(record.file);
    }
    function dispose(){
      for(const records of Object.values(modes))for(const record of records.values()){
        if(record.imageURL)URL.revokeObjectURL(record.imageURL);
      }
    }
    const scan=async(docs,mode,force=false,customArt=[])=>{
      const targets=new Map();
      for(const doc of docs){
        targets.set(Offline.artURL(doc.background.asset,mode),{asset:doc.background.asset});
        for(const {asset} of doc.items)targets.set(Offline.artURL(asset,mode),{asset,png:true});
      }
      for(const row of customArt)targets.set(Offline.artURL(row.path,mode),{asset:row.path,png:row.group!==undefined});
      const entries=[...targets.entries()],previous=modes[mode],next=new Map();
      const read=fileReader(root);
      let filesChanged=false,alphaChanged=false,index=0;
      await Promise.all(Array.from({length:Math.min(concurrency,entries.length)},async()=>{
        while(index<entries.length){
          const [url,{asset,png}]=entries[index++];
          const old=previous.get(url);
          const custom=Offline.isCustomArt(asset);
          let file,actualUrl;
          for(const candidate of Offline.artURLs(asset,mode)){
            file=await read(fromUrl(candidate));
            if(file){actualUrl=candidate;break;}
          }
          const stamp=file?[actualUrl,file.size,file.lastModified].join(':'):'missing';
          if(!force&&old?.stamp===stamp){
            next.set(url,old);
            continue;
          }
          const currentMask=png&&file?await decodePng(file,asset,mode):null;
          if((old||custom&&file)&&old?.stamp!==stamp)filesChanged=true;
          if(old?.mask?.unityKey!==currentMask?.unityKey)alphaChanged=true;
          next.set(url,{stamp,mask:currentMask,file:custom?file:null});
        }
      }));
      return {filesChanged,alphaChanged,apply:()=>{
        // Keep file fingerprints for recently opened packs and both art choices.
        for(const [url,record] of next){
          const old=previous.get(url);
          if(old!==record&&old?.imageURL)URL.revokeObjectURL(old.imageURL);
          previous.set(url,record);
        }
      }};
    };
    return {root,mask,imageURL,dispose,scan};
  }

  const imageFile=/\.(png|jpe?g|webp)$/i;
  // Files in Art/{Original,New}/RoomSortOffline/{Items,Rooms} whose name the catalog does not know yet.
  async function listNew(root,known){
    const found=new Map();
    for(const mode of ['Original','New']){
      for(const kind of ['Items','Rooms']){
        let folder;
        try{
          const assets=await (await root.getDirectoryHandle(mode)).getDirectoryHandle('RoomSortOffline');
          folder=await assets.getDirectoryHandle(kind);
        }catch(error){
          if(!missing(error))throw error;
          continue;
        }
        for await(const [name,handle] of folder.entries()){
          if(handle.kind!=='file'||!imageFile.test(name)||known.has(name.toLowerCase()))continue;
          const key=kind+'/'+name.toLowerCase();
          const entry=found.get(key)??{kind,name,sources:[],handles:{}};
          entry.sources.push(mode);
          entry.handles[mode]=handle;
          found.set(key,entry);
        }
      }
    }
    return [...found.values()].sort((a,b)=>a.name.localeCompare(b.name,'vi',{numeric:true}));
  }

  // Pixel size, plus the 40px silhouette mask the catalog stores for items.
  async function measure(file,withMask){
    const bitmap=await createImageBitmap(file);
    try{
      const {width,height}=bitmap;
      if(!withMask)return {w:width,h:height};
      const factor=Math.min(1,40/Math.max(width,height));
      const maskW=Math.max(1,Math.round(width*factor)),maskH=Math.max(1,Math.round(height*factor));
      const canvas=document.createElement('canvas');
      canvas.width=maskW;canvas.height=maskH;
      const context=canvas.getContext('2d',{willReadFrequently:true});
      context.imageSmoothingQuality='high';
      context.drawImage(bitmap,0,0,maskW,maskH);
      const pixels=context.getImageData(0,0,maskW,maskH).data;
      const bytes=new Uint8Array(Math.ceil(maskW*maskH/8));
      for(let i=0;i<maskW*maskH;i++)if(pixels[i*4+3]>32)bytes[i>>3]|=1<<(i&7);
      let binary='';
      for(const byte of bytes)binary+=String.fromCharCode(byte);
      return {w:width,h:height,maskW,maskH,bits:btoa(binary)};
    }finally{bitmap.close();}
  }

  return {open,create,fileReader,listNew,measure};
})();
