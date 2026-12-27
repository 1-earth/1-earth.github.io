/* Procedural Web Audio — hybrid SFX (no sample files). Unlock on first user gesture. */
(function(){
  const GameAudio={
    master:0.82,mute:false,unlocked:false,ctx:null,masterGain:null,
    engines:new Map(),sirens:new Map(),
    sirenMax:2,
  };

  function ac(){if(!GameAudio.ctx)GameAudio.ctx=new (window.AudioContext||window.webkitAudioContext)();return GameAudio.ctx;}
  function out(){const c=ac();if(!GameAudio.masterGain){GameAudio.masterGain=c.createGain();GameAudio.masterGain.connect(c.destination);}return GameAudio.masterGain;}
  function vol(at,dist,opt){
    const m=GameAudio.mute?0:GameAudio.master*(opt&&opt.vol!=null?opt.vol:1);
    const ref=opt&&opt.ref!=null?opt.ref:320;
    const d=dist!=null?dist:0;
    const att=1/(1+Math.pow(d/ref,1.65)*0.85);
    return Math.max(0,Math.min(1,m*at*att));
  }
  function distCam(x,y,cam){if(!cam)return 0;return Math.hypot((x||0)-cam.x,(y||0)-cam.y);}

  function tone(freq,dur,type,env,pan,gain){
    if(GameAudio.mute||!GameAudio.unlocked)return;
    const c=ac(),t=c.currentTime,d=dur||0.08,g=c.createGain(),o=c.createOscillator();
    o.type=type||'square';o.frequency.setValueAtTime(freq,t);
    const peak=gain!=null?gain:0.12;
    g.gain.setValueAtTime(0.0001,t);
    g.gain.exponentialRampToValueAtTime(Math.max(0.0002,peak),t+0.004);
  g.gain.exponentialRampToValueAtTime(0.0001,t+d);
    o.connect(g);g.connect(out());
    if(pan){const p=c.createStereoPanner();p.pan.value=pan;g.disconnect();g.connect(p);p.connect(out());}
    o.start(t);o.stop(t+d+0.02);
  }
  function noise(dur,env,gain){
    if(GameAudio.mute||!GameAudio.unlocked)return;
    const c=ac(),t=c.currentTime,d=dur||0.1,n=c.createBufferSource(),b=c.createBuffer(1,c.sampleRate*d,c.sampleRate),d0=b.getChannelData(0);
    for(let i=0;i<d0.length;i++)d0[i]=Math.random()*2-1;
    n.buffer=b;const g=c.createGain(),f=c.createBiquadFilter();f.type='lowpass';f.frequency.value=env&&env.lp||2200;
    g.gain.setValueAtTime(gain!=null?gain:0.08,t);g.gain.exponentialRampToValueAtTime(0.0001,t+d);
    n.connect(f);f.connect(g);g.connect(out());n.start(t);n.stop(t+d+0.01);
  }

  const SFX={
    gun(){tone(180+Math.random()*80,0.05,'sawtooth',null,0,0.11);noise(0.04,null,0.06);},
    smg(){tone(220+Math.random()*60,0.03,'square',null,0,0.07);},
    shell(){noise(0.07,null,0.09);tone(90,0.12,'sine',null,0,0.14);},
    rocket(){noise(0.15,null,0.12);tone(60,0.2,'sawtooth',null,0,0.1);},
    hit(){noise(0.03,{lp:1400},0.05);tone(400,0.02,'triangle',null,0,0.04);},
    dent(){tone(120+Math.random()*40,0.06,'triangle',null,0,0.08);noise(0.02,null,0.04);},
    explode(){noise(0.35,{lp:800},0.22);tone(55,0.4,'sine',null,0,0.18);tone(40,0.5,'sawtooth',null,0,0.08);},
    boomFar(){noise(0.2,{lp:600},0.12);tone(70,0.25,'sine',null,0,0.1);},
    horn(){tone(265,0.22,'sawtooth',null,0,0.13);tone(392,0.18,'square',null,0,0.06);},
    honkSoft(){tone(310,0.12,'triangle',null,0,0.09);},
    brake(){noise(0.08,{lp:3000},0.05);},
    skid(){noise(0.12,{lp:1800},0.04);},
    siren(){/* loop handled in step */},
    medic(){/* loop */},
    engine(){/* loop */},
    fire(){noise(0.08,{lp:900},0.03);},
    pedYelp(){tone(520+Math.random()*180,0.09,'sine',null,0,0.05);},
    ui(){tone(660,0.04,'sine',null,0,0.04);},
    interact(){tone(440,0.05,'triangle',null,0,0.05);},
    wanted(){tone(180,0.08,'sawtooth',null,0,0.07);tone(240,0.1,'sawtooth',null,0,0.06);},
    city(){/* bed */},
  };

  GameAudio.unlock=function(){
    if(GameAudio.unlocked)return;
    const c=ac();if(c.state==='suspended')c.resume();
    GameAudio.unlocked=true;
    SFX.ui();
  };
  GameAudio.play=function(id,x,y,cam,opt){
    if(!GameAudio.unlocked||GameAudio.mute)return;
    const d=distCam(x,y,cam);
    const v=vol(1,d,opt);
    if(v<0.008)return;
    const pan=((x||0)-(cam&&cam.x||0))/420; 
    const old=GameAudio.master;GameAudio.master=old*v;
    try{(SFX[id]||SFX.hit)();}finally{GameAudio.master=old;}
  };
  GameAudio.setMaster=function(v){GameAudio.master=Math.max(0,Math.min(1,v));};
  GameAudio.setMute=function(m){GameAudio.mute=!!m;};

  function loopKey(id,vehOrKey){return id+':'+(vehOrKey&&vehOrKey._auId!=null?vehOrKey._auId:(vehOrKey._auId=Math.random()));}

  function startLoop(kind,key,x,y,cam,priority){
    if(!GameAudio.unlocked||GameAudio.mute)return;
    const map=(kind==='siren'||kind==='medic')?GameAudio.sirens:GameAudio.engines;
    const k=loopKey(kind,key);
    if(map.has(k))return;
    if((kind==='siren'||kind==='medic')&&map.size>=GameAudio.sirenMax){
      let worst=null,wd=1e9;
      map.forEach((e,id)=>{if(e.dist>wd){wd=e.dist;worst=id;}});
      if(worst&&priority< (map.get(worst).priority||0))return;
      if(worst)stopLoop(kind,keyFromId(worst));
    }
    const c=ac(),t=c.currentTime,g=c.createGain();g.gain.value=0.0001;g.connect(out());
    const o1=c.createOscillator(),o2=c.createOscillator();
    o1.type='triangle';o2.type='sine';
    if(kind==='siren'){o1.frequency.value=720;o2.frequency.value=540;}
    else if(kind==='medic'){o1.frequency.value=620;o2.frequency.value=480;}
    else{o1.frequency.value=80;o2.frequency.value=120;}
    o1.connect(g);o2.connect(g);
    o1.start(t);o2.start(t);
    map.set(k,{o1,o2,g,x,y,dist:distCam(x,y,cam),priority:priority||0,kind,phase:0});
  }
  function keyFromId(id){return id.split(':')[1];}
  function stopLoop(kind,key){
    const map=(kind==='siren'||kind==='medic')?GameAudio.sirens:GameAudio.engines;
    const k=loopKey(kind,key);
    const e=map.get(k);
    if(!e)return;
    try{e.o1.stop();e.o2.stop();}catch(_){}
    map.delete(k);
  }

  GameAudio.engineFor=function(v,sp,x,y,cam){
    if(!v||GameAudio.mute||!GameAudio.unlocked)return;
    const k=loopKey('eng',v);
    if(sp<4){stopLoop('eng',v);return;}
    if(!GameAudio.engines.has(k))startLoop('eng',v,x,y,cam,0);
    const e=GameAudio.engines.get(k);if(!e)return;
    e.x=x;e.y=y;e.dist=distCam(x,y,cam);
    const f=60+sp*2.2;
    e.o1.frequency.setTargetAtTime(f,ac().currentTime,0.08);
    e.o2.frequency.setTargetAtTime(f*1.5,ac().currentTime,0.08);
    const g=vol(0.14,sp>30?distCam(x,y,cam):distCam(x,y,cam)*1.1,{ref:280});
    e.g.gain.setTargetAtTime(Math.max(0.0001,g),ac().currentTime,0.05);
  };
  GameAudio.stopEngine=function(v){stopLoop('eng',v);};

  GameAudio.sirenFor=function(v,x,y,cam,priority){
    if(!v||GameAudio.mute||!GameAudio.unlocked){stopLoop('siren',v);return;}
    startLoop('siren',v,x,y,cam,priority||0);
    const k=loopKey('siren',v),e=GameAudio.sirens.get(k);if(!e)return;
    e.x=x;e.y=y;e.dist=distCam(x,y,cam);e.priority=priority||0;
    e.phase+=0.22;const wobble=Math.sin(e.phase)*180+820;
    e.o1.frequency.setTargetAtTime(wobble,ac().currentTime,0.04);
    e.o2.frequency.setTargetAtTime(wobble*0.78,ac().currentTime,0.04);
    const g=vol(0.16,e.dist,{ref:400});
    e.g.gain.setTargetAtTime(Math.max(0.0001,g),ac().currentTime,0.06);
  };
  GameAudio.medicFor=function(v,x,y,cam,priority){
    if(!v||GameAudio.mute||!GameAudio.unlocked){stopLoop('medic',v);return;}
    startLoop('medic',v,x,y,cam,(priority||0)+0.5);
    const k=loopKey('medic',v),e=GameAudio.sirens.get(k);if(!e)return;
    e.x=x;e.y=y;e.dist=distCam(x,y,cam);
    const g=vol(0.14,e.dist,{ref:380});
    e.g.gain.setTargetAtTime(Math.max(0.0001,g),ac().currentTime,0.06);
  };
  GameAudio.stopSiren=function(v){stopLoop('siren',v);stopLoop('medic',v);};

  GameAudio.step=function(dt,cam){
    if(!GameAudio.unlocked)return;
    const c=ac();if(c.state==='suspended')return;
    GameAudio.sirens.forEach((e,k)=>{
      e.phase+=dt*9;
      const w=820+Math.sin(e.phase)*200;
      e.o1.frequency.setTargetAtTime(w,c.currentTime,0.02);
      const g=vol(0.15,e.dist,{ref:400});
      e.g.gain.setTargetAtTime(Math.max(0.0001,g),c.currentTime,0.04);
    });
    GameAudio.engines.forEach((e)=>{
      const g=vol(0.12,e.dist,{ref:260});
      e.g.gain.setTargetAtTime(Math.max(0.0001,g),c.currentTime,0.06);
    });
  };

  GameAudio.cleanupVeh=function(v){
    GameAudio.stopEngine(v);
    GameAudio.stopSiren(v);
  };

  window.GameAudio=GameAudio;
})();