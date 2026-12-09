(() => {
  'use strict';

  // Gameplay.unity and UI_Gameplay.prefab both use 1080×2400 / Match Height.
  const referenceHeight=2400, referenceAspect=1080/referenceHeight;
  // BannerSafeArea's phone settings at the reference resolution and fallback DPI.
  const bannerHeight=50*420/160;
  const buttons=[
    {name:'Vacuum',offset:-421,unlock:3,icon:'NewBooster_Icon_Vaccum.png'},
    {name:'Clear',offset:405,unlock:6,icon:'NewBooster_Icon_Clear.png'}
  ];
  const assets='./Art/BoosterHUD/';
  const face=new FontFace('Booster Rubik','url("./Art/BoosterHUD/Rubik-Bold.ttf")');
  let fontLoad;
  const images=new Map();

  function frame(w,h,aspect=referenceAspect){
    const height=Math.min(h-16,(w-16)/aspect);
    if(height<=0)return null;
    const width=height*aspect;
    return {left:(w-width)/2,top:(h-height)/2,width,height,cx:w/2,bottom:(h+height)/2,scale:height/referenceHeight};
  }

  function camera(screen,bg,view,play){
    const {width,height,scale}=screen;
    // MapViewport stretches to the screen. The board starts centred at cover zoom, with a minimum of 1.
    const base=Math.max(scale,width/bg.width,height/bg.height);
    const zoom=play?Math.max(1,Math.min(Math.max(1,2.5*scale/base),view.zoom)):view.zoom;
    const s=base*zoom;
    const clamp=(offset,limit)=>Math.max(-limit,Math.min(limit,offset));
    return {base,zoom,s,
      dx:play?clamp(view.dx,Math.max(0,(bg.width*s-width)/2)):view.dx,
      dy:play?clamp(view.dy,Math.max(0,(bg.height*s-height)/2)):view.dy};
  }

  const contains=({left,top,width,height},x,y)=>x>=left&&x<=left+width&&y>=top&&y<=top+height;
  const rect=(left,top,width,height)=>({left,top,width,height});

  function layout(levelNumber,banner){
    const y=-180-(banner?bannerHeight:0);
    return buttons.map(button=>{
      const x=button.offset;
      return {...button,x,y,locked:levelNumber<button.unlock,
        hit:rect(x-88,y-88,176,176),badge:rect(x+98.5-72,y-64-28,72,56)};
    });
  }

  function at(screen,levelNumber,banner,sx,sy){
    if(!screen||!contains(screen,sx,sy))return null;
    const x=(sx-screen.cx)/screen.scale,y=(sy-screen.bottom)/screen.scale;
    return layout(levelNumber,banner).find(button=>contains(button.hit,x,y)||
      (!button.locked&&contains(button.badge,x,y)))??null;
  }

  function sprite(context,file,{left,top,width,height},redraw,preserveAspect=true){
    if(!images.has(file)){
      const image=new Image();
      image.onload=redraw;
      image.src=assets+file;
      images.set(file,image);
    }
    const image=images.get(file);
    if(!image.naturalWidth)return;
    if(preserveAspect){
      const ratio=Math.min(width/image.naturalWidth,height/image.naturalHeight);
      const w=image.naturalWidth*ratio,h=image.naturalHeight*ratio;
      context.drawImage(image,left+(width-w)/2,top+(height-h)/2,w,h);
    }else context.drawImage(image,left,top,width,height);
  }

  function draw(context,screen,levelNumber,banner,showHits,redraw){
    if(!fontLoad){
      document.fonts.add(face);
      fontLoad=face.load().then(redraw,()=>{});
    }
    paint(context,screen,levelNumber,banner,showHits,
      (file,bounds,contain)=>sprite(context,file,bounds,redraw,contain),'Booster Rubik');
  }

  function paint(context,screen,levelNumber,banner,showHits,drawSprite,font){
    context.save();
    context.beginPath();context.rect(screen.left,screen.top,screen.width,screen.height);context.clip();
    context.translate(screen.cx,screen.bottom);context.scale(screen.scale,screen.scale);
    context.textAlign='center';context.textBaseline='middle';
    if(banner){
      const width=screen.width/screen.scale;
      context.fillStyle='#242828';context.fillRect(-width/2,-bannerHeight,width,bannerHeight);
      context.font=`36px "${font}", sans-serif`;context.fillStyle='#e8eeea';
      context.fillText('Banner',0,-bannerHeight/2);
    }
    for(const {x,y,icon,unlock,locked,hit,badge} of layout(levelNumber,banner)){
      drawSprite('ingame_button_booster.png',rect(x-81,y-81,162,162));
      context.fillStyle='#fff';
      if(locked){
        drawSprite('ingame_icon_locked_booster.png',rect(x-28,y-43,66,76));
        context.font=`45px "${font}", sans-serif`;
        context.fillStyle='#7e6242';context.fillText('Lv.'+unlock,x+2,y+73.5);
        context.fillStyle='#fff';context.fillText('Lv.'+unlock,x,y+71.5);
      }else{
        drawSprite(icon,rect(x-72,y-72,144,144));
        drawSprite('ingame_icon_notice.png',badge,false);
        context.font=`48px "${font}", sans-serif`;context.fillText('+',badge.left+badge.width/2,y-64);
      }
      if(showHits){
        context.strokeStyle='#ffe179';context.lineWidth=1.5/screen.scale;
        context.setLineDash([4/screen.scale,3/screen.scale]);
        context.strokeRect(hit.left,hit.top,hit.width,hit.height);
        if(!locked)context.strokeRect(badge.left,badge.top,badge.width,badge.height);
      }
    }
    context.restore();
  }

  const captureAssets=['ingame_button_booster.png','ingame_icon_locked_booster.png','ingame_icon_notice.png',
    ...buttons.map(button=>button.icon)].map(file=>assets+file);

  window.UnityBoosterHUD={frame,camera,contains,at,draw,paint,bannerHeight,referenceHeight,referenceAspect,captureAssets};
})();
