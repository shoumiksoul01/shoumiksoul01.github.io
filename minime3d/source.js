import * as T from 'three';
import {GLTFLoader} from 'three/examples/jsm/loaders/GLTFLoader.js';

const el=document.getElementById('minime'), hit=el&&el.querySelector('.mm-hit');
if(el&&hit) start().catch(e=>console.warn('3D mini me unavailable, keeping 2D:',e));

async function start(){
  const gl=new T.WebGLRenderer({antialias:true,alpha:true,powerPreference:'low-power'});
  const gltf=await new GLTFLoader().loadAsync(new URL('minime.glb?v=7',import.meta.url).href);
  let src; gltf.scene.traverse(o=>{if(o.isMesh)src=o});
  const rig=buildRig(src);
  const lids=makeLids(src,rig);
  const scene=new T.Scene();
  scene.add(new T.HemisphereLight(0xffffff,0x777788,2.4));
  const key=new T.DirectionalLight(0xffffff,1.2); key.position.set(1,2,3); scene.add(key);
  addRim(src.material);
  src.material.map.anisotropy=gl.capabilities.getMaxAnisotropy();
  const yawG=new T.Group(); yawG.add(rig.mesh); scene.add(yawG);
  const props=makeProps(rig), hand=makeThumb(rig);

  // view: feet at -0.5, room above for the hair, the cap and a raised hand
  const BOT=-0.53, TOP=0.67, cam=new T.OrthographicCamera(-.5,.5,TOP,BOT,.1,10);
  cam.position.z=3;
  const css=document.createElement('style');
  css.textContent=`
  #minime.d3{width:var(--mm3w);bottom:0}
  #minime.d3 .mm-flip,#minime.d3 .mm-flip *{display:none}
  #minime.d3 .mm-hit{position:relative;display:block;width:var(--mm3w);height:var(--mm3h);pointer-events:none;background:none;border:0;padding:0}
  #minime.d3 canvas{position:relative;display:block;width:100%;height:100%;pointer-events:none}
  #minime.d3 .mm3-shadow{position:absolute;left:27%;width:46%;bottom:-.3%;height:5.6%;background:radial-gradient(closest-side,rgba(14,4,26,.42),rgba(14,4,26,.24) 55%,transparent);pointer-events:none}
  #minime.d3 .mm3-zone{position:absolute;left:24%;right:24%;top:10%;bottom:4%;pointer-events:auto;cursor:grab}
  #minime.d3 .mm3-zone:active{cursor:grabbing}
  #minime.d3 .mm3-z{position:absolute;right:14%;top:8%;font:900 14px Kanit,sans-serif;color:#9db4ff;text-shadow:0 1px 3px #000;display:none;animation:mm3z 2s ease-in-out infinite}
  #minime.d3.sleep .mm3-z{display:block}
  @keyframes mm3z{0%{opacity:0;transform:translate(0,6px)}50%{opacity:1}100%{opacity:0;transform:translate(8px,-12px)}}`;
  document.head.appendChild(css);
  const zone=document.createElement('span'); zone.className='mm3-zone';
  const zz=document.createElement('span'); zz.className='mm3-z'; zz.textContent='z z';
  const shadow=document.createElement('span'); shadow.className='mm3-shadow';
  const v=new T.Vector3(), worldX=b=>b.getWorldPosition(v).x;
  let W,H;
  function size(){
    H=innerHeight<720?118:146; W=Math.round(H*.8);
    el.style.setProperty('--mm3w',W+'px'); el.style.setProperty('--mm3h',H+'px');
    gl.setPixelRatio(Math.min(3,Math.max(2,(devicePixelRatio||1)*1.5))); gl.setSize(W,H,false); // supersample: he is tiny on screen
    cam.left=-(TOP-BOT)*.4; cam.right=(TOP-BOT)*.4; cam.updateProjectionMatrix();
  }
  size(); addEventListener('resize',size);
  hit.append(shadow,gl.domElement,zone,zz); el.classList.add('d3');
  gl.domElement.addEventListener('webglcontextlost',()=>{el.classList.remove('d3');el.style.translate='';gl.domElement.remove();zone.remove();zz.remove();shadow.remove();dead=true});

  let px=null,py=null,hover=false,dead=false,waveUntil=performance.now()+2600;
  addEventListener('pointermove',e=>{px=e.clientX;py=e.clientY},{passive:true});
  zone.addEventListener('pointerenter',()=>{hover=true}); zone.addEventListener('pointerleave',()=>{hover=false});
  hit.addEventListener('focus',()=>{waveUntil=performance.now()+1600});

  const grab=makeGrab(el,zone);

  /* ---------- poses ---------- */
  const B=rig.bones, cur={}, DOWN=.736, qo=new T.Quaternion(), Z=new T.Vector3(0,0,1);
  let last=performance.now(), blinkFrame=0, nextBlink=last+2000, shut=0;
  function frame(now){
    if(dead)return;
    requestAnimationFrame(frame);
    if(document.hidden||(blinkFrame^=1))return;
    const dt=Math.min(.1,(now-last)/1000); last=now; const t=now/1000;
    const g=grab(now,dt); // being picked up beats every other pose
    const force=el.dataset.force, has=c=>!g.phase&&(force?force.split(' ').includes(c):el.classList.contains(c));
    const sec=el.dataset.force?el.dataset.fsec||'':el.dataset.sec;
    const walk=has('walk'), sit=has('sit'), sleep=has('sleep'), typing=has('typing'), chai=has('chai'), thumb=has('thumb'), jump=has('jump');
    const free=!walk&&!sit&&!sleep&&!typing&&!thumb;
    const clap=free&&has('clap'), point=free&&!clap&&has('point')&&(el.pointAt||document.querySelector('.rs-panel.open'));
    const wave=!g.phase&&!clap&&!point&&(has('wave')||!walk&&!sleep&&!typing&&(sit||hover||now<waveUntil));
    const breathe=Math.sin(t*2);
    // targets: [x,y,z] per bone. s=+1 is the arm on screen right.
    const P={root:[0,0,0],spine:[.012*breathe,0,0],head:[0,0,.025*Math.sin(t*.9)],
      armR:[0,0,-.55-.02*breathe],foreR:[-.08,0,-.1],armL:[0,0,.55+.02*breathe],foreL:[-.08,0,.1],
      thighR:[0,0,0],shinR:[0,0,0],thighL:[0,0,0],shinL:[0,0,0],footR:[0,0,0],footL:[0,0,0]};
    let y=.004*breathe, yaw=0;
    if(walk){
      const w=force&&el.dataset.fphase?+el.dataset.fphase:t*9.5, s=Math.sin(w), c=Math.cos(w);
      yaw=has('left')?-.95:.95;
      P.thighR=[-.55*s,0,0]; P.thighL=[.55*s,0,0];
      P.shinR=[.08+.7*Math.max(0,c),0,0]; P.shinL=[.08+.7*Math.max(0,-c),0,0];
      // heel strikes toe-up, rolls flat, pushes off the toe; pitch is relative to the ground
      const roll=v=>-.3*Math.max(0,v)**2+.4*Math.max(0,-v)**2;
      P.footR=[roll(s)-P.thighR[0]-P.shinR[0],0,0]; P.footL=[roll(-s)-P.thighL[0]-P.shinL[0],0,0];
      // arms trail the legs, forearms trail the arms
      const a=Math.sin(w-.45), f=Math.sin(w-1);
      P.armR=[.4*a,0,-.62]; P.armL=[-.4*a,0,.62];
      P.foreR=[-.22+.2*f,0,-.1]; P.foreL=[-.22-.2*f,0,.1];
      P.spine=[.05,.09*s,.025*s]; P.head=[-.02*Math.cos(2*w),-.06*s,-.02*s];
      y=.012*(c*c)-.008;
    }
    if(sit){
      yaw=has('right')?-.62:.62;
      P.thighR=[-1.45,0,.1]; P.thighL=[-1.45,0,-.1];
      P.shinR=[1.4+.18*Math.sin(t*2.4),0,0]; P.shinL=[1.4-.18*Math.sin(t*2.4),0,0];
      y=-.13;
    }
    if(wave){ P.armR=[-.15,0,.8]; P.foreR=[-.1,0,1.45+.38*Math.sin(t*10)]; P.head[2]=-.07; }
    if(typing){
      yaw=.3; P.armR=[-.75,0,-.62]; P.armL=[-.75,0,.62];
      P.foreR=[-.75+.14*Math.sin(t*17),0,-.15]; P.foreL=[-.75+.14*Math.sin(t*17+2),0,.15];
      P.head=[.2,0,0];
    }
    if(chai&&!typing){ const sip=Math.max(0,Math.sin(t*1.3))**3; P.armR=[-.55-.35*sip,0,-.6+.1*sip]; P.foreR=[-.9-.55*sip,0,-.35-.35*sip]; P.head=[.1*(1-sip)-.12*sip,0,0]; }
    if(clap){ // hands meet about three times a second
      const o=Math.abs(Math.sin(t*9.5)), mix=(a,b)=>a.map((v,i)=>v+(b[i]-v)*o);
      const a=mix([-.59,-.39,-.69],[-.29,-.08,-.35]), f=mix([-.72,.93,-1.39],[-.9,.77,-1.58]);
      P.armR=a; P.foreR=f; P.armL=[a[0],-a[1],-a[2]]; P.foreL=[f[0],-f[1],-f[2]];
      yaw=0; y=.008*o;
    }
    if(point){ // straight arm toward the open panel, on whichever side it is
      const r=point.getBoundingClientRect(), me=el.getBoundingClientRect();
      const dx=r.left+r.width/2-(me.left+W/2), dy=me.top+H*.5-(r.top+r.height/2);
      const up=Math.min(.9,Math.max(0,Math.atan2(dy,Math.abs(dx))));
      if(dx>=0){ P.armR=[-.2,0,up+DOWN]; P.foreR=[0,0,0]; } else { P.armL=[-.2,0,-up-DOWN]; P.foreL=[0,0,0]; }
      yaw=0;
    }
    if(thumb){ P.armR=[-.35,0,0]; P.foreR=[-.3,0,1.25]; yaw=0; }
    const prop=!g.phase&&!walk&&!typing&&!chai&&!wave&&!thumb&&!sit&&!sleep&&!clap&&!point;
    if(prop&&(sec==='research'||sec==='certifications'||sec==='contact')){ P.armR=[-.5,0,-.35]; P.foreR=[-.55,0,.25]; }
    if(sleep){ // sits down, hands in lap, head nods with slow breathing
      const slow=Math.sin(t*1.2);
      yaw=-.4; y=-.13;
      P.thighR=[-1.45,0,.1]; P.thighL=[-1.45,0,-.1]; P.shinR=[1.45,0,0]; P.shinL=[1.45,0,0];
      P.spine=[.12+.025*slow,0,.04]; P.head=[.38+.05*slow,0,.2];
      P.armR=[-.35,0,-.62]; P.armL=[-.35,0,.62]; P.foreR=[-.65,0,-.2]; P.foreL=[-.65,0,.2];
    }
    else if(!typing&&!chai&&!g.phase){
      // head follows the cursor, the Hire Me button, or the open chat
      let tx=px,ty=py;
      const tgt=thumb?document.querySelector('.nav-cta'):document.querySelector('#chat-panel.open')||point;
      if(tgt){const r=tgt.getBoundingClientRect(); tx=r.left+r.width/2; ty=r.top+r.height/2;}
      if(tx!==null&&!walk){
        const r=el.getBoundingClientRect(), dx=tx-(r.left+W/2), dy=ty-(r.top+H*.32);
        P.head[1]=Math.atan2(dx,420)*.7-yaw*.5; P.head[0]=Math.atan2(dy,420)*.35;
      }
    }
    if(jump)y+=.1*Math.abs(Math.sin(t*9));
    if(g.phase){
      const s=Math.sin(t*13), both=(a,f)=>{P.armR=a;P.foreR=f;P.armL=[a[0],-a[1],-a[2]];P.foreL=[f[0],-f[1],-f[2]]};
      y=0; yaw=0; P.spine=[0,0,0]; P.head=[-.08,0,.06*s];
      if(g.phase==='held'){ // arms flapping, legs pedalling
        P.armR=[0,0,DOWN+.45+.35*s]; P.armL=[0,0,-DOWN-.45+.35*s]; P.foreR=[0,0,.3*s]; P.foreL=[0,0,.3*s];
        P.thighR=[-.55*s,0,.12]; P.thighL=[.55*s,0,-.12]; P.shinR=[.6+.4*s,0,0]; P.shinL=[.6-.4*s,0,0];
      } else if(g.phase==='fall'){
        both([0,0,DOWN+1],[0,0,.2]); P.thighR=[-.4,0,.15]; P.thighL=[-.4,0,-.15]; P.shinR=P.shinL=[.7,0,0];
      } else if(g.phase==='land'){
        both([0,0,DOWN-.25],[-.2,0,.1]); P.thighR=[-.7,0,.1]; P.thighL=[-.7,0,-.1]; P.shinR=P.shinL=[1.15,0,0]; P.spine=[.25,0,0]; y=-.07;
      } else { // dust off: one hand brushes the jacket, then the other
        const a=[-.59,-.39,-.69], f=[-.72+.45*Math.sin(t*24),.93,-1.39];
        if(g.time<.55){P.armR=a;P.foreR=f} else {P.armL=[a[0],-a[1],-a[2]];P.foreL=[f[0],-f[1],-f[2]]}
        P.head=[.25,g.time<.55?.15:-.15,0];
      }
    }
    const k=1-Math.exp(-dt*(g.phase?24:clap?30:walk?20:11));
    for(const n in P){
      const c=cur[n]||(cur[n]=P[n].slice()); for(let i=0;i<3;i++)c[i]+=(P[n][i]-c[i])*k;
      if(n==='root')continue;
      // poses are written for arms resting 42 degrees down; this model rests in a T-pose
      const off=n.endsWith('R')?-DOWN:DOWN;
      if(n.startsWith('arm'))B[n].rotation.set(c[0],c[1],c[2]+off);
      else if(n.startsWith('fore')){qo.setFromAxisAngle(Z,off);B[n].rotation.set(c[0],c[1],c[2]);B[n].quaternion.premultiply(qo.clone().invert()).multiply(qo);}
      else B[n].rotation.set(c[0],c[1],c[2]);
    }
    // blink every few seconds; eyes stay closed for a nap
    if(now>nextBlink+170)nextBlink=now+2200+Math.random()*3500;
    const blink=now>nextBlink?Math.sin((now-nextBlink)/170*Math.PI):0;
    shut+=((sleep?1:0)-shut)*(1-Math.exp(-dt*5));
    lids(force&&has('blink')?1:Math.max(shut,blink));
    yawG.rotation.y+=(yaw-yawG.rotation.y)*(1-Math.exp(-dt*9));
    rig.mesh.position.y+=(y-rig.mesh.position.y)*(1-Math.exp(-dt*14));
    props.cap.visible=sec==='about'&&!sleep;
    props.laptop.visible=typing||sec==='projects'&&!g.phase&&!walk&&!sit&&!sleep&&!wave;
    props.cup.visible=chai&&!typing&&!walk&&!sit;
    props.tube.visible=prop&&sec==='research';
    props.cert.visible=prop&&sec==='certifications';
    props.env.visible=prop&&sec==='contact';
    hand.show(thumb);
    // swing while held, squash on impact, feet stay planted
    yawG.rotation.z=g.swing; yawG.scale.set(1+.16*g.squash,1-.22*g.squash,1+.16*g.squash); yawG.position.y=-.11*g.squash;
    // held things stay upright whatever the arm does
    scene.updateMatrixWorld(true);
    B.foreR.getWorldQuaternion(props.q).invert(); yawG.getWorldQuaternion(props.q2);
    for(const h of props.held)h.quaternion.copy(props.q).multiply(props.q2);
    if(thumb)hand.aim(yawG);
    // ground shadow: stays under him, shrinks and fades as he leaves the floor, spreads when he sits
    const up=Math.max(0,rig.mesh.position.y), low=Math.min(1,Math.max(0,-rig.mesh.position.y/.13));
    const mid=(worldX(B.root)*2+worldX(B.footR)+worldX(B.footL))/4;
    const high=Math.min(1,g.height/300); // the shadow stays on the floor while he is in the air
    shadow.style.transform=`translate(${(mid*H/(TOP-BOT)).toFixed(1)}px,${g.height.toFixed(1)}px) scale(${((1+.4*low)*(1-3.5*up)*(1-.5*high)).toFixed(3)})`;
    shadow.style.opacity=((1-5*up)*(1-.7*high)).toFixed(3);
    gl.render(scene,cam);
  }
  requestAnimationFrame(frame);
}

