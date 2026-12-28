/* Ambient city life: NPC pursuit, taxi drop-off, ped routines/reactions, traffic honk chain. */
(function(){
  const AMBIENT_CFG={
    pursuitMinGap:75,
    pursuitRollEvery:28,
    pursuitChance:0.22,
    pursuitMaxDist:300,
    pursuitPolice:2,
    taxiMinGap:55,
    taxiRollEvery:22,
    taxiChance:0.28,
    taxiTimeout:22,
    honkHitMin:22,
    honkPileMinCars:3,
    honkRadius:38,
    pedRoutineChance:0.26,
    lookBeforeFlee:0.55,
    sitZonesMax:120,
  };

  let B=null;
  const st={
    pursuit:null,
    taxiT:0,
    pursuitT:0,
    sitZones:[],
    honkRipple:0,
  };

  function bind(api){B=api;}

  function nearCam(x,y,r){return Math.hypot(x-B.cam.x,y-B.cam.y)<r;}

  function buildSitZones(){
    st.sitZones=[];
    if(!B||!B.CITYA)return;
    for(const s of B.parkSpots||[]){
      if(s.x!=null)st.sitZones.push({x:s.x,y:s.y,a:s.a||0,kind:'park'});
    }
    if(B.CITY&&B.CITY.prefabs){
      for(const p of B.CITY.prefabs){
        if(p.t==='park'||p.t==='mall'){
          const x=(p.x0+p.x1)/2,y=(p.y0+p.y1)/2;
          st.sitZones.push({x,y,a:0,kind:'prefab'});
        }
      }
    }
    const cells=B.CITYA.roadCells||[];
    for(let k=0;k<cells.length&&st.sitZones.length<AMBIENT_CFG.sitZonesMax;k+=17){
      const x=cells[k]*4+2+(Math.random()*3-1.5),y=cells[k+1]*4+2+(Math.random()*3-1.5);
      if(B.cityRoadAt(x,y))st.sitZones.push({x,y,a:Math.random()*6.28,kind:'sidewalk'});
    }
  }

  function pedAlert(x,y,kind,r,opt){
    if(!B)return;
    const R=r||55,look=AMBIENT_CFG.lookBeforeFlee;
    for(const p of B.people){
      if(p.player||p.cop||p.veh||p.dead||p.gone)continue;
      const d=Math.hypot(p.x-x,p.y-y);if(d>R)continue;
      if(kind==='siren'||kind==='honk'){
        p.lookT=B.getT()+look;p.lookX=x;p.lookY=y;
        if(kind==='siren'&&d<30)p.lookT=B.getT()+look*1.2;
      }
      if(kind==='crash'||kind==='pursuit'||kind==='explode'){
        p.lookT=B.getT()+look*0.85;p.lookX=x;p.lookY=y;
        if(d<R*0.55){
          p.flee=Math.max(p.flee||0,kind==='pursuit'?6:4);
          p.fx=x;p.fy=y;
          if(window.GameAudio)GameAudio.play('pedYelp',p.x,p.y,B.cam);
        }
      }
    }
  }

  function maybeRoutine(p){
    if(p.player||p.cop||p.criminal) return;
    if(Math.random()>AMBIENT_CFG.pedRoutineChance)return;
    const r=Math.random();
    if(r<0.22){p.routine='wait';p.waitT=B.getT()+2+Math.random()*5;return;}
    if(r<0.38&&st.sitZones.length){
      const z=st.sitZones[Math.floor(Math.random()*st.sitZones.length)];
      if(Math.hypot(z.x-p.x,z.y-p.y)<90){p.routine='sit';p.sitX=z.x;p.sitY=z.y;p.sitT=B.getT()+4+Math.random()*8;return;}
    }
    if(r<0.5){p.routine='social';p.socialT=B.getT()+5+Math.random()*6;p.sp=0;return;}
  }

  function stepPedAmbient(p,i,dt){
    if(p.player||p.cop||p.dead||(B.pedRagdollOn&&B.pedRagdollOn(p)))return false;
    if(p.lookT>B.getT()){
      const a=Math.atan2(p.lookY-p.y,p.lookX-p.x);
      p.a+=B.angDiff(a,p.a)*Math.min(1,dt*8);
      p.sp=Math.min(p.sp||0,2);
      return p.flee<=0;
    }
    if(p.flee>0)return false;
    if(p.routine==='wait'){
      p.sp=0;if(B.getT()>(p.waitT||0)){p.routine=null;return false;}
      return true;
    }
    if(p.routine==='sit'){
      if(Math.hypot(p.sitX-p.x,p.sitY-p.y)>3){
        return false;
      }
      p.sp=0;p.a+=dt*0.4;
      if(B.getT()>(p.sitT||0))p.routine=null;
      return true;
    }
    if(p.routine==='social'){
      p.sp=0;p.anim+=dt*2;
      if(B.getT()>(p.socialT||0))p.routine=null;
      return true;
    }
    return false;
  }

  function endPursuit(reason){
    if(!st.pursuit)return;
    for(const v of st.pursuit.cops||[])if(v&&v.ai)v.ai.mode='traffic';
    const cr=st.pursuit.criminal;
    if(cr&&cr.ai&&!cr.dead){cr.ai.criminal=false;cr.ai.mode='traffic';}
    st.pursuit=null;
  }

  function tryStartPursuit(){
    if(st.pursuit||!B||B.P.dead)return;
    if(B.getT()-st.pursuitT<AMBIENT_CFG.pursuitMinGap)return;
    const p=B.lanePoint(false,AMBIENT_CFG.pursuitMaxDist,null,null,true);
    if(!p||!nearCam(p.x,p.y,AMBIENT_CFG.pursuitMaxDist))return;
    st.pursuitT=B.getT();
    if(Math.random()>AMBIENT_CFG.pursuitChance)return;
    const crType=B.trafficType?B.trafficType():'sedan';
    const cr=B.newVeh(crType,p.x,p.y,p.a,{
      occ:true,
      ai:{mode:'fleeNpc',hd:p.hd,cruise:78+Math.random()*18,criminal:true,panic:10},
    });
    cr.paint=cr.paint||0xff5533;
    const cops=[];
    for(let i=0;i<AMBIENT_CFG.pursuitPolice;i++){
      const cp=B.lanePoint(false,120,p.x,p.y,true);
      if(!cp)continue;
      const pv=B.newVeh('police',cp.x,cp.y,cp.a,{occ:true,ai:{mode:'chaseNpc',hd:cp.hd,tgt:cr,prio:1}});
      cops.push(pv);
    }
    if(!cops.length){cr.ai.mode='traffic';cr.ai.criminal=false;return;}
    st.pursuit={criminal:cr,cops,t0:B.getT()};
    pedAlert(cr.x,cr.y,'pursuit',95);
    if(window.GameAudio)GameAudio.play('wanted',cr.x,cr.y,B.cam);
  }

  function stepPursuit(dt){
    if(!st.pursuit)return;
    const cr=st.pursuit.criminal;
    if(!cr||cr.dead||cr.gone){
      endPursuit('wreck');return;
    }
    if(!cr.ai||cr.ai.mode!=='fleeNpc'){
      endPursuit('done');return;
    }
    if(!nearCam(cr.x,cr.y,AMBIENT_CFG.pursuitMaxDist+80)){
      endPursuit('far');return;
    }
    if(B.getT()-st.pursuit.t0>120){endPursuit('timeout');return;}
    let caught=false;
    for(const v of st.pursuit.cops){
      if(!v||v.dead||!v.ai)continue;
      if(v.ai.mode!=='chaseNpc')v.ai.mode='chaseNpc';
      v.ai.tgt=cr;
      if(Math.hypot(v.x-cr.x,v.y-cr.y)<14&&Math.hypot(v.vx,v.vy)<12&&Math.hypot(cr.vx,cr.vy)<14){
        caught=true;
      }
    }
    if(caught){
      cr.ai.mode='traffic';cr.ai.criminal=false;cr.th=0;cr.hb=true;
      endPursuit('caught');
    }
    pedAlert(cr.x,cr.y,'siren',48);
  }

  function playerPursuitHeat(v){
    if(!st.pursuit||!B||!B.addHeat)return;
    const cr=st.pursuit.criminal;
    const isCop=st.pursuit.cops.indexOf(v)>=0;
    if(isCop&&B.P.veh){
      B.addHeat(6);
    }
    if(v===cr&&B.P.veh){
      const sp=Math.hypot(B.P.vx,B.P.vy);
      if(sp>15)B.addHeat(4);
    }
  }

  function tryStartTaxi(){
    if(!B||B.getT()-st.taxiT<AMBIENT_CFG.taxiMinGap)return;
    const cand=B.veh.filter(v=>v.ai&&v.ai.mode==='traffic'&&v.s.type==='taxi'&&!v.dead&&!v.fuse&&!v.ai.taxiPhase);
    if(!cand.length)return;
    const v=cand[Math.floor(Math.random()*cand.length)];
    if(!nearCam(v.x,v.y,220))return;
    st.taxiT=B.getT();
    if(Math.random()>AMBIENT_CFG.taxiChance)return;
    const pose=B.roadParkPose(v.x,v.y);
    v.ai.taxiPhase='curb';v.ai.taxiT=B.getT();v.ai.curbX=pose.x;v.ai.curbY=pose.y;v.ai.curbA=pose.a;v.ai.passDone=false;
  }

  function stepTaxi(v,dt){
    const A=v.ai;if(!A||!A.taxiPhase)return false;
    const sp=Math.hypot(v.vx,v.vy);
    if(A.taxiPhase==='curb'){
      B.steerTo(v,A.curbX,A.curbY,sp>20?22:0);
      if(sp<22)v.hb=true;
      if(B.getT()-A.taxiT>AMBIENT_CFG.taxiTimeout){A.taxiPhase=null;B.joinRoad(v);return true;}
      if(Math.hypot(v.x-A.curbX,v.y-A.curbY)<7&&sp<8){
        A.taxiPhase='door';A.taxiT=B.getT();v.th=0;v.hb=true;
      }
      return true;
    }
    if(A.taxiPhase==='door'){
      v.th=0;v.hb=true;
      if(B.getT()-A.taxiT>0.7&&!A.passDone){
        const c=Math.cos(v.a),s=Math.sin(v.a);
        const px=v.x-s*v.s.hw-2,py=v.y+c*v.s.hw-2,pz=B.groundAt(px,py,14);
        if(!B.blocked(px,py,pz)){
          const ped=B.newPed(px,py,{});
          ped.to=[px+c*20,py+s*20];ped.a=v.a+Math.PI/2;
          A.passenger=ped;A.passDone=true;
        }
        A.taxiPhase='walkoff';A.taxiT=B.getT();
      }
      if(B.getT()-A.taxiT>AMBIENT_CFG.taxiTimeout){A.taxiPhase=null;B.joinRoad(v);}
      return true;
    }
    if(A.taxiPhase==='walkoff'){
      v.th=0;v.hb=true;
      const ped=A.passenger;
      if(ped&&!ped.dead){
        B.walk(ped,ped.to[0],ped.to[1],12,dt);
      }
      if(B.getT()-A.taxiT>3.5||!ped||ped.dead){
        A.taxiPhase='leave';A.taxiT=B.getT();A.passenger=null;
      }
      return true;
    }
    if(A.taxiPhase==='leave'){
      A.taxiPhase=null;v.hb=false;B.joinRoad(v);
      return true;
    }
    return false;
  }

  function trafficHonk(v){
    if(!v.ai)v.ai={};
    v.ai.honkT=(B&&B.getT()||0)+0.55;
    v.ai.flashT=(B&&B.getT()||0)+0.35;
    if(window.GameAudio)GameAudio.play(Math.random()>0.4?'horn':'honkSoft',v.x,v.y,B.cam);
    pedAlert(v.x,v.y,'honk',42);
  }

  function onVehicleCrash(px,py,hit,a,b,playerCaused){
    if(!B)return;
    pedAlert(px,py,'crash',70);
    if(window.GameAudio){GameAudio.play(hit>35?'dent':'hit',px,py,B.cam);if(hit>30)GameAudio.play('brake',px,py,B.cam);}
    let n=0;
    for(const v of B.veh){
      if(v.dead)continue;
      if(Math.hypot(v.x-px,v.y-py)>AMBIENT_CFG.honkRadius)continue;
      if(v.ai&&v.ai.mode==='traffic'&&Math.hypot(v.vx,v.vy)<25)n++;
    }
    if(hit>=AMBIENT_CFG.honkHitMin||(n>=AMBIENT_CFG.honkPileMinCars&&hit>14)){
      let i=0;
      for(const v of B.veh){
        if(v.dead||Math.hypot(v.x-px,v.y-py)>AMBIENT_CFG.honkRadius)continue;
        if(!v.ai||v.ai.mode!=='traffic')continue;
        B.later(0.08*i,()=>trafficHonk(v));
        i++;if(i>7)break;
      }
    }
    if(st.pursuit&&playerCaused){
      if(st.pursuit.cops.indexOf(a)>=0||st.pursuit.cops.indexOf(b)>=0){
        if(B.P.veh===a||B.P.veh===b)B.addHeat(5);
      }
      if(a===st.pursuit.criminal||b===st.pursuit.criminal){
        if(B.P.veh&&B.P.veh!==st.pursuit.criminal)B.addHeat(3);
      }
    }
  }

  function stepFleeNpc(v,dt){
    const A=v.ai,s=v.s,sp=Math.hypot(v.vx,v.vy);
    A.panic=Math.max(A.panic||0,6);
    if(Math.random()<dt*0.4)B.pickRoadHeading(v);
    const look=18+sp*0.28;
    let tx,ty;[tx,ty]=B.trafficSteerPoint(v,A.hd||v.a,look);
    let want=Math.min(s.max,A.cruise||72);
    const va=B.aiApplyVehAvoid(v,want,sp,false);want=va.want;
    want=B.aiApplyPedAvoid(v,want,sp,false);
    want=B.aiJunctionYield(v,want,sp);
    B.aiFinishSteer(v,tx,ty,want,false);
    B.stuck(v,A,sp,dt,va.wreck);
  }

  function stepChaseNpc(v,dt){
    const A=v.ai,cr=A.tgt;
    if(!cr||cr.dead||!cr.ai||cr.ai.mode!=='fleeNpc'){A.mode='traffic';B.joinRoad(v);GameAudio&&GameAudio.stopSiren(v);return;}
    const tx=cr.x,ty=cr.y,sp=Math.hypot(v.vx,v.vy),dp=Math.hypot(tx-v.x,ty-v.y);
    if(window.GameAudio)GameAudio.sirenFor(v,v.x,v.y,B.cam,1+dp*0.002);
    if(dp<40&&Math.hypot(cr.vx,cr.vy)<18){
      B.steerTo(v,tx,ty,sp>16?10:0);
      if(sp<14){B.unload(v);return;}
      return;
    }
    let cw=Math.min(v.s.max*0.9,dp<50?38:92);
    cw=B.aiApplyPedAvoid(v,cw,sp,true);
    const va=B.aiApplyVehAvoid(v,cw,sp,true);cw=va.want;
    B.aiFinishSteer(v,tx,ty,cw,true);
    if(!va.wreck)B.stuck(v,A,sp,dt);
  }

  function step(dt){
    if(!B)return;
    st.pursuitRoll=(st.pursuitRoll||0)+dt;
    if(st.pursuitRoll>AMBIENT_CFG.pursuitRollEvery){st.pursuitRoll=0;tryStartPursuit();}
    st.taxiRoll=(st.taxiRoll||0)+dt;
    if(st.taxiRoll>AMBIENT_CFG.taxiRollEvery){st.taxiRoll=0;tryStartTaxi();}
    stepPursuit(dt);
    for(const v of B.veh){
      if(v.ai&&v.ai.honkT>B.getT()-0.02&&v.ai.flashT>B.getT())v.brk=true;
    }
  }

  window.Ambient={
    bind,
    step,
    buildSitZones,
    maybeRoutine,
    stepPedAmbient,
    stepTaxi,
    stepFleeNpc,
    stepChaseNpc,
    onVehicleCrash,
    pedAlert,
    playerPursuitHeat,
    trafficHonk,
    pursuit:()=>st.pursuit,
    AMBIENT_CFG,
  };
})();