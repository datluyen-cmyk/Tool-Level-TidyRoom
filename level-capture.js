const TidyLevelCapture=(()=>{
  const boosterRoot='./Art/BoosterHUD/';
  const fontName='Level Capture Rubik';

  function frameSize(format,background){
    if(format==='9x20')return {width:1080,height:2400};
    if(format!=='normal')return {width:1080,height:1920};
    const ratio=Math.min(1,2400/Math.max(background.width,background.height));
    return {width:Math.max(1,Math.round(background.width*ratio)),
      height:Math.max(1,Math.round(background.height*ratio))};
  }

  async function loadHud(hud,read){
    if(hud!=='full')return null;
    const images=new Map();
    let face;
    const release=()=>{
      for(const image of images.values())image.close();
      if(face)document.fonts.delete(face);
    };
    try{
      const assets=[...UnityBoxHUD.captureAssets,...UnityBoosterHUD.captureAssets];
      const results=await Promise.allSettled(assets.map(async url=>{
        const file=await read(url);
        if(!file)throw Error('Thiếu ảnh UI '+url.slice(2));
        images.set(url,await createImageBitmap(file));
      }));
      const failed=results.find(result=>result.status==='rejected');
      if(failed)throw failed.reason;
      const font=await read(boosterRoot+'Rubik-Bold.ttf');
      if(!font)throw Error('Thiếu font Rubik trong thư mục Art/BoosterHUD.');
      face=await new FontFace(fontName,await font.arrayBuffer()).load();
      document.fonts.add(face);
      return {images,release};
    }catch(error){release();throw error;}
  }

  function drawFullHud(context,frame,level,sprites,hud,number,banner){
    const {images}=hud;
    UnityBoxHUD.drawOpening(context,frame,level,sprites,images,fontName);
    UnityBoosterHUD.paint(context,frame,number,banner,false,(name,bounds,contain=true)=>{
      const image=images.get(boosterRoot+name);
      const {left,top,width,height}=bounds;
      if(!contain){context.drawImage(image,left,top,width,height);return;}
      const scale=Math.min(width/image.width,height/image.height);
      const w=image.width*scale,h=image.height*scale;
      context.drawImage(image,left+(width-w)/2,top+(height-h)/2,w,h);
    },fontName);
  }

  async function readImage(asset,mode,read){
    const urls=new Set([Offline.artURL(asset,mode),Offline.artURL(asset,'original')]);
    for(const url of urls){
      const file=await read(url);
      if(!file)continue;
      try{return await createImageBitmap(file);}
      catch(error){
        if(error.name!=='InvalidStateError')throw error;
      }
    }
    throw Error('Không đọc được ảnh '+asset);
  }

  function drawOpeningHud(context,level,bitmaps,frame){
    const orders=level.boxes.slice(0,2);
    if(!orders.length)return;
    const width=1080,scale=Math.min(frame.width/width,frame.height/1920);
    context.save();
    context.translate((frame.width-width*scale)/2,0);
    context.scale(scale,scale);
    const cardWidth=302,cardHeight=96,gap=14,top=27;
    const left=(width-(orders.length*cardWidth+(orders.length-1)*gap))/2;
    context.fillStyle='#fff7e7';
    orders.forEach((order,index)=>{
      const x=left+index*(cardWidth+gap);
      context.beginPath();context.roundRect(x,top,cardWidth,cardHeight,15);context.fill();
      const item=level.items.find(it=>it.group===order.group);
      const icon=item&&bitmaps.get(item.asset);
      if(icon){
        const scale=Math.min(65/icon.width,65/icon.height);
        const w=icon.width*scale,h=icon.height*scale;
        context.drawImage(icon,x+45-w/2,top+cardHeight/2-h/2,w,h);
      }
      context.save();
      context.fillStyle='#20352b';
      context.textBaseline='middle';
      context.font='700 27px "Segoe UI", sans-serif';
      context.fillText(order.label,x+89,top+32,cardWidth-103);
      context.font='23px "Segoe UI", sans-serif';
      context.fillText('0/'+order.count,x+89,top+65);
      context.restore();
    });
    context.fillStyle='#d0dfd0';
    for(let i=0;i<5;i++){
      context.beginPath();context.roundRect(width/2-123+i*50,top+cardHeight+10,46,46,9);context.fill();
    }
    context.restore();
  }

  function png(canvas){
    return new Promise((resolve,reject)=>canvas.toBlob(blob=>{
      if(blob)resolve(blob);
      else reject(Error('Không tạo được ảnh PNG.'));
    },'image/png'));
  }

  async function takePair(level,mode,read,{format='9x16',hud='basic',hudArt,number=1,banner=false}={}){
    const bg=level.background,{width,height}=frameSize(format,bg);
    const canvas=document.createElement('canvas');
    canvas.width=width;canvas.height=height;
    const context=canvas.getContext('2d',{alpha:false});
    context.imageSmoothingQuality='high';
    const bitmaps=new Map();
    const assets=[...new Set([bg.asset,...level.items.map(({asset})=>asset)])];
    try{
      // Decode a few images at a time and release their memory after this level.
      for(let i=0;i<assets.length;i+=8){
        const results=await Promise.allSettled(assets.slice(i,i+8).map(async asset=>{
          bitmaps.set(asset,await readImage(asset,mode,read));
        }));
        const failed=results.find(result=>result.status==='rejected');
        if(failed)throw failed.reason;
      }
      const {referenceAspect,referenceHeight}=UnityBoosterHUD;
      const hudWidth=Math.min(width,height*referenceAspect),hudHeight=hudWidth/referenceAspect;
      const frame={width:hudWidth,height:hudHeight,scale:hudHeight/referenceHeight,
        left:(width-hudWidth)/2,top:0,cx:width/2,bottom:height};
      const {s}=UnityBoosterHUD.camera({width,height,scale:format==='normal'?0:height/referenceHeight},
        bg,{zoom:1,dx:0,dy:0},true);
      const bw=bg.width*s,bh=bg.height*s;
      context.drawImage(bitmaps.get(bg.asset),(width-bw)/2,(height-bh)/2,bw,bh);
      const ending=await png(canvas);
      for(const it of TidyGame.sorted(level.items)){
        const w=it.width*s,h=it.height*s;
        context.save();
        context.translate(width/2+it.x*s,height/2-it.y*s);
        context.rotate(-it.angle*Math.PI/180);
        context.scale(it.scaleX,it.scaleY);
        context.drawImage(bitmaps.get(it.asset),-w/2,-h/2,w,h);
        context.restore();
      }
      if(hud==='basic')drawOpeningHud(context,level,bitmaps,{width,height});
      if(hud==='full'){
        // Use the output as the clip area and keep controls inside its shorter dimension.
        drawFullHud(context,{...frame,left:0,width,height},level,bitmaps,hudArt,number,banner);
      }
      return {start:await png(canvas),ending};
    }finally{
      for(const bitmap of bitmaps.values())bitmap.close();
      canvas.width=0;canvas.height=0;
    }
  }

  return {takePair,loadHud};
})();