/* ---------- pick him up with the mouse: he dangles, falls, lands back on his own spot, dusts off ---------- */
function makeGrab(el,zone){
  let phase='', x=0, y=0, start=null, moved=false, since=0, swing=0, lastX=0, fx=0, fy=0, vy=0, fall=0;
  const set=p=>{phase=p;since=0};
  zone.addEventListener('pointerdown',e=>{
    moved=false;
    if(e.pointerType!=='mouse'||e.button!==0)return;
    e.preventDefault(); zone.setPointerCapture(e.pointerId);
    start={sx:e.clientX,sy:e.clientY,px:e.clientX,py:e.clientY,ox:x,oy:y};
  });
  zone.addEventListener('pointermove',e=>{
    if(!start)return;
    start.px=e.clientX; start.py=e.clientY;
    if(!moved&&Math.hypot(e.clientX-start.sx,e.clientY-start.sy)>6){moved=true;set('held');lastX=x;el.dispatchEvent(new Event('mm-wake'))}
  });
  const drop=()=>{
    if(!start)return; start=null;
    if(phase!=='held')return;
    set('fall'); fx=x; fy=y; vy=0; fall=Math.max(.2,Math.sqrt(2*-y/2600));
  };
  zone.addEventListener('pointerup',drop); zone.addEventListener('lostpointercapture',drop);
  zone.addEventListener('click',e=>{if(moved){e.stopPropagation();moved=false}}); // a drag is not a click

  return (now,dt)=>{
    since+=dt;
    let squash=0, lean=0;
    if(phase==='held'){
      const r=el.getBoundingClientRect(), left=r.left-x, top=r.top-y;
      x=Math.min(innerWidth-r.width-left,Math.max(-left,start.ox+start.px-start.sx));
      y=Math.min(0,Math.max(-top,start.oy+start.py-start.sy));
      lean=Math.max(-.6,Math.min(.6,(x-lastX)/Math.max(dt,.016)*.0009))+.07*Math.sin(now/160); lastX=x;
    } else if(phase==='fall'){
      vy+=2600*dt; y=Math.min(0,y+vy*dt);
      x=fx*Math.max(0,1-since/fall);
      if(y>=0&&since>=fall){x=y=0;set('land')}
    } else if(phase==='land'){
      squash=Math.sin(Math.min(1,since/.32)*Math.PI);
      if(since>.36)set('dust');
    } else if(phase==='dust'&&since>1.1){set('');el.dispatchEvent(new Event('mm-wake'))}
    swing+=(lean-swing)*(1-Math.exp(-dt*8));
    el.style.translate=x||y?`${x.toFixed(1)}px ${y.toFixed(1)}px`:'';
    return {phase,time:since,swing,squash,height:-y};
  };
}

