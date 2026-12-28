/* AI Pathfinding debug overlay: read-only view of traffic + pedestrian decisions. */
(function(){
  'use strict';

  let B=null;
  const st={
    on:false,
    cars:true,
    peds:true,
    inspect:null,
  };

  function bind(api){B=api;}
  function overlayOn(){return !!(st.on&&B);}
  function setOn(v){
    st.on=!!v;
    if(!st.on)st.inspect=null;
    document.body.classList.toggle('ai-path',st.on);
    syncChrome();
  }
  function setCars(v){st.cars=!!v;}
  function setPeds(v){st.peds=!!v;}
  function flags(){return{on:st.on,cars:st.cars,peds:st.peds};}

  function hypot(x,y){return Math.hypot(x,y);}
  function nearCam(x,y,pad){
    const m=pad==null?28:pad;
    return Math.abs(x-B.cam.x)<=B.cam.hw+m&&Math.abs(y-B.cam.y)<=B.cam.hh+m;
  }
  function inspecting(kind,ref){
    if(!st.inspect)return true;
    return st.inspect.kind===kind&&st.inspect.ref===ref;
  }
  function inspectAlive(){
    if(!st.inspect)return;
    const r=st.inspect.ref;
    if(!r||r.gone||r.dead){st.inspect=null;return;}
    if(st.inspect.kind==='veh'&&B.veh.indexOf(r)<0)st.inspect=null;
    if(st.inspect.kind==='ped'&&B.people.indexOf(r)<0)st.inspect=null;
  }

  function worldToScreen(x,y,z){
    const VP=B.VP;
    const cx=VP[0]*x+VP[4]*y+VP[8]*z+VP[12];
    const cy=VP[1]*x+VP[5]*y+VP[9]*z+VP[13];
    const cw=VP[3]*x+VP[7]*y+VP[11]*z+VP[15];
    if(!(cw>0.001))return null;
    const ndcX=cx/cw,ndcY=cy/cw;
    const rect=B.canvas.getBoundingClientRect();
    return{
      x:(ndcX*0.5+0.5)*rect.width,
      y:(1-(ndcY*0.5+0.5))*rect.height,
    };
  }

  function line(ctx,x0,y0,z0,x1,y1,z1,color,w){
    const a=worldToScreen(x0,y0,z0),b=worldToScreen(x1,y1,z1);
    if(!a||!b)return;
    ctx.strokeStyle=color;ctx.lineWidth=w||1.5;
    ctx.beginPath();ctx.moveTo(a.x,a.y);ctx.lineTo(b.x,b.y);ctx.stroke();
  }
  function arrow(ctx,x0,y0,z0,x1,y1,z1,color,w){
    const a=worldToScreen(x0,y0,z0),b=worldToScreen(x1,y1,z1);
    if(!a||!b)return;
    ctx.strokeStyle=color;ctx.fillStyle=color;ctx.lineWidth=w||1.6;
    ctx.beginPath();ctx.moveTo(a.x,a.y);ctx.lineTo(b.x,b.y);ctx.stroke();
    const ang=Math.atan2(b.y-a.y,b.x-a.x),s=7;
    ctx.beginPath();
    ctx.moveTo(b.x,b.y);
    ctx.lineTo(b.x-Math.cos(ang-0.4)*s,b.y-Math.sin(ang-0.4)*s);
    ctx.lineTo(b.x-Math.cos(ang+0.4)*s,b.y-Math.sin(ang+0.4)*s);
    ctx.closePath();ctx.fill();
  }
  function dot(ctx,x,y,z,color,r){
    const p=worldToScreen(x,y,z);if(!p)return;
    ctx.fillStyle=color;ctx.beginPath();ctx.arc(p.x,p.y,r||3,0,Math.PI*2);ctx.fill();
  }
  function label(ctx,x,y,z,text,color){
    const p=worldToScreen(x,y,z);if(!p)return;
    ctx.font='700 10px "Avenir Next Condensed","Arial Narrow",sans-serif';
    ctx.textAlign='center';ctx.textBaseline='bottom';
    ctx.lineWidth=3;ctx.strokeStyle='rgba(0,0,0,.75)';
    ctx.strokeText(text,p.x,p.y-6);
    ctx.fillStyle=color||'#f4efe4';
    ctx.fillText(text,p.x,p.y-6);
  }
  function poly(ctx,pts,stroke,fill){
    const scr=[];
    for(const p of pts){
      const s=worldToScreen(p[0],p[1],p[2]);
      if(!s)return;
      scr.push(s);
    }
    ctx.beginPath();
    ctx.moveTo(scr[0].x,scr[0].y);
    for(let i=1;i<scr.length;i++)ctx.lineTo(scr[i].x,scr[i].y);
    ctx.closePath();
    if(fill){ctx.fillStyle=fill;ctx.fill();}
    if(stroke){ctx.strokeStyle=stroke;ctx.lineWidth=1.4;ctx.stroke();}
  }
  function localBox(v,x0,x1,yHalf,z,stroke,fill){
    const c=Math.cos(v.a),s=Math.sin(v.a);
    const corner=(lx,ly)=>[v.x+c*lx-s*ly,v.y+s*lx+c*ly,z];
    poly(ctxRef,[corner(x0,-yHalf),corner(x1,-yHalf),corner(x1,yHalf),corner(x0,yHalf)],stroke,fill);
  }

  let ctxRef=null;

  function vehColor(info){
    if(info.red)return '#ff5a4a';
    if(info.stuck||info.rev)return '#ff9a3a';
    if(info.mode==='chase'||info.mode==='chaseNpc')return '#6ec8ff';
    if(info.mode==='fleeNpc')return '#ffb347';
    if(info.mode==='medic')return '#8dffb0';
    if(info.taxi)return '#ffe08a';
    if(info.panic)return '#ff7ad9';
    if(info.yield)return '#c9a0ff';
    return '#7dffb0';
  }
  function pedColor(info){
    if(info.flee)return '#ff5a4a';
    if(info.look)return '#ffe08a';
    if(info.yield)return '#ff9a3a';
    if(info.cop)return '#6ec8ff';
    if(info.routine==='wait'||info.routine==='sit'||info.routine==='social')return '#c9a0ff';
    return '#9ad0ff';
  }

  function vehWant(v,sp){
    const A=v.ai,s=v.s;
    if(!A)return 0;
    if(A.taxiPhase)return sp>20?22:0;
    if(A.mode==='medic'){
      const p=A.tgt;if(!p)return 0;
      const d=hypot(p.x-v.x,p.y-v.y);
      return d<40?18:Math.min(102,s.max*.9);
    }
    if(A.mode==='chaseNpc'){
      const cr=A.tgt;if(!cr)return 0;
      const dp=hypot(cr.x-v.x,cr.y-v.y);
      if(dp<40&&hypot(cr.vx,cr.vy)<18)return sp>16?10:0;
      return Math.min(s.max*.9,dp<50?38:92);
    }
    if(A.mode==='chase'){
      const dp=hypot(B.P.x-v.x,B.P.y-v.y);
      if(B.lawCarType(s.type)&&!s.tank&&dp<52){
        const plSp=B.P.veh?hypot(B.P.veh.vx,B.P.veh.vy):hypot(B.P.vx,B.P.vy);
        if(plSp<36||dp<28)return dp>14?Math.min(18,Math.max(8,dp*.55)):0;
      }
      return s.max*.88;
    }
    if(A.panic>0)return Math.min(88,s.max);
    if(s.type==='wsx')return Math.min(s.max,A.cruise||62);
    return Math.min(s.max,A.cruise||54);
  }

  function snapVeh(v){
    const A=v.ai;if(!A||v.dead||!v.occ)return null;
    const sp=hypot(v.vx,v.vy);
    const hd=A.hd==null?v.a:A.hd;
    let tx=v.x+Math.cos(hd)*16,ty=v.y+Math.sin(hd)*16;
    let mode=A.mode||'traffic';
    let red=false,yieldOn=false,stopX=null,stopY=null,junc=null;
    const look=A.mode==='traffic'&&v.s.type==='wsx'?18+sp*.28:16+sp*.22;

    if(A.taxiPhase){
      mode='taxi';
      if(A.taxiPhase==='curb'){tx=A.curbX;ty=A.curbY;}
      else{tx=v.x;ty=v.y;}
    }else if(A.mode==='medic'&&A.tgt){
      tx=A.tgt.x;ty=A.tgt.y;
    }else if(A.mode==='chaseNpc'&&A.tgt){
      tx=A.tgt.x;ty=A.tgt.y;
    }else if(A.mode==='fleeNpc'){
      const p=B.trafficSteerPoint(v,hd,18+sp*.28);tx=p[0];ty=p[1];
    }else if(A.mode==='chase'){
      const sees=B.chaseSeesPlayer(v);
      const mem=(B.T()-B.plSeenT())<11;
      const tgtX=sees?B.P.x:(mem?B.plSeenX():B.crimeX());
      const tgtY=sees?B.P.y:(mem?B.plSeenY():B.crimeY());
      if(sees||mem){tx=tgtX;ty=tgtY;}
      else{const p=B.trafficSteerPoint(v,hd,look);tx=p[0];ty=p[1];}
    }else{
      const live=window.Traffic&&Traffic.debugInfo?Traffic.debugInfo(v):null;
      if(live){
        tx=live.tx;ty=live.ty;red=!!live.red;
        if(red){
          const j=B.nearJunction(v.x+Math.cos(live.hd||hd)*22,v.y+Math.sin(live.hd||hd)*22);
          if(j){junc=j;stopX=live.tx;stopY=live.ty;}
        }
      }else{
        const p=B.trafficSteerPoint(v,hd,look);tx=p[0];ty=p[1];
        const j=B.nearJunction(v.x+Math.cos(hd)*22,v.y+Math.sin(hd)*22);
        if(j){
          const ax=Math.abs(Math.cos(hd))>.7?0:1,jd=hypot(j.x-v.x,j.y-v.y);
          const lim=v.s.type==='wsx'?28:30;
          if(!B.green(ax)&&jd<lim){
            red=true;junc=j;
            const back=v.s.type==='wsx'?6:8;
            stopX=j.x-Math.cos(hd)*back;stopY=j.y-Math.sin(hd)*back;
          }
        }
      }
    }

    const jy=B.nearJunction(v.x,v.y);
    if(jy&&hypot(jy.x-v.x,jy.y-v.y)<=30&&A.mode!=='chase'&&A.mode!=='chaseNpc'){
      yieldOn=true;junc=junc||jy;
    }

    const onRd=B.cityRoadAt(v.x,v.y);
    const wallLen=onRd?12:10+sp*.28;
    const wall=B.vehWallAhead(v,wallLen);
    const live=window.Traffic&&Traffic.debugInfo?Traffic.debugInfo(v):null;
    const want=live&&live.want!=null?live.want:vehWant(v,sp);
    const showHd=live&&live.hd!=null?live.hd:hd;
    const label=A.rev>0?'rev':(live&&live.label)||(red?'red':(A.stk||0)>1.2?'stuck':A.panic>0?'panic':mode);
    return{
      mode,hd:showHd,tx,ty,sp,want,red,yield:yieldOn,junc,stopX,stopY,
      panic:A.panic>0,stuck:(A.stk||0)>1.2,rev:A.rev>0,taxi:!!A.taxiPhase,
      look,wall,wallLen,onRd,label,
    };
  }

  function snapPed(p,i){
    if(p.player||p.veh||p.gone)return null;
    let tx=p.x+Math.cos(p.a)*8,ty=p.y+Math.sin(p.a)*8;
    let want=p.wk||8,mode='walk';
    const look=p.lookT>B.T();
    const flee=p.flee>0;
    const yieldOn=!flee&&B.pedYieldToCars(p);
    if(p.dead){mode='dead';want=0;tx=p.x;ty=p.y;}
    else if(B.pedRagdollOn(p)){mode='ragdoll';want=0;}
    else if(look&&!flee){mode='look';tx=p.lookX;ty=p.lookY;want=Math.min(p.sp||0,2);}
    else if(p.cop){
      mode='cop';
      if(!B.stars()||B.P.dead){want=8;}
      else{tx=B.P.x;ty=B.P.y;want=p.aim?0:23;}
    }else if(flee){
      mode='flee';want=25;
      const a=Math.atan2(p.y-p.fy,p.x-p.fx)+Math.sin(B.T()*2+i)*.4;
      tx=p.x+Math.cos(a)*10;ty=p.y+Math.sin(a)*10;
    }else if(p.routine==='wait'){mode='wait';want=0;tx=p.x;ty=p.y;}
    else if(p.routine==='sit'){
      mode='sit';want=hypot((p.sitX||p.x)-p.x,(p.sitY||p.y)-p.y)>3?(p.wk||8):0;
      tx=p.sitX||p.x;ty=p.sitY||p.y;
    }else if(p.routine==='social'){mode='social';want=0;tx=p.x;ty=p.y;}
    else if(p.to){tx=p.to[0];ty=p.to[1];if(yieldOn){mode='yield';want=Math.min(p.wk||8,2);} }
    return{
      mode,tx,ty,want,sp:p.sp||0,look,flee,yield:yieldOn,cop:!!p.cop,routine:p.routine,
      lookX:p.lookX,lookY:p.lookY,label:mode,
    };
  }

  function drawMap(ctx){
    if(!B.cityRoadAt||!B.civPreferredAt)return;
    const cam=B.cam,cell=4,rad=78;
    const x0=Math.max(1,Math.floor((cam.x-rad)/cell));
    const x1=Math.min(254,Math.ceil((cam.x+rad)/cell));
    const y0=Math.max(1,Math.floor((cam.y-rad)/cell));
    const y1=Math.min(254,Math.ceil((cam.y+rad)/cell));
    for(let cy=y0;cy<=y1;cy++)for(let cx=x0;cx<=x1;cx++){
      const x=cx*cell+2,y=cy*cell+2;
      if(Math.hypot(x-cam.x,y-cam.y)>rad)continue;
      const z=B.groundAt(x,y,14)+.12;
      if(B.civPreferredAt(x,y)&&!B.blocked(x,y,B.groundAt(x,y,14))){
        poly(ctx,[[x-1.45,y-1.45,z],[x+1.45,y-1.45,z],[x+1.45,y+1.45,z],[x-1.45,y+1.45,z]],'rgba(150,220,255,.45)','rgba(70,170,255,.16)');
      }
      if(B.cityRoadAt(x,y)&&((cx+cy)&1)===0){
        const dirs=B.roadDirs(x,y);
        for(const a of dirs){
          arrow(ctx,x,y,z+.1,x+Math.cos(a)*6.6,y+Math.sin(a)*6.6,z+.1,'rgba(80,235,255,.62)',1.35);
        }
      }
    }
  }

  function drawVehAvoid(ctx,v,info){
    const z=v.z+.18,s=v.s,sp=info.sp;
    const vehLen=s.hl+8+5+sp*.55;
    localBox(v,0,vehLen,s.hw+4.2,z,'rgba(255,90,74,.85)','rgba(255,90,74,.12)');
    const ped0=s.hl,ped1=s.hl+16+sp*.45;
    localBox(v,ped0,ped1,s.hw+3.5,z+.04,'rgba(255,207,87,.9)','rgba(255,207,87,.10)');
    const c=Math.cos(v.a),q=Math.sin(v.a);
    const ys=info.onRd?[0]:[-s.hw*.55,0,s.hw*.55];
    const cap=info.onRd?Math.min(info.wallLen,12):info.wallLen;
    for(const y of ys){
      const x0=v.x+c*(s.hl+4.5)-q*y,y0=v.y+q*(s.hl+4.5)+c*y;
      const hit=info.wall<cap-0.1;
      const dist=hit?Math.max(4,info.wall):cap;
      const x1=v.x+c*(s.hl+dist)-q*y,y1=v.y+q*(s.hl+dist)+c*y;
      line(ctx,x0,y0,z+.08,x1,y1,z+.08,hit?'#ff5a4a':'rgba(180,220,255,.8)',1.3);
      if(hit)dot(ctx,x1,y1,z+.1,'#ff5a4a',3);
    }
  }

  function drawVeh(ctx,v,info){
    const z=v.z+.22,col=vehColor(info);
    arrow(ctx,v.x,v.y,z,v.x+Math.cos(info.hd)*12,v.y+Math.sin(info.hd)*12,z,'#ffcf57',1.7);
    arrow(ctx,v.x,v.y,z+.04,v.x+Math.cos(v.a)*9,v.y+Math.sin(v.a)*9,z+.04,'#f4efe4',1.3);
    line(ctx,v.x,v.y,z,info.tx,info.ty,B.groundAt(info.tx,info.ty,14)+.2,col,1.8);
    dot(ctx,info.tx,info.ty,B.groundAt(info.tx,info.ty,14)+.22,col,3.4);
    if(st.inspect||Math.hypot(v.x-B.cam.x,v.y-B.cam.y)<58)drawVehAvoid(ctx,v,info);
    if(info.junc){
      const jz=B.groundAt(info.junc.x,info.junc.y,14)+.16;
      const p=worldToScreen(info.junc.x,info.junc.y,jz);
      if(p){
        ctx.strokeStyle=info.red?'#ff5a4a':'#c9a0ff';
        ctx.lineWidth=1.6;ctx.beginPath();ctx.arc(p.x,p.y,9,0,Math.PI*2);ctx.stroke();
      }
    }
    if(info.stopX!=null){
      dot(ctx,info.stopX,info.stopY,B.groundAt(info.stopX,info.stopY,14)+.24,'#ff5a4a',4.2);
      label(ctx,info.stopX,info.stopY,B.groundAt(info.stopX,info.stopY,14)+2.4,'stop','#ff8a7a');
    }
    label(ctx,v.x,v.y,v.z+v.s.h+2.2,info.label,col);
  }

  function drawPed(ctx,p,info){
    const z=p.z+.18,col=pedColor(info);
    arrow(ctx,p.x,p.y,z,p.x+Math.cos(p.a)*6,p.y+Math.sin(p.a)*6,z,'#f4efe4',1.2);
    if(info.mode!=='wait'&&info.mode!=='social'&&info.mode!=='dead'){
      line(ctx,p.x,p.y,z,info.tx,info.ty,B.groundAt(info.tx,info.ty,14)+.18,col,1.5);
      dot(ctx,info.tx,info.ty,B.groundAt(info.tx,info.ty,14)+.2,col,2.8);
    }
    if(info.look){
      line(ctx,p.x,p.y,p.z+4.4,info.lookX,info.lookY,B.groundAt(info.lookX,info.lookY,14)+3,'#ffe08a',1.3);
      dot(ctx,info.lookX,info.lookY,B.groundAt(info.lookX,info.lookY,14)+.3,'#ffe08a',3);
    }
    label(ctx,p.x,p.y,p.z+7.2,info.label,col);
  }

  function resizeCanvas(c){
    const r=B.canvas.getBoundingClientRect();
    const dpr=Math.min(window.devicePixelRatio||1,2);
    const w=Math.max(1,Math.round(r.width*dpr)),h=Math.max(1,Math.round(r.height*dpr));
    if(c.width!==w||c.height!==h){c.width=w;c.height=h;}
    c.style.width=r.width+'px';c.style.height=r.height+'px';
    const ctx=c.getContext('2d');
    ctx.setTransform(dpr,0,0,dpr,0,0);
    return ctx;
  }

  function syncChrome(){
    const legend=document.getElementById('aiLegend');
    const inspect=document.getElementById('aiInspect');
    const show=st.on&&document.body.classList.contains('play')&&!document.body.classList.contains('map-open');
    if(legend)legend.classList.toggle('on',show);
    if(inspect){
      if(!show||!st.inspect){inspect.classList.remove('on');inspect.innerHTML='';}
    }
  }

  function fillInspect(info,kind,ref){
    const el=document.getElementById('aiInspect');
    if(!el||!st.inspect)return;
    const name=kind==='veh'?(ref.s&&ref.s.name)||'Vehicle':'Pedestrian';
    const tgt=Math.round(info.tx)+', '+Math.round(info.ty);
    el.innerHTML='<b>'+name+'</b><br>MODE '+info.label+
      '<br>TGT '+tgt+
      '<br>SPD '+Math.round(info.sp)+
      '<br>WANT '+Math.round(info.want);
    el.classList.add('on');
  }

  function draw(){
    const c=document.getElementById('aiDbg');
    if(!c||!B)return;
    inspectAlive();
    syncChrome();
    if(!st.on||!document.body.classList.contains('play')||B.mapActive()){
      const ctx=c.getContext('2d');ctx&&ctx.clearRect(0,0,c.width,c.height);
      return;
    }
    const ctx=resizeCanvas(c);
    ctxRef=ctx;
    ctx.clearRect(0,0,c.width,c.height);
    drawMap(ctx);

    let inspectInfo=null;
    if(st.cars){
      for(const v of B.veh){
        if(!v.ai||!v.occ||v.dead||v===B.P.veh)continue;
        if(!nearCam(v.x,v.y,20))continue;
        if(!inspecting('veh',v))continue;
        const info=snapVeh(v);if(!info)continue;
        drawVeh(ctx,v,info);
        if(st.inspect&&st.inspect.ref===v)inspectInfo={info,kind:'veh',ref:v};
      }
    }
    if(st.peds){
      for(let i=0;i<B.people.length;i++){
        const p=B.people[i];
        if(p.player||p.veh||p.gone)continue;
        if(!nearCam(p.x,p.y,16))continue;
        if(!inspecting('ped',p))continue;
        const info=snapPed(p,i);if(!info)continue;
        drawPed(ctx,p,info);
        if(st.inspect&&st.inspect.ref===p)inspectInfo={info,kind:'ped',ref:p};
      }
    }
    if(inspectInfo)fillInspect(inspectInfo.info,inspectInfo.kind,inspectInfo.ref);
    else{
      const el=document.getElementById('aiInspect');
      if(el){el.classList.remove('on');el.innerHTML='';}
    }
  }

  function screenToWorld(sx,sy){
    const rect=B.canvas.getBoundingClientRect();
    const nx=((sx-rect.left)/Math.max(rect.width,1))*2-1;
    const ny=1-((sy-rect.top)/Math.max(rect.height,1))*2;
    const zPlane=(B.P.veh?B.P.veh.z:B.P.z)+1;
    const ex=B.cam.x+B.cam.ox,ey=B.cam.y+B.cam.oy;
    return B.screenToGround(ex,ey,zPlane,nx,ny);
  }

  function tryPick(sx,sy){
    if(!overlayOn()||!B)return false;
    let best=null,bd=1e9,kind=null;
    if(st.cars){
      for(const v of B.veh){
        if(!v.ai||!v.occ||v.dead||v===B.P.veh)continue;
        const p=worldToScreen(v.x,v.y,v.z+2);if(!p)continue;
        const d=hypot(p.x-sx,p.y-sy);
        const rad=Math.max(16,v.s.hl*1.6);
        if(d<rad&&d<bd){bd=d;best=v;kind='veh';}
      }
    }
    if(st.peds){
      for(const p of B.people){
        if(p.player||p.veh||p.gone)continue;
        const s=worldToScreen(p.x,p.y,p.z+4);if(!s)continue;
        const d=hypot(s.x-sx,s.y-sy);
        if(d<14&&d<bd){bd=d;best=p;kind='ped';}
      }
    }
    if(!best){
      const w=screenToWorld(sx,sy);
      if(st.cars){
        for(const v of B.veh){
          if(!v.ai||!v.occ||v.dead||v===B.P.veh)continue;
          const d=hypot(v.x-w.x,v.y-w.y);
          if(d<Math.max(8,v.s.hl+2)&&d<bd){bd=d;best=v;kind='veh';}
        }
      }
      if(st.peds){
        for(const p of B.people){
          if(p.player||p.veh||p.gone)continue;
          const d=hypot(p.x-w.x,p.y-w.y);
          if(d<5&&d<bd){bd=d;best=p;kind='ped';}
        }
      }
    }
    if(best){st.inspect={kind,ref:best};return true;}
    st.inspect=null;
    return false;
  }

  window.AiDebug={bind,overlayOn,setOn,setCars,setPeds,flags,draw,tryPick};
})();
