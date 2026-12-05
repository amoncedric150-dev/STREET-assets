/* =====================================================================
   Animaux.js : pigeons animés (GLB riggé + 12 clips), branché sur le jeu existant.
   - Même principe que Perso.js : fichier séparé, window.ANIMAUX, rien ne casse si ça échoue.
   - index.html appelle seulement :
       ANIMAUX.preload(ctx)  pendant l'écran de chargement (télécharge le GLB une seule fois)
       ANIMAUX.onSpawn()     à la fin de spawn() (donc dans start(o)) : fait apparaître les pigeons autour de P
       ANIMAUX.update(dt)    à chaque image (via updateBirds)
   - Optimisation iPhone : AUCUNE ombre · un petit pool de VRAIS pigeons (SkinnedMesh + AnimationMixer)
     pour ceux qui sont proches / devant la caméra · les autres = 2 InstancedMesh minuscules (1 draw call chacun)
     · tout est masqué dans les intérieurs.
   - Tout ce qui se règle est dans CFG, juste en dessous.
   ===================================================================== */
(function(){
'use strict';

const CFG={
 // Où chercher le GLB : R2 d'abord, puis « Models/… » à côté de index.html en secours
 modele:['https://pub-7b4d28c9c7ac495bb95eceec5b276d84.r2.dev/Animaux/pigeon_-_stylized_3d_model%20(1).glb',
         'Models/pigeon_-_stylized_3d_model (1).glb'],
 timeoutMs:8000,        // si le GLB met plus longtemps, l'écran de chargement n'attend plus (les pigeons apparaissent quand il arrive)
 total:26,              // nombre total de pigeons dans la ville
 pool:8,                // nombre maximum de VRAIS pigeons animés en même temps (les autres sont des LOD légers)
 devant:5,              // posés au sol juste devant P à l'apparition
 volProche:6,           // en vol bas dans le champ de la caméra à l'apparition
 hauteur:[0.5,0.8],     // hauteur finale d'un pigeon en mètres de jeu (le joueur fait 3,1 m) : tirée au hasard entre les deux
 vitesseAnim:[0.8,1.2], // timeScale des animations (au hasard par oiseau)
 fondu:0.3,             // durée des fondus enchaînés entre animations (s)
 rotX:-Math.PI/2,       // le GLB brut est +Z haut / -Y avant : -90° autour de X le met debout et face à +Z
 rotY:0,                // si les pigeons marchent à reculer / de côté : essaie Math.PI, Math.PI/2 ou -Math.PI/2
 lambert:true,          // true : matériau Lambert léger (même texture) · false : matériaux d'origine du GLB
 lodIn:45, lodOut:56,   // distance (m) sous laquelle un pigeon devient « vrai » / au-delà de laquelle il redevient LOD
 lodMax:200,            // au-delà (m) : plus affiché du tout
 peur:[1.6,3.2,6.5],    // rayon de fuite (m) : joueur immobile · qui marche · qui court
 volMin:3.4             // altitude minimale (m) au-dessus du sol ou des toits
};

const A={ready:false,clips:{},birds:[],pool:[],cfg:CFG};
window.ANIMAUX=A;

// ---------- état interne ----------
let ctx=null,group=null,proto=null,meas=null;
const CLIP={};                         // clé logique -> AnimationClip
let loaded=false,pendingBuild=false,built=false,needPerches=false;
let birds=A.birds,pool=A.pool,perches=[];
let lodFly=null,lodGnd=null,frame=0,clock=0;
const liteCache=new Map();
const Q=new THREE.Quaternion(),E=new THREE.Euler(0,0,0,'YXZ'),V=new THREE.Vector3(),V2=new THREE.Vector3(),
      M4=new THREE.Matrix4(),S3=new THREE.Vector3(),CP=new THREE.Vector3(),CD=new THREE.Vector3();
const PI=Math.PI,TAU=PI*2,rnd=(a,b)=>a+Math.random()*(b-a);
const angDiff=(a,b)=>{let d=a-b;while(d>PI)d-=TAU;while(d<-PI)d+=TAU;return d};
const turnToward=(cur,tgt,step)=>{const d=angDiff(tgt,cur);return cur+Math.max(-step,Math.min(step,d))};
const clamp=(v,a,b)=>v<a?a:(v>b?b:v);

// noms des clips du GLB -> clés logiques (recherche exacte puis par fragment)
const NOMS={walk:'PigeonALL_Walk',takeoff:'PigeonALL_TakeOff',land:'PigeonALL_Land',peck:'PigeonALL_Peck',
 idleLoop:'PigeonALL_IdleLoop',idle:'PigeonALL_Idle',fly:'PigeonALL_FlyLoop',cooing:'PigeonALL_Cooing',
 circle:'PigeonALL_Circle',left:'PigeonALL_Left',right:'PigeonALL_Right',tpose:'PigeonALL_TPOSE'};
const SECOURS={circle:'fly',fly:'circle',idleLoop:'idle',idle:'idleLoop',peck:'idle',cooing:'idle',land:'idle',takeoff:'fly',walk:'idle'};

function trouverClip(nom,tous){
 if(tous[nom])return tous[nom];
 const bas=nom.toLowerCase(),ks=Object.keys(tous);
 let k=ks.find(x=>x.toLowerCase()===bas);if(k)return tous[k];
 const frag=nom.replace('PigeonALL_','').toLowerCase();
 k=ks.find(x=>x.toLowerCase().replace('pigeonall_','')===frag);if(k)return tous[k];
 return null;
}
function clip(key){
 let c=CLIP[key];if(c)return c;
 const alt=SECOURS[key];return alt?CLIP[alt]||null:null;
}
function dur(key,def){const c=clip(key);return c&&c.duration>0.05?c.duration:def}

// ---------- matériau léger (même texture, pas de PBR) ----------
function lite(m){
 if(Array.isArray(m))return m.map(lite);
 if(!m)return m;
 if(liteCache.has(m))return liteCache.get(m);
 const n=new THREE.MeshLambertMaterial({color:m.color?m.color.clone():new THREE.Color(0xffffff),map:m.map||null,
  side:m.side,transparent:m.transparent,opacity:m.opacity,alphaTest:m.alphaTest,vertexColors:!!m.vertexColors});
 n.name=m.name||'pigeon';liteCache.set(m,n);return n;
}

// ---------- LOD : 2 InstancedMesh minuscules (corps seul / corps + ailes), couleurs dans les sommets ----------
function lodGeometry(avecAiles){
 const pos=[],col=[];
 const cB=[.54,.58,.66],cH=[.20,.24,.30],cW=[.43,.47,.55],cT=[.22,.24,.28];
 const tri=(a,b,c,ca,cb,cc)=>{pos.push(a[0],a[1],a[2],b[0],b[1],b[2],c[0],c[1],c[2]);col.push(...ca,...cb,...cc)};
 // corps : fuseau à 6 sommets (avant = tête sombre, arrière = queue sombre)
 const F=[0,.02,.5],B=[0,0,-.55],T=[0,.17,.05],Bt=[0,-.1,.05],L=[-.13,.03,.05],R=[.13,.03,.05];
 tri(F,L,T,cH,cB,cB);tri(F,T,R,cH,cB,cB);tri(F,R,Bt,cH,cB,cB);tri(F,Bt,L,cH,cB,cB);
 tri(B,T,L,cT,cB,cB);tri(B,R,T,cT,cB,cB);tri(B,Bt,R,cT,cB,cB);tri(B,L,Bt,cT,cB,cB);
 if(avecAiles){
  tri([-.1,.07,.2],[-.1,.07,-.22],[-.95,.14,-.06],cW,cW,cW);
  tri([.1,.07,.2],[.95,.14,-.06],[.1,.07,-.22],cW,cW,cW);
 }
 const g=new THREE.BufferGeometry();
 g.setAttribute('position',new THREE.Float32BufferAttribute(pos,3));
 g.setAttribute('color',new THREE.Float32BufferAttribute(col,3));
 g.computeVertexNormals();
 g.translate(0,.1,0); // pieds à y = 0, comme les vrais pigeons
 return g;
}
function creerLOD(){
 const mat=new THREE.MeshLambertMaterial({vertexColors:true,side:THREE.DoubleSide});
 const mk=(g,nom)=>{const im=new THREE.InstancedMesh(g,mat,CFG.total);
  im.name=nom;im.frustumCulled=false;im.castShadow=false;im.receiveShadow=false;im.userData.noCast=true;im.count=0;
  im.instanceMatrix.setUsage(THREE.DynamicDrawUsage);group.add(im);return im};
 lodFly=mk(lodGeometry(true),'Pigeons_LOD_vol');
 lodGnd=mk(lodGeometry(false),'Pigeons_LOD_sol');
}

// ---------- chargement (une seule fois) ----------
A.preload=function(c){
 ctx=c;
 group=new THREE.Group();group.name='Animaux';ctx.scene.add(group);
 try{creerLOD()}catch(e){console.warn('[animaux] LOD',e)}
 return new Promise(resolve=>{
  let fini=false;const fin=()=>{if(!fini){fini=true;resolve()}};
  setTimeout(fin,CFG.timeoutMs); // ne bloque jamais l'écran de chargement très longtemps
  const urls=[CFG.modele[0],encodeURI(ctx.getBase()+CFG.modele[1])];
  const essai=i=>{
   if(i>=urls.length){console.warn('[animaux] GLB introuvable : pas de pigeons');fin();return}
   ctx.loader.load(urls[i],gltf=>{
    try{preparer(gltf);loaded=true;A.ready=true}catch(e){console.warn('[animaux] préparation',e)}
    fin();tryBuild(); // si la ville était déjà prête avant l'arrivée du GLB, ils apparaissent maintenant
   },undefined,e=>{console.warn('[animaux] échec chargement',urls[i],e);essai(i+1)});
  };
  essai(0);
 });
};

function preparer(gltf){
 const root=gltf.scene;
 const tous={};(gltf.animations||[]).forEach(c=>{if(c&&c.name)tous[c.name]=c});
 A.clips=tous;
 console.log('[animaux] clips trouvés :',Object.keys(tous));
 Object.keys(NOMS).forEach(k=>{const c=trouverClip(NOMS[k],tous);if(c)CLIP[k]=c});
 root.traverse(o=>{
  if(o.isMesh){o.castShadow=false;o.receiveShadow=false;o.frustumCulled=false;o.userData.noCast=true;
   if(CFG.lambert)o.material=lite(o.material)}
 });
 // proto = [orientation] > modèle ; chaque pigeon est un SkeletonUtils.clone(proto)
 const inner=new THREE.Group();inner.name='Pigeon_orient';inner.rotation.order='YXZ';inner.rotation.set(CFG.rotX,CFG.rotY,0);
 inner.add(root);proto=new THREE.Group();proto.name='Pigeon_proto';proto.add(inner);
 proto.updateMatrixWorld(true);
 meas=mesurer();
 console.log('[animaux] taille mesurée (avant mise à l\'échelle) :',meas.w.toFixed(2),'x',meas.h.toFixed(2),'x',meas.d.toFixed(2),'(largeur x hauteur x longueur)');
}

// mesure du pigeon DEBOUT (pose d'idle, os appliqués) pour le mettre à l'échelle, pieds au sol, centré
function mesurer(){
 const SU=THREE.SkeletonUtils,box=new THREE.Box3(),v=new THREE.Vector3();
 let m=proto;
 try{
  if(SU&&SU.clone){
   m=SU.clone(proto);
   const c=clip('idleLoop')||clip('idle');
   if(c){const mx=new THREE.AnimationMixer(m);const a=mx.clipAction(c);a.play();a.time=Math.min(.2,c.duration*.3);mx.update(0)}
  }
  m.updateMatrixWorld(true);
  m.traverse(o=>{
   if(!o.isSkinnedMesh||!o.geometry||!o.geometry.attributes.position)return;
   if(o.skeleton)o.skeleton.update();
   const n=o.geometry.attributes.position.count,step=Math.max(1,Math.floor(n/2000));
   for(let i=0;i<n;i+=step){
    if(typeof o.boneTransform==='function')o.boneTransform(i,v);else v.fromBufferAttribute(o.geometry.attributes.position,i);
    v.applyMatrix4(o.matrixWorld);
    if(isFinite(v.x+v.y+v.z))box.expandByPoint(v);
   }
  });
 }catch(e){console.warn('[animaux] mesure en pose',e);box.makeEmpty()}
 if(box.isEmpty()||!(box.max.y-box.min.y>1e-4))box.setFromObject(proto);
 const s=box.getSize(new THREE.Vector3());
 return{w:s.x,h:Math.max(1e-4,s.y),d:s.z,cx:(box.min.x+box.max.x)/2,cz:(box.min.z+box.max.z)/2,minY:box.min.y};
}

// ---------- un vrai pigeon (pool) ----------
function creerRig(){
 const SU=THREE.SkeletonUtils;if(!SU||!SU.clone||!proto)return null;
 const model=SU.clone(proto);
 model.traverse(o=>{if(o.isMesh){o.frustumCulled=false;o.castShadow=false;o.receiveShadow=false;o.userData.noCast=true}});
 const holder=new THREE.Group();holder.add(model);
 const grp=new THREE.Group();grp.add(holder);grp.visible=false;group.add(grp);
 return{grp,holder,model,mixer:new THREE.AnimationMixer(model),actions:{},cur:null,owner:null};
}

function jouer(sl,key,boucle,rand,fondu,tAnim){
 const c=clip(key);if(!c)return;
 let a=sl.actions[key];if(!a){a=sl.mixer.clipAction(c);sl.actions[key]=a}
 if(sl.cur===a){if(!a.isRunning())a.reset().play();return}
 a.reset();a.enabled=true;
 a.setLoop(boucle?THREE.LoopRepeat:THREE.LoopOnce,boucle?Infinity:1);a.clampWhenFinished=!boucle;
 a.setEffectiveTimeScale(1);a.setEffectiveWeight(1);a.play();
 if(boucle){if(rand&&c.duration>0)a.time=Math.random()*c.duration}
 else if(tAnim>0)a.time=Math.min(tAnim,Math.max(0,c.duration-.001));
 if(sl.cur&&sl.cur!==a&&fondu>0)sl.cur.crossFadeTo(a,fondu,false);
 sl.cur=a;
}
// change l'animation d'un oiseau (mémorisée aussi s'il n'a pas de rig : il la reprendra en en recevant un)
function anim(b,key,boucle,rand){
 b.key=key;b.loop=boucle;b.animT=0;
 if(b.slot)jouer(b.slot,key,boucle,!!rand,CFG.fondu,0);
}
function attribuer(b,sl){
 sl.owner=b;b.slot=sl;sl.grp.visible=true;
 const k=b.h/meas.h;
 sl.holder.scale.setScalar(k);sl.holder.position.set(-meas.cx*k,-meas.minY*k,-meas.cz*k);
 sl.mixer.timeScale=b.ts;
 sl.mixer.stopAllAction();sl.cur=null;
 jouer(sl,b.key,b.loop,true,0,b.animT);
 poser(b,sl);
}
function liberer(sl){
 if(sl.owner){sl.owner.slot=null;sl.owner=null}
 sl.grp.visible=false;sl.mixer.stopAllAction();sl.cur=null;
}

// ---------- création des oiseaux ----------
function mkBird(i){
 return{i,slot:null,h:rnd(CFG.hauteur[0],CFG.hauteur[1]),ts:rnd(CFG.vitesseAnim[0],CFG.vitesseAnim[1]),
  x:0,y:0,z:0,gy:0,hd:rnd(0,TAU),pitch:0,roll:0,turn:0,state:'idle',timer:5,subT:3,
  onGround:true,perch:null,walkSteps:0,walkX:0,walkZ:0,fx:0,fz:1,key:'idle',loop:true,animT:0,
  cx:0,cz:0,rad:10,ang:0,dir:1,spd:6,alt:0,bob:rnd(0,TAU),ymin:0,rt:0,glide:rnd(3,7),gliding:false,
  lx:0,ly:0,lz:0,landT:1,dCam:999,ahead:0,acc:0};
}
function auSol(b,x,z,y){
 b.x=x;b.z=z;b.y=y;b.gy=y;b.state='idle';b.onGround=true;b.timer=rnd(3,8);b.walkSteps=2+((Math.random()*4)|0);
 b.idleKey='peck';b.subT=rnd(2,4);anim(b,'peck',true,true);
}
function enVol(b,cx,cz,rad,alt,y0){
 b.cx=cx;b.cz=cz;b.rad=rad;b.alt=alt;b.dir=Math.random()<.5?1:-1;b.ang=rnd(0,TAU);b.spd=rnd(5.5,8.5);
 b.x=cx+Math.cos(b.ang)*rad;b.z=cz+Math.sin(b.ang)*rad;b.y=y0!==undefined?y0:alt;
 b.hd=Math.atan2(-b.dir*Math.sin(b.ang),b.dir*Math.cos(b.ang));
 b.state='fly';b.onGround=false;b.timer=rnd(7,16);b.rt=0;b.ymin=0;b.gliding=false;b.glide=rnd(3,7);
 anim(b,'fly',true,true);
}

function tryBuild(){if(loaded&&pendingBuild)build()}

function build(){
 pendingBuild=false;
 const MAP=ctx.getMap();if(!MAP||!proto||!meas)return;
 // on repart de zéro (nouveau spawn / changement d'échelle)
 pool.forEach(liberer);birds.length=0;
 if(!pool.length){
  for(let s=0;s<CFG.pool;s++){try{const r=creerRig();if(r)pool.push(r)}catch(e){console.warn('[animaux] clone',e)}}
  if(!pool.length)console.warn('[animaux] SkeletonUtils manquant : seulement les pigeons LOD');
 }
 const P=ctx.P,f=P.face||0,fx=Math.sin(f),fz=Math.cos(f),rx=Math.cos(f),rz=-Math.sin(f);
 let n=0;
 // 1) posés au sol juste devant P (picorent / marchent) : la caméra regarde dans la direction de P.face au spawn
 for(let k=0;k<CFG.devant&&n<CFG.total;k++){
  for(let t=0;t<40;t++){
   const d=4+Math.random()*5+k*.5,s=(Math.random()-.5)*(5+k),x=P.x+fx*d+rx*s,z=P.z+fz*d+rz*s;
   if(!ctx.canStand(x,z))continue;
   const b=mkBird(n++);auSol(b,x,z,ctx.groundAt(x,z));b.hd=Math.atan2(P.x-x,P.z-z)+rnd(-1.2,1.2);birds.push(b);break;
  }
 }
 // 2) en vol bas dans le champ de la caméra
 for(let k=0;k<CFG.volProche&&n<CFG.total;k++){
  const d=10+Math.random()*14,s=(Math.random()-.5)*14,b=mkBird(n++);
  enVol(b,P.x+fx*d+rx*s,P.z+fz*d+rz*s,rnd(5,10),P.y+3.3+Math.random()*3.2);birds.push(b);
 }
 // 3) le reste réparti dans la ville (moitié au sol, moitié en vol)
 const L=MAP.list;
 while(n<CFG.total&&L&&L.length){
  let x=0,z=0,k=-1;
  for(let t=0;t<30;t++){k=L[(Math.random()*L.length)|0];const p=ctx.cellXZ(k);x=p[0];z=p[1];if(Math.hypot(x-P.x,z-P.z)>14)break}
  const b=mkBird(n++);
  if(Math.random()<.55)auSol(b,x,z,MAP.GH[k]+.02);
  else enVol(b,x,z,rnd(14,34),MAP.g+7+Math.random()*10);
  birds.push(b);
 }
 needPerches=true;built=true;
 // les plus proches de P reçoivent tout de suite un vrai pigeon (visibles dès la 1ère image, shaders compilés avec la ville)
 for(let i=0;i<birds.length;i++){const b=birds[i];b.dCam=Math.hypot(b.x-P.x,b.y-P.y,b.z-P.z);b.ahead=0}
 assignerPool(true);
 appliquer(0,true);
 console.log('[animaux] '+birds.length+' pigeons créés ('+pool.length+' rigs animés + LOD) autour de P');
}

// perchoirs : toits (hauteur lue dans la carte) + cases marchables au sol ; recalculés après buildLights()
function collectPerches(){
 needPerches=false;perches.length=0;
 const MAP=ctx.getMap();if(!MAP)return;
 const P=ctx.P,g=MAP.g;
 for(let t=0;t<500&&perches.length<50;t++){
  const x=P.x+(Math.random()-.5)*300,z=P.z+(Math.random()-.5)*300,k=ctx.cellAt(x,z);
  if(k>=0&&MAP.has[k]){const h=MAP.H[k];if(h>g+5&&h<g+150){const p=ctx.cellXZ(k);perches.push({x:p[0],y:h+.02,z:p[1],ground:false,busy:false})}}
 }
 const L=MAP.list;
 if(L&&L.length)for(let i=0;i<70;i++){const k=L[(Math.random()*L.length)|0],p=ctx.cellXZ(k);perches.push({x:p[0],y:MAP.GH[k]+.02,z:p[1],ground:true,busy:false})}
}

// ---------- comportement ----------
function roofClear(MAP,x,z){const t=ctx.topAt(x,z);return(t>MAP.g+1?t:MAP.g)+CFG.volMin}
function proche(b,P,r){if(Math.abs(b.y-P.y)>4)return false;const dx=b.x-P.x,dz=b.z-P.z;return dx*dx+dz*dz<r*r}

function demarrerVol(b,hx,hz,alt){ // vol en cercle qui part dans la direction (hx,hz), sans à-coup
 const l=Math.hypot(hx,hz)||1;hx/=l;hz/=l;
 b.rad=rnd(8,18);b.dir=Math.random()<.5?1:-1;
 b.ang=b.dir>0?Math.atan2(-hx,hz):Math.atan2(hx,-hz);
 b.cx=b.x-Math.cos(b.ang)*b.rad;b.cz=b.z-Math.sin(b.ang)*b.rad;
 b.alt=alt;b.spd=rnd(6,8.5);b.state='fly';b.onGround=false;b.timer=rnd(8,18);b.rt=0;b.gliding=false;b.glide=rnd(3,7);
 anim(b,'fly',true,false);
}
function decoller(b,fromX,fromZ,chain){
 if(b.state==='fly'||b.state==='takeoff'||b.state==='approach')return;
 if(b.perch){b.perch.busy=false;b.perch=null}
 let dx=b.x-fromX,dz=b.z-fromZ;const l=Math.hypot(dx,dz)||1;dx/=l;dz/=l;
 const a=Math.atan2(dx,dz)+rnd(-.5,.5);
 b.fx=Math.sin(a);b.fz=Math.cos(a);
 b.state='takeoff';b.timer=clamp(dur('takeoff',.8)/b.ts,.45,1.1);anim(b,'takeoff',false,false);
 if(chain)for(let j=0;j<birds.length;j++){const o=birds[j];
  if(o!==b&&(o.state==='idle'||o.state==='walk')&&Math.hypot(o.x-b.x,o.z-b.z)<6.5)decoller(o,fromX,fromZ,false)}
}

function penser(b,dt,P,scare,MAP){
 let tp=0,tr=0; // inclinaison / roulis visés
 switch(b.state){
 case 'fly':{
  b.ang+=b.dir*(b.spd/b.rad)*dt;b.bob+=dt*1.3;
  const nx=b.cx+Math.cos(b.ang)*b.rad,nz=b.cz+Math.sin(b.ang)*b.rad;
  b.rt-=dt;if(b.rt<=0){b.rt=.35;b.ymin=roofClear(MAP,nx,nz)}
  const ty=Math.max(b.alt+Math.sin(b.bob)*.8,b.ymin),ny=b.y+(ty-b.y)*Math.min(1,dt*2.5);
  const dx=nx-b.x,dz=nz-b.z,h2=Math.hypot(dx,dz);
  if(h2>1e-4){const nh=Math.atan2(dx,dz);b.turn=clamp(angDiff(nh,b.hd)/dt,-3,3);b.hd=nh;tp=clamp(Math.atan2(ny-b.y,h2),-.5,.5)*.6}
  b.x=nx;b.z=nz;b.y=ny;tr=-clamp(b.turn*.3,-.45,.45);
  b.glide-=dt;
  if(b.glide<=0){b.gliding=!b.gliding;b.glide=b.gliding?rnd(2,4.5):rnd(3.5,8);anim(b,b.gliding?'circle':'fly',true,false)}
  b.timer-=dt;
  if(b.timer<=0&&perches.length){
   const sol=Math.random()<.45;let best=null,bd=1e9;
   for(let t=0;t<10;t++){
    const c=perches[(Math.random()*perches.length)|0];
    if(c.busy||c.ground!==sol)continue;
    if(c.ground&&Math.hypot(c.x-P.x,c.z-P.z)<CFG.peur[2]+2)continue;
    const d=Math.hypot(c.x-b.x,c.z-b.z);if(d<90&&d<bd){bd=d;best=c}
   }
   if(best){
    best.busy=true;b.perch=best;b.onGround=best.ground;b.state='approach';b.timer=14;
    if(best.ground&&Math.hypot(best.x-P.x,best.z-P.z)<60)best.y=ctx.groundAt(best.x,best.z)+.02; // altitude exacte de la route près du joueur
    if(b.gliding){b.gliding=false;anim(b,'fly',true,false)}
   }else b.timer=rnd(4,9);
  }
  break}
 case 'approach':{
  const pr=b.perch;
  if(!pr){b.state='fly';break}
  if(pr.ground&&proche({x:pr.x,y:pr.y,z:pr.z},P,scare+1.5)){pr.busy=false;b.perch=null;b.state='fly';b.timer=rnd(6,12);break}
  const tx=pr.x,ty=pr.y+1.1,tz=pr.z,dx=tx-b.x,dy=ty-b.y,dz=tz-b.z,dist=Math.hypot(dx,dy,dz);
  if(dist<2){b.state='land';b.landT=clamp(dur('land',1)/b.ts,.6,1.5);b.timer=b.landT;b.lx=b.x;b.ly=b.y;b.lz=b.z;anim(b,'land',false,false);break}
  const st=Math.min(dist,8.5*dt),hz=Math.hypot(dx,dz);
  b.x+=dx/dist*st;b.y+=dy/dist*st;b.z+=dz/dist*st;
  if(hz>.05){const nh=Math.atan2(dx,dz);b.turn=clamp(angDiff(nh,b.hd)/dt,-4,4);b.hd=turnToward(b.hd,nh,6*dt)}
  tp=clamp(Math.atan2(dy,hz||1),-.6,.6);
  b.timer-=dt;if(b.timer<=0){pr.busy=false;b.perch=null;b.state='fly';b.timer=rnd(8,16)}
  break}
 case 'land':{
  const pr=b.perch;if(!pr){b.state='fly';break}
  b.timer-=dt;const t=clamp(1-b.timer/b.landT,0,1),e=t*t*(3-2*t);
  b.x=b.lx+(pr.x-b.lx)*e;b.y=b.ly+(pr.y-b.ly)*e;b.z=b.lz+(pr.z-b.lz)*e;
  if(b.timer<=0){
   b.x=pr.x;b.y=pr.y;b.z=pr.z;b.gy=pr.y;b.state='idle';b.timer=rnd(4,9);
   b.walkSteps=b.onGround?2+((Math.random()*3)|0):0;b.subT=rnd(2,4);
   b.idleKey=b.onGround?'peck':'idleLoop';anim(b,b.idleKey,true,true);
  }
  break}
 case 'idle':{
  if(b.onGround&&proche(b,P,scare)){decoller(b,P.x,P.z,true);break}
  b.subT-=dt;
  if(b.subT<=0){ // picorer / regarder / roucouler en alternance
   b.subT=rnd(2.5,5);
   const r=Math.random(),k=b.onGround?(r<.6?'peck':(r<.85?'idle':'cooing')):(r<.6?'idleLoop':'cooing');
   if(k!==b.idleKey){b.idleKey=k;anim(b,k,true,false)}
  }
  b.timer-=dt;
  if(b.timer<=0){
   if(b.onGround&&b.walkSteps>0){
    let ok=false;
    for(let k=0;k<5;k++){const a=Math.random()*TAU,d=1.5+Math.random()*2.8,wx=b.x+Math.cos(a)*d,wz=b.z+Math.sin(a)*d;
     if(ctx.canStand(wx,wz)){b.walkX=wx;b.walkZ=wz;ok=true;break}}
    if(ok){b.walkSteps--;b.state='walk';b.timer=6;anim(b,'walk',true,true);break}
    b.walkSteps=0;
   }
   const a=Math.random()*TAU;b.fx=Math.sin(a);b.fz=Math.cos(a);
   if(b.perch){b.perch.busy=false;b.perch=null}
   b.state='takeoff';b.timer=clamp(dur('takeoff',.8)/b.ts,.45,1.1);anim(b,'takeoff',false,false);
  }
  break}
 case 'walk':{
  if(proche(b,P,scare)){decoller(b,P.x,P.z,true);break}
  const dx=b.walkX-b.x,dz=b.walkZ-b.z,dist=Math.hypot(dx,dz);
  b.timer-=dt;
  if(dist<.15||b.timer<=0){b.state='idle';b.timer=rnd(3,6);b.idleKey=Math.random()<.65?'peck':'idle';b.subT=rnd(2.5,5);anim(b,b.idleKey,true,false);break}
  b.hd=turnToward(b.hd,Math.atan2(dx,dz),9*dt);
  const st=Math.min(dist,1.25*(b.h/.65)*dt);b.x+=dx/dist*st;b.z+=dz/dist*st;
  break}
 case 'takeoff':{
  b.timer-=dt;
  b.y+=4.6*dt;b.x+=b.fx*4*dt;b.z+=b.fz*4*dt;
  b.hd=turnToward(b.hd,Math.atan2(b.fx,b.fz),10*dt);tp=.5;
  if(b.timer<=0)demarrerVol(b,b.fx,b.fz,Math.max(b.y+rnd(2.5,6),MAP.g+CFG.volMin+rnd(0,4)));
  break}
 }
 // inclinaison / roulis lissés (au sol : tout à 0)
 const k=Math.min(1,dt*6);b.pitch+=(-tp-b.pitch)*k;b.roll+=(tr-b.roll)*k;
}

// ---------- affichage ----------
function poser(b,sl){
 sl.grp.position.set(b.x,b.y,b.z);
 E.set(b.pitch,b.hd,b.roll);Q.setFromEuler(E);sl.grp.quaternion.copy(Q);
}
function assignerPool(initial){
 if(!pool.length)return;
 for(let s=0;s<pool.length;s++){const sl=pool[s],o=sl.owner;
  if(o&&(o.dCam>CFG.lodOut||(!initial&&o.ahead<-6&&o.dCam>15)))liberer(sl)}
 const c=[];
 for(let i=0;i<birds.length;i++){const b=birds[i];
  if(!b.slot&&b.dCam<CFG.lodIn&&(initial||b.ahead>-2||b.dCam<10)){b.score=b.dCam-b.ahead*.3;c.push(b)}}
 if(!c.length)return;
 c.sort((a,b)=>a.score-b.score);
 let ci=0;
 for(let s=0;s<pool.length&&ci<c.length;s++)if(!pool[s].owner)attribuer(c[ci++],pool[s]);
}
function appliquer(dt,initial){
 const flyMesh=lodFly,gndMesh=lodGnd,majLod=initial||(frame&1)===0;
 let nf=0,ng=0;
 for(let i=0;i<birds.length;i++){
  const b=birds[i];
  if(b.slot){
   poser(b,b.slot);
   if(dt>0){
    if(b.dCam<28){b.slot.mixer.update(dt+b.acc);b.acc=0}
    else{b.acc+=dt;if((frame+i)%3===0){b.slot.mixer.update(b.acc);b.acc=0}}
   }
  }else if(majLod&&b.dCam<CFG.lodMax&&(b.ahead>-4||b.dCam<14)){
   E.set(b.pitch,b.hd,b.roll);Q.setFromEuler(E);
   const s=b.h*1.5,vol=(b.state==='fly'||b.state==='approach'||b.state==='takeoff'||b.state==='land');
   if(vol&&flyMesh&&nf<CFG.total){
    S3.set(s*(.62+.38*Math.abs(Math.sin(clock*9+i*1.7))),s,s); // battement d'ailes simulé : l'envergure oscille
    M4.compose(V.set(b.x,b.y,b.z),Q,S3);flyMesh.setMatrixAt(nf++,M4);
   }else if(!vol&&gndMesh&&ng<CFG.total){
    S3.set(s,s,s);M4.compose(V.set(b.x,b.y,b.z),Q,S3);gndMesh.setMatrixAt(ng++,M4);
   }
  }
 }
 if(majLod){
  if(flyMesh){flyMesh.count=nf;if(nf)flyMesh.instanceMatrix.needsUpdate=true}
  if(gndMesh){gndMesh.count=ng;if(ng)gndMesh.instanceMatrix.needsUpdate=true}
 }
}

// ---------- API appelée par index.html ----------
A.onSpawn=function(){ // fin de spawn() : P vient d'être placé
 pendingBuild=true;
 if(loaded&&ctx)tryBuild();
};
A.update=function(dt){
 if(!ctx||!group)return;
 let indoors=false;try{indoors=ctx.indoors()}catch(e){}
 group.visible=!indoors;               // intérieur d'un appartement : tous les oiseaux masqués, plus aucun calcul
 if(indoors||!built)return;
 const MAP=ctx.getMap();if(!MAP)return;
 dt=Math.min(Math.max(dt,0),.1);frame++;clock+=dt;
 if(needPerches)collectPerches();
 const P=ctx.P,cam=ctx.cam;
 cam.getWorldPosition(CP);cam.getWorldDirection(CD);
 const sp=P.spd||0,scare=sp<.4?CFG.peur[0]:((P.run||sp>3.2)?CFG.peur[2]:CFG.peur[1]);
 for(let i=0;i<birds.length;i++){
  const b=birds[i];
  penser(b,dt,P,scare,MAP);
  const dx=b.x-CP.x,dy=b.y-CP.y,dz=b.z-CP.z;
  b.dCam=Math.sqrt(dx*dx+dy*dy+dz*dz);b.ahead=dx*CD.x+dy*CD.y+dz*CD.z;
 }
 if((frame&3)===0)assignerPool(false);   // l'attribution des vrais pigeons n'a pas besoin d'être refaite à chaque image
 appliquer(dt,false);
};
A.stats=function(){
 let r=0;birds.forEach(b=>{if(b.slot)r++});
 return{pigeons:birds.length,vraisAnimes:r,lodVol:lodFly?lodFly.count:0,lodSol:lodGnd?lodGnd.count:0,perchoirs:perches.length};
};

})();