/* ---------- thin purple rim: a fresnel on the edges of the dark parts only, so skin and shirt stay clean ---------- */
function addRim(mat){
  mat.onBeforeCompile=sh=>{
    sh.uniforms.rimA={value:new T.Color(0xb600a8)}; sh.uniforms.rimB={value:new T.Color(0x7621b0)};
    sh.fragmentShader='uniform vec3 rimA,rimB;\n'+sh.fragmentShader.replace('#include <map_fragment>','diffuseColor*=texture2D(map,vMapUv,-.75);') // bias toward the finer mip
      .replace('#include <opaque_fragment>',`
      float edge=smoothstep(.62,.95,1.-abs(dot(normal,geometryViewDir)));
      float dark=1.-smoothstep(.05,.2,dot(diffuseColor.rgb,vec3(.2126,.7152,.0722)));
      float side=mix(.45,1.,smoothstep(-.5,.7,normal.y*.5-normal.x));
      float low=mix(.35,1.05,smoothstep(-.47,-.33,-vViewPosition.y));
      float hair=mix(1.,.65,smoothstep(.1,.16,-vViewPosition.y));
      outgoingLight+=mix(rimB,rimA,smoothstep(-.4,.5,normal.y))*edge*dark*side*hair*low;
      #include <opaque_fragment>`);
  };
}

