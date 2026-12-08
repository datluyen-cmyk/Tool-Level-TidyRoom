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
    const scan=async(docs,mode,force=false)=>{
      const targets=new Map();
      for(const doc of docs){
        targets.set(Offline.artURL(doc.background.asset,mode),{asset:doc.background.asset});
        for(const {asset} of doc.items)targets.set(Offline.artURL(asset,mode),{asset,png:true});
      }
      const entries=[...targets.entries()],previous=modes[mode],next=new Map();
      const read=fileReader(root);
      let filesChanged=false,alphaChanged=false,index=0;
      await Promise.all(Array.from({length:Math.min(concurrency,entries.length)},async()=>{
        while(index<entries.length){
          const [url,{asset,png}]=entries[index++];
          const old=previous.get(url);
          const originalUrl=Offline.artURL(asset,'original');
          let actualUrl=url;
          let file=await read(fromUrl(url));
          if(!file&&url!==originalUrl){
            actualUrl=originalUrl;
            file=await read(fromUrl(originalUrl));
          }
          const stamp=file?[actualUrl,file.size,file.lastModified].join(':'):'missing';
          if(!force&&old?.stamp===stamp){
            next.set(url,old);
            continue;
          }
          const currentMask=png&&file?await decodePng(file,asset,mode):null;
          if(old&&old.stamp!==stamp)filesChanged=true;
          if(old?.mask?.unityKey!==currentMask?.unityKey)alphaChanged=true;
          next.set(url,{stamp,mask:currentMask});
        }
      }));
      return {filesChanged,alphaChanged,apply:()=>{
        // Keep file fingerprints for recently opened packs and both art choices.
        for(const [url,record] of next)previous.set(url,record);
      }};
    };
    return {root,mask,scan};
  }

  return {open,create,fileReader};
})();
