/* =====================================================================
   Animaux.js : pigeons animés (GLB riggé + 12 clips), branché sur le jeu existant.
   - Fichier séparé, window.ANIMAUX, rien ne casse si le chargement échoue.
   - index.html appelle seulement :
       ANIMAUX.preload(ctx)  pendant l'écran de chargement (télécharge le GLB une seule fois)
       ANIMAUX.onSpawn()     à la fin de spawn() : fait apparaître les pigeons sur les trottoirs & dans le ciel
       ANIMAUX.update(dt)    à chaque image (via updateBirds)
   - Règles respectées :
       1. Pigeons au sol STRICTEMENT sur les trottoirs (CityGenside_walks), JAMAIS sur le goudron (CityGen_Streets).
       2. Posés exactement sur le sol (hauteur réelle du trottoir, atterrissage à plat sans flotter ni s'enfoncer).
       3. Orientation corrigée automatiquement (tête vers +Z) + vol horizontal naturel (pas de cabrage vertical).
       4. Évitement des immeubles : les pigeons ne traversent jamais les façades ni les bâtiments.
       5. Répartis aux carrefours dans toute la ville + vol en altitude bien visible.
       6. Optimisé mobile : 0 ombre, pool limité à 8 vrais SkinnedMesh (matériaux d'origine bien éclairés) + 2 InstancedMesh LOD.
   ===================================================================== */