/* ---------- rig the static mesh in the browser ---------- */
function buildRig(src){
  const g=new T.BufferGeometry(), a=src.geometry.attributes, n=a.position.count;
  for(const [name,sz] of [['position',3],['normal',3],['uv',2]]){
    const out=new Float32Array(n*sz), at=a[name];
    for(let i=0;i<n;i++){out[i*sz]=at.getX(i);out[i*sz+1]=at.getY(i);if(sz===3)out[i*sz+2]=at.getZ(i);}
    g.setAttribute(name,new T.BufferAttribute(out,sz));
  }
  g.setIndex(src.geometry.index);
  const J={root:[0,-.171],spine:[0,-.171],head:[0,.11],armR:[.105,.082],foreR:[.23,.079],armL:[-.105,.082],foreL:[-.23,.079],
    thighR:[.055,-.175],shinR:[.088,-.306],thighL:[-.055,-.175],shinL:[-.088,-.306],
    footR:[.12,-.445,-.03],footL:[-.12,-.445,-.03]};
  const parent={spine:'root',head:'spine',armR:'spine',foreR:'armR',armL:'spine',foreL:'armL',thighR:'root',shinR:'thighR',thighL:'root',shinL:'thighL',footR:'shinR',footL:'shinL'};
  const names=Object.keys(J), bones={};
  for(const k of names){ bones[k]=new T.Bone(); bones[k].name=k; }
  for(const k of names){ const p=parent[k]; const o=p?J[p]:[0,0]; bones[k].position.set(J[k][0]-o[0],J[k][1]-o[1],(J[k][2]||0)-(o[2]||0)); if(p)bones[p].add(bones[k]); }
  const si=new Uint16Array(n*4), sw=new Float32Array(n*4), pos=g.attributes.position;
  const sm=(a,b,v)=>{const t=Math.min(1,Math.max(0,(v-a)/(b-a)));return t*t*(3-2*t)};
  for(let i=0;i<n;i++){
    const x=pos.getX(i), y=pos.getY(i), w={};
    const s=x>0?1:-1, S=s>0?'R':'L';
    const along=Math.abs(x)-.105, dist=Math.abs(y-.08); // T-pose: the arms lie flat
    let arm=(Math.abs(x)>.085&&y<.14)? sm(-.025,.05,along)*(1-sm(.048,.066,dist)) : 0;
    const fore=sm(.10,.15,along);
    if(arm>0){ w['arm'+S]=arm*(1-fore); w['fore'+S]=arm*fore; }
    let rest=1-arm;
    const hw=sm(.11,.14,y); w.head=rest*hw; rest*=1-hw;
    const lw=Math.abs(x)<.26? sm(-.178,-.228,y):0;
    if(lw>0){
      const rs=sm(-.014,.014,x), sh=sm(-.285,-.33,y);
      const ft=sm(-.425,-.458,y);
      w.thighR=rest*lw*rs*(1-sh); w.shinR=rest*lw*rs*sh*(1-ft); w.footR=rest*lw*rs*ft;
      w.thighL=rest*lw*(1-rs)*(1-sh); w.shinL=rest*lw*(1-rs)*sh*(1-ft); w.footL=rest*lw*(1-rs)*ft;
    }
    w.spine=rest*(1-lw);
    const top=Object.entries(w).filter(e=>e[1]>0).sort((p,q)=>q[1]-p[1]).slice(0,4), sum=top.reduce((t,e)=>t+e[1],0);
    top.forEach((e,j)=>{si[i*4+j]=names.indexOf(e[0]);sw[i*4+j]=e[1]/sum;});
  }
  g.setAttribute('skinIndex',new T.BufferAttribute(si,4)); g.setAttribute('skinWeight',new T.BufferAttribute(sw,4));
  src.material.side=T.DoubleSide;
  const mesh=new T.SkinnedMesh(g,src.material); mesh.frustumCulled=false;
  mesh.add(bones.root); mesh.updateMatrixWorld(true);
  mesh.bind(new T.Skeleton(names.map(k=>bones[k])));
  return {mesh,bones,J};
}

