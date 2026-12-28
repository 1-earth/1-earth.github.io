/* Civilian traffic: lanes, lights, recovery, and reactions. Police chase stays in index.html. */
(function(){
  'use strict';

  let B=null;
  const LANE=1;
  const CURB=1.48;
  const PASS=-0.72;

  function bind(api){B=api;}
  function hypot(x,y){return Math.hypot(x,y);}
  function angDiff(a,b){return B.angDiff(a,b);}
  function now(){return B.getT();}

  function lanePoint(x,y,hd,lat){
    const o=B.laneOffset(hd),k=lat==null?LANE:lat;
    return{x:x+o.x*k,y:y+o.y*k};
  }
  function onRoad(x,y){return B.cityRoadAt(x,y);}
  function roadDirsAt(x,y){return B.roadDirs(x,y)||[];}
  function reverseOf(a){return a+Math.PI;}
  function isReverse(a,hd){return Math.abs(angDiff(a,reverseOf(hd)))<0.55;}
  function isStraight(a,hd){return Math.abs(angDiff(a,hd))<0.45;}

  function nearestLane(x,y,hd){
    const n=B.nearestRoad(x,y);
    const dirs=roadDirsAt(n.x,n.y);
    let use=hd;
    if(dirs.length){
      let best=dirs[0],bs=-9;
      for(const a of dirs){
        const s=Math.cos(angDiff(a,hd==null?0:hd));
        if(s>bs){bs=s;best=a;}
      }
      use=best;
    }else if(use==null)use=Math.atan2(n.y-y,n.x-x);
    const p=lanePoint(n.x,n.y,use,LANE);
    if(onRoad(p.x,p.y))return{x:p.x,y:p.y,hd:use};
    return{x:n.x,y:n.y,hd:use};
  }

  function pickHeading(v,prefer){
    const A=v.ai,dirs=roadDirsAt(v.x,v.y);
    if(!dirs.length){
      const n=B.nearestRoad(v.x,v.y);
      A.hd=Math.atan2(n.y-v.y,n.x-v.x);
      return A.hd;
    }
    const face=prefer==null?(A.hd==null?v.a:A.hd):prefer;
    let best=dirs[0],bs=-9;
    for(const a of dirs){
      let s=Math.cos(angDiff(a,face))*1.15+Math.cos(angDiff(a,v.a))*0.35;
      if(isReverse(a,face))s-=1.4;
      if(s>bs){bs=s;best=a;}
    }
    A.hd=best;
    return best;
  }

  function pickExit(v,j){
    const A=v.ai,hd=A.hd==null?v.a:A.hd;
    const dirs=roadDirsAt(j.x,j.y);
    const opts=dirs.filter(a=>!isReverse(a,hd));
    if(!opts.length)return hd;
    const straight=opts.find(a=>isStraight(a,hd));
    if(straight!=null&&Math.random()<0.64)return straight;
    return opts[Math.floor(Math.random()*opts.length)];
  }

  function wallAhead(v,len){
    const s=v.s,face=(v.ai&&v.ai.hd!=null)?v.ai.hd:v.a,c=Math.cos(face),q=Math.sin(face);
    let best=len;
    for(const lat of[-s.hw*.35,0,s.hw*.35]){
      for(let d=4.5;d<=len;d+=2.4){
        const px=v.x+c*(s.hl+d)-q*lat,py=v.y+q*(s.hl+d)+c*lat;
        if(B.cityRoadAt(px,py))continue;
        if(B.cityWalkAt&&B.cityWalkAt(px,py))continue;
        if(B.blocked(px,py,v.z)){best=Math.min(best,d);break;}
      }
    }
    return best;
  }

  function localOf(v,x,y){
    const face=(v.ai&&v.ai.hd!=null)?v.ai.hd:v.a;
    const c=Math.cos(face),s=Math.sin(face),dx=x-v.x,dy=y-v.y;
    return{f:dx*c+dy*s,l:-dx*s+dy*c};
  }

  function sirenNear(v){
    let best=null,bd=62;
    for(const o of B.veh){
      if(o===v||o.dead||!o.ai)continue;
      if(o.ai.mode!=='chase'&&o.ai.mode!=='chaseNpc')continue;
      const d=hypot(o.x-v.x,o.y-v.y);
      if(d<bd){bd=d;best=o;}
    }
    return best;
  }

  function playerAhead(v){
    const px=B.P.veh?B.P.veh.x:B.P.x,py=B.P.veh?B.P.veh.y:B.P.y;
    if(B.P.veh===v)return null;
    const l=localOf(v,px,py);
    const reach=B.P.veh?26:18;
    if(l.f<2||l.f>reach+hypot(v.vx,v.vy)*0.28)return null;
    if(Math.abs(l.l)>v.s.hw+(B.P.veh?B.P.veh.s.hw:2.4)+2.2)return null;
    return l;
  }

  function carAhead(v){
    let best=null,bd=1e9;
    for(const o of B.veh){
      if(o===v||o.dead)continue;
      const l=localOf(v,o.x,o.y);
      if(l.f<v.s.hl||l.f>34+hypot(v.vx,v.vy)*0.35)continue;
      if(Math.abs(l.l)>v.s.hw+o.s.hw+1.6)continue;
      if(l.f<bd){bd=l.f;best={v:o,l,sp:hypot(o.vx,o.vy)};}
    }
    return best;
  }

  function passClear(v){
    const hd=v.ai.hd==null?v.a:v.ai.hd;
    const left=lanePoint(v.x,v.y,hd,PASS);
    if(!onRoad(left.x,left.y))return false;
    for(let d=8;d<=36;d+=8){
      const p=lanePoint(v.x+Math.cos(hd)*d,v.y+Math.sin(hd)*d,hd,PASS);
      if(!onRoad(p.x,p.y)||B.blocked(p.x,p.y,v.z))return false;
    }
    for(const o of B.veh){
      if(o===v||o.dead)continue;
      const l=localOf(v,o.x,o.y);
      if(l.f>-8&&l.f<40&&l.l<-1.2&&l.l>-12)return false;
    }
    return true;
  }

  function swerveLat(v,threat){
    const hd=v.ai.hd==null?v.a:v.ai.hd;
    const tryLat=[threat.l>0?-0.85:1.35,threat.l>0?1.35:-0.85];
    for(const lat of tryLat){
      const p=lanePoint(v.x+Math.cos(hd)*12,v.y+Math.sin(hd)*12,hd,lat);
      if(onRoad(p.x,p.y)&&!B.blocked(p.x,p.y,v.z))return lat;
    }
    return null;
  }

  function wreckAhead(v){
    for(const o of B.veh){
      if(o===v||(!o.dead&&o.occ&&hypot(o.vx,o.vy)>4))continue;
      if(!o.dead&&o.occ)continue;
      const l=localOf(v,o.x,o.y);
      if(l.f>2&&l.f<30&&Math.abs(l.l)<v.s.hw+o.s.hw+3)return o;
    }
    return null;
  }

  function honk(v){
    if(now()<(v.honked||0))return;
    v.honked=now()+2.1;
    if(window.Ambient&&Ambient.trafficHonk)Ambient.trafficHonk(v);
  }

  function setDebug(v,info){v.ai.dbg=info;}

  function onWorldHit(v,vn,sp){
    if(!B||!v||!v.ai||v.ai.mode!=='traffic')return;
    if((vn||0)<16&&!((sp||0)>28&&(vn||0)>8))return;
    if((v.ai.impactWait||0)>0||(v.ai.rev||0)>0)return;
    if(v.ai.worldHit&&now()-v.ai.worldHit<1.8)return;
    v.ai.impactWait=0.7;
    v.ai.worldHit=now();
  }

  function onCrash(px,py,hit){
    if(!B||hit<26)return;
    for(const v of B.veh){
      if(!v.ai||v.ai.mode!=='traffic'||v.dead||!v.occ)continue;
      const d=hypot(v.x-px,v.y-py);
      if(d>46)continue;
      if((v.ai.holdT||0)<0.2)v.ai.holdT=d<22?1.15:0.7;
      v.ai.carefulT=Math.max(v.ai.carefulT||0,4.2);
    }
  }

  function recoverTarget(v){
    const lane=nearestLane(v.x,v.y,v.ai.hd==null?v.a:v.ai.hd);
    v.ai.hd=lane.hd;
    v.ai.recover=true;
    return lane;
  }

  function openReverseSteer(v){
    const s=v.s,c=Math.cos(v.a),q=Math.sin(v.a);
    let left=0,right=0;
    for(const side of[-1,1]){
      const px=v.x-c*(s.hl+5)-q*side*4.5,py=v.y-q*(s.hl+5)+c*side*4.5;
      if(!B.blocked(px,py,v.z)){if(side<0)left++;else right++;}
    }
    if(left!==right)return left>right?-1:1;
    return Math.random()<0.5?-1:1;
  }

  function recoveryClear(v){
    return onRoad(v.x,v.y)&&wallAhead(v,10)>6.2;
  }

  function beginReverse(v,steer){
    const A=v.ai;
    A.recover=true;
    A.recPhase='rev';
    A.rs=steer;
    A.rev=0.72+Math.random()*0.2;
    recoverTarget(v);
  }

  function abandonIfStuck(v){
    if((v.ai.stuckMoveT||0)<15)return false;
    if(B.abandonStuckVeh)B.abandonStuckVeh(v);
    return true;
  }

  function tickStuckMove(v,dt,sp,red){
    const A=v.ai;
    if(red||A.holdT>0){return;}
    const blockedNow=A.recover||!onRoad(v.x,v.y)||wallAhead(v,8)<5;
    if(!blockedNow){if(sp>4)A.stuckMoveT=0;return;}
    const ahead=carAhead(v);
    if(!A.recover&&ahead&&ahead.l.f<18&&onRoad(v.x,v.y)&&wallAhead(v,8)>=5){
      if(sp>4)A.stuckMoveT=0;
      return;
    }
    if(sp<2.2)A.stuckMoveT=(A.stuckMoveT||0)+dt;
    else if(sp>4.5)A.stuckMoveT=0;
  }

  function stepRecoveryDrive(v,dt,sp){
    const A=v.ai;
    tickStuckMove(v,dt,sp,false);
    if(abandonIfStuck(v))return true;

    if(A.recPhase==='rev'||A.rev>0){
      A.rev=(A.rev||0)-dt;
      v.th=-1;v.st=A.rs||0;v.hb=false;
      if(A.rev>0){
        setDebug(v,{tx:v.x,ty:v.y,want:0,hd:A.hd||v.a,red:false,label:'rev'});
        return true;
      }
      A.rev=0;
      if(recoveryClear(v)){
        A.recPhase='merge';
        recoverTarget(v);
      }else if((A.recTry||0)<1){
        A.recTry=1;
        beginReverse(v,-(A.rs||1));
        setDebug(v,{tx:v.x,ty:v.y,want:0,hd:A.hd||v.a,red:false,label:'rev'});
        return true;
      }else{
        A.recPhase='pull';
        A.pullT=0.55;
      }
    }

    if(A.recPhase==='pull'){
      A.pullT=(A.pullT||0)-dt;
      const lane=recoverTarget(v);
      B.steerTo(v,lane.x,lane.y,12);
      v.hb=false;
      if(A.pullT>0&&!recoveryClear(v)){
        setDebug(v,{tx:lane.x,ty:lane.y,want:12,hd:A.hd||v.a,red:false,label:'pull'});
        return true;
      }
      A.recPhase='merge';
    }

    if(A.recover&&recoveryClear(v)&&sp>6){
      A.recover=false;A.recPhase=null;A.recTry=0;A.stuckMoveT=0;A.offT=0;
    }
    return false;
  }

  function step(v,dt){
    if(!B||!v.ai)return;
    const A=v.ai,s=v.s,sp=hypot(v.vx,v.vy);
    if(A.panic>0)A.panic-=dt;
    if(A.holdT>0)A.holdT-=dt;
    if(A.carefulT>0)A.carefulT-=dt;
    if(A.passT>0)A.passT-=dt;
    if(A.honkWait>0)A.honkWait-=dt;
    if(A.impactWait>0){
      A.impactWait-=dt;
      v.th=0;v.st*=0.4;v.hb=true;
      tickStuckMove(v,dt,sp,false);
      if(abandonIfStuck(v))return;
      if(A.impactWait>0){
        setDebug(v,{tx:v.x,ty:v.y,want:0,hd:A.hd||v.a,red:false,label:'impact'});
        return;
      }
      A.impactWait=0;
      const wall=wallAhead(v,12);
      if(hypot(v.vx,v.vy)<12||wall<6||!onRoad(v.x,v.y)){
        A.recTry=0;
        beginReverse(v,openReverseSteer(v));
        honk(v);
      }else{
        A.recover=false;A.recPhase=null;
      }
    }
    let recoveryTicked=false;
    if(A.recover||A.rev>0||A.recPhase){
      recoveryTicked=true;
      if(stepRecoveryDrive(v,dt,hypot(v.vx,v.vy)))return;
    }

    const onRd=onRoad(v.x,v.y);
    if(!onRd){
      recoverTarget(v);
      A.offT=(A.offT||0)+dt;
      if(!A.recPhase){
        if(wallAhead(v,10)<6){
          A.recTry=0;
          beginReverse(v,openReverseSteer(v));
          recoveryTicked=true;
          if(stepRecoveryDrive(v,dt,hypot(v.vx,v.vy)))return;
        }else A.recPhase='merge';
      }
    }else{
      A.offT=0;
      if(!A.recover){
        const dirs=roadDirsAt(v.x,v.y);
        if(A.hd==null||!dirs.some(a=>Math.abs(angDiff(a,A.hd))<0.5))pickHeading(v);
        else if(!onRoad(v.x+Math.cos(A.hd)*14,v.y+Math.sin(A.hd)*14))pickHeading(v);
      }
    }

    const j=B.nearJunction(v.x,v.y);
    const jd=j?hypot(j.x-v.x,j.y-v.y):99;
    if(onRd&&j&&jd<22){
      if(A.jId!==j.x+','+j.y){
        A.jId=j.x+','+j.y;
        A.fromHd=A.hd;
        A.turnTo=pickExit(v,j);
      }
      if(A.turnTo!=null)A.hd=A.turnTo;
    }else if(jd>26){
      A.jId=null;A.turnTo=null;A.fromHd=null;
    }

    let lat=LANE;
    let want=A.panic>0?Math.min(86,s.max):Math.min(s.max,A.cruise||(s.type==='wsx'?62:54));
    let red=false,label='traffic';
    const hd=A.hd==null?v.a:A.hd;
    const turning=A.turnTo!=null&&A.fromHd!=null&&!isStraight(A.turnTo,A.fromHd);
    if(turning)want=Math.min(want,24);

    const jA=B.nearJunction(v.x+Math.cos(hd)*20,v.y+Math.sin(hd)*20)||j;
    if(jA&&onRd){
      const ax=Math.abs(Math.cos(hd))>0.7?0:1,jdx=hypot(jA.x-v.x,jA.y-v.y);
      const inside=jdx<9;
      if(!B.green(ax)&&!inside&&jdx<30){
        if(jdx>15)want=Math.min(want,20);
        else if(jdx>9)want=Math.min(want,8);
        else{want=0;red=true;label='red';}
      }
    }

    if(A.holdT>0){
      want=0;label='hold';
    }

    const siren=sirenNear(v);
    if(siren&&A.holdT<=0&&!red){
      want=Math.min(want,11);
      if(onRd&&jd>16){
        const n=B.nearestRoad(v.x,v.y),onCurb=lanePoint(n.x,n.y,hd,CURB);
        if(onRoad(onCurb.x,onCurb.y))lat=CURB;
      }
      label='pull';
    }

    if(A.carefulT>0&&A.holdT<=0){
      want=Math.min(want,18);
      if(label==='traffic')label='careful';
    }

    const ahead=carAhead(v);
    const wreck=wreckAhead(v);
    if(ahead&&ahead.sp<8&&!red&&A.holdT<=0&&jd>18&&onRd&&A.passT<=0&&passClear(v)){
      A.passT=3.6;
    }
    if(A.passT>0&&onRd&&jd>14){
      lat=PASS;want=Math.min(want,28);
      if(label==='traffic')label='pass';
      if(ahead&&ahead.l.f>v.s.hl+ahead.v.s.hl+8)A.passT=Math.min(A.passT,0.45);
    }

    const threat=playerAhead(v);
    if(threat&&A.holdT<=0){
      const sl=swerveLat(v,threat);
      if(sl!=null&&onRd){lat=sl;want=Math.min(want,Math.max(12,sp*0.7));if(label==='traffic'||label==='pass')label='swerve';}
      else want=Math.min(want,threat.f<10?0:10);
    }

    if(wreck&&A.carefulT>0){
      const sl=swerveLat(v,{l:localOf(v,wreck.x,wreck.y).l});
      if(sl!=null)lat=sl;
      want=Math.min(want,14);
    }

    let tx,ty;
    if(!onRd||A.recover){
      const lane=nearestLane(v.x,v.y,hd);
      const mx=lane.x+Math.cos(lane.hd)*16,my=lane.y+Math.sin(lane.hd)*16;
      const merge=lanePoint(mx,my,lane.hd,LANE);
      if(onRoad(merge.x,merge.y)){tx=merge.x;ty=merge.y;}
      else{tx=lane.x;ty=lane.y;}
      A.hd=lane.hd;want=Math.min(want,16);label='recover';
    }else if(j&&jd<20&&turning){
      const ex=j.x+Math.cos(A.turnTo)*18,ey=j.y+Math.sin(A.turnTo)*18;
      const p=lanePoint(ex,ey,A.turnTo,lat);
      if(onRoad(p.x,p.y)){tx=p.x;ty=p.y;}
      else{tx=ex;ty=ey;}
    }else{
      const look=12+sp*0.3;
      let lx=v.x+Math.cos(hd)*look,ly=v.y+Math.sin(hd)*look;
      if(!onRoad(lx,ly)){
        for(let d=look;d>6;d-=3){
          const px=v.x+Math.cos(hd)*d,py=v.y+Math.sin(hd)*d;
          if(onRoad(px,py)){lx=px;ly=py;break;}
        }
      }
      const p=lanePoint(lx,ly,hd,lat);
      if(onRoad(p.x,p.y)){tx=p.x;ty=p.y;}
      else{tx=lx;ty=ly;}
      const n=B.nearestRoad(v.x,v.y);
      const here=lanePoint(n.x,n.y,hd,lat);
      const latErr=hypot(here.x-v.x,here.y-v.y);
      if(latErr>3.2){tx=tx*0.4+(here.x+Math.cos(hd)*10)*0.6;ty=ty*0.4+(here.y+Math.sin(hd)*10)*0.6;}
    }

    if(ahead){
      const gap=s.hl+ahead.v.s.hl+8+sp*0.45;
      if(ahead.l.f<gap)want=Math.min(want,Math.max(ahead.sp*0.82,ahead.sp<3?0:6));
      else if(ahead.l.f<gap+10)want=Math.min(want,ahead.sp+8);
    }
    want=B.aiApplyPedAvoid(v,want,sp,false);
    if(jd<30)want=B.aiJunctionYield(v,want,sp);

    const wall=wallAhead(v,onRd?16:12+sp*0.2);
    if(wall<8)want=Math.min(want,Math.max(0,wall*2.2));
    if(wall<4.2)want=0;

    if((want<=1||wall<5||(ahead&&ahead.sp<3&&ahead.l.f<16))&&sp<6){
      A.honkWait=(A.honkWait||0)+dt;
      if(A.honkWait>0.75){honk(v);A.honkWait=0;}
    }else A.honkWait=0;

    B.steerTo(v,tx,ty,want);
    if(want<=0)v.hb=true;

    if(!recoveryTicked)tickStuckMove(v,dt,sp,red);
    if(abandonIfStuck(v))return;

    if(!red&&A.holdT<=0){
      if(sp<3&&(v.th!==0||wall<5||!onRd||(ahead&&ahead.sp<2)))A.stk=(A.stk||0)+dt*(jd<24?1.6:1);
      else if(sp<5)A.stk=(A.stk||0)*0.9;
      else A.stk=0;
      if(A.stk>2.4){
        A.stk=0;
        A.recTry=0;
        beginReverse(v,openReverseSteer(v));
        honk(v);
      }
    }else if(red)A.stk=0;

    if(A.panic>0&&label==='traffic')label='panic';
    setDebug(v,{tx,ty,want,hd,red,label,lat,wall});
  }

  function debugInfo(v){
    if(!v.ai||!v.ai.dbg)return null;
    return v.ai.dbg;
  }

  window.Traffic={bind,step,onWorldHit,onCrash,debugInfo};
})();