(function(){
'use strict';

const CFG={
 // Où chercher le GLB : R2 d'abord, puis « Models/… » à côté de index.html en secours
 modele:['https://pub-7b4d28c9c7ac495bb95eceec5b276d84.r2.dev/Animaux/pigeon_-_stylized_3d_model%20(1).glb',
         'Models/pigeon_-_stylized_3d_model (1).glb'],
 timeoutMs:8000,        // ne bloque jamais l'écran de chargement plus longtemps
 total:96,              // nombre total de pigeons dans la ville (trottoirs des carrefours + ciel)
 highFlyers:26,         // pigeons qui volent plus haut dans toute la ville (bien visibles au-dessus des rues)
 maxCrossings:40,       // nombre max de carrefours peuplés dans la ville
 pool:8,                // nombre maximum de VRAIS pigeons animés en même temps (les autres = LOD léger)
 hauteur:[0.65,0.92],   // hauteur finale d'un pigeon en mètres de jeu (le joueur fait 3 m)
 vitesseAnim:[0.85,1.18],// timeScale des animations (au hasard par oiseau)
 fondu:0.25,            // durée des fondus enchaînés entre animations (s)
 rotX:-Math.PI/2,       // redresse le GLB brut (+Z haut)
 rotY:'auto',           // 'auto' détecte tête vs queue pour garantir l'avant vers +Z (ou nombre ex: Math.PI)
 lambert:false,         // false : matériaux d'origine du GLB (évite les silhouettes toutes noires)
 lodIn:48, lodOut:60,   // distance (m) d'activation / libération d'un vrai rig animé
 lodMax:240,            // distance max d'affichage des LOD (m)
 peur:[1.8,3.6,7.2],    // rayon de fuite (m) : joueur immobile · qui marche · qui court
 volMin:4.0,            // marge minimale (m) au-dessus des toits
 volHaut:[18,38],       // altitude (m au-dessus de MAP.g) des pigeons qui patrouillent dans la ville
 swMargin:0.55          // marge de sécurité (m) à l'intérieur du trottoir (loin de la bordure et du goudron)
};

const A={ready:false,clips:{},birds:[],pool:[],cfg:CFG};
window.ANIMAUX=A;

// ---------- état interne ----------
let ctx=null,group=null,proto=null,meas=null,rotYUse=0;
const CLIP={};
let loaded=false,pendingBuild=false,built=false;
let birds=A.birds,pool=A.pool;
let swMeshes=[],rdMeshes=[],crossings=[],crossCursor=0,perches=[];
let lodFly=null,lodGnd=null,frame=0,clock=0;
const liteCache=new Map();

// Objets temporaires réutilisés (0 allocation par image)
const Q=new THREE.Quaternion(),E=new THREE.Euler(0,0,0,'YXZ'),V=new THREE.Vector3(),
      M4=new THREE.Matrix4(),S3=new THREE.Vector3(),CP=new THREE.Vector3(),CD=new THREE.Vector3(),
      RC=new THREE.Raycaster(),RO=new THREE.Vector3(),RD=new THREE.Vector3(0,-1,0);

const PI=Math.PI,TAU=PI*2,rnd=(a,b)=>a+Math.random()*(b-a);
const angDiff=(a,b)=>{let d=a-b;while(d>PI)d-=TAU;while(d<-PI)d+=TAU;return d};
const turnToward=(cur,tgt,step)=>{const d=angDiff(tgt,cur);return cur+Math.max(-step,Math.min(step,d))};
const clamp=(v,a,b)=>v<a?a:(v>b?b:v);

const SW_MAT_RE=/side_?walks?/i;
const RD_MAT_RE=/^CityGen_?Streets$/i;

// noms des clips du GLB -> clés logiques
const NOMS={walk:'PigeonALL_Walk',takeoff:'PigeonALL_TakeOff',land:'PigeonALL_Land',peck:'PigeonALL_Peck',
 idleLoop:'PigeonALL_IdleLoop',idle:'PigeonALL_Idle',fly:'PigeonALL_FlyLoop',cooing:'PigeonALL_Cooing',
 circle:'PigeonALL_Circle',left:'PigeonALL_Left',right:'PigeonALL_Right',tpose:'PigeonALL_TPOSE'};
const SECOURS={circle:'fly',fly:'circle',idleLoop:'idle',idle:'idleLoop',peck:'idle',cooing:'idle',land:'idle',takeoff:'fly',walk:'idle'};

function trouverClip(nom,tous){
 if(tous[nom])return tous[nom];
 const bas=nom.toLowerCase(),ks=Object.keys(tous);
 let k=ks.find(x=>x.toLowerCase()===bas);if(k)return tous[k];
 const frag=nom.replace('PigeonALL_','').toLowerCase();
 k=ks.find(x=>x.toLowerCase().replace('pigeonall_','')===frag);return k?tous[k]:null;
}
function clip(key){
 const c=CLIP[key];if(c)return c;
 const alt=SECOURS[key];return alt?CLIP[alt]||null:null;
}
function dur(key,def){const c=clip(key);return c&&c.duration>0.05?c.duration:def}

// ---------- matériau léger optionnel ----------
function lite(m){
 if(Array.isArray(m))return m.map(lite);
 if(!m)return m;
 if(liteCache.has(m))return liteCache.get(m);
 const n=new THREE.MeshLambertMaterial({color:m.color?m.color.clone():new THREE.Color(0xffffff),map:m.map||null,
  side:m.side,transparent:m.transparent,opacity:m.opacity,alphaTest:m.alphaTest,vertexColors:!!m.vertexColors});
 n.name=m.name||'pigeon';liteCache.set(m,n);return n;
}

// ---------- LOD : 2 InstancedMesh légers (tête vers +Z, pieds à y=0) ----------
function lodGeometry(avecAiles){
 const pos=[],col=[];
 const cB=[.62,.66,.74],cH=[.28,.32,.38],cW=[.52,.56,.64],cT=[.28,.30,.36];
 const tri=(a,b,c,ca,cb,cc)=>{pos.push(a[0],a[1],a[2],b[0],b[1],b[2],c[0],c[1],c[2]);col.push(...ca,...cb,...cc)};
 const F=[0,.06,.52],B=[0,.02,-.54],T=[0,.18,.06],Bt=[0,-.08,.06],L=[-.14,.04,.05],R=[.14,.04,.05];
 tri(F,L,T,cH,cB,cB);tri(F,T,R,cH,cB,cB);tri(F,R,Bt,cH,cB,cB);tri(F,Bt,L,cH,cB,cB);
 tri(B,T,L,cT,cB,cB);tri(B,R,T,cT,cB,cB);tri(B,Bt,R,cT,cB,cB);tri(B,L,Bt,cT,cB,cB);
 if(avecAiles){
  tri([-.1,.08,.22],[-.1,.08,-.22],[-.96,.15,-.05],cW,cW,cW);
  tri([.1,.08,.22],[.96,.15,-.05],[.1,.08,-.22],cW,cW,cW);
 }
 const g=new THREE.BufferGeometry();
 g.setAttribute('position',new THREE.Float32BufferAttribute(pos,3));
 g.setAttribute('color',new THREE.Float32BufferAttribute(col,3));
 g.computeVertexNormals();
 g.translate(0,.08,0);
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

// ---------- chargement (une seule fois pendant le menu de chargement) ----------
A.preload=function(c){
 ctx=c;
 group=new THREE.Group();group.name='Animaux';ctx.scene.add(group);
 try{creerLOD()}catch(e){console.warn('[animaux] LOD',e)}
 return new Promise(resolve=>{
  let fini=false;const fin=()=>{if(!fini){fini=true;resolve()}};
  setTimeout(fin,CFG.timeoutMs);
  const urls=[CFG.modele[0],encodeURI(ctx.getBase()+CFG.modele[1])];
  const essai=i=>{
   if(i>=urls.length){console.warn('[animaux] GLB introuvable : pas de pigeons');fin();return}
   ctx.loader.load(urls[i],gltf=>{
    try{preparer(gltf);loaded=true;A.ready=true}catch(e){console.warn('[animaux] préparation',e)}
    fin();tryBuild();
   },undefined,e=>{console.warn('[animaux] échec chargement',urls[i],e);essai(i+1)});
  };
  essai(0);
 });
};

function echantillonnerSommets(targetProto,cb){
 const SU=THREE.SkeletonUtils,v=new THREE.Vector3();
 let m=targetProto;
 if(SU&&SU.clone){
  m=SU.clone(targetProto);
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
   if(isFinite(v.x+v.y+v.z))cb(v);
  }
 });
}

function detecterAvant(){
 if(typeof CFG.rotY==='number')return CFG.rotY;
 try{
  const box=new THREE.Box3();
  echantillonnerSommets(proto,v=>box.expandByPoint(v));
  if(box.isEmpty()||!(box.max.y-box.min.y>1e-4))return 0;
  const h=box.max.y-box.min.y,yHead=box.min.y+h*0.66,yTailLo=box.min.y+h*0.16,yTailHi=box.min.y+h*0.48;
  let hx=0,hz=0,hc=0,tx=0,tz=0,tc=0;
  echantillonnerSommets(proto,v=>{
   if(v.y>=yHead){hx+=v.x;hz+=v.z;hc++}
   else if(v.y>=yTailLo&&v.y<=yTailHi){tx+=v.x;tz+=v.z;tc++}
  });
  if(hc>5&&tc>5){
   const dx=hx/hc-tx/tc,dz=hz/hc-tz/tc;
   if(Math.hypot(dx,dz)>h*0.04){
    const ang=Math.atan2(dx,dz);
    const snap=Math.round(-ang/(PI/2))*(PI/2);
    console.log('[animaux] orientation auto : tête à',Math.round(ang*180/PI)+'° -> rotY =',Math.round(snap*180/PI)+'°');
    return snap;
   }
  }
 }catch(e){console.warn('[animaux] détection avant',e)}
 return 0;
}

function preparer(gltf){
 const root=gltf.scene;
 const tous={};(gltf.animations||[]).forEach(c=>{if(c&&c.name)tous[c.name]=c});
 A.clips=tous;
 Object.keys(NOMS).forEach(k=>{const c=trouverClip(NOMS[k],tous);if(c)CLIP[k]=c});
 root.traverse(o=>{
  if(o.isMesh){
   o.castShadow=false;o.receiveShadow=false;o.frustumCulled=false;o.userData.noCast=true;
   if(CFG.lambert)o.material=lite(o.material);
   else{
    const ms=[].concat(o.material);
    ms.forEach(m=>{if(m&&m.isMeshStandardMaterial){m.envMapIntensity=Math.max(m.envMapIntensity||1,1.2)}});
   }
  }
 });
 const inner=new THREE.Group();inner.name='Pigeon_orient';inner.rotation.order='YXZ';inner.rotation.set(CFG.rotX,0,0);
 inner.add(root);proto=new THREE.Group();proto.name='Pigeon_proto';proto.add(inner);
 proto.updateMatrixWorld(true);
 rotYUse=detecterAvant();
 inner.rotation.set(CFG.rotX,rotYUse,0);
 proto.updateMatrixWorld(true);
 meas=mesurer();
 console.log('[animaux] pigeon prêt :',meas.w.toFixed(2)+'×'+meas.h.toFixed(2)+'×'+meas.d.toFixed(2));
}

function mesurer(){
 const box=new THREE.Box3();
 try{echantillonnerSommets(proto,v=>box.expandByPoint(v))}catch(e){box.makeEmpty()}
 if(box.isEmpty()||!(box.max.y-box.min.y>1e-4))box.setFromObject(proto);
 const s=box.getSize(new THREE.Vector3());
 return{w:s.x,h:Math.max(1e-4,s.y),d:s.z,cx:(box.min.x+box.max.x)/2,cz:(box.min.z+box.max.z)/2,minY:box.min.y};
}

// ---------- pool de vrais pigeons ----------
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

// ---------- détection STRICTE des trottoirs, bâtiments & carrefours ----------
function collectCityMeshes(){
 swMeshes.length=0;rdMeshes.length=0;
 ctx.scene.traverse(o=>{
  if(!o.isMesh||o.userData.decal||o.userData.noCast)return;
  let p=o;while(p){if(p===group)return;p=p.parent}
  const ms=[].concat(o.material);
  if(ms.some(m=>m&&SW_MAT_RE.test(m.name||'')))swMeshes.push(o);
  else if(ms.some(m=>m&&RD_MAT_RE.test(m.name||'')))rdMeshes.push(o);
 });
}

function rayHitY(meshes,x,z,g){
 if(!meshes.length)return -1e9;
 RO.set(x,g+3.5,z);RC.set(RO,RD);RC.far=6.0;
 const hits=RC.intersectObjects(meshes,false);
 let best=-1e9;
 for(let i=0;i<hits.length;i++){const hy=hits[i].point.y;if(hy>=g-0.8&&hy<=g+1.6&&hy>best)best=hy}
 return best;
}

// Vérifie si (x, y, z) touche ou traverse un immeuble (0 raycast, lecture directe dans MAP)
function isBuildingAt(x,y,z,MAP){
 const k=ctx.cellAt(x,z);
 if(k<0)return true;
 if(MAP.has[k]&&MAP.H[k]>y-0.8)return true;
 const top=ctx.topAt(x,z);
 return top>y-0.8;
}

// Retourne la hauteur exacte du trottoir si (x,z) est STRICTEMENT sur un trottoir, sinon null
function probeSidewalk(x,z,MAP){
 if(!swMeshes.length)return null;
 const g=MAP.g,k=ctx.cellAt(x,z);
 if(k<0||!MAP.walk[k])return null;
 if(MAP.has[k]&&MAP.H[k]>g+1.5)return null;
 const top=ctx.topAt(x,z);if(top>g+1.5)return null;
 const ySw=rayHitY(swMeshes,x,z,g);
 if(ySw<-1e8)return null;
 const yRd=rayHitY(rdMeshes,x,z,g);
 if(yRd>=ySw-0.02)return null;
 const m=CFG.swMargin;
 if(m>0){
  const offs=[[m,0],[-m,0],[0,m],[0,-m]];
  for(let i=0;i<4;i++){
   const px=x+offs[i][0],pz=z+offs[i][1],pk=ctx.cellAt(px,pz);
   if(pk<0||!MAP.walk[pk])return null;
   const ys=rayHitY(swMeshes,px,pz,g);
   if(ys<-1e8||Math.abs(ys-ySw)>0.18)return null;
   const yr=rayHitY(rdMeshes,px,pz,g);
   if(yr>=ys-0.02)return null;
  }
 }
 return ySw;
}

function findCityCrossings(MAP){
 const out=[];if(!MAP||MAP.free||!MAP.walk)return out;
 const N=Math.round(Math.sqrt(MAP.walk.length));if(N<64)return out;
 const D=128,f=N/D,cd=MAP.cell*f,w=new Uint8Array(D*D);
 for(let j=0;j<D;j++)for(let i=0;i<D;i++){
  const si=Math.min(N-1,Math.floor(i*f+(f*0.5))),sj=Math.min(N-1,Math.floor(j*f+(f*0.5)));
  w[j*D+i]=MAP.walk[sj*N+si]?1:0;
 }
 const rx=new Uint16Array(D*D),rz=new Uint16Array(D*D);
 for(let j=0;j<D;j++){let i=0;while(i<D){if(!w[j*D+i]){i++;continue}let e=i;while(e<D&&w[j*D+e])e++;for(let q=i;q<e;q++)rx[j*D+q]=e-i;i=e}}
 for(let i=0;i<D;i++){let j=0;while(j<D){if(!w[j*D+i]){j++;continue}let e=j;while(e<D&&w[e*D+i])e++;for(let q=j;q<e;q++)rz[q*D+i]=e-j;j=e}}
 const hist=new Uint32Array(D+1);let tot=0;for(let k=0;k<D*D;k++)if(w[k]){hist[Math.min(rx[k],rz[k])]++;tot++}
 let acc=0,med=0;for(let v=0;v<=D;v++){acc+=hist[v];if(acc>=tot/2){med=v;break}}
 const T=Math.max(Math.round(1.5*med),Math.round(24/cd));
 const lab=new Uint8Array(D*D),st=new Int32Array(D*D),sp=42/cd,big=65/cd;
 for(let s0=0;s0<D*D&&out.length<120;s0++){
  if(lab[s0]||!w[s0]||rx[s0]<T||rz[s0]<T)continue;
  const cells=[];let sp0=0,sx=0,sz=0,x0=D,x1=0,y0=D,y1=0;st[sp0++]=s0;lab[s0]=1;
  while(sp0){
   const p=st[--sp0],i=p%D,j=(p-i)/D;cells.push(p);sx+=i;sz+=j;
   if(i<x0)x0=i;if(i>x1)x1=i;if(j<y0)y0=j;if(j>y1)y1=j;
   for(let dj=-1;dj<=1;dj++)for(let di=-1;di<=1;di++){
    const ni=i+di,nj=j+dj;if(ni<0||nj<0||ni>=D||nj>=D)continue;
    const q=nj*D+ni;if(!lab[q]&&w[q]&&rx[q]>=T&&rz[q]>=T){lab[q]=1;st[sp0++]=q}
   }
  }
  if(cells.length<2)continue;
  const pk=[];
  if(Math.max(x1-x0,y1-y0)<=big){
   const cx=sx/cells.length,cz=sz/cells.length;let bd=1e18,bq=cells[0];
   for(const p of cells){const i=p%D,j=(p-i)/D,d=(i-cx)*(i-cx)+(j-cz)*(j-cz);if(d<bd){bd=d;bq=p}}
   pk.push([bq%D,(bq-bq%D)/D]);
  }else{
   for(const p of cells){const i=p%D,j=(p-i)/D;let ok=true;for(const q of pk){const dx=i-q[0],dz=j-q[1];if(dx*dx+dz*dz<sp*sp){ok=false;break}}if(ok)pk.push([i,j])}
  }
  pk.forEach(q=>out.push({x:MAP.x0+(q[0]+.5)*cd,z:MAP.z0-(q[1]+.5)*cd,spots:[]}));
 }
 return out;
}

function probeCrossingSidewalks(cr,MAP){
 if(cr.probed)return cr.spots;
 cr.probed=true;
 const radii=[9,13,17,22],pts=cr.spots;
 for(let a=0;a<16&&pts.length<4;a++){
  const ang=(a/16)*TAU+0.2,ca=Math.cos(ang),sa=Math.sin(ang);
  for(let r=0;r<radii.length;r++){
   const x=cr.x+ca*radii[r],z=cr.z+sa*radii[r];
   const y=probeSidewalk(x,z,MAP);
   if(y!==null){
    let ok=true;
    for(let i=0;i<pts.length;i++){if(Math.hypot(pts[i].x-x,pts[i].z-z)<4.0){ok=false;break}}
    if(ok){
     const sp={x,y,z,ground:true,busy:false,home:cr};
     pts.push(sp);perches.push(sp);break;
    }
   }
  }
 }
 return pts;
}

// ---------- création et initialisation des oiseaux ----------
function mkBird(i,highFly){
 return{i,slot:null,highFly:!!highFly,home:null,
  h:rnd(CFG.hauteur[0],CFG.hauteur[1])*(highFly?1.12:1),ts:rnd(CFG.vitesseAnim[0],CFG.vitesseAnim[1]),
  x:0,y:0,z:0,gy:0,hd:rnd(0,TAU),pitch:0,roll:0,turn:0,state:'idle',timer:5,subT:3,
  onGround:true,perch:null,walkSteps:0,walkX:0,walkY:0,walkZ:0,walkStartX:0,walkStartY:0,walkStartZ:0,walkT:1,
  fx:0,fz:1,key:'idle',loop:true,animT:0,
  cx:0,cz:0,rad:10,ang:0,dir:1,spd:6,alt:0,bob:rnd(0,TAU),ymin:0,rt:0,glide:rnd(3,7),gliding:false,
  lx:0,ly:0,lz:0,landT:1,dCam:999,ahead:0,acc:0};
}

function auSol(b,sp,lookX,lookZ){
 if(b.perch){b.perch.busy=false}
 sp.busy=true;b.perch=sp;b.home=sp.home||b.home;
 b.x=sp.x;b.y=sp.y;b.z=sp.z;b.gy=sp.y;b.pitch=0;b.roll=0;
 b.state='idle';b.onGround=true;b.timer=rnd(4,9);b.walkSteps=2+((Math.random()*4)|0);
 if(lookX!==undefined)b.hd=Math.atan2(lookX-sp.x,lookZ-sp.z)+rnd(-1.0,1.0);
 b.idleKey='peck';b.subT=rnd(2,4);anim(b,'peck',true,true);
}

function enVol(b,cx,cz,rad,alt,y0){
 b.cx=cx;b.cz=cz;b.rad=rad;b.alt=alt;b.dir=Math.random()<.5?1:-1;b.ang=rnd(0,TAU);
 b.spd=b.highFly?rnd(6.5,9.5):rnd(5.5,8.0);
 b.x=cx+Math.cos(b.ang)*rad;b.z=cz+Math.sin(b.ang)*rad;b.y=y0!==undefined?y0:alt;
 const vx=-b.dir*Math.sin(b.ang),vz=b.dir*Math.cos(b.ang);
 b.hd=Math.atan2(vx,vz);
 b.state='fly';b.onGround=false;b.timer=rnd(7,15);b.rt=0;b.ymin=0;b.gliding=false;b.glide=rnd(3,7);
 anim(b,'fly',true,true);
}

function tryBuild(){if(loaded&&pendingBuild)build()}

function build(){
 pendingBuild=false;
 const MAP=ctx.getMap();if(!MAP||!proto||!meas)return;
 pool.forEach(liberer);birds.length=0;perches.length=0;crossings.length=0;crossCursor=0;
 if(!pool.length){
  for(let s=0;s<CFG.pool;s++){try{const r=creerRig();if(r)pool.push(r)}catch(e){console.warn('[animaux] clone',e)}}
  if(!pool.length)console.warn('[animaux] SkeletonUtils manquant : seulement les pigeons LOD');
 }
 collectCityMeshes();
 const P=ctx.P;
 crossings=findCityCrossings(MAP);
 crossings.sort((a,b)=>Math.hypot(a.x-P.x,a.z-P.z)-Math.hypot(b.x-P.x,b.z-P.z));
 if(crossings.length>CFG.maxCrossings)crossings.length=CFG.maxCrossings;

 const initCross=Math.min(8,crossings.length);
 for(let i=0;i<initCross;i++)probeCrossingSidewalks(crossings[i],MAP);
 crossCursor=initCross;

 const nearSpots=[];
 for(let a=0;a<16&&nearSpots.length<6;a++){
  const ang=(a/16)*TAU,d=5+Math.random()*16,x=P.x+Math.cos(ang)*d,z=P.z+Math.sin(ang)*d;
  const y=probeSidewalk(x,z,MAP);
  if(y!==null){
   const sp={x,y,z,ground:true,busy:false,home:crossings[0]||null};
   nearSpots.push(sp);perches.push(sp);
  }
 }

 let n=0;
 for(let i=0;i<nearSpots.length&&n<CFG.total-CFG.highFlyers;i++){
  const b=mkBird(n++,false);auSol(b,nearSpots[i],P.x,P.z);birds.push(b);
 }
 for(let c=0;c<initCross&&n<CFG.total-CFG.highFlyers;c++){
  const cr=crossings[c];
  for(let k=0;k<cr.spots.length&&k<3&&n<CFG.total-CFG.highFlyers;k++){
   const sp=cr.spots[k];if(sp.busy)continue;
   const b=mkBird(n++,false);auSol(b,sp,cr.x,cr.z);birds.push(b);
  }
 }

 const f=P.face||0,fx=Math.sin(f),fz=Math.cos(f);
 for(let k=0;k<CFG.highFlyers&&n<CFG.total;k++){
  const b=mkBird(n++,true);
  let cx,cz;
  if(k<4){
   cx=P.x+fx*(22+k*10)+(Math.random()-.5)*24;
   cz=P.z+fz*(22+k*10)+(Math.random()-.5)*24;
  }else if(crossings.length){
   const cr=crossings[k%crossings.length];
   cx=cr.x+(Math.random()-.5)*18;cz=cr.z+(Math.random()-.5)*18;
  }else{
   cx=P.x+(Math.random()-.5)*220;cz=P.z+(Math.random()-.5)*220;
  }
  const alt=Math.max(MAP.g+rnd(CFG.volHaut[0],CFG.volHaut[1]),roofClear(MAP,cx,cz));
  enVol(b,cx,cz,rnd(12,26),alt,alt);
  birds.push(b);
 }

 for(let c=initCross;c<crossings.length&&n<CFG.total;c++){
  const cr=crossings[c];
  for(let k=0;k<2&&n<CFG.total;k++){
   const b=mkBird(n++,false);b.home=cr;
   enVol(b,cr.x,cr.z,rnd(6,11),MAP.g+rnd(9,14));
   b.timer=rnd(1.5,5);
   birds.push(b);
  }
 }
 while(n<CFG.total){
  const b=mkBird(n++,true);
  const cr=crossings.length?crossings[n%crossings.length]:{x:P.x,z:P.z};
  const alt=Math.max(MAP.g+rnd(CFG.volHaut[0],CFG.volHaut[1]),roofClear(MAP,cr.x,cr.z));
  enVol(b,cr.x,cr.z,rnd(12,26),alt,alt);
  birds.push(b);
 }

 built=true;
 for(let i=0;i<birds.length;i++){const b=birds[i];b.dCam=Math.hypot(b.x-P.x,b.y-P.y,b.z-P.z);b.ahead=0}
 assignerPool(true);
 appliquer(0,true);
 console.log('[animaux] '+birds.length+' pigeons créés ('+crossings.length+' carrefours, '+perches.length+' perchoirs trottoir initiaux)');
}

// ---------- comportement & IA ----------
function roofClear(MAP,x,z){const t=ctx.topAt(x,z);return(t>MAP.g+1?t:MAP.g)+CFG.volMin}
function proche(b,P,r){if(Math.abs(b.y-P.y)>4.2)return false;const dx=b.x-P.x,dz=b.z-P.z;return dx*dx+dz*dz<r*r}

function choisirCapLibre(x,y,z,baseAng,MAP){
 // Cherche une direction d'envol libre d'immeubles sur ~6 m
 const offsets=[0,.5,-.5,1.0,-1.0,1.6,-1.6,PI];
 for(let i=0;i<offsets.length;i++){
  const a=baseAng+offsets[i],sx=Math.sin(a),sz=Math.cos(a);
  if(!isBuildingAt(x+sx*3.5,y+2.5,z+sz*3.5,MAP)&&!isBuildingAt(x+sx*6.5,y+4.0,z+sz*6.5,MAP)){
   return a;
  }
 }
 return baseAng;
}

function demarrerVol(b,hx,hz,alt){
 const l=Math.hypot(hx,hz)||1;hx/=l;hz/=l;
 // Rayon compact au-dessus des rues/carrefours pour éviter les façades
 b.rad=b.highFly?rnd(14,26):rnd(6,11);
 b.dir=Math.random()<.5?1:-1;
 b.ang=b.dir>0?Math.atan2(-hx,hz):Math.atan2(hx,-hz);
 b.cx=b.x-Math.cos(b.ang)*b.rad;b.cz=b.z-Math.sin(b.ang)*b.rad;
 if(!b.highFly&&b.home){
  b.cx=b.cx*0.45+b.home.x*0.55;b.cz=b.cz*0.45+b.home.z*0.55;
 }
 b.alt=alt;b.spd=b.highFly?rnd(6.5,9.5):rnd(5.5,7.8);
 b.state='fly';b.onGround=false;b.timer=b.highFly?rnd(12,24):rnd(5,10);
 b.rt=0;b.gliding=false;b.glide=rnd(3,6.5);
 anim(b,'fly',true,false);
}

function decoller(b,fromX,fromZ,chain,MAP){
 if(b.state==='fly'||b.state==='takeoff'||b.state==='approach'||b.state==='land')return;
 if(b.perch){b.perch.busy=false;b.perch=null}
 let dx=b.x-fromX,dz=b.z-fromZ;const l=Math.hypot(dx,dz)||1;dx/=l;dz/=l;
 const a=choisirCapLibre(b.x,b.y,b.z,Math.atan2(dx,dz)+rnd(-.4,.4),MAP);
 b.fx=Math.sin(a);b.fz=Math.cos(a);
 b.state='takeoff';b.onGround=false;
 b.timer=clamp(dur('takeoff',.65)/b.ts,.38,.72);
 anim(b,'takeoff',false,false);
 if(chain)for(let j=0;j<birds.length;j++){const o=birds[j];
  if(o!==b&&(o.state==='idle'||o.state==='walk')&&Math.hypot(o.x-b.x,o.z-b.z)<5.5)decoller(o,fromX,fromZ,false,MAP)}
}

function choisirPerchoirTrottoir(b,P){
 if(b.home&&b.home.spots&&b.home.spots.length){
  const list=b.home.spots;
  for(let t=0;t<list.length;t++){
   const c=list[(Math.random()*list.length)|0];
   if(!c.busy&&Math.hypot(c.x-P.x,c.z-P.z)>=CFG.peur[2]+1.5)return c;
  }
 }
 if(!perches.length)return null;
 let best=null,bd=1e9;
 for(let t=0;t<14;t++){
  const c=perches[(Math.random()*perches.length)|0];
  if(c.busy||Math.hypot(c.x-P.x,c.z-P.z)<CFG.peur[2]+1.5)continue;
  const d=Math.hypot(c.x-b.x,c.z-b.z);
  if(d<85&&d<bd){bd=d;best=c}
 }
 return best;
}

function penser(b,dt,P,scare,MAP){
 let tp=0,tr=0,lvlSpd=6;
 switch(b.state){
 case 'fly':{
  const dAng=b.dir*(b.spd/b.rad)*dt;
  let nextAng=b.ang+dAng;
  let nx=b.cx+Math.cos(nextAng)*b.rad,nz=b.cz+Math.sin(nextAng)*b.rad;
  b.bob+=dt*1.2;
  b.rt-=dt;if(b.rt<=0){b.rt=.35;b.ymin=roofClear(MAP,nx,nz)}
  let ty=Math.max(b.alt+Math.sin(b.bob)*.8,b.ymin);
  let ny=b.y+(ty-b.y)*Math.min(1,dt*2.4);

  // Évitement d'immeubles : si la prochaine position touche un bâtiment, on vire vers la rue et on monte
  if(isBuildingAt(nx,ny,nz,MAP)){
   b.dir=-b.dir;
   nextAng=b.ang+b.dir*(b.spd/b.rad)*dt;
   nx=b.cx+Math.cos(nextAng)*b.rad;nz=b.cz+Math.sin(nextAng)*b.rad;
   if(isBuildingAt(nx,ny,nz,MAP)){
    // Tirer le centre du cercle vers le carrefour le plus proche et monter au-dessus des toits
    if(b.home){b.cx+=(b.home.x-b.cx)*.25;b.cz+=(b.home.z-b.cz)*.25}
    ny=Math.max(ny+6.0*dt,b.ymin);
    nx=b.x;nz=b.z;
   }
  }
  b.ang=nextAng;
  const dx=nx-b.x,dz=nz-b.z,dy=ny-b.y,h2=Math.hypot(dx,dz);
  if(h2>1e-4){
   const nh=Math.atan2(dx,dz);
   b.turn=clamp(angDiff(nh,b.hd)/Math.max(dt,1e-3),-2.5,2.5);
   b.hd=turnToward(b.hd,nh,7*dt);
   // Inclinaison douce (±12° max) pour garder le vol bien horizontal et naturel
   tp=clamp(Math.atan2(dy,h2),-.22,.22)*.7;
  }
  b.x=nx;b.z=nz;b.y=ny;tr=-clamp(b.turn*.16,-.26,.26);
  b.glide-=dt;
  if(b.glide<=0){b.gliding=!b.gliding;b.glide=b.gliding?rnd(2,4):rnd(3.5,7.5);anim(b,b.gliding?'circle':'fly',true,false)}
  b.timer-=dt;
  if(b.timer<=0){
   if(b.highFly){
    if(crossings.length&&Math.random()<.45){
     const cr=crossings[(Math.random()*crossings.length)|0];
     b.cx=cr.x+(Math.random()-.5)*14;b.cz=cr.z+(Math.random()-.5)*14;
     b.alt=Math.max(MAP.g+rnd(CFG.volHaut[0],CFG.volHaut[1]),roofClear(MAP,b.cx,b.cz));
    }
    b.timer=rnd(10,20);
   }else{
    const best=choisirPerchoirTrottoir(b,P);
    if(best){
     best.busy=true;b.perch=best;b.home=best.home||b.home;
     b.onGround=false;b.state='approach';b.timer=14;
     if(b.gliding){b.gliding=false;anim(b,'fly',true,false)}
    }else b.timer=rnd(2.5,5);
   }
  }
  break}
 case 'approach':{
  const pr=b.perch;if(!pr){b.state='fly';break}
  if(Math.hypot(pr.x-P.x,pr.z-P.z)<scare+1.2){pr.busy=false;b.perch=null;b.state='fly';b.timer=rnd(4,8);break}
  const tx=pr.x,ty=pr.y+1.0,tz=pr.z,dx=tx-b.x,dy=ty-b.y,dz=tz-b.z,dist=Math.hypot(dx,dy,dz),hz=Math.hypot(dx,dz);
  if(hz<1.35&&Math.abs(dy)<1.4){
   b.state='land';b.landT=clamp(dur('land',.85)/b.ts,.55,1.15);b.timer=b.landT;
   b.lx=b.x;b.ly=b.y;b.lz=b.z;
   anim(b,'land',false,false);break;
  }
  const st=Math.min(dist,8.2*dt);
  let nx=b.x+dx/dist*st,ny=b.y+dy/dist*st,nz=b.z+dz/dist*st;
  if(isBuildingAt(nx,ny,nz,MAP)){
   // Contourner / survoler l'immeuble au lieu de le traverser
   ny=Math.max(ny+6.0*dt,roofClear(MAP,nx,nz));
   if(isBuildingAt(nx,ny,nz,MAP)){pr.busy=false;b.perch=null;b.state='fly';b.timer=rnd(3,6);break}
  }
  b.x=nx;b.y=ny;b.z=nz;
  if(hz>.08){const nh=Math.atan2(dx,dz);b.turn=clamp(angDiff(nh,b.hd)/Math.max(dt,1e-3),-3,3);b.hd=turnToward(b.hd,nh,6*dt)}
  tp=clamp(Math.atan2(dy,hz||1),-.25,.22);tr=-clamp(b.turn*.14,-.22,.22);
  b.timer-=dt;if(b.timer<=0){pr.busy=false;b.perch=null;b.state='fly';b.timer=rnd(5,9)}
  break}
 case 'land':{
  const pr=b.perch;if(!pr){b.state='fly';break}
  b.timer-=dt;const t=clamp(1-b.timer/b.landT,0,1),e=t*t*(3-2*t);
  b.x=b.lx+(pr.x-b.lx)*e;b.y=b.ly+(pr.y-b.ly)*e;b.z=b.lz+(pr.z-b.lz)*e;
  const dx=pr.x-b.lx,dz=pr.z-b.lz;if(Math.hypot(dx,dz)>.1)b.hd=turnToward(b.hd,Math.atan2(dx,dz),5*dt);
  lvlSpd=16;
  if(b.timer<=0){
   b.x=pr.x;b.y=pr.y;b.z=pr.z;b.gy=pr.y;b.pitch=0;b.roll=0;
   b.state='idle';b.onGround=true;b.timer=rnd(5,11);
   b.walkSteps=2+((Math.random()*3)|0);b.subT=rnd(2,4);
   b.idleKey='peck';anim(b,'peck',true,true);
  }
  break}
 case 'idle':{
  lvlSpd=16;
  if(proche(b,P,scare)){decoller(b,P.x,P.z,true,MAP);break}
  b.subT-=dt;
  if(b.subT<=0){
   b.subT=rnd(2.2,4.8);
   const r=Math.random(),k=r<.55?'peck':(r<.82?'idle':'cooing');
   if(k!==b.idleKey){b.idleKey=k;anim(b,k,true,false)}
  }
  b.timer-=dt;
  if(b.timer<=0){
   if(b.walkSteps>0){
    let ok=false;
    for(let k=0;k<6;k++){
     const a=Math.random()*TAU,d=1.2+Math.random()*2.3,wx=b.x+Math.cos(a)*d,wz=b.z+Math.sin(a)*d;
     const wy=probeSidewalk(wx,wz,MAP);
     if(wy!==null){
      b.walkStartX=b.x;b.walkStartY=b.y;b.walkStartZ=b.z;
      b.walkX=wx;b.walkY=wy;b.walkZ=wz;ok=true;break;
     }
    }
    if(ok){
     b.walkSteps--;b.state='walk';
     const dist=Math.hypot(b.walkX-b.x,b.walkZ-b.z),spd=1.2*(b.h/.68);
     b.walkT=Math.max(0.4,dist/spd);b.timer=b.walkT;
     anim(b,'walk',true,true);break;
    }
    b.walkSteps=0;
   }
   const a=choisirCapLibre(b.x,b.y,b.z,Math.random()*TAU,MAP);
   b.fx=Math.sin(a);b.fz=Math.cos(a);
   if(b.perch){b.perch.busy=false;b.perch=null}
   b.state='takeoff';b.onGround=false;b.timer=clamp(dur('takeoff',.65)/b.ts,.38,.72);
   anim(b,'takeoff',false,false);
  }
  break}
 case 'walk':{
  lvlSpd=16;
  if(proche(b,P,scare)){decoller(b,P.x,P.z,true,MAP);break}
  b.timer-=dt;
  const t=clamp(1-b.timer/b.walkT,0,1);
  const dx=b.walkX-b.x,dz=b.walkZ-b.z;
  if(Math.hypot(dx,dz)>.05)b.hd=turnToward(b.hd,Math.atan2(dx,dz),10*dt);
  b.x=b.walkStartX+(b.walkX-b.walkStartX)*t;
  b.y=b.walkStartY+(b.walkY-b.walkStartY)*t;
  b.z=b.walkStartZ+(b.walkZ-b.walkStartZ)*t;
  if(t>=1){
   b.x=b.walkX;b.y=b.walkY;b.z=b.walkZ;b.gy=b.walkY;
   b.state='idle';b.timer=rnd(3.5,7);b.idleKey=Math.random()<.65?'peck':'idle';
   b.subT=rnd(2.2,4.5);anim(b,b.idleKey,true,false);
  }
  break}
 case 'takeoff':{
  b.timer-=dt;
  // Montée franche au-dessus de la tête du joueur, sans se cabrer à la verticale
  const nx=b.x+b.fx*3.4*dt,nz=b.z+b.fz*3.4*dt,ny=b.y+6.4*dt;
  if(!isBuildingAt(nx,ny,nz,MAP)){b.x=nx;b.z=nz}
  b.y=ny;
  b.hd=turnToward(b.hd,Math.atan2(b.fx,b.fz),10*dt);
  tp=.18; // le clip TakeOff contient déjà le cabrage, on reste doux
  if(b.timer<=0){
   const alt=b.highFly?MAP.g+rnd(CFG.volHaut[0],CFG.volHaut[1]):Math.max(b.y+rnd(3.5,7),MAP.g+rnd(8,14));
   demarrerVol(b,b.fx,b.fz,alt);
  }
  break}
 }
 const k=Math.min(1,dt*lvlSpd);b.pitch+=(-tp-b.pitch)*k;b.roll+=(tr-b.roll)*k;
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
    if(b.dCam<30){b.slot.mixer.update(dt+b.acc);b.acc=0}
    else{b.acc+=dt;if((frame+i)%3===0){b.slot.mixer.update(b.acc);b.acc=0}}
   }
  }else if(majLod&&b.dCam<CFG.lodMax&&(b.ahead>-4||b.dCam<16)){
   E.set(b.pitch,b.hd,b.roll);Q.setFromEuler(E);
   const s=b.h*1.45,vol=(b.state==='fly'||b.state==='approach'||b.state==='takeoff'||b.state==='land');
   if(vol&&flyMesh&&nf<CFG.total){
    S3.set(s*(.58+.42*Math.abs(Math.sin(clock*10+i*1.7))),s,s);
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
A.onSpawn=function(){
 pendingBuild=true;
 if(loaded&&ctx)tryBuild();
};
A.update=function(dt){
 if(!ctx||!group)return;
 let indoors=false;try{indoors=ctx.indoors()}catch(e){}
 group.visible=!indoors;
 if(indoors||!built)return;
 const MAP=ctx.getMap();if(!MAP)return;
 dt=Math.min(Math.max(dt,0),.1);frame++;clock+=dt;
 if(crossCursor<crossings.length){
  const end=Math.min(crossings.length,crossCursor+3);
  for(;crossCursor<end;crossCursor++)probeCrossingSidewalks(crossings[crossCursor],MAP);
 }
 const P=ctx.P,cam=ctx.cam;
 cam.getWorldPosition(CP);cam.getWorldDirection(CD);
 const sp=P.spd||0,scare=sp<.4?CFG.peur[0]:((P.run||sp>3.2)?CFG.peur[2]:CFG.peur[1]);
 for(let i=0;i<birds.length;i++){
  const b=birds[i];
  penser(b,dt,P,scare,MAP);
  const dx=b.x-CP.x,dy=b.y-CP.y,dz=b.z-CP.z;
  b.dCam=Math.sqrt(dx*dx+dy*dy+dz*dz);b.ahead=dx*CD.x+dy*CD.y+dz*CD.z;
 }
 if((frame&3)===0)assignerPool(false);
 appliquer(dt,false);
};
A.stats=function(){
 let r=0,g=0,hf=0;birds.forEach(b=>{if(b.slot)r++;if(b.onGround)g++;if(b.highFly)hf++});
 return{pigeons:birds.length,auSol:g,volHaut:hf,vraisAnimes:r,lodVol:lodFly?lodFly.count:0,lodSol:lodGnd?lodGnd.count:0,carrefours:crossings.length,perchoirsTrottoir:perches.length};
};

})();