/* ---------- eyelids: the eyes are painted on, so skin patches slide down over them ---------- */
function makeLids(src,{bones,J}){
  const face=new T.Mesh(src.geometry,src.material), ray=new T.Raycaster(), dir=new T.Vector3(0,0,-1);
  const cast=(x,y)=>{ray.set(new T.Vector3(x,y,1),dir);return ray.intersectObject(face)[0]};
  const C=14,R=8, hw=.0245, up=.0135, down=.0135;
  const skin=src.material.clone(); skin.side=T.DoubleSide;
  const dark=new T.MeshBasicMaterial({color:0x2a1712,side:T.DoubleSide});
  const eyes=[[-.0634,.2668],[.037,.2694]].map(([cx,cy])=>{
    const depth=cast(cx,cy).point.z, grid=[];
    for(let i=0;i<=C;i++){
      const u=i/C*2-1, x=cx+u*hw, arch=Math.sqrt(Math.max(0,1-u*u*.92)), col=[];
      for(let j=0;j<=R;j++){
        const y=cy+up*arch-(up+down)*arch*j/R, h=cast(x,y), s=cast(x,y-.029); // skin colour comes from just under the eye
        const z=h&&h.point.z<depth+.006? h.point.z : depth-.002;             // ignore hits on the glasses frame
        col.push({x:x-J.head[0],y:y-J.head[1],z:z+.0022,u:s.uv.x,v:s.uv.y});
      }
      grid.push(col);
    }
    const strip=(rows,mat)=>{
      const g=new T.BufferGeometry(), idx=[], n=(C+1)*(rows+1);
      g.setAttribute('position',new T.BufferAttribute(new Float32Array(n*3),3));
      g.setAttribute('uv',new T.BufferAttribute(new Float32Array(n*2),2));
      const nm=new Float32Array(n*3); for(let i=0;i<n;i++)nm.set([0,.1,1],i*3);
      g.setAttribute('normal',new T.BufferAttribute(nm,3));
      for(let i=0;i<C;i++)for(let j=0;j<rows;j++){const a=i*(rows+1)+j,b=a+rows+1;idx.push(a,a+1,b,b,a+1,b+1)}
      g.setIndex(idx);
      const m=new T.Mesh(g,mat); m.frustumCulled=false; bones.head.add(m); return m;
    };
    return {grid,lid:strip(R,skin),lash:strip(1,dark)};
  });
  return shut=>{
    for(const {grid,lid,lash} of eyes){
      lid.visible=lash.visible=shut>.03; if(!lid.visible)continue;
      const at=(col,t)=>{const f=t*R,a=Math.min(R-1,f|0),k=f-a,p=col[a],q=col[a+1],o={};for(const n in p)o[n]=p[n]+(q[n]-p[n])*k;return o};
      grid.forEach((col,i)=>{
        for(let j=0;j<=R;j++){const o=at(col,shut*j/R),n=i*(R+1)+j;lid.geometry.attributes.position.setXYZ(n,o.x,o.y,o.z);lid.geometry.attributes.uv.setXY(n,o.u,o.v)}
        const e=at(col,shut); lash.geometry.attributes.position.setXYZ(i*2,e.x,e.y+.0012,e.z+.0006); lash.geometry.attributes.position.setXYZ(i*2+1,e.x,e.y-.0016,e.z+.0006);
      });
      for(const m of [lid,lash])m.geometry.attributes.position.needsUpdate=true;
      lid.geometry.attributes.uv.needsUpdate=true;
    }
  };
}

