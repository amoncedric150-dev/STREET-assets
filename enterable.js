/* =====================================================================
   enterable.js : bâtiments visitables dans la MÊME scène (option A)
   Branché sur index.html sans le modifier : il enveloppe canStand() et topAt()
   et ajoute 2 boutons. Si quelque chose échoue, le jeu continue normalement.
   Premier bâtiment : bureaux (façade vitrée, porte qui s'ouvre, open space,
   salle de réunion, accueil). Tout se règle dans CFG.
   ===================================================================== */
(function(){
'use strict';

const CFG={
 urls:['https://pub-7b4d28c9c7ac495bb95eceec5b276d84.r2.dev/Office/','Office/'], // où chercher les GLB (R2 d'abord, puis à côté de index.html)
 files:{chair:'chair.glb',table:'table.glb',pc:'pc.glb',deskset:'deskset.glb'},
 K:1.5,                                  // échelle du bâtiment : ton joueur mesure 3 m, donc tout est agrandi (porte ≈ 3,3 m)
 sizes:[[14,11],[11,9],[9,7.5]],         // tailles essayées (largeur × profondeur, avant K) jusqu'à trouver une place libre
 H:2.8, doorW:1.0, doorH:2.2, T:.25,     // hauteur sous plafond, porte, épaisseur des murs (avant K)
 rad:.45,                                // rayon du joueur pour les collisions (mètres du jeu)
 fix:{chair:0,pc:0,deskset:0},           // rotation en plus (radians) si un meuble regarde du mauvais côté
 btnGo:'right:10px;top:112px',           // position du bouton « Bâtiment »
 debug:true
};

const T=THREE,B=[];
const log=(...a)=>CFG.debug&&console.log('[BLD]',...a);
const say=t=>{try{msg.style.opacity=1;msg.textContent=t;setTimeout(()=>{msg.style.opacity=0},4500)}catch(e){}};

/* ---------- matériaux & aides ---------- */
function std(c,r,glow){const m=new T.MeshStandardMaterial({color:c,roughness:r==null?.9:r,metalness:0});m.emissive=new T.Color(c);m.emissiveIntensity=glow==null?.3:glow;return m}
const GLASS=new T.MeshStandardMaterial({color:0xaed4e6,transparent:true,opacity:.2,roughness:.08,metalness:.1,depthWrite:false,side:T.DoubleSide});
const DOORG=new T.MeshStandardMaterial({color:0x7fa8bb,transparent:true,opacity:.32,roughness:.08,metalness:.1,depthWrite:false,side:T.DoubleSide});
const M={floor:std(0x7d838a,1,.35),wall:std(0xdfe2e4,.95,.4),ceil:std(0xf2f2f0,1,.5),dark:std(0x23272c,.6,.1),wood:std(0x3b4047,.7,.15),top:std(0xb9a98f,.6,.2),
 desk:std(0xc8c8c4,.7,.25),pot:std(0x5a4636,.9,.2),leaf:std(0x3f7a45,.9,.3),light:new T.MeshBasicMaterial({color:0xfff4d8})};

function box(par,w,h,d,mat,x,y,z,col,B_){const m=new T.Mesh(new T.BoxGeometry(w,h,d),mat);m.position.set(x,y,z);par.add(m);
 if(col)B_.walls.push({x0:x-w/2,x1:x+w/2,z0:z-d/2,z1:z+d/2});return m}

function glow(root){root.traverse(o=>{if(!o.isMesh)return;[].concat(o.material).forEach(m=>{if(m&&m.isMeshStandardMaterial&&!m.userData.bg){m.userData.bg=1;m.emissive=new T.Color(0xffffff);if(m.map)m.emissiveMap=m.map;m.emissiveIntensity=.25}})})}

const GL=()=>typeof loader!=='undefined'?loader:new T.GLTFLoader();
function loadModel(name){return new Promise(res=>{const us=CFG.urls.map(u=>u+CFG.files[name]);(function next(){const u=us.shift();
  if(!u){console.warn('[BLD] modèle introuvable :',name);return res(null)}
  try{GL().load(u,g=>{glow(g.scene);res(g.scene)},undefined,next)}catch(e){next()}})()})}

function fitted(root,o){root.updateMatrixWorld(true);const s=new T.Box3().setFromObject(root).getSize(new T.Vector3());
 const k=o.h?o.h/s.y:(o.w?o.w/s.x:1);const w=new T.Group();w.add(root);root.scale.multiplyScalar(k);root.updateMatrixWorld(true);
 const b=new T.Box3().setFromObject(root),c=b.getCenter(new T.Vector3());root.position.set(root.position.x-c.x,root.position.y-b.min.y,root.position.z-c.z);w.updateMatrixWorld(true);return w}

function inst(wrap,pl,par){wrap.updateMatrixWorld(true);const ms=[];wrap.traverse(o=>{if(o.isMesh)ms.push(o)});
 const Q=new T.Quaternion(),Y=new T.Vector3(0,1,0),P4=new T.Matrix4(),X=new T.Matrix4(),one=new T.Vector3(1,1,1);
 ms.forEach(m=>{const im=new T.InstancedMesh(m.geometry,m.material,pl.length);
  pl.forEach((p,i)=>{Q.setFromAxisAngle(Y,p.r||0);P4.compose(new T.Vector3(p.x,p.y||0,p.z),Q,one);X.multiplyMatrices(P4,m.matrixWorld);im.setMatrixAt(i,X)});
  im.frustumCulled=false;par.add(im)})}

/* ---------- construction d'un bâtiment ---------- */
function build(cx,cz,rot,W,D,name){
 const K=CFG.K,H=CFG.H,dW=CFG.doorW,dH=CFG.doorH,t=CFG.T,y0=groundAtCity(cx,cz),th=rot*Math.PI/2;
 const b={name:name||'Bureaux',cx,cz,y0,rot,W,D,c:Math.cos(th),s:Math.sin(th),walls:[],
  R2:Math.pow(Math.hypot(W,D)/2*K+2.5,2),door:{p:0,target:0,t:0}};
 const G=new T.Group();G.position.set(cx,y0,cz);G.rotation.y=th;G.scale.setScalar(K);G.name='BLD_'+b.name;b.g=G;
 // sol, plafond/toit
 box(G,W,.1,D,M.floor,0,-.05,0);box(G,W,.2,D,M.ceil,0,H+.1,0);
 // murs : fond, gauche, droite (pleins)
 box(G,W,H,t,M.wall,0,H/2,-D/2+t/2,1,b);box(G,t,H,D,M.wall,-W/2+t/2,H/2,0,1,b);box(G,t,H,D,M.wall,W/2-t/2,H/2,0,1,b);
 // façade vitrée avec trou de porte (z = +D/2)
 const zf=D/2-.06;
 [[-W/2,-dW/2],[dW/2,W/2]].forEach(([x0,x1])=>{const sp=x1-x0,cxm=(x0+x1)/2;
  const g=new T.Mesh(new T.PlaneGeometry(sp,H),GLASS);g.position.set(cxm,H/2,zf);G.add(g);
  b.walls.push({x0,x1,z0:D/2-.15,z1:D/2});
  const n=Math.max(1,Math.round(sp/2.3));for(let i=0;i<=n;i++)box(G,.08,H,.1,M.dark,x0+sp*i/n,H/2,zf);
  box(G,sp,.08,.1,M.dark,cxm,.04,zf);box(G,sp,.08,.1,M.dark,cxm,H-.04,zf)});
 box(G,dW+.2,H-dH,.12,M.dark,0,(H+dH)/2,zf);                       // linteau au-dessus de la porte
 box(G,.08,dH,.12,M.dark,-dW/2-.04,dH/2,zf);box(G,.08,dH,.12,M.dark,dW/2+.04,dH/2,zf); // montants
 // battant de porte (pivote sur la charnière de gauche, s'ouvre vers l'intérieur)
 const hg=new T.Group();hg.position.set(-dW/2,0,zf);G.add(hg);b.hinge=hg;
 const leaf=new T.Mesh(new T.BoxGeometry(dW-.02,dH-.04,.04),DOORG);leaf.position.set(dW/2,dH/2,0);hg.add(leaf);
 box(hg,dW-.02,.1,.06,M.dark,dW/2,.07,0);box(hg,dW-.02,.1,.06,M.dark,dW/2,dH-.07,0);box(hg,.08,dH-.04,.06,M.dark,.04,dH/2,0);box(hg,.08,dH-.04,.06,M.dark,dW-.05,dH/2,0);
 box(hg,.05,.5,.07,M.dark,dW-.14,1.05,0);
 // lumières de plafond (émissives, aucun éclairage réel : léger sur mobile)
 const lg=new T.BoxGeometry(1.4,.04,.5),li=new T.InstancedMesh(lg,M.light,6),m4=new T.Matrix4();let k=0;
 for(const x of[-W/4-.5,0,W/4+.5])for(const z of[-D/4,D/6]){m4.makeTranslation(x,H-.03,z);li.setMatrixAt(k++,m4)}li.frustumCulled=false;G.add(li);
 // mobilier fait par code : accueil + plantes
 box(G,3.4,1.05,.7,M.wood,W/2-3.2,.525,D/2-1.7,1,b);box(G,3.5,.05,.8,M.top,W/2-3.2,1.07,D/2-1.7);
 [[W/2-.9,-D/2+.9],[-W/2+.9,D/2-.9],[W/2-.9,D/2-.9]].forEach(([x,z])=>{box(G,.5,.4,.5,M.pot,x,.2,z,1,b);
  const s=new T.Mesh(new T.IcosahedronGeometry(.45,0),M.leaf);s.position.set(x,.85,z);G.add(s)});
 scene.add(G);B.push(b);b.furn=furnish(b);
 return b}

/* ---------- mobilier en vrais modèles (chargés ensuite) ---------- */
function furnish(b){const W=b.W,D=b.D,G=b.g;
 return Promise.all(['chair','table','pc','deskset'].map(loadModel)).then(([chair,table,pc,deskset])=>{
  const F=CFG.fix,PI=Math.PI;
  const C=chair?fitted(chair,{h:.95}):null,TB=table?fitted(table,{h:.75}):null,PC=pc?fitted(pc,{w:.95}):null,DS=deskset?fitted(deskset,{}):null;
  // open space : 2 rangées de 3 bureaux (bureau par code + ordinateur + chaise)
  const dk=new T.Group();box(dk,1.6,.04,.8,M.desk,0,.74,0);box(dk,.04,.72,.78,M.desk,-.78,.36,0);box(dk,.04,.72,.78,M.desk,.78,.36,0);box(dk,1.5,.4,.03,M.desk,0,.5,-.36);
  const XS=[W/2-5.4,W/2-3.4,W/2-1.4],rows=[-D/2+1.1,-D/2+3.5],dp=[],cp=[],pp=[];
  rows.forEach(z=>XS.forEach(x=>{dp.push({x,z});cp.push({x,z:z+.95,r:PI+F.chair});pp.push({x,y:.76,z:z-.05,r:F.pc});b.walls.push({x0:x-.8,x1:x+.8,z0:z-.4,z1:z+.4})}));
  inst(dk,dp,G);if(C)inst(C,cp,G);if(PC)inst(PC,pp,G);
  // salle de réunion (fond gauche) : table de 4,5 m + 8 chaises
  if(TB){const tx=-W/2+4.2,tz=-D/2+2.1;inst(TB,[{x:tx,z:tz}],G);b.walls.push({x0:tx-2.25,x1:tx+2.25,z0:tz-.75,z1:tz+.75});
   if(C){const ch=[];[-1.5,0,1.5].forEach(o=>{ch.push({x:tx+o,z:tz-1.15,r:F.chair});ch.push({x:tx+o,z:tz+1.15,r:PI+F.chair})});
    ch.push({x:tx-2.6,z:tz,r:PI/2+F.chair});ch.push({x:tx+2.6,z:tz,r:-PI/2+F.chair});inst(C,ch,G)}}
  // 2 postes complets (bureau+chaise du GLB), à gauche devant
  if(DS){const dp2=[{x:-W/2+1.8,z:D/2-4.4,r:F.deskset},{x:-W/2+1.8,z:D/2-2.1,r:F.deskset}];inst(DS,dp2,G);dp2.forEach(p=>b.walls.push({x0:p.x-1.1,x1:p.x+1.1,z0:p.z-.9,z1:p.z+.9}))}
  log('mobilier prêt',{chair:!!C,table:!!TB,pc:!!PC,deskset:!!DS})})}

/* ---------- repères monde <-> local ---------- */
const toLocal=(b,x,z)=>{const dx=x-b.cx,dz=z-b.cz;return[(dx*b.c-dz*b.s)/CFG.K,(dx*b.s+dz*b.c)/CFG.K]};
const toWorld=(b,lx,lz)=>[b.cx+(lx*b.c+lz*b.s)*CFG.K,b.cz+(-lx*b.s+lz*b.c)*CFG.K];
// points utiles pour les PNJ plus tard : seuil dehors, point dedans, centre de la porte
const outside=(b,d)=>toWorld(b,0,b.D/2+(d||1.6));
const inside=(b,d)=>toWorld(b,0,b.D/2-(d||1.6));

/* ---------- collisions : on enveloppe canStand() et topAt() du jeu ---------- */
function test(b,x,z){const dx=x-b.cx,dz=z-b.cz;if(dx*dx+dz*dz>b.R2)return -1; // -1 : loin, la ville décide
 const r=CFG.rad,o=[[0,0],[r,0],[-r,0],[0,r],[0,-r]],dW=CFG.doorW;let ins=false;
 for(let i=0;i<5;i++){const ex=dx+o[i][0],ez=dz+o[i][1],lx=(ex*b.c-ez*b.s)/CFG.K,lz=(ex*b.s+ez*b.c)/CFG.K;
  if(i===0)ins=Math.abs(lx)<b.W/2&&Math.abs(lz)<b.D/2;
  for(const w of b.walls)if(lx>w.x0&&lx<w.x1&&lz>w.z0&&lz<w.z1)return 0;
  if(b.door.p<.85&&lx>-dW/2&&lx<dW/2&&lz>b.D/2-.2&&lz<b.D/2+.02)return 0}   // porte fermée = obstacle
 return ins?1:2}
function hook(){
 const oc=window.canStand,ot=window.topAt;
 window.canStand=function(x,z){for(const b of B){const r=test(b,x,z);if(r===0)return false;if(r===1)return true}return oc(x,z)};
 window.topAt=function(x,z){for(const b of B){const dx=x-b.cx,dz=z-b.cz;if(dx*dx+dz*dz>b.R2)continue;const l=toLocal(b,x,z);
   if(Math.abs(l[0])<b.W/2&&Math.abs(l[1])<b.D/2)return b.y0+CFG.K*(CFG.H+.4)}return ot(x,z)}} // la caméra se colle au joueur dedans, comme sous un toit

/* ---------- choix de l'emplacement : zone libre et plate près du joueur ---------- */
function clear(x,z,hw,hd){let g0=null;for(let i=-hw;i<=hw;i+=2){for(let j=-hd;j<=hd;j+=2){if(!canStandCity(x+i,z+j))return false;
  const g=groundAtCity(x+i,z+j);if(g0===null)g0=g;else if(Math.abs(g-g0)>.5)return false}}return true}
function findSpot(){const K=CFG.K,c=[];const L=MAP.list;
 for(let a=0;a<L.length;a+=3){const[x,z]=cellXZ(L[a]),d=Math.hypot(x-P.x,z-P.z);if(d>12&&d<150)c.push([x,z,d])}
 c.sort((p,q)=>p[2]-q[2]);
 for(const[W,D]of CFG.sizes)for(const[x,z]of c.slice(0,500))for(let rot=0;rot<4;rot++){
  const hw=((rot%2?D:W)*K)/2+2.5,hd=((rot%2?W:D)*K)/2+2.5;if(clear(x,z,hw,hd))return{x,z,rot,W,D}}
 return null}

/* ---------- porte, boutons, boucle ---------- */
let btnGo,btnDoor,placed=false;
function ui(){const st=document.createElement('style');
 st.textContent='.bldB{position:fixed;z-index:40;padding:10px 14px;border:0;border-radius:14px;background:rgba(0,0,0,.62);color:#fff;font:600 14px system-ui,sans-serif;-webkit-tap-highlight-color:transparent;touch-action:manipulation}';
 document.head.appendChild(st);
 btnGo=document.createElement('button');btnGo.className='bldB';btnGo.style.cssText=CFG.btnGo;btnGo.textContent='🏢 Bâtiment';document.body.appendChild(btnGo);
 btnDoor=document.createElement('button');btnDoor.className='bldB';btnDoor.style.cssText='left:50%;bottom:34%;transform:translateX(-50%);display:none;font-size:16px;padding:12px 20px';document.body.appendChild(btnDoor);
 btnGo.onclick=()=>{if(!B.length){place();return}const b=B[0],p=outside(b,2.5);P.x=p[0];P.z=p[1];P.y=groundAtCity(P.x,P.z);say('Devant la porte : appuie sur « Ouvrir »')};
 btnDoor.onclick=()=>{const b=nearDoor();if(b){b.door.target=b.door.target?0:1;b.door.t=0}}}
function place(){const s=findSpot();let b;
 if(s){b=build(s.x,s.z,s.rot,s.W,s.D);say('Bâtiment posé près de toi ('+s.W+'×'+s.D+')')}
 else{const W=CFG.sizes[2][0],D=CFG.sizes[2][1];b=build(P.x+(W/2*CFG.K+8),P.z,0,W,D);say('Aucune place libre trouvée : bâtiment posé de force à côté de toi (il peut chevaucher la ville)')}
 const p=outside(b,2.5);P.x=p[0];P.z=p[1];P.y=groundAtCity(P.x,P.z);log('posé',b)}
function nearDoor(){let best=null,bd=1e9;for(const b of B){const o=toWorld(b,0,b.D/2),d=Math.hypot(P.x-o[0],P.z-o[1]);if(d<bd){bd=d;best=b}}return bd<CFG.K*3.2?best:null}
function tick(b,dt){const d=b.door,ease=p=>p*p*(3-2*p);
 d.p+=(d.target?1:-1)*dt/.6;d.p=Math.max(0,Math.min(1,d.p));b.hinge.rotation.y=ease(d.p)*1.75;
 if(d.target){d.t+=dt;const o=toWorld(b,0,b.D/2);if(d.t>5&&Math.hypot(P.x-o[0],P.z-o[1])>CFG.K*5){d.target=0}}} // se referme toute seule quand on s'éloigne
let last=performance.now();
function loop(now){requestAnimationFrame(loop);const dt=Math.min(.1,(now-last)/1000);last=now;
 for(const b of B)tick(b,dt);
 const n=B.length?nearDoor():null;if(n){btnDoor.style.display='block';btnDoor.textContent=n.door.target?'🚪 Fermer':'🚪 Ouvrir'}else if(btnDoor)btnDoor.style.display='none'}

/* ---------- démarrage : on attend que la ville soit prête ---------- */
function ready(){try{return !!(MAP&&P&&scene&&window.canStand&&window.topAt&&canStandCity&&groundAtCity)}catch(e){return false}}
(function wait(){if(!ready())return setTimeout(wait,400);
 try{hook();ui();requestAnimationFrame(loop);log('prêt : touche « 🏢 Bâtiment »')}catch(e){console.warn('[BLD] échec',e)}})();

window.BLD={list:B,cfg:CFG,build,place,outside,inside,nearDoor,test};
})();
