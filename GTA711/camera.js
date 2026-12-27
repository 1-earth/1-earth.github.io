/* Chase camera matrices + mouse-to-ground aim.
   setLookAt packs rotation with basis *rows* at out[0,4,8], out[1,5,9], out[2,6,10] — keep lookRowBasis/screenToGround in sync; don't swap to library lookAt without testing render + aim. */
'use strict';

function tanHalf(d){return Math.tan(d*Math.PI/360);}
const FOV=tanHalf(46);
const VP=new Float32Array(16),Vmat=new Float32Array(16),Pmat=new Float32Array(16);
var asp=1.6;

function mul4(out,a,b){
  for(let c=0;c<4;c++){const ai0=a[c],ai1=a[4+c],ai2=a[8+c],ai3=a[12+c];
    out[c]=ai0*b[0]+ai1*b[1]+ai2*b[2]+ai3*b[3];
    out[4+c]=ai0*b[4]+ai1*b[5]+ai2*b[6]+ai3*b[7];
    out[8+c]=ai0*b[8]+ai1*b[9]+ai2*b[10]+ai3*b[11];
    out[12+c]=ai0*b[12]+ai1*b[13]+ai2*b[14]+ai3*b[15];
  }
}
function setLookAt(out,ex,ey,ez,cx,cy,cz,ux,uy,uz){
  let zx=ex-cx,zy=ey-cy,zz=ez-cz;let l=Math.hypot(zx,zy,zz);if(l<1e-8)return;zx/=l;zy/=l;zz/=l;
  let xx=uy*zz-uz*zy,xy=uz*zx-ux*zz,xz=ux*zy-uy*zx;l=Math.hypot(xx,xy,xz);if(l<1e-8)return;xx/=l;xy/=l;xz/=l;
  const yx=zy*xz-zz*xy,yy=zz*xx-zx*xz,yz=zx*xy-zy*xx;
  out[0]=xx;out[4]=xy;out[8]=xz;out[12]=-(xx*ex+xy*ey+xz*ez);
  out[1]=yx;out[5]=yy;out[9]=yz;out[13]=-(yx*ex+yy*ey+yz*ez);
  out[2]=zx;out[6]=zy;out[10]=zz;out[14]=-(zx*ex+zy*ey+zz*ez);
  out[3]=0;out[7]=0;out[11]=0;out[15]=1;
}
function setPersp(out,fovy,aspect,n,f){
  const t=Math.tan(fovy*Math.PI/360),nf=1/(n-f);
  out.fill(0);out[0]=1/(aspect*t);out[5]=1/t;out[10]=(f+n)*nf;out[11]=-1;out[14]=2*f*n*nf;
}
function setVPOrthoTop(ex,ey,h){
  const f=1/FOV,n=15,fr=600,A=(fr+n)/(n-fr),B=2*fr*n/(n-fr);
  VP.fill(0);VP[0]=f/asp;VP[5]=f;VP[10]=A;VP[11]=-1;VP[12]=-ex*f/asp;VP[13]=-ey*f;VP[14]=-h*A+B;VP[15]=h;
}
function camFootprint(){
  if(cam.elev>86){cam.hh=cam.h*FOV;cam.hw=cam.hh*asp;return;}
  const el=cam.elev*Math.PI/180,cl=Math.cos(el),sl=Math.sin(el),dist=cam.h/sl;
  const fy=46*Math.PI/180,reach=dist*Math.tan(fy*.5)*(1/cl)+cam.h*FOV*.35;
  cam.hh=reach+CAM_CFG.cullPad;cam.hw=cam.hh*asp+CAM_CFG.cullPad;
}
function syncViewAsp(){
  const el=typeof canvas!=='undefined'?canvas:null;
  const cw=el?Math.max(1,el.getBoundingClientRect().width):innerWidth;
  const ch=el?Math.max(1,el.getBoundingClientRect().height):innerHeight;
  const sc=typeof scale!=='undefined'?scale:1;
  const w=round(cw*sc),h=round(ch*sc);
  asp=h>0?w/h:cw/ch;
}
function buildVP(ex,ey){
  if(cam.elev>86||mapView.phase==='open'){setVPOrthoTop(ex,ey,cam.h);return;}
  const el=cam.elev*Math.PI/180,back=cam.h/Math.tan(el);
  const fx=cos(cam.yaw),fy=sin(cam.yaw);
  const cx=ex,cy=ey,cz=groundAt(cx,cy,SB)+3;
  const ex0=cx-fx*back,ey0=cy-fy*back,ez0=cz+cam.h;
  setLookAt(Vmat,ex0,ey0,ez0,cx,cy,cz,0,0,1);
  setPersp(Pmat,46,asp,15,600);
  mul4(VP,Pmat,Vmat);
}
function chaseEyeTarget(ex,ey){
  const el=cam.elev*Math.PI/180,back=cam.h/Math.tan(el),fx=cos(cam.yaw),fy=sin(cam.yaw);
  const cx=ex,cy=ey,cz=groundAt(cx,cy,SB)+3;
  return{epx:cx-fx*back,epy:cy-fy*back,epz:cz+cam.h,cx,cy,cz};
}
function lookRowBasis(epx,epy,epz,cx,cy,cz){
  let zx=epx-cx,zy=epy-cy,zz=epz-cz,l=Math.hypot(zx,zy,zz);if(l<1e-8)return null;zx/=l;zy/=l;zz/=l;
  const wux=0,wuy=0,wuz=1;
  let xx=wuy*zz-wuz*zy,xy=wuz*zx-wux*zz,xz=wux*zy-wuy*zx;
  l=Math.hypot(xx,xy,xz);xx/=l;xy/=l;xz/=l;
  const yx=zy*xz-zz*xy,yy=zz*xx-zx*xz,yz=zx*xy-zy*xx;
  return{rx:xx,ry:xy,rz:xz,ux:yx,uy:yy,uz:yz,fx:-zx,fy:-zy,fz:-zz};
}
function screenToGround(ex,ey,zPlane,nx,ny){
  if(cam.elev>86||mapView.phase==='open'){const k=(cam.h-zPlane)*FOV;return{x:ex+nx*k/asp,y:ey-ny*k};}
  const et=chaseEyeTarget(ex,ey),b=lookRowBasis(et.epx,et.epy,et.epz,et.cx,et.cy,et.cz);
  if(!b)return{x:ex,y:ey};
  const td=Math.tan(46*Math.PI/360),px=nx*asp*td,py=ny*td;
  let dx=b.fx+b.rx*px+b.ux*py,dy=b.fy+b.ry*px+b.uy*py,dz=b.fz+b.rz*px+b.uz*py;
  const dl=Math.hypot(dx,dy,dz);dx/=dl;dy/=dl;dz/=dl;
  if(Math.abs(dz)<1e-7)return{x:et.epx,y:et.epy};
  const t0=(zPlane-et.epz)/dz;
  return{x:et.epx+dx*t0,y:et.epy+dy*t0};
}
function mouseNDC(){
  const rect=canvas.getBoundingClientRect();
  return{nx:((mouse.x-rect.left)/max(rect.width,1))*2-1,ny:1-((mouse.y-rect.top)/max(rect.height,1))*2};
}
function aimPoint(){
  syncViewAsp();
  const zPlane=(P.veh?P.veh.z:P.z)+5;
  const{nx,ny}=mouseNDC();
  const ex=cam.x+cam.ox,ey=cam.y+cam.oy;
  const p=screenToGround(ex,ey,zPlane,nx,ny);
  mouse.wx=p.x;mouse.wy=p.y;
}