/* ---------- thumbs-up hand, swapped in for the right hand only during that pose ---------- */
function makeThumb({mesh,bones,J}){
  const g=mesh.geometry, p=g.attributes.position, uv=g.attributes.uv, full=g.index, ix=full.array;
  const gone=i=>p.getX(i)>.338&&Math.abs(p.getY(i)-.08)<.06;
  const keep=[]; for(let i=0;i<ix.length;i+=3)if(!(gone(ix[i])||gone(ix[i+1])||gone(ix[i+2])))keep.push(ix[i],ix[i+1],ix[i+2]);
  const cut=new T.BufferAttribute(new ix.constructor(keep),1);
  let v=0,best=9; for(let i=0;i<p.count;i++){const d=Math.abs(p.getX(i)-.37)+Math.abs(p.getY(i)-.08); if(d<best){best=d;v=i}}
  const skin=mesh.material, hand=new T.Group(); hand.visible=false;
  const add=(r,len,x,y,z,axis,sy=1,sz=1)=>{
    const c=new T.CapsuleGeometry(r,len,6,14); if(axis==='x')c.rotateZ(Math.PI/2); if(axis==='z')c.rotateX(Math.PI/2);
    c.scale(1,sy,sz); c.translate(x,y,z);
    const a=c.attributes.uv; for(let i=0;i<a.count;i++)a.setXY(i,uv.getX(v),uv.getY(v));
    hand.add(new T.Mesh(c,skin));
  };
  add(.021,.022,.006,0,0,'x',.9,1.05);                 // wrist, tucked into the cuff
  add(.027,.016,.038,-.002,-.004,'x',1.12,.8);         // palm
  for(let i=0;i<4;i++)add(.0088,.026,.064-(i===0)*.004,-.025+i*.0163,.004,'z');  // curled fingers
  add(.0112,.038,.026,.045,.006,'y');                  // thumb
  hand.position.set(.336-J.foreR[0],.08-J.foreR[1],-.032); bones.foreR.add(hand);
  const q=new T.Quaternion(), m=new T.Matrix4(), X=new T.Vector3(), Y=new T.Vector3(), Z=new T.Vector3();
  return {
    show(on){ if(hand.visible===on)return; hand.visible=on; g.setIndex(on?cut:full); },
    aim(){ // fingers follow the forearm, thumb stays pointing up
      bones.foreR.getWorldQuaternion(q); X.set(1,0,0).applyQuaternion(q); Y.set(0,1,0).addScaledVector(X,-X.y).normalize(); Z.crossVectors(X,Y);
      hand.quaternion.setFromRotationMatrix(m.makeBasis(X,Y,Z)).premultiply(q.invert()); hand.updateMatrixWorld(true);
    }
  };
}

