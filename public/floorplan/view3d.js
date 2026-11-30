/* REXI floor plan: 3D view (view only).
   Built from the live layout that index.html hands over through window.FP3D.snapshot(), so desk numbers,
   seating and any layout edits show up here too. One plan unit is one inch.
   Three.js is bundled in ./vendor (no outside download). */
(function(){
"use strict";
if(window.FP3DView)return;
var BASE=(document.currentScript&&document.currentScript.src)||location.href;
var T=null;                       /* three.js module, loaded on first open */
var UI=null;                      /* overlay elements */
var R=null;                       /* renderer state */
var S3={mode:"orbit",walls:true,people:true,names:true,colors:true,sel:null,hover:null};

/* ---------- small helpers ---------- */
function esc(s){return String(s==null?"":s).replace(/[&<>"]/g,function(c){return {"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;"}[c];});}
function ftin(v){
  v=Math.round(v);var ft=Math.floor(v/12),inch=v-ft*12;
  return ft+"'-"+inch+'"';
}
function dimText(w,d,h){
  var a=Math.min(w,d),b=Math.max(w,d);
  return "Item "+ftin(a)+" x "+ftin(b)+(h?", "+ftin(h)+" tall":"");
}
function hexRGB(c){c=String(c||"#888888").replace("#","");if(c.length===3)c=c.replace(/./g,"$&$&");return [parseInt(c.substr(0,2),16),parseInt(c.substr(2,2),16),parseInt(c.substr(4,2),16)];}
function mix(a,b,t){
  var x=hexRGB(a),y=hexRGB(b);
  return "#"+[0,1,2].map(function(i){var v=Math.round(x[i]*(1-t)+y[i]*t);return (v<16?"0":"")+v.toString(16);}).join("");
}
function shade(c,t){return mix(c,"#000000",t);}
function lite(c,t){return mix(c,"#ffffff",t);}
function hashStr(s){var h=2166136261;s=String(s);for(var i=0;i<s.length;i++){h^=s.charCodeAt(i);h=Math.imul(h,16777619);}return h>>>0;}
function rnd(seed){var s=seed>>>0||1;return function(){s=(Math.imul(s,1664525)+1013904223)>>>0;return s/4294967296;};}

/* ---------- loading ---------- */
function loadThree(){
  if(T)return Promise.resolve(T);
  return import(new URL("vendor/three.module.min.js",BASE).href).then(function(m){T=m;return m;});
}

/* ---------- overlay UI ---------- */
var CSS=
"#fp3d{position:fixed;inset:0;z-index:2000;display:none;flex-direction:column;background:#dfe5ec;font-family:system-ui,-apple-system,'Segoe UI',Roboto,Arial,sans-serif;color:#1f2a37;-webkit-user-select:none;user-select:none}"+
"#fp3d.on{display:flex}"+
"#fp3d .f3bar{display:flex;flex-wrap:wrap;align-items:center;gap:8px;padding:8px 12px;background:#fff;border-bottom:1px solid #c5ced9;box-shadow:0 1px 4px rgba(20,30,50,.12);z-index:3;flex:none}"+
"#fp3d .f3bar button{font:inherit;font-size:13px;padding:6px 11px;border:1px solid #b7c2d0;background:#f6f8fb;border-radius:6px;color:#1f2a37;cursor:pointer;min-height:32px}"+
"#fp3d .f3bar button:hover{background:#e8eef6}"+
"#fp3d .f3bar button[aria-pressed=true]{background:#1b6ef3;color:#fff;border-color:#1b6ef3}"+
"#fp3d .f3bar .f3back{font-weight:600;background:#fff}"+
"#fp3d .f3bar .f3sep{width:1px;height:22px;background:#d3dae4}"+
"#fp3d .f3bar label{display:inline-flex;align-items:center;gap:5px;font-size:13px;cursor:pointer;padding:0 4px}"+
"#fp3d .f3bar .f3title{margin-left:auto;font-size:12px;color:#5a6676}"+
"#fp3d .f3stage{position:relative;flex:1;min-height:0;overflow:hidden;background:linear-gradient(#eef2f7,#d5dde8)}"+
"#fp3d canvas{position:absolute;left:0;top:0;width:100%;height:100%;display:block;touch-action:none;outline:none}"+
"#fp3d .f3info{position:absolute;left:12px;top:12px;max-width:280px;background:#fff;border:1px solid #c5ced9;border-radius:8px;box-shadow:0 4px 14px rgba(20,30,50,.18);padding:10px 12px;font-size:13px;display:none}"+
"#fp3d .f3info h3{margin:0 0 2px;font-size:16px}"+
"#fp3d .f3info .f3sub{color:#5a6676;margin:0 0 6px}"+
"#fp3d .f3info .who{display:flex;align-items:center;gap:8px;margin:6px 0}"+
"#fp3d .f3info .dot{width:14px;height:14px;border-radius:50%;flex:none;border:1px solid rgba(0,0,0,.25)}"+
"#fp3d .f3info button{font:inherit;font-size:12px;padding:4px 9px;border:1px solid #b7c2d0;background:#f6f8fb;border-radius:6px;cursor:pointer;margin-right:6px}"+
"#fp3d .f3info .f3x{position:absolute;right:6px;top:4px;border:0;background:none;font-size:18px;padding:0 4px;margin:0;color:#5a6676}"+
"#fp3d .f3tip{position:absolute;pointer-events:none;background:rgba(24,32,46,.94);color:#fff;font-size:12px;line-height:1.35;padding:5px 8px;border-radius:5px;display:none;white-space:nowrap;z-index:4}"+
"#fp3d .f3tip b{font-weight:600}"+
"#fp3d .f3hint{position:absolute;left:12px;bottom:10px;font-size:12px;color:#4a5667;background:rgba(255,255,255,.85);padding:5px 9px;border-radius:6px;max-width:60%}"+
"#fp3d .f3pad{position:absolute;right:14px;bottom:14px;display:grid;grid-template-columns:repeat(3,38px);grid-auto-rows:38px;gap:4px;background:rgba(255,255,255,.92);border:1px solid #c5ced9;border-radius:10px;padding:6px;box-shadow:0 3px 10px rgba(20,30,50,.18)}"+
"#fp3d .f3pad button{font:inherit;font-size:15px;border:1px solid #c0cad7;background:#f6f8fb;border-radius:6px;cursor:pointer;padding:0;color:#1f2a37;line-height:1}"+
"#fp3d .f3pad button:active{background:#d9e4f4}"+
"#fp3d .f3pad button.f3c{background:#e5edf9;font-weight:700}"+
"#fp3d .f3pad .cap{grid-column:1/4;font-size:10px;color:#5a6676;text-align:center;line-height:12px;height:12px;margin:-2px 0 -2px}"+
"#fp3d .f3msg{position:absolute;inset:0;display:flex;align-items:center;justify-content:center;font-size:15px;color:#33415a;pointer-events:none}"+
"@media (max-width:760px){#fp3d .f3hint{display:none}#fp3d .f3bar .f3title{display:none}}";

function el(tag,cls,html){var e=document.createElement(tag);if(cls)e.className=cls;if(html!=null)e.innerHTML=html;return e;}

function buildUI(){
  if(UI)return;
  var st=document.createElement("style");st.textContent=CSS;document.head.appendChild(st);
  var root=el("div");root.id="fp3d";root.setAttribute("role","dialog");root.setAttribute("aria-label","3D floor plan");
  root.innerHTML=
    '<div class="f3bar">'+
      '<button class="f3back" data-a="back" title="Close the 3D view (Esc)">← Back to 2D</button><span class="f3sep"></span>'+
      '<button data-a="whole" title="See the whole floor">Whole floor</button>'+
      '<button data-a="above" title="Look straight down">From above</button>'+
      '<button data-a="walk" aria-pressed="false" title="Walk through the floor at eye level">Walk</button>'+
      '<button data-a="hand" aria-pressed="false" title="Drag to slide the view">Hand</button><span class="f3sep"></span>'+
      '<label><input type="checkbox" data-c="walls" checked> Walls</label>'+
      '<label><input type="checkbox" data-c="people" checked> People</label>'+
      '<label><input type="checkbox" data-c="names" checked> Area names</label>'+
      '<label><input type="checkbox" data-c="colors" checked> Area colors</label><span class="f3sep"></span>'+
      '<button data-a="save" title="Save what you see as a picture">Save picture</button>'+
      '<span class="f3title">3D view · view only</span>'+
    '</div>'+
    '<div class="f3stage">'+
      '<div class="f3msg" data-r="msg">Loading 3D view…</div>'+
      '<div class="f3info" data-r="info"></div>'+
      '<div class="f3tip" data-r="tip"></div>'+
      '<div class="f3hint" data-r="hint"></div>'+
      '<div class="f3pad" data-r="pad">'+
        '<button data-p="rotl" title="Turn left">⟲</button><button data-p="up" title="Move forward">▲</button><button data-p="rotr" title="Turn right">⟳</button>'+
        '<button data-p="left" title="Move left">◀</button><button data-p="center" class="f3c" title="Center on the whole floor">●</button><button data-p="right" title="Move right">▶</button>'+
        '<button data-p="tiltu" title="Tilt up">⤒</button><button data-p="down" title="Move back">▼</button><button data-p="tiltd" title="Tilt down">⤓</button>'+
        '<button data-p="zin" title="Zoom in">+</button><button data-p="zout" title="Zoom out">−</button><span></span>'+
      '</div>'+
    '</div>';
  document.body.appendChild(root);
  UI={root:root,stage:root.querySelector(".f3stage"),info:root.querySelector('[data-r=info]'),tip:root.querySelector('[data-r=tip]'),hint:root.querySelector('[data-r=hint]'),msg:root.querySelector('[data-r=msg]')};

  root.querySelector(".f3bar").addEventListener("click",function(ev){
    var b=ev.target.closest("button[data-a]");if(!b)return;
    var a=b.getAttribute("data-a");
    if(a==="back")close();
    else if(a==="whole")viewWhole(true);
    else if(a==="above")viewAbove();
    else if(a==="walk")setMode(S3.mode==="walk"?"orbit":"walk");
    else if(a==="hand")setMode(S3.mode==="hand"?"orbit":"hand");
    else if(a==="save")savePicture();
  });
  root.querySelector(".f3bar").addEventListener("change",function(ev){
    var c=ev.target.getAttribute("data-c");if(!c)return;
    S3[c]=ev.target.checked;applyToggles();dirty();
  });
  UI.info.addEventListener("click",function(ev){
    var b=ev.target.closest("button");if(!b)return;
    if(b.hasAttribute("data-x"))selectDesk(null);
    if(b.hasAttribute("data-go")){var id=S3.sel;close();if(window.FP3D&&window.FP3D.select)window.FP3D.select(id);}
  });
  /* the pad: press and hold repeats */
  var held=null,tm=null;
  function stopHold(){if(tm){clearInterval(tm);tm=null;}held=null;}
  UI.stage.querySelector("[data-r=pad]").addEventListener("pointerdown",function(ev){
    var b=ev.target.closest("button[data-p]");if(!b)return;
    ev.preventDefault();held=b.getAttribute("data-p");padStep(held,1);
    tm=setInterval(function(){padStep(held,1);},70);
  });
  window.addEventListener("pointerup",stopHold);window.addEventListener("pointercancel",stopHold);
  window.addEventListener("keydown",function(ev){
    if(!UI.root.classList.contains("on"))return;
    if(ev.key==="Escape"){ev.stopPropagation();ev.preventDefault();close();return;}
    if(S3.mode==="walk"){var k=ev.key.toLowerCase();if("wasd".indexOf(k)>=0&&k.length===1||k.indexOf("arrow")===0){R.keys[k]=1;ev.preventDefault();ev.stopPropagation();dirty();}}
  },true);
  window.addEventListener("keyup",function(ev){if(R)R.keys[ev.key.toLowerCase()]=0;},true);
}

/* ---------- scene ---------- */
var GEO={};
function geo(){
  if(GEO.box)return GEO;
  GEO.box=new T.BoxGeometry(1,1,1);
  GEO.edges=new T.EdgesGeometry(GEO.box);
  GEO.cyl=new T.CylinderGeometry(1,1,1,18);
  GEO.sph=new T.SphereGeometry(1,16,12);
  GEO.hemi=new T.SphereGeometry(1,16,8,0,Math.PI*2,0,Math.PI/2);
  GEO.plane=new T.PlaneGeometry(1,1);
  return GEO;
}
var MATS={};
function mat(c,o){
  var k=c+(o?JSON.stringify(o):"");
  if(!MATS[k])MATS[k]=new T.MeshStandardMaterial(Object.assign({color:c,roughness:.82,metalness:.03},o||{}));
  return MATS[k];
}
var EDGE_MAT=null;
/* box with its bottom at y; coordinates are local to the parent */
function bx(parent,sx,sy,sz,px,py,pz,color,edge,o){
  var m=new T.Mesh(GEO.box,mat(color,o));
  m.scale.set(sx,sy,sz);m.position.set(px,py+sy/2,pz);
  if(edge){var l=new T.LineSegments(GEO.edges,EDGE_MAT);m.add(l);}
  parent.add(m);return m;
}
function cyl(parent,r,h,px,py,pz,color,o){
  var m=new T.Mesh(GEO.cyl,mat(color,o));
  m.scale.set(r,h,r);m.position.set(px,py+h/2,pz);parent.add(m);return m;
}
function sph(parent,rx,ry,rz,px,py,pz,color){
  var m=new T.Mesh(GEO.sph,mat(color));m.scale.set(rx,ry,rz);m.position.set(px,py,pz);parent.add(m);return m;
}
function plane(parent,w,d,px,py,pz,color,o){
  var m=new T.Mesh(GEO.plane,mat(color,o));
  m.rotation.x=-Math.PI/2;m.scale.set(w,d,1);m.position.set(px,py,pz);parent.add(m);return m;
}
function dirYaw(fx,fz){return Math.atan2(-fx,-fz);}   /* an object that looks along -z turns to look along (fx,fz) */

function labelSprite(text,color,worldH){
  var c=document.createElement("canvas"),g=c.getContext("2d"),fs=64;
  g.font="700 "+fs+"px system-ui,Arial,sans-serif";
  var w=Math.ceil(g.measureText(text).width)+56;c.width=w;c.height=fs+40;
  /* a blue sign with a white border, like the ones hung over each department */
  g.fillStyle="#1f3f9e";g.fillRect(0,0,w,c.height);g.strokeStyle="#ffffff";g.lineWidth=5;g.strokeRect(8,8,w-16,c.height-16);
  g.font="700 "+fs+"px system-ui,Arial,sans-serif";g.textAlign="center";g.textBaseline="middle";
  g.fillStyle="#ffffff";g.fillText(text,w/2,c.height/2+3);
  var tx=new T.CanvasTexture(c);tx.colorSpace=T.SRGBColorSpace;tx.anisotropy=4;
  var sp=new T.Sprite(new T.SpriteMaterial({map:tx,transparent:true,depthTest:false,depthWrite:false}));
  sp.scale.set(worldH*c.width/c.height,worldH,1);sp.renderOrder=20;
  return sp;
}

/* ---------- people ---------- */
function person(parent,st,seated,px,pz,yaw,name){
  var g=new T.Group();g.position.set(px,0,pz);g.rotation.y=yaw;parent.add(g);
  var sm=st.smock||"#3f73bd",pants=st.pants||"#2f3a4c",skin=st.skin||"#f0d2b8",hair=st.hair||"#33261f";
  var sheer=(st.hs||0);
  var torsoBottom,headY;
  if(seated){
    /* thighs forward, shins down, feet on the floor */
    bx(g,4.6,4.4,15,-3.1,18.4,-7.5,pants);bx(g,4.6,4.4,15,3.1,18.4,-7.5,pants);
    bx(g,4.2,17,4.2,-3.1,2.4,-14,pants);bx(g,4.2,17,4.2,3.1,2.4,-14,pants);
    bx(g,4.4,2.4,8,-3.1,0,-16,"#1f2229");bx(g,4.4,2.4,8,3.1,0,-16,"#1f2229");
    torsoBottom=20;headY=45.6;
  }else{
    bx(g,5,30,5.4,-3.1,3,0,pants);bx(g,5,30,5.4,3.1,3,0,pants);
    bx(g,5,3,9,-3.1,0,-1.6,"#1f2229");bx(g,5,3,9,3.1,0,-1.6,"#1f2229");
    torsoBottom=31;headY=57.4;
  }
  /* smock: a long coat on the lower half, a darker collar stripe */
  var th=seated?20:21;
  bx(g,14.4,th,8.6,0,torsoBottom,0,sm);
  bx(g,14.8,seated?9:12,9,0,torsoBottom-(seated?1:6),0,shade(sm,.12));
  bx(g,5.2,th*.7,.5,0,torsoBottom+th*.2,-4.4,shade(sm,.28));
  /* arms */
  if(seated){
    bx(g,3.8,11,3.8,-9,torsoBottom+8,0,sm);bx(g,3.8,11,3.8,9,torsoBottom+8,0,sm);
    bx(g,3.4,3.4,12,-8.4,torsoBottom+8,-6.4,sm);bx(g,3.4,3.4,12,8.4,torsoBottom+8,-6.4,sm);
    bx(g,3.2,3,3.4,-8.4,torsoBottom+8,-13,skin);bx(g,3.2,3,3.4,8.4,torsoBottom+8,-13,skin);
  }else{
    bx(g,3.8,19,3.8,-9.2,torsoBottom+1,0,sm);bx(g,3.8,19,3.8,9.2,torsoBottom+1,0,sm);
    bx(g,3.4,3.2,3.4,-9.2,torsoBottom-2,0,skin);bx(g,3.4,3.2,3.4,9.2,torsoBottom-2,0,skin);
  }
  /* neck, head, hair */
  cyl(g,2.1,3.4,0,torsoBottom+th-.6,0,skin);
  sph(g,5.2,5.6,5.2,0,headY,0,skin);
  var cap=new T.Mesh(GEO.hemi,mat(hair));cap.scale.set(5.7,5.6,5.7);cap.position.set(0,headY+.8,.7);cap.rotation.x=-.25;g.add(cap);
  if(sheer%3===0)bx(g,10.2,7.5,3,0,headY-5.8,2.6,hair);          /* longer hair */
  if(sheer%3===1)sph(g,2.6,2.6,2.6,0,headY+4.4,2.8,hair);         /* bun */
  /* face hint */
  sph(g,.8,.8,.6,-1.9,headY+.3,-4.9,"#2a2a2e");sph(g,.8,.8,.6,1.9,headY+.3,-4.9,"#2a2a2e");
  return g;
}

/* ---------- furniture ---------- */
function chairAt(parent,x,z,backDz,color){
  /* a black mesh task chair with arms and a five-star base; its back is on the side of backDz (+1: local +z) */
  var g=new T.Group();g.position.set(x,0,z);parent.add(g);
  var c=color||"#25282e",mesh="#1d2025";
  for(var k=0;k<5;k++){
    var sp=bx(g,9,1,1.5,0,1.6,0,"#2a2d33");sp.position.set(Math.cos(k*1.2566)*4.4,2.1,Math.sin(k*1.2566)*4.4);sp.rotation.y=-k*1.2566;
    sph(g,1.1,1.1,1.1,Math.cos(k*1.2566)*8.6,1.1,Math.sin(k*1.2566)*8.6,"#111317");
  }
  cyl(g,1.2,11,0,2.4,0,"#4a4f58");
  bx(g,16.5,2.6,16,0,14.2,0,c);
  bx(g,14.5,16,1.6,0,17.2,backDz*7.6,mesh);
  bx(g,15.5,2,1.8,0,31.5,backDz*7.6,c);
  bx(g,1.4,6,11,-8.6,17.2,0,c);bx(g,1.4,6,11,8.6,17.2,0,c);
  return g;
}
function deskTop(d,emp){
  return emp?"#4fbf68":"#9fd6aa";
}
function buildDesk(p,dk,emp,ctx){
  var g=new T.Group();g.position.set(p.x,0,p.y);g.rotation.y=-(p.rot||0)*Math.PI/180;ctx.items.add(g);
  var w=p.w,h=p.h,top=p.color||deskTop(dk,emp);
  bx(g,w,1.8,h,0,28.2,0,top,true);
  bx(g,1.3,28.2,h-4,-w/2+1.8,0,0,"#7d8998");bx(g,1.3,28.2,h-4,w/2-1.8,0,0,"#7d8998");
  bx(g,w-4,13,1,0,13,-h/2+2.2,"#8c97a6");
  bx(g,w-5,1.1,h-6,0,8.5,0,"#d9caa4",true);
  if(h>=22&&w>=26){
    var zb=-h/2+6.4;
    bx(g,8,.7,5.4,0,30,zb,"#2c323c");bx(g,1.8,6,1.2,0,30.4,zb,"#2c323c");
    bx(g,Math.min(w*.62,22),12.6,.9,0,36,zb,"#1d2128");
    bx(g,Math.min(w*.62,22)-1.8,10.8,.3,0,36.9,zb+.5,emp?"#86bdf0":"#2a3340");
    bx(g,Math.min(w*.5,15),.7,5,0,30,-h/2+13.8,"#3a4252");
    bx(g,2.6,.7,3.6,Math.min(w*.5,15)/2+3.5,30,-h/2+14,"#3a4252");
  }
  if(dk&&dk.chair)chairAt(g,0,h/2+8,1);
  /* a waste bin beside about half the desks, where there is room for it */
  if(dk&&dk.chair&&(hashStr(String(dk.id))%100)<50){
    var a=(p.rot||0)*Math.PI/180,lx=w/2+8,lz=h/2+4,wx=p.x+lx*Math.cos(a)-lz*Math.sin(a),wy=p.y+lx*Math.sin(a)+lz*Math.cos(a);
    if(tableBlocked(ctx.plan,wx,wy,p)===0){cyl(g,5.2,14,lx,0,lz,"#1b1d22");cyl(g,5.6,1,lx,13.4,lz,"#2b2e35");}
  }
  if(emp&&dk&&dk.chair){
    var pg=person(g,ctx.snap.charStyle(emp),true,0,h/2+8,0,emp.name);
    ctx.peopleNodes.push(pg);
    ctx.pick(pg,{type:"desk",id:dk.id,w:w,d:h,tall:30,seatedEmp:emp},14,46,14,0,0,0);
  }
  ctx.pick(g,{type:"desk",id:dk?dk.id:"",w:w,d:h,tall:30},w,32,h,0,0,0);
  return g;
}

function tableBlocked(plan,x,y,skipItem){
  var n=0;
  plan.forEach(function(q){
    if(q===skipItem||(q.k!=="table"&&q.k!=="desk"&&q.k!=="shelf"&&q.k!=="box"))return;
    var a=(q.rot||0)*Math.PI/180,dx=x-q.x,dy=y-q.y,lx=dx*Math.cos(a)+dy*Math.sin(a),ly=-dx*Math.sin(a)+dy*Math.cos(a);
    if(Math.abs(lx)<=q.w/2+6&&Math.abs(ly)<=q.h/2+6)n++;
  });
  return n;
}

function buildTable(p,dk,emp,ctx){
  var g=new T.Group();g.position.set(p.x,0,p.y);g.rotation.y=-(p.rot||0)*Math.PI/180;ctx.items.add(g);
  var w=p.w,h=p.h,station=!!(dk&&dk.st);
  if(!station&&Math.min(w,h)<=16){
    /* a steel monitor rail on posts, like the ones above the benches */
    var RL=Math.max(w,h),rl=w>=h?"x":"z",rn=Math.max(2,Math.round(RL/70)+1);
    bx(g,w,1.8,h,0,44,0,"#aab3bd",true);
    for(var q=0;q<rn;q++){var tq=-RL/2+2+(RL-4)*q/(rn-1);
      if(rl==="x")bx(g,2,44,Math.max(2,h),tq,0,0,"#8e98a4");else bx(g,Math.max(2,w),44,2,0,0,tq,"#8e98a4");}
    ctx.pick(g,{type:"item",name:"Monitor rail",w:w,d:h,tall:46},w,46,h,0,0,0);
    return g;
  }
  var top=p.color||(station?(emp?"#4fbf68":"#8fcf9b"):"#6bc27c");
  bx(g,w,1.8,h,0,28.2,0,top,true);
  /* legs: at the ends, and every ~70 inches along a long table */
  var L=Math.max(w,h),along=w>=h?"x":"z",n=Math.max(2,Math.round(L/70)+1);
  for(var i=0;i<n;i++){
    var t=n===1?0:(-L/2+3+(L-6)*i/(n-1));
    if(along==="x"){bx(g,1.8,28.2,Math.max(2,h-3),t,0,0,"#7d8998");}
    else{bx(g,Math.max(2,w-3),28.2,1.8,0,0,t,"#7d8998");}
  }
  if(station&&emp){
    var dirs={y:[0,1],ny:[0,-1],x:[1,0],nx:[-1,0]};
    var side=dk.side||(w<h?"x":"y"),v=dirs[side]||dirs.y;
    var half=(Math.abs(v[0])?w:h)/2;
    var sx=v[0]*(half+11),sz=v[1]*(half+11);
    /* a monitor and keyboard where this person sits */
    var mon=new T.Group();mon.position.set(v[0]*(half-8),0,v[1]*(half-8));
    mon.rotation.y=dirYaw(-v[0],-v[1]);
    g.add(mon);
    bx(mon,8,.7,5.4,0,30,0,"#2c323c");bx(mon,1.8,6,1.2,0,30.4,0,"#2c323c");
    bx(mon,21,12.6,.9,0,36,0,"#1d2128");bx(mon,19.2,10.8,.3,0,36.9,.5,"#86bdf0");
    bx(mon,14,.7,5,0,30,5.5,"#3a4252");
    /* the person on a stool, facing the table */
    chairAt(g,sx,sz,1,"#3d434d").rotation.y=dirYaw(-v[0],-v[1]);
    var pg=person(g,ctx.snap.charStyle(emp),true,sx,sz,dirYaw(-v[0],-v[1]),emp.name);
    ctx.peopleNodes.push(pg);
    ctx.pick(pg,{type:"desk",id:dk.id,w:w,d:h,tall:30,seatedEmp:emp},14,46,14,0,0,0);
  }
  if(p.label&&!station){/* labelled table: no extra geometry */}
  ctx.pick(g,{type:station?"desk":"item",name:station?"":"Table",id:dk?dk.id:"",w:w,d:h,tall:30},w,32,h,0,0,0);
  return g;
}

/* a seat marked on a long table: a place setting, with the person on the nearer long side */
function buildSeat(p,dk,emp,ctx,planAll){
  var w=18,h=18;
  var host=null;
  planAll.forEach(function(q){
    if(q.k!=="table")return;
    var a=(q.rot||0)*Math.PI/180,dx=p.x-q.x,dy=p.y-q.y,lx=dx*Math.cos(a)+dy*Math.sin(a),ly=-dx*Math.sin(a)+dy*Math.cos(a);
    if(Math.abs(lx)<=q.w/2+2&&Math.abs(ly)<=q.h/2+2)host=q;
  });
  var vx=0,vz=1,px=p.x,pz=p.y;
  if(host){
    var a=(host.rot||0)*Math.PI/180,ca=Math.cos(a),sa=Math.sin(a);
    var longX=host.w>=host.h;
    /* the two long sides, in plan coordinates */
    /* the two ways out of a long table are along its short axis */
    var o=longX?[[-sa,ca],[sa,-ca]]:[[ca,sa],[-ca,-sa]];
    var half=(longX?host.h:host.w)/2+12,best=null,bs=1e9;
    o.forEach(function(v){
      var cx=p.x+v[0]*half,cy=p.y+v[1]*half,sc=tableBlocked(planAll,cx,cy,host);
      if(sc<bs){bs=sc;best=v;}
    });
    vx=best[0];vz=best[1];
    /* stand clear of the table on that side */
    var along=(p.x-host.x)*(longX?ca:-sa)+(p.y-host.y)*(longX?sa:ca);
    var c0x=host.x+(longX?ca:-sa)*along,c0y=host.y+(longX?sa:ca)*along;
    px=c0x+vx*half;pz=c0y+vz*half;
  }
  var g=new T.Group();g.position.set(p.x,0,p.y);ctx.items.add(g);
  /* a seat is part of its table: the tooltip and the card give the table's size */
  var dimW=host?host.w:w,dimD=host?host.h:h;
  if(dk)ctx.dims[dk.id]={w:dimW,h:dimD};
  /* place setting on the table */
  var mon=new T.Group();g.add(mon);
  mon.rotation.y=dirYaw(-vx,-vz);
  bx(mon,8,.7,5.4,0,30,0,"#2c323c");bx(mon,1.8,6,1.2,0,30.4,0,"#2c323c");
  bx(mon,19,11.4,.9,0,36,0,"#1d2128");bx(mon,17.2,9.6,.3,0,36.8,.5,emp?"#86bdf0":"#2a3340");
  bx(mon,13,.7,4.6,0,30,5.4,"#3a4252");
  if(host){
    var ch=chairAt(ctx.items,px,pz,1,"#3d434d");ch.rotation.y=dirYaw(-vx,-vz);
    if(emp){
      var pg=person(ctx.items,ctx.snap.charStyle(emp),true,px,pz,dirYaw(-vx,-vz),emp.name);
      ctx.peopleNodes.push(pg);
      ctx.pick(pg,{type:"desk",id:dk.id,w:dimW,d:dimD,tall:30,seatedEmp:emp},14,46,14,0,0,0);
    }
  }else if(emp){
    var pg2=person(ctx.items,ctx.snap.charStyle(emp),false,p.x,p.y,0,emp.name);
    ctx.peopleNodes.push(pg2);
    ctx.pick(pg2,{type:"desk",id:dk.id,w:w,d:h,tall:66,seatedEmp:emp},14,62,14,0,0,0);
  }
  ctx.pick(g,{type:"desk",id:dk?dk.id:"",w:dimW,d:dimD,tall:30,seat:true},w,32,h,0,0,0);
}

function buildShelf(p,ctx){
  var g=new T.Group();g.position.set(p.x,0,p.y);g.rotation.y=-(p.rot||0)*Math.PI/180;ctx.items.add(g);
  var w=p.w,h=p.h,H=72,col=p.color||"#b9c1ca",r=rnd(hashStr("s"+p.u+p.x+p.y));
  var uw=2.2;
  var long=w>=h?"x":"z",L=Math.max(w,h),n=Math.max(2,Math.round(L/48));
  for(var i=0;i<=n;i++){
    var t=-L/2+L*i/n;
    if(long==="x"){bx(g,uw,H,Math.min(h,h),t,0,0,"#9aa3ae",false);}
    else{bx(g,Math.min(w,w),H,uw,0,0,t,"#9aa3ae",false);}
  }
  var levels=[10,28,46,64];
  levels.forEach(function(y){bx(g,w,1.2,h,0,y,0,col,true);});
  /* cartons on the shelves */
  var cols=["#c9a46a","#b98f55","#d6b883","#a98450","#23262c","#23262c","#2b4f8f"];
  levels.forEach(function(y,li){
    var cnt=Math.max(1,Math.round(L/30));
    for(var i=0;i<cnt;i++){
      if(r()<.18)continue;
      var t=-L/2+L*(i+.5)/cnt,bh=8+r()*8,bl=Math.max(6,L/cnt-4),bw=Math.max(4,(long==="x"?h:w)-3);
      if(long==="x")bx(g,bl,bh,bw,t,y+1.2,0,cols[(r()*7)|0],true);else bx(g,bw,bh,bl,0,y+1.2,t,cols[(r()*7)|0],true);
    }
  });
  ctx.pick(g,{type:"item",name:"Shelving",w:w,d:h,tall:H},w,H,h,0,0,0);
}

function buildBox(p,ctx){
  var g=new T.Group();g.position.set(p.x,0,p.y);g.rotation.y=-(p.rot||0)*Math.PI/180;ctx.items.add(g);
  if(p.robot){
    /* a modular robot cabinet: dark body, vertical slits, light squares, touchscreen and a tower light; its front faces local +z */
    var w=p.w,d=p.h,H=62,body=p.color||"#3b4049",fz=d/2+.35;
    bx(g,w,H,d,0,0,0,body,true);
    bx(g,w+1.2,3,d+1.2,0,H,0,shade(body,.25),true);
    bx(g,w-2,.8,.8,0,H*.42,fz,"#15181d");                                   /* door seam */
    [-.3,-.12,.06].forEach(function(k){bx(g,.9,H*.2,.7,w*k-w*.1,H*.5,fz,"#15181d");});   /* slits */
    [-.3,0,.3].forEach(function(k){bx(g,6,6,.7,w*k,H*.82,fz,"#c8ced6");bx(g,6,6,.7,w*k,H*.2,fz,"#c8ced6");});
    bx(g,15,11.5,1.2,w/2-15,H*.52,fz,"#1b1f26");bx(g,13,9.5,.5,w/2-15,H*.52+1,fz+.5,"#dfe6ee");   /* touchscreen */
    bx(g,1.1,13,1.1,-w/2+8,H+3,-d/2+8,"#8a929c");                           /* tower light */
    bx(g,3.4,2.6,3.4,-w/2+8,H+3+13,-d/2+8,"#e04a3a");bx(g,3.4,2.6,3.4,-w/2+8,H+3+10.4,-d/2+8,"#f0c040");bx(g,3.4,2.6,3.4,-w/2+8,H+3+7.8,-d/2+8,"#4fc46a",false,{emissive:"#2c8a45",emissiveIntensity:.8});
    ctx.pick(g,{type:"item",name:"Modular robot "+(p.label||""),w:w,d:d,tall:H},w,H+16,d,0,0,0);
    return;
  }
  var c=p.color||"#c9a46a",H=36;
  bx(g,p.w,5,p.h,0,0,0,"#8a6b3e",true);
  bx(g,p.w-1.5,H-5,p.h-1.5,0,5,0,c,true);
  if(p.w>=p.h)bx(g,p.w*.16,.4,p.h-1.5,0,H+.0,0,lite(c,.4),false);else bx(g,p.w-1.5,.4,p.h*.16,0,H+.0,0,lite(c,.4),false);
  ctx.pick(g,{type:"item",name:"Crate",w:p.w,d:p.h,tall:H},p.w,H,p.h,0,0,0);
}

/* ---------- rooms, walls, floors ---------- */
function wallSeg(ctx,a,b,side,H,y0){
  /* a wall piece between a and b (plan coords) on a rectangle side: top, bottom, left, right */
  var len=Math.hypot(b[0]-a[0],b[1]-a[1]);if(len<.5||H<=0)return;
  var cx=(a[0]+b[0])/2,cz=(a[1]+b[1])/2;
  var m=new T.Mesh(GEO.plane,ctx.wallMat);
  m.scale.set(len,H,1);m.position.set(cx,y0+H/2,cz);
  m.rotation.y={top:0,bottom:Math.PI,left:Math.PI/2,right:-Math.PI/2}[side];
  ctx.walls.add(m);
  var horiz=side==="top"||side==="bottom";
  /* a dark band along the foot of the wall */
  var nrm={top:[0,1],bottom:[0,-1],left:[1,0],right:[-1,0]}[side];
  if(y0===0){var bd=new T.Mesh(GEO.plane,ctx.bandMat);bd.scale.set(len,9,1);bd.position.set(cx+nrm[0]*.3,4.5,cz+nrm[1]*.3);bd.rotation.y=m.rotation.y;ctx.walls.add(bd);}
  var cap=new T.Mesh(GEO.box,ctx.capMat);
  cap.scale.set(horiz?len:4,1.4,horiz?4:len);cap.position.set(cx,y0+H-.7,cz);ctx.walls.add(cap);
}
function buildRoomWalls(rm,doors,ctx){
  var x0=rm.x-rm.w/2,x1=rm.x+rm.w/2,y0=rm.y-rm.h/2,y1=rm.y+rm.h/2,H=144,DH=84;
  var sides={top:{a:[x0,y0],b:[x1,y0],ax:0},bottom:{a:[x0,y1],b:[x1,y1],ax:0},left:{a:[x0,y0],b:[x0,y1],ax:1},right:{a:[x1,y0],b:[x1,y1],ax:1}};
  Object.keys(sides).forEach(function(k){
    var s=sides[k],ds=doors.filter(function(d){return d.side===k;}).sort(function(a,b){return a.at-b.at;});
    var lo=s.ax===0?s.a[0]:s.a[1],hi=s.ax===0?s.b[0]:s.b[1],fixed=s.ax===0?s.a[1]:s.a[0];
    function P(t){return s.ax===0?[t,fixed]:[fixed,t];}
    var cur=lo;
    ds.forEach(function(d){
      var d0=Math.max(lo,d.at-d.w/2),d1=Math.min(hi,d.at+d.w/2);
      wallSeg(ctx,P(cur),P(d0),k,H,0);
      wallSeg(ctx,P(d0),P(d1),k,H-DH,DH);         /* lintel over the opening */
      cur=d1;
      /* door frame */
      var horiz=s.ax===0;
      [d0,d1].forEach(function(t){var p=P(t);bx(ctx.walls,horiz?2.6:5,DH,horiz?5:2.6,p[0],0,p[1],"#8a6a46",false);});
      var pm=P((d0+d1)/2);bx(ctx.walls,horiz?(d1-d0):5,2.4,horiz?5:(d1-d0),pm[0],DH-2.4,pm[1],"#8a6a46",false);
    });
    wallSeg(ctx,P(cur),P(hi),k,H,0);
  });
}
function roomDoors(rooms){
  var main=rooms.slice().sort(function(a,b){return b.w*b.h-a.w*a.h;})[0],map=new Map(),W=48;
  rooms.forEach(function(r){map.set(r,[]);});
  rooms.forEach(function(r){
    if(r===main)return;
    var dx=main.x-r.x,dy=main.y-r.y,side;
    if(Math.abs(dy)/ (r.h/2+main.h/2) >= Math.abs(dx)/(r.w/2+main.w/2))side=dy>0?"bottom":"top";else side=dx>0?"right":"left";
    var opp={top:"bottom",bottom:"top",left:"right",right:"left"}[side];
    var at=(side==="top"||side==="bottom")?r.x:r.y;
    var lo=(side==="top"||side==="bottom")?main.x-main.w/2+40:main.y-main.h/2+40,hi=(side==="top"||side==="bottom")?main.x+main.w/2-40:main.y+main.h/2-40;
    at=Math.min(hi,Math.max(lo,at));
    map.get(r).push({side:side,at:at,w:W});
    map.get(main).push({side:opp,at:at,w:W,to:r});
  });
  return {map:map,main:main};
}

function floorTexture(){
  var c=document.createElement("canvas");c.width=c.height=256;var g=c.getContext("2d");
  g.fillStyle="#ffffff";g.fillRect(0,0,256,256);
  /* faint saw-cut joints and a little mottling, like polished concrete */
  g.strokeStyle="rgba(40,48,60,.22)";g.lineWidth=2;g.strokeRect(1,1,254,254);
  for(var k=0;k<90;k++){g.fillStyle="rgba("+(k%2?"255,255,255":"60,66,76")+","+(.008+Math.random()*.012)+")";g.beginPath();g.arc(Math.random()*256,Math.random()*256,10+Math.random()*30,0,6.3);g.fill();}
  var tx=new T.CanvasTexture(c);tx.wrapS=tx.wrapT=T.RepeatWrapping;tx.colorSpace=T.SRGBColorSpace;tx.anisotropy=4;
  return tx;
}

/* ---------- build the whole scene from the live layout ---------- */
function buildScene(){
  var snap=window.FP3D.snapshot(),plan=snap.plan;
  R.scene.children.slice().forEach(function(c){if(c.userData&&c.userData.fp)R.scene.remove(c);});
  var G={};
  ["floor","zonecol","walls","ceiling","items","people","labels","pick","mark"].forEach(function(k){G[k]=new T.Group();G[k].userData={fp:1};R.scene.add(G[k]);});
  R.G=G;R.picks=[];R.peopleNodes=[];
  var ctx={snap:snap,plan:plan,dims:{},items:G.items,walls:G.walls,people:G.people,peopleNodes:R.peopleNodes,
    wallMat:new T.MeshStandardMaterial({color:"#f3f4f6",roughness:.9,metalness:0,side:T.FrontSide}),
    bandMat:new T.MeshStandardMaterial({color:"#5d646f",roughness:.8,side:T.FrontSide}),
    capMat:new T.MeshStandardMaterial({color:"#8892a2",roughness:.7}),
    pick:function(node,info,sx,sy,sz,ox,oy,oz){
      var m=new T.Mesh(GEO.box,PICK_MAT);m.scale.set(sx,sy,sz);m.position.set(ox,oy+sy/2,oz);m.userData=info;
      node.add(m);R.picks.push(m);
    }};
  /* desks by item number */
  var byU={};snap.desks.forEach(function(d){byU[d.u]=d;});
  var bounds={x0:1e9,y0:1e9,x1:-1e9,y1:-1e9};
  function grow(x,y,w,h){bounds.x0=Math.min(bounds.x0,x-w/2);bounds.x1=Math.max(bounds.x1,x+w/2);bounds.y0=Math.min(bounds.y0,y-h/2);bounds.y1=Math.max(bounds.y1,y+h/2);}

  /* ground and room floors */
  var rooms=plan.filter(function(p){return p.k==="room";});
  rooms.forEach(function(r){grow(r.x,r.y,r.w,r.h);});
  plan.forEach(function(p){if(p.k!=="room"&&p.k!=="text")grow(p.x,p.y,Math.max(p.w,p.h),Math.max(p.w,p.h));});
  snap.zones.forEach(function(z){(z.rects||[]).forEach(function(q){grow(q[0]+q[2]/2,q[1]+q[3]/2,q[2],q[3]);});});
  if(!isFinite(bounds.x0)){bounds={x0:0,y0:0,x1:990,y1:1530};}
  var GX=bounds.x0-60,GZ=bounds.y0-60,GW=bounds.x1-bounds.x0+120,GH=bounds.y1-bounds.y0+120;
  plane(G.floor,GW,GH,GX+GW/2,-.6,GZ+GH/2,"#b8c0cb");
  var tex=floorTexture();
  var dm=rooms.length?roomDoors(rooms):{map:new Map(),main:null};
  rooms.forEach(function(r){
    var big=r.w*r.h>200000;
    var base=big?"#8f949b":mix("#8f949b",r.z&&snap.zoneColor(r.z)?snap.zoneColor(r.z):(r.fill||"#4a7ba6"),.3);
    var m=new T.Mesh(GEO.plane,new T.MeshStandardMaterial({color:base,roughness:.38,metalness:.06,map:tex}));
    m.material.map=tex.clone();m.material.map.needsUpdate=true;m.material.map.repeat.set(r.w/120,r.h/120);
    m.rotation.x=-Math.PI/2;m.scale.set(r.w,r.h,1);m.position.set(r.x,0,r.y);G.floor.add(m);
  });
  /* floor patches through the doorways between rooms */
  if(dm.main){
    dm.map.forEach(function(ds,r){
      if(r===dm.main)return;
      ds.forEach(function(d){
        var m=dm.main,gap,a,b;
        if(d.side==="top"||d.side==="bottom"){
          a=d.side==="bottom"?r.y+r.h/2:r.y-r.h/2;b=d.side==="bottom"?m.y-m.h/2:m.y+m.h/2;
          var lo=Math.min(a,b),hi=Math.max(a,b);if(hi-lo>.5)plane(G.floor,d.w,hi-lo,d.at,.05,(lo+hi)/2,"#8f949b");
        }else{
          a=d.side==="right"?r.x+r.w/2:r.x-r.w/2;b=d.side==="right"?m.x-m.w/2:m.x+m.w/2;
          var l2=Math.min(a,b),h2=Math.max(a,b);if(h2-l2>.5)plane(G.floor,h2-l2,d.w,(l2+h2)/2,.05,d.at,"#8f949b");
        }
      });
    });
  }
  /* department floors */
  snap.zones.forEach(function(z){
    var c=snap.zoneFloor[z.code];if(!c||z.code==="BRK")return;
    if(rooms.some(function(r){return r.z===z.code;}))return;
    (z.rects||[]).forEach(function(q){
      var m=plane(G.zonecol,q[2],q[3],q[0]+q[2]/2,.35,q[1]+q[3]/2,c,{transparent:true,opacity:.42});
      m.renderOrder=1;
      /* a green walkway line around the department, like the tape on the real floor */
      var LW=3,lc="#2fa24f";
      plane(G.floor,q[2],LW,q[0]+q[2]/2,.6,q[1]+LW/2,lc);plane(G.floor,q[2],LW,q[0]+q[2]/2,.6,q[1]+q[3]-LW/2,lc);
      plane(G.floor,LW,q[3],q[0]+LW/2,.6,q[1]+q[3]/2,lc);plane(G.floor,LW,q[3],q[0]+q[2]-LW/2,.6,q[1]+q[3]/2,lc);
    });
  });
  /* break room */
  var brk=snap.brk,brkRect=brk&&brk.rects&&brk.rects[0];
  if(brkRect){
    bx(G.floor,brkRect[2],2,brkRect[3],brkRect[0]+brkRect[2]/2,0,brkRect[1]+brkRect[3]/2,"#c8dce2",true);
    grow(brkRect[0]+brkRect[2]/2,brkRect[1]+brkRect[3]/2,brkRect[2],brkRect[3]);
  }

  /* walls, and a ceiling with strip lights that only shows when you walk */
  rooms.forEach(function(r){buildRoomWalls(r,dm.map.get(r)||[],ctx);});
  var panelMat=new T.MeshBasicMaterial({color:"#ffffff"}),ceilMat=new T.MeshBasicMaterial({color:"#cfd4db",side:T.FrontSide});
  rooms.forEach(function(r){
    var cm=new T.Mesh(GEO.plane,ceilMat);cm.rotation.x=Math.PI/2;cm.scale.set(r.w,r.h,1);cm.position.set(r.x,143.5,r.y);G.ceiling.add(cm);
    var nx=Math.max(1,Math.floor(r.w/96)),nz=Math.max(1,Math.floor(r.h/132));
    for(var ix=0;ix<nx;ix++)for(var iz=0;iz<nz;iz++){
      var lp=new T.Mesh(GEO.box,panelMat);lp.scale.set(54,1,13);
      lp.position.set(r.x-r.w/2+r.w*(ix+.5)/nx,142.6,r.y-r.h/2+r.h*(iz+.5)/nz);G.ceiling.add(lp);
    }
  });

  /* furniture and people */
  plan.forEach(function(p){
    var dk=byU[p.u]||null,emp=dk&&dk.emp?snap.emps[dk.emp]:null;
    if(p.k==="desk")buildDesk(p,dk,emp,ctx);
    else if(p.k==="table")buildTable(p,dk,emp,ctx);
    else if(p.k==="seat")buildSeat(p,dk,emp,ctx,plan);
    else if(p.k==="shelf")buildShelf(p,ctx);
    else if(p.k==="box")buildBox(p,ctx);
    else if(p.k==="chair"){var cg=chairAt(G.items,p.x,p.y,1,p.color||"#3d434d");cg.rotation.y=-(p.rot||0)*Math.PI/180;
      ctx.pick(cg,{type:"item",name:"Chair",w:18,d:18,tall:38},18,38,18,0,0,0);}
    else if(p.k==="cam"){var cm=bx(G.items,6,6,6,p.x,80,p.y,"#4a5160",false);}
  });
  /* people without a desk wait in the break room */
  if(brkRect){
    var un=Object.keys(snap.emps).map(function(k){return snap.emps[k];}).filter(function(e){return !e.desk;}).slice(0,40);
    var cols=Math.max(1,Math.floor((brkRect[2]-30)/26));
    un.forEach(function(e,i){
      var x=brkRect[0]+22+(i%cols)*26,z=brkRect[1]+58+Math.floor(i/cols)*28;
      if(z>brkRect[1]+brkRect[3]-12)return;
      var pg=person(G.items,snap.charStyle(e),false,x,z,Math.PI*.9,e.name);pg.position.y=2;
      R.peopleNodes.push(pg);
      var m=new T.Mesh(GEO.box,PICK_MAT);m.scale.set(16,66,16);m.position.set(0,33,0);m.userData={type:"person",name:e.name,role:e.role,w:16,d:16,tall:66};pg.add(m);R.picks.push(m);
    });
  }

  /* area names */
  var seen={};
  plan.forEach(function(p){
    if(p.k!=="text"||!p.label)return;
    seen[p.label]=1;
    var s=labelSprite(p.label,"#ffffff",Math.max(20,(p.h||20)*1.0));
    s.position.set(p.x,116,p.y);G.labels.add(s);
    /* two cords up to the ceiling */
    var hw=s.scale.x/2*.8;
    [-hw,hw].forEach(function(dx){var cd=bx(G.labels,.5,144-116-s.scale.y/2,.5,p.x+dx,116+s.scale.y/2,p.y,"#9aa3ae");});
  });
  rooms.forEach(function(r){
    if(r.label&&!seen[r.label]){var s=labelSprite(r.label,"#ffffff",26);s.position.set(r.x-r.w/2+Math.min(80,r.w/2),118,r.y+r.h/2-24);G.labels.add(s);}
  });
  if(brkRect){var bs=labelSprite("Break room",  "#ffffff",24);bs.position.set(brkRect[0]+brkRect[2]/2,100,brkRect[1]+22);G.labels.add(bs);}

  /* selection ring */
  var ring=new T.Mesh(new T.RingGeometry(.84,1,40),new T.MeshBasicMaterial({color:"#ffd400",side:T.DoubleSide,transparent:true,opacity:.95,depthTest:false}));
  ring.rotation.x=-Math.PI/2;ring.visible=false;ring.renderOrder=15;G.mark.add(ring);R.ring=ring;
  R.hl=new T.LineSegments(GEO.edges,new T.LineBasicMaterial({color:"#ffd400",depthTest:false}));
  R.hl.visible=false;R.hl.renderOrder=16;G.mark.add(R.hl);
  R.dims=ctx.dims;R.bounds=bounds;R.deskInfo={};snap.desks.forEach(function(d){R.deskInfo[d.id]=d;});R.snap=snap;
  applyToggles();
}
var PICK_MAT=null;
function applyToggles(){
  if(!R||!R.G)return;
  R.G.walls.visible=S3.walls;R.G.labels.visible=S3.names;R.G.zonecol.visible=S3.colors;R.G.ceiling.visible=S3.mode==="walk"&&S3.walls;
  R.peopleNodes.forEach(function(n){n.visible=S3.people;});
}

/* ---------- camera ---------- */
function dirty(){if(R)R.need=true;}
function camFromOrbit(){
  var c=R.cam,o=R.orb;
  var sp=Math.sin(o.phi),cp=Math.cos(o.phi);
  c.position.set(o.tx+o.dist*sp*Math.sin(o.theta),o.ty+o.dist*cp,o.tz+o.dist*sp*Math.cos(o.theta));
  c.up.set(0,1,0);c.lookAt(o.tx,o.ty,o.tz);
}
function camFromWalk(){
  var c=R.cam,w=R.walk;
  c.position.set(w.x,66,w.z);
  var cp=Math.cos(w.pitch);
  c.up.set(0,1,0);
  c.lookAt(w.x+(-Math.sin(w.yaw))*cp,66+Math.sin(w.pitch),w.z+(-Math.cos(w.yaw))*cp);
}
function applyCam(){if(S3.mode==="walk")camFromWalk();else camFromOrbit();dirty();}
function wholeState(){
  var b=R.bounds,cx=(b.x0+b.x1)/2,cz=(b.y0+b.y1)/2,w=b.x1-b.x0,h=b.y1-b.y0;
  var phi=.98,theta=.62,r=Math.hypot(w,h)/2;
  var fov=R.cam.fov*Math.PI/180,aspect=R.cam.aspect;
  var dist=r/Math.sin(Math.min(fov/2,Math.atan(Math.tan(fov/2)*aspect)))*.62;
  return {tx:cx,ty:0,tz:cz,theta:theta,phi:phi,dist:Math.max(300,dist)};
}
function animateTo(s){
  var o=R.orb,from={tx:o.tx,ty:o.ty,tz:o.tz,theta:o.theta,phi:o.phi,dist:o.dist},t0=performance.now(),D=520;
  var dth=((s.theta-from.theta+Math.PI)%(2*Math.PI)+2*Math.PI)%(2*Math.PI)-Math.PI;
  R.anim={step:function(now){
    var k=Math.min(1,(now-t0)/D),e=k<.5?2*k*k:1-Math.pow(-2*k+2,2)/2;
    o.tx=from.tx+(s.tx-from.tx)*e;o.ty=from.ty+(s.ty-from.ty)*e;o.tz=from.tz+(s.tz-from.tz)*e;
    o.theta=from.theta+dth*e;o.phi=from.phi+(s.phi-from.phi)*e;o.dist=from.dist*Math.pow(s.dist/from.dist,e);
    applyCam();
    if(k>=1)R.anim=null;
  }};
  dirty();
}
function viewWhole(anim){
  if(S3.mode==="walk")setMode("orbit",true);
  var s=wholeState();
  if(anim)animateTo(s);else{Object.assign(R.orb,s);applyCam();}
}
function viewAbove(){
  if(S3.mode==="walk")setMode("orbit",true);
  var b=R.bounds,w=b.x1-b.x0,h=b.y1-b.y0,fov=R.cam.fov*Math.PI/180;
  var need=Math.max(h/2/Math.tan(fov/2),w/2/(Math.tan(fov/2)*R.cam.aspect))*1.08;
  animateTo({tx:(b.x0+b.x1)/2,ty:0,tz:(b.y0+b.y1)/2,theta:0,phi:.001,dist:Math.max(300,need)});
}
function setMode(m,silent){
  var prev=S3.mode;
  if(m===prev)return;
  if(prev==="walk"){R.cam.fov=35;R.cam.near=2;R.cam.updateProjectionMatrix();}
  S3.mode=m;
  UI.root.querySelector('[data-a=walk]').setAttribute("aria-pressed",String(m==="walk"));
  UI.root.querySelector('[data-a=hand]').setAttribute("aria-pressed",String(m==="hand"));
  if(m==="walk"){
    var o=R.orb;
    /* start where the view was centered, looking the way the orbit camera looked */
    R.walk={x:o.tx,z:o.tz,yaw:o.theta,pitch:-.05};
    R.cam.fov=62;R.cam.near=1;R.cam.updateProjectionMatrix();
    R.anim=null;
  }else if(prev==="walk"&&!silent){/* back to the orbit camera where it was */}
  setHint();applyToggles();applyCam();
}
function setHint(){
  UI.hint.textContent=S3.mode==="walk"?"Walk: drag to look around, W A S D or the arrow keys to move, scroll to step. Click a desk for details."
    :S3.mode==="hand"?"Hand: drag to slide the view, scroll to zoom. Click a desk for details."
    :"Drag to turn the view, right-drag or Shift-drag to slide, scroll to zoom. Click a desk for details.";
}
function padStep(k,n){
  if(!R)return;
  var o=R.orb;
  if(S3.mode==="walk"){
    var w=R.walk,sp=22,fx=-Math.sin(w.yaw),fz=-Math.cos(w.yaw);
    if(k==="up"){w.x+=fx*sp;w.z+=fz*sp;}else if(k==="down"){w.x-=fx*sp;w.z-=fz*sp;}
    else if(k==="left"){w.x+=fz*sp;w.z-=fx*sp;}else if(k==="right"){w.x-=fz*sp;w.z+=fx*sp;}
    else if(k==="rotl")w.yaw+=.07;else if(k==="rotr")w.yaw-=.07;
    else if(k==="tiltu")w.pitch=Math.min(1.2,w.pitch+.05);else if(k==="tiltd")w.pitch=Math.max(-1.2,w.pitch-.05);
    else if(k==="zin"){w.x+=fx*sp;w.z+=fz*sp;}else if(k==="zout"){w.x-=fx*sp;w.z-=fz*sp;}
    else if(k==="center"){setMode("orbit");viewWhole(true);return;}
    clampWalk();applyCam();return;
  }
  var step=o.dist*.035;
  var rx=Math.cos(o.theta),rz=-Math.sin(o.theta),fx2=-Math.sin(o.theta),fz2=-Math.cos(o.theta);
  if(k==="up"){o.tx+=fx2*step;o.tz+=fz2*step;}else if(k==="down"){o.tx-=fx2*step;o.tz-=fz2*step;}
  else if(k==="left"){o.tx-=rx*step;o.tz-=rz*step;}else if(k==="right"){o.tx+=rx*step;o.tz+=rz*step;}
  else if(k==="rotl")o.theta+=.06;else if(k==="rotr")o.theta-=.06;
  else if(k==="tiltu")o.phi=Math.max(.001,o.phi-.04);else if(k==="tiltd")o.phi=Math.min(1.5,o.phi+.04);
  else if(k==="zin")o.dist=Math.max(60,o.dist*.93);else if(k==="zout")o.dist=Math.min(6500,o.dist/.93);
  else if(k==="center"){viewWhole(true);return;}
  R.anim=null;applyCam();
}
function clampWalk(){
  var b=R.bounds,w=R.walk;
  w.x=Math.min(b.x1+40,Math.max(b.x0-40,w.x));w.z=Math.min(b.y1+40,Math.max(b.y0-40,w.z));
}

/* ---------- picking ---------- */
function pickAt(cx,cy){
  var rc=R.canvas.getBoundingClientRect();
  R.ndc.set(((cx-rc.left)/rc.width)*2-1,-((cy-rc.top)/rc.height)*2+1);
  R.ray.setFromCamera(R.ndc,R.cam);
  /* people hide when switched off, so they can't be picked either */
  var list=R.picks.filter(function(m){
    var n=m;while(n){if(n.visible===false)return false;n=n.parent;}return true;
  });
  var hits=R.ray.intersectObjects(list,false);
  /* a person is in front of the desk they sit at, so prefer people when both are hit */
  for(var i=0;i<hits.length;i++){return hits[i].object;}
  return null;
}
function worldBox(m){
  m.updateWorldMatrix(true,false);
  return m;
}
function showTip(m,ev){
  var tip=UI.tip;
  if(!m){tip.style.display="none";return;}
  var u=m.userData,lines=[];
  if(u.type==="desk"){
    var d=R.deskInfo[u.id],emp=d&&d.emp?R.snap.emps[d.emp]:null;
    lines.push("<b>Desk "+esc(u.id)+"</b> · "+(emp?esc(emp.name):"Vacant"));
  }else if(u.type==="person"){lines.push("<b>"+esc(u.name)+"</b>"+(u.role?" · "+esc(u.role):""));}
  else lines.push("<b>"+esc(u.name||"Item")+"</b>");
  lines.push(dimText(u.w,u.d,u.tall));
  tip.innerHTML=lines.join("<br>");tip.style.display="block";
  var rc=UI.stage.getBoundingClientRect(),x=ev.clientX-rc.left+14,y=ev.clientY-rc.top+16;
  tip.style.left=Math.min(x,rc.width-tip.offsetWidth-8)+"px";tip.style.top=Math.min(y,rc.height-tip.offsetHeight-8)+"px";
}
function highlight(m){
  if(!m){R.hl.visible=false;dirty();return;}
  m.updateWorldMatrix(true,false);
  R.hl.matrix.copy(m.matrixWorld);R.hl.matrixAutoUpdate=false;R.hl.visible=true;dirty();
}
function selectDesk(id){
  S3.sel=id||null;
  var info=UI.info;
  if(!id){info.style.display="none";R.ring.visible=false;dirty();return;}
  var d=R.deskInfo[id];if(!d){info.style.display="none";return;}
  var emp=d.emp?R.snap.emps[d.emp]:null,zn=(R.snap.zones.filter(function(z){return z.code===d.zone;})[0]||{}).name||d.zone;
  var st=emp?R.snap.charStyle(emp):null;
  info.innerHTML='<button class="f3x" data-x aria-label="Close">×</button><h3>Desk '+esc(d.id)+'</h3><p class="f3sub">'+esc(zn)+' · '+esc(dimText((R.dims[d.id]||{w:d.w}).w,(R.dims[d.id]||{h:d.h}).h,30))+'</p>'+
    (emp?'<div class="f3who"><span class="f3dot" style="background:'+esc(st.smock)+'"></span><span><b>'+esc(emp.name)+'</b><br><span class="f3sub">'+esc(emp.role||"")+'</span></span></div>':'<p>Vacant</p>')+
    '<div><button data-go>Show on 2D plan</button></div>';
  info.style.display="block";
  var dd=R.dims[d.id]||{w:d.w,h:d.h},rr=Math.min(60,Math.max(dd.w,dd.h)*.55+8);
  R.ring.scale.set(rr,rr,1);R.ring.position.set(d.x,1.2,d.y);R.ring.visible=true;dirty();
}

/* ---------- pointer / wheel ---------- */
function bindControls(){
  var cv=R.canvas,drag=null;
  cv.addEventListener("contextmenu",function(e){e.preventDefault();});
  cv.addEventListener("pointerdown",function(e){
    cv.setPointerCapture(e.pointerId);
    drag={x:e.clientX,y:e.clientY,sx:e.clientX,sy:e.clientY,b:e.button,shift:e.shiftKey,moved:false};
    R.anim=null;
  });
  cv.addEventListener("pointermove",function(e){
    if(!drag){
      if(R.lastHoverT&&e.timeStamp-R.lastHoverT<40)return;R.lastHoverT=e.timeStamp;
      var m=pickAt(e.clientX,e.clientY);S3.hover=m;showTip(m,e);highlight(m);cv.style.cursor=m?"pointer":(S3.mode==="hand"?"grab":"default");return;
    }
    var dx=e.clientX-drag.x,dy=e.clientY-drag.y;drag.x=e.clientX;drag.y=e.clientY;
    if(Math.abs(e.clientX-drag.sx)+Math.abs(e.clientY-drag.sy)>4)drag.moved=true;
    if(!drag.moved)return;
    UI.tip.style.display="none";
    if(S3.mode==="walk"){var w=R.walk;w.yaw-=dx*.0045;w.pitch=Math.max(-1.2,Math.min(1.2,w.pitch-dy*.0045));applyCam();return;}
    var o=R.orb,pan=S3.mode==="hand"||drag.b===2||drag.b===1||drag.shift;
    if(pan){
      var k=o.dist*.0017,rx=Math.cos(o.theta),rz=-Math.sin(o.theta),fx=-Math.sin(o.theta),fz=-Math.cos(o.theta);
      o.tx+=-rx*dx*k+fx*dy*k;o.tz+=-rz*dx*k+fz*dy*k;
    }else{
      o.theta-=dx*.0055;o.phi=Math.min(1.5,Math.max(.001,o.phi-dy*.0055));
    }
    applyCam();
  });
  function up(e){
    if(!drag)return;
    var d=drag;drag=null;
    try{cv.releasePointerCapture(e.pointerId);}catch(x){}
    if(!d.moved&&d.b===0){
      var m=pickAt(e.clientX,e.clientY);
      if(m&&m.userData.type==="desk")selectDesk(m.userData.id);
      else if(m&&m.userData.type==="person"){selectDesk(null);}
      else selectDesk(null);
    }
  }
  cv.addEventListener("pointerup",up);cv.addEventListener("pointercancel",up);
  cv.addEventListener("pointerleave",function(){if(!drag){UI.tip.style.display="none";highlight(null);}});
  cv.addEventListener("wheel",function(e){
    e.preventDefault();R.anim=null;
    var f=Math.exp(e.deltaY*(e.deltaMode===1?.05:.0013));
    if(S3.mode==="walk"){var w=R.walk,s=-e.deltaY*.35,fx=-Math.sin(w.yaw),fz=-Math.cos(w.yaw);w.x+=fx*s;w.z+=fz*s;clampWalk();}
    else{var o=R.orb;o.dist=Math.min(6500,Math.max(60,o.dist*f));}
    applyCam();
  },{passive:false});
}

/* ---------- render loop ---------- */
function loop(now){
  if(!R||!R.running)return;
  R.raf=requestAnimationFrame(loop);
  var dt=Math.min(.05,(now-(R.last||now))/1000);R.last=now;
  if(R.anim){R.anim.step(now);}
  if(S3.mode==="walk"){
    var w=R.walk,k=R.keys,sp=(k.shift?340:170)*dt,fx=-Math.sin(w.yaw),fz=-Math.cos(w.yaw),mv=false;
    if(k.w||k.arrowup){w.x+=fx*sp;w.z+=fz*sp;mv=true;}
    if(k.s||k.arrowdown){w.x-=fx*sp;w.z-=fz*sp;mv=true;}
    if(k.a){w.x+=fz*sp;w.z-=fx*sp;mv=true;}
    if(k.d){w.x-=fz*sp;w.z+=fx*sp;mv=true;}
    if(k.arrowleft){w.yaw+=1.8*dt;mv=true;}
    if(k.arrowright){w.yaw-=1.8*dt;mv=true;}
    if(mv){clampWalk();camFromWalk();R.need=true;}
  }
  if(R.need){R.need=false;R.renderer.render(R.scene,R.cam);}
}
function resize(){
  if(!R)return;
  var rc=UI.stage.getBoundingClientRect(),w=Math.max(200,rc.width),h=Math.max(200,rc.height);
  R.renderer.setPixelRatio(Math.min(window.devicePixelRatio||1,2));
  R.renderer.setSize(w,h,false);
  R.cam.aspect=w/h;R.cam.updateProjectionMatrix();dirty();
}
function savePicture(){
  if(!R)return;
  var keep=R.hl.visible,keepRing=R.ring.visible;R.hl.visible=false;
  R.renderer.render(R.scene,R.cam);
  var url=R.canvas.toDataURL("image/png");
  R.hl.visible=keep;R.ring.visible=keepRing;dirty();
  var a=document.createElement("a");a.href=url;
  var d=new Date(),p=function(n){return (n<10?"0":"")+n;};
  a.download="rexi-floorplan-3d-"+d.getFullYear()+p(d.getMonth()+1)+p(d.getDate())+".png";
  document.body.appendChild(a);a.click();a.remove();
}

/* ---------- open / close ---------- */
function init(){
  if(R)return;
  geo();
  EDGE_MAT=new T.LineBasicMaterial({color:"#27303d",transparent:true,opacity:.5});
  PICK_MAT=new T.MeshBasicMaterial({visible:false});
  var canvas=document.createElement("canvas");canvas.tabIndex=0;
  UI.stage.insertBefore(canvas,UI.stage.firstChild);
  var renderer=new T.WebGLRenderer({canvas:canvas,antialias:true,alpha:false,preserveDrawingBuffer:false});
  renderer.setClearColor("#dfe5ec");
  var scene=new T.Scene();
  scene.add(new T.HemisphereLight("#ffffff","#8f9bad",1.55));
  var sun=new T.DirectionalLight("#ffffff",1.5);sun.position.set(-500,1400,-300);scene.add(sun);
  var fill=new T.DirectionalLight("#dfe8ff",.55);fill.position.set(700,600,900);scene.add(fill);
  var cam=new T.PerspectiveCamera(35,1,2,12000);
  R={canvas:canvas,renderer:renderer,scene:scene,cam:cam,orb:{tx:495,ty:0,tz:765,theta:.62,phi:.98,dist:2800},walk:{x:0,z:0,yaw:0,pitch:0},
     keys:{},need:true,running:false,ray:new T.Raycaster(),ndc:new T.Vector2(),picks:[],peopleNodes:[],anim:null};
  bindControls();
  if(window.ResizeObserver)new ResizeObserver(resize).observe(UI.stage);
  window.addEventListener("resize",resize);
}
function open(){
  buildUI();
  UI.root.classList.add("on");
  UI.msg.style.display="flex";UI.msg.textContent="Loading 3D view…";
  document.documentElement.style.overflow="hidden";
  return loadThree().then(function(){
    try{
      init();
      S3.mode="orbit";UI.root.querySelector('[data-a=walk]').setAttribute("aria-pressed","false");UI.root.querySelector('[data-a=hand]').setAttribute("aria-pressed","false");
      R.cam.fov=35;R.cam.near=2;
      resize();
      buildScene();
      S3.sel=null;UI.info.style.display="none";
      setHint();
      Object.assign(R.orb,wholeState());applyCam();
      UI.msg.style.display="none";
      R.running=true;R.last=0;R.need=true;cancelAnimationFrame(R.raf);R.raf=requestAnimationFrame(loop);
      R.canvas.focus({preventScroll:true});
    }catch(err){
      UI.msg.style.display="flex";UI.msg.textContent="The 3D view could not start on this device. "+(err&&err.message?err.message:"");
      if(window.console)console.error(err);
    }
  }).catch(function(err){
    UI.msg.style.display="flex";UI.msg.textContent="The 3D view could not load. Check your connection and try again.";
    if(window.console)console.error(err);
  });
}
function close(){
  if(!UI)return;
  UI.root.classList.remove("on");
  document.documentElement.style.overflow="";
  if(R){R.running=false;cancelAnimationFrame(R.raf);R.keys={};}
  var b=document.getElementById("view3dBtn");if(b)b.focus();
}
window.FP3DView={open:open,close:close,isOpen:function(){return !!(UI&&UI.root.classList.contains("on"));},
  _state:function(){return {S3:S3,R:R};}};
})();