/* ---------- little props ---------- */
function makeProps({bones}){
  const mat=c=>new T.MeshStandardMaterial({color:c,roughness:.7});
  const box=(w,h,d,c,x=0,y=0,z=0)=>{const m=new T.Mesh(new T.BoxGeometry(w,h,d),mat(c));m.position.set(x,y,z);return m};
  const cyl=(a,b,h,c)=>new T.Mesh(new T.CylinderGeometry(a,b,h,20),mat(c));
  const hold=(...kids)=>{const g=new T.Group();g.position.set(.16,0,.05);g.add(...kids);g.visible=false;bones.foreR.add(g);return g};
  const cap=new T.Group(); cap.add(box(.3,.018,.3,0x16161a),box(.012,.09,.012,0xf2b63c,.13,-.04,.13));
  const base=cyl(.11,.13,.06,0x16161a); base.position.y=-.038; cap.add(base);
  cap.position.set(0,.42,0); cap.rotation.z=-.08; cap.visible=false; bones.head.add(cap);
  const laptop=new T.Group(); laptop.add(box(.25,.016,.13,0xb9bcc6),box(.25,.15,.012,0x2b2d36,0,.07,.07),box(.04,.04,.004,0x9db4ff,0,.07,.078));
  laptop.position.set(0,.02,.22); laptop.visible=false; bones.spine.add(laptop);
  const cup=cyl(.042,.034,.075,0xf4efe6), tea=cyl(.036,.036,.004,0xb06a2c); tea.position.y=.038;
  const handle=new T.Mesh(new T.TorusGeometry(.022,.007,8,16),mat(0xf4efe6)); handle.position.x=.045;
  const liquid=cyl(.028,.028,.07,0x39d98a); liquid.position.y=-.035;
  const glass=cyl(.03,.03,.15,0xdfe8ff); glass.material.transparent=true; glass.material.opacity=.45;
  const cert=[box(.17,.12,.008,0xf7f3e8),box(.11,.008,.002,0x888888,0,.025,.006),box(.09,.008,.002,0x888888,0,.005,.006),box(.028,.028,.004,0xf2b63c,.045,-.03,.006)];
  const env=[box(.16,.105,.012,0xffffff),box(.096,.007,.002,0xc9477a,-.037,.012,.008),box(.096,.007,.002,0xc9477a,.037,.012,.008)];
  env[1].rotation.z=-.55; env[2].rotation.z=.55;
  const p={cap,laptop,cup:hold(cup,tea,handle),tube:hold(glass,liquid),cert:hold(...cert),env:hold(...env),q:new T.Quaternion(),q2:new T.Quaternion()};
  p.held=[p.cup,p.tube,p.cert,p.env];
  return p;
}
