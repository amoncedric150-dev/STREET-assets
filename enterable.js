/* =====================================================================
   enterable.js : bâtiments visitables dans la MÊME scène
   - 2 niveaux reliés par un escalier, vrai sol (socle) posé sur le trottoir/la rue
   - le bâtiment REMPLACE un bloc de la ville : le(s) bloc(s) gênant(s) sont masqués, la façade regarde la rue
   - mobilier : tout vient de R2, mais chargé UN fichier à la fois, au moment où on touche « Bâtiment » (plus rien au démarrage)
     textures réduites (512 max, couleur seule), matériaux Lambert (léger), géométries fusionnées par matériau
   - si un modèle manque, un mobilier simple (boîtes) est posé à la place : le bâtiment n'est jamais vide
   Tout se règle dans CFG.
   ===================================================================== */
(function(){
'use strict';

const CFG={
 bases:['https://pub-7b4d28c9c7ac495bb95eceec5b276d84.r2.dev/OFFICE%20INTE%CC%81RIEUR/',   // « É » décomposé (celui d'origine)
        'https://pub-7b4d28c9c7ac495bb95eceec5b276d84.r2.dev/OFFICE%20INT%C3%89RIEUR/'],  // « É » normal (essayé si le 1er échoue)
 files:{chair:'low_poly_conference_room_chair.glb',table:'conference_table_-_rectangular_6m.glb',pc:'desktop_computer_pack_-_free_low_poly.glb',desk:'computer_desk.glb',retro:'90s_retro_office_pack.glb'},
 K:1.5,                                   // échelle du bâtiment (joueur ≈ 3 m)
 sizes:[[17,12],[14,10.5],[11,9]],        // largeur × profondeur essayées (avant K)
 FH:3.4,                                  // hauteur d'un étage (avant K)
 doorW:1.2,doorH:2.3,T:.25,               // porte, épaisseur des murs (avant K)
 lift:.25,                                // le socle dépasse le sol de la ville de 25 cm
 AP:1.8,                                  // largeur du parvis devant la porte (avant K)
 rad:.45,                                 // rayon du joueur (collisions)
 texMax:512,                              // taille max (px) des textures des meubles (avant : taille d'origine, 2048-4096 = plusieurs centaines de Mo)
 maxTris:120000,                          // budget de triangles pour tout le mobilier (au-delà : les objets en trop sont ignorés)
 loadTimeout:60000,                       // abandon d'un fichier de mobilier après 60 s
 lotRange:170,                            // distance max (m) pour chercher un bloc de la ville à remplacer
 btnGo:'right:10px;top:200px',            // plus sous le bouton « Images »
 debug:true
};

const T=THREE,B=[],TQ=[];
const log=(...a)=>CFG.debug&&console.log('[BLD]',...a);
const say=t=>{try{msg.style.opacity=1;msg.textContent=t;clearTimeout(say.t);say.t=setTimeout(()=>{msg.style.opacity=0},4500)}catch(e){}};

/* ---------- matériaux (Lambert : éclairage par sommet = bien moins cher que PBR sur mobile) ---------- */
function std(c,r,glow){const m=new T.MeshLambertMaterial({color:c});m.emissive=new T.Color(c);m.emissiveIntensity=glow==null?.3:glow;return m}
const GLASS=new T.MeshBasicMaterial({color:0xaed4e6,transparent:true,opacity:.2,depthWrite:false,side:T.DoubleSide});
const DOORG=new T.MeshBasicMaterial({color:0x7fa8bb,transparent:true,opacity:.32,depthWrite:false,side:T.DoubleSide});
const M={floor:std(0x7d838a,1,.35),plinth:std(0xa9adb2,1,.35),wall:std(0xdfe2e4,.95,.4),ceil:std(0xf2f2f0,1,.5),slab:std(0xcfd2d4,1,.4),step:std(0x9aa0a6,.9,.3),
 dark:std(0x23272c,.6,.1),wood:std(0x3b4047,.7,.15),top:std(0xb9a98f,.6,.2),desk:std(0xc8c8c4,.7,.25),pot:std(0x5a4636,.9,.2),leaf:std(0x3f7a45,.9,.3),
 light:new T.MeshBasicMaterial({color:0xfff4d8})};
const noShadow=root=>root.traverse(o=>{if(o.isMesh){o.userData.noCast=true;o.castShadow=false;o.receiveShadow=false}});

/* ---------- fusion de géométries par matériau ---------- */
function add(bk,mat,geo){(bk[mat.uuid]||(bk[mat.uuid]={mat,list:[]})).list.push(geo)}
function bxg(w,h,d,x,y,z,rx){const g=new T.BoxGeometry(w,h,d);if(rx)g.rotateX(rx);g.translate(x,y,z);return g}
function bxr(w,h,d,x,y,z,ry){const g=new T.BoxGeometry(w,h,d);if(ry)g.rotateY(ry);g.translate(x,y,z);return g}
function merge(list){
 let nv=0,ni=0,col=false;
 list.forEach(g=>{const a=g.attributes;if(!a.normal)g.computeVertexNormals();nv+=a.position.count;ni+=g.index?g.index.count:a.position.count;if(a.color)col=true});
 const P=new Float32Array(nv*3),N=new Float32Array(nv*3),U=new Float32Array(nv*2),C=col?new Float32Array(nv*3).fill(1):null,I=new(nv>65535?Uint32Array:Uint16Array)(ni);
 let vo=0,io=0;
 list.forEach(g=>{const a=g.attributes,n=a.position.count,uv=a.uv,co=a.color;
  for(let i=0;i<n;i++){const k=(vo+i)*3;P[k]=a.position.getX(i);P[k+1]=a.position.getY(i);P[k+2]=a.position.getZ(i);
   N[k]=a.normal.getX(i);N[k+1]=a.normal.getY(i);N[k+2]=a.normal.getZ(i);
   if(uv){U[(vo+i)*2]=uv.getX(i);U[(vo+i)*2+1]=uv.getY(i)}
   if(co){C[k]=co.getX(i);C[k+1]=co.getY(i);C[k+2]=co.getZ(i)}}
  if(g.index){for(let i=0;i<g.index.count;i++)I[io++]=g.index.getX(i)+vo}else{for(let i=0;i<n;i++)I[io++]=vo+i}
  vo+=n});
 const o=new T.BufferGeometry();o.setAttribute('position',new T.BufferAttribute(P,3));o.setAttribute('normal',new T.BufferAttribute(N,3));o.setAttribute('uv',new T.BufferAttribute(U,2));
 if(C)o.setAttribute('color',new T.BufferAttribute(C,3));o.setIndex(new T.BufferAttribute(I,1));o.computeBoundingSphere();o.computeBoundingBox();return o}
function finish(bk){const g=new T.Group();
 for(const k in bk){const e=bk[k],m=new T.Mesh(merge(e.list),e.mat);m.matrixAutoUpdate=false;g.add(m);e.list.forEach(x=>x.dispose())}
 noShadow(g);return g}

/* ---------- modèles : matériaux Lambert + textures réduites (couleur seule : plus de normales / rugosité / métal / AO) ---------- */
let anis=2;
function shrink(t){
 if(!t||t.userData.q)return t;t.userData.q=1;
 try{const im=t.image;
  if(im&&im.width&&im.height&&(im instanceof HTMLImageElement||im instanceof HTMLCanvasElement||(typeof ImageBitmap!=='undefined'&&im instanceof ImageBitmap))){
   const sc=Math.min(1,CFG.texMax/Math.max(im.width,im.height));
   if(sc<1){const w=Math.max(1,Math.round(im.width*sc)),h=Math.max(1,Math.round(im.height*sc)),cv=document.createElement('canvas');cv.width=w;cv.height=h;
    const cx=cv.getContext('2d');cx.imageSmoothingEnabled=true;cx.imageSmoothingQuality='high';cx.drawImage(im,0,0,w,h);
    if(im.close)try{im.close()}catch(e){}
    t.image=cv;t.needsUpdate=true}}}catch(e){console.warn('[BLD] texture',e)}
 t.anisotropy=anis;TQ.push(t);return t}
const CONV=new Map();
function lam(m){
 if(!m)return M.wood;if(CONV.has(m))return CONV.get(m);let o=m;
 if(!(m.isMeshLambertMaterial||m.isMeshBasicMaterial)){
  o=new T.MeshLambertMaterial({color:m.color?m.color.clone():new T.Color(0xcccccc),map:m.map?shrink(m.map):null,side:m.side,transparent:!!m.transparent,opacity:m.opacity==null?1:m.opacity,alphaTest:m.alphaTest||0,vertexColors:!!m.vertexColors});
  if(m.emissiveMap){o.emissiveMap=shrink(m.emissiveMap);o.emissive=m.emissive?m.emissive.clone():new T.Color(0xffffff);o.emissiveIntensity=m.emissiveIntensity==null?1:m.emissiveIntensity}
  else if(m.map){o.emissive=new T.Color(0xffffff);o.emissiveMap=o.map;o.emissiveIntensity=.22}
  else{o.emissive=(m.color?m.color.clone():new T.Color(0x888888));o.emissiveIntensity=.22}
  o.name=m.name||''}
 CONV.set(m,o);return o}
function glow(root){
 try{anis=Math.min(2,r.capabilities.getMaxAnisotropy())}catch(e){}
 root.traverse(o=>{if(!o.isMesh)return;o.material=Array.isArray(o.material)?o.material.map(lam):lam(o.material)})}

/* ---------- chargement des modèles : un fichier à la fois, avec 2 adresses possibles et un délai maximum ---------- */
let MP=null;
function loadOne(k){return new Promise(res=>{
 const GLd=typeof loader!=='undefined'?loader:new T.GLTFLoader(),urls=CFG.bases.map(b=>b+CFG.files[k]);let done=false;
 const fin=v=>{if(!done){done=true;clearTimeout(tm);res(v)}};
 const tm=setTimeout(()=>{console.warn('[BLD] trop long',k);fin(null)},CFG.loadTimeout);
 const next=()=>{const u=urls.shift();if(!u){console.warn('[BLD] modèle introuvable',k);fin(null);return}
  try{GLd.load(u,g=>{try{glow(g.scene)}catch(e){console.warn('[BLD] matériaux',k,e)}fin(g.scene)},undefined,()=>next())}catch(e){next()}};
 next()})}
function models(){if(MP)return MP;const keys=Object.keys(CFG.files),out={};
 MP=keys.reduce((p,k,i)=>p.then(()=>{say('Chargement du mobilier '+(i+1)+'/'+keys.length+'…');return loadOne(k).then(s=>{out[k]=s})}),Promise.resolve())
  .then(()=>{log('modèles',keys.map(k=>k+':'+!!out[k]).join(' '));const miss=keys.filter(k=>!out[k]);if(miss.length)say('Modèles introuvables sur R2 : '+miss.map(k=>CFG.files[k]).join(', '));return out});
 return MP}

/* ---------- mise à l'échelle / orientation d'un modèle, puis « cuisson » dans un bucket ---------- */
function frontYaw(item,b0,c0){let sx=0,sz=0,n=0;const v=new T.Vector3(),th=b0.min.y+(b0.max.y-b0.min.y)*.65;
 item.traverse(o=>{if(!o.isMesh||!o.geometry.attributes.position)return;const p=o.geometry.attributes.position,st=Math.max(1,Math.floor(p.count/400));
  for(let i=0;i<p.count;i+=st){v.fromBufferAttribute(p,i).applyMatrix4(o.matrixWorld);if(v.y>th){sx+=v.x-c0.x;sz+=v.z-c0.z;n++}}});
 if(!n||Math.hypot(sx,sz)<1e-4*n)return 0;return Math.PI-Math.atan2(sx,sz)}   // le dossier regarde vers -Z : le devant du siège = +Z
function triCount(item){let n=0;item.traverse(o=>{if(o.isMesh&&o.geometry&&o.geometry.attributes.position&&!o.isSkinnedMesh){const g=o.geometry;n+=(g.index?g.index.count:g.attributes.position.count)/3}});return n}
function prep(item,o){item.updateWorldMatrix(true,true);
 const b0=new T.Box3().setFromObject(item),s0=b0.getSize(new T.Vector3()),c0=b0.getCenter(new T.Vector3());
 let yaw=o.yaw||0;if(o.front)yaw+=frontYaw(item,b0,c0);if(o.alignLong&&s0.z>s0.x)yaw+=Math.PI/2;
 const N=new T.Matrix4().multiplyMatrices(new T.Matrix4().makeRotationY(yaw),new T.Matrix4().makeTranslation(-c0.x,-b0.min.y,-c0.z));
 const sz=b0.clone().applyMatrix4(N).getSize(new T.Vector3());
 const k=o.k||(o.h?o.h/sz.y:o.w?o.w/sz.x:o.long?o.long/Math.max(sz.x,sz.z):1);
 N.premultiply(new T.Matrix4().makeScale(k,k,k));
 return{item,N,sx:sz.x*k,sy:sz.y*k,sz:sz.z*k,tris:triCount(item)}}
function collect(bk,item,Mx){const X=new T.Matrix4();
 item.traverse(o=>{if(!o.isMesh||!o.geometry||o.isSkinnedMesh||!o.geometry.attributes.position)return;
  const mat=[].concat(o.material)[0];if(!mat)return;const g=o.geometry.clone();g.applyMatrix4(X.multiplyMatrices(Mx,o.matrixWorld));
  if(mat.vertexColors&&!g.attributes.color){const n=g.attributes.position.count;g.setAttribute('color',new T.BufferAttribute(new Float32Array(n*3).fill(1),3))}
  add(bk,mat,g)})}
let USED=0,SKIP=0;
function put(bk,rec,x,y,z,r,col,b,lv){
 if(rec.tris){if(USED+rec.tris>CFG.maxTris){SKIP++;return}USED+=rec.tris}
 const Mx=new T.Matrix4().makeRotationY(r||0);Mx.setPosition(x,y||0,z);Mx.multiply(rec.N);collect(bk,rec.item,Mx);
 if(col){const c=Math.abs(Math.cos(r||0)),s=Math.abs(Math.sin(r||0)),hx=(c*rec.sx+s*rec.sz)/2,hz=(s*rec.sx+c*rec.sz)/2;b.walls.push({x0:x-hx,x1:x+hx,z0:z-hz,z1:z+hz,lv})}}

/* ---------- mobilier simple (boîtes) : sert quand un modèle R2 manque ---------- */
const rotXZ=(x,z,r)=>[x*Math.cos(r)+z*Math.sin(r),-x*Math.sin(r)+z*Math.cos(r)];
function chairP(bk,x,y,z,r){const a=(mat,w,h,d,ox,oy,oz)=>{const p=rotXZ(ox,oz,r);add(bk,mat,bxr(w,h,d,x+p[0],y+oy,z+p[1],r))};
 a(M.dark,.46,.07,.46,0,.46,0);a(M.dark,.46,.5,.06,0,.76,-.22);a(M.dark,.06,.42,.06,0,.22,0);a(M.dark,.4,.04,.4,0,.03,0)}
function pcP(bk,x,y,z){add(bk,M.dark,bxg(.55,.34,.04,x,y+.3,z-.12));add(bk,M.dark,bxg(.08,.14,.08,x,y+.07,z-.12));add(bk,M.dark,bxg(.42,.02,.14,x,y+.01,z+.18))}
function deskP(bk,x,y,z,w,b,lv){add(bk,M.desk,bxg(w,.04,.8,x,y+.74,z));add(bk,M.desk,bxg(.04,.72,.78,x-w/2+.04,y+.36,z));add(bk,M.desk,bxg(.04,.72,.78,x+w/2-.04,y+.36,z));add(bk,M.desk,bxg(w-.1,.4,.03,x,y+.5,z-.36));
 b.walls.push({x0:x-w/2,x1:x+w/2,z0:z-.4,z1:z+.4,lv})}
function tableP(bk,x,y,z,len,wid,b){add(bk,M.top,bxg(len,.06,wid,x,y+.74,z));add(bk,M.dark,bxg(.12,.72,wid*.6,x-len/2+.5,y+.36,z));add(bk,M.dark,bxg(.12,.72,wid*.6,x+len/2-.5,y+.36,z));
 b.walls.push({x0:x-len/2,x1:x+len/2,z0:z-wid/2,z1:z+wid/2,lv:1})}
function shelfP(bk,x,y,z,w,b){add(bk,M.wood,bxg(w,1.9,.4,x,y+.95,z));[.5,.95,1.4].forEach(h=>add(bk,M.top,bxg(w-.1,.04,.02,x,y+h,z+.2)));b.walls.push({x0:x-w/2,x1:x+w/2,z0:z-.2,z1:z+.2,lv:1})}

/* ---------- construction d'un bâtiment ---------- */
function build(cx,cz,rot,W,D,name){
 const K=CFG.K,FH=CFG.FH,t=CFG.T,dW=CFG.doorW,dH=CFG.doorH,TOT=FH*2,th=rot*Math.PI/2,y0=groundAtCity(cx,cz),AP=CFG.AP;
 const hx0=-W/2+t,hx1=hx0+1.5,zA=D/2-2.4,zB=zA-Math.min(FH*2.1,zA+D/2-t-1);
 const b={name:name||'Bureaux',cx,cz,y0,fy:y0+CFG.lift,rot,W,D,c:Math.cos(th),s:Math.sin(th),walls:[],lvl:0,pin:false,
  st:{hx0,hx1,zA,zB},R2:Math.pow(Math.hypot(W+2,D+AP+2)/2*K+4,2),door:{p:0,target:0,t:0}};
 const G=new T.Group();G.position.set(cx,b.fy,cz);G.rotation.y=th;G.scale.setScalar(K);G.name='BLD_'+b.name;b.g=G;
 const S={};
 const sb=(mat,w,h,d,x,y,z,col,lv)=>{add(S,mat,bxg(w,h,d,x,y,z));if(col)b.walls.push({x0:x-w/2,x1:x+w/2,z0:z-d/2,z1:z+d/2,lv:lv==null?-1:lv})};
 // socle + parvis (vrai sol : le bâtiment ne flotte plus dans le goudron), sol intérieur
 sb(M.plinth,W+.9,1.5,D+.45+AP,0,-.75,(AP-.45)/2);sb(M.floor,W,.06,D,0,-.01,0);
 // murs + toit
 sb(M.wall,W,TOT,t,0,TOT/2,-D/2+t/2,1);sb(M.wall,t,TOT,D,-W/2+t/2,TOT/2,0,1);sb(M.wall,t,TOT,D,W/2-t/2,TOT/2,0,1);sb(M.ceil,W,.2,D,0,TOT+.1,0);
 // dalle de l'étage (trou pour l'escalier)
 sb(M.slab,W,.2,zB+D/2,0,FH-.1,(zB-D/2)/2);sb(M.slab,W,.2,D/2-zA,0,FH-.1,(zA+D/2)/2);sb(M.slab,W/2-hx1,.2,zA-zB,(hx1+W/2)/2,FH-.1,(zA+zB)/2);
 // escalier : marches + paroi + garde-corps ; murs invisibles pour qu'on n'entre que par les extrémités
 const n=Math.round(FH/.2),sd=(zA-zB)/n;for(let i=0;i<n;i++){const h=(i+1)*FH/n;add(S,M.step,bxg(hx1-hx0,h,sd,(hx0+hx1)/2,h/2,zA-(i+.5)*sd))}
 sb(M.dark,.12,FH+1,zA-zB,hx1,(FH+1)/2,(zA+zB)/2);add(S,M.dark,bxg(hx1-hx0,1,.05,(hx0+hx1)/2,FH+.5,zA));
 b.walls.push({x0:hx1-.15,x1:hx1+.15,z0:zB,z1:zA,lv:-1},{x0:hx0,x1:hx1,z0:zB-.1,z1:zB+.1,lv:0},{x0:hx0,x1:hx1,z0:zA-.1,z1:zA+.1,lv:1});
 // façade vitrée sur 2 étages, porte au rez-de-chaussée
 const zf=D/2-.06;
 [[-W/2,-dW/2],[dW/2,W/2]].forEach(([x0,x1])=>{const sp=x1-x0,cxm=(x0+x1)/2;
  add(S,GLASS,new T.PlaneGeometry(sp,TOT).translate(cxm,TOT/2,zf));b.walls.push({x0,x1,z0:D/2-.15,z1:D/2,lv:-1});
  const k=Math.max(1,Math.round(sp/2.3));for(let i=0;i<=k;i++)sb(M.dark,.08,TOT,.1,x0+sp*i/k,TOT/2,zf);
  [.04,FH,TOT-.04].forEach(y=>sb(M.dark,sp,.08,.1,cxm,y,zf))});
 sb(M.dark,dW+.2,FH-dH,.12,0,(FH+dH)/2,zf);sb(M.dark,.08,dH,.12,-dW/2-.04,dH/2,zf);sb(M.dark,.08,dH,.12,dW/2+.04,dH/2,zf);
 add(S,GLASS,new T.PlaneGeometry(dW,FH).translate(0,FH*1.5,zf));
 // lumières de plafond (émissives : aucun éclairage réel)
 for(const x of[-W/4-.5,0,W/4+.5])for(const z of[-D/4,D/6]){add(S,M.light,bxg(1.4,.04,.5,x,FH-.22,z));add(S,M.light,bxg(1.4,.04,.5,x,TOT-.03,z))}
 // accueil + plantes (rez-de-chaussée)
 const rx=W/2-3.2,rz=D/2-1.7;sb(M.wood,3.4,1.05,.7,rx,.525,rz,1,0);add(S,M.top,bxg(3.5,.05,.8,rx,1.07,rz));
 [[W/2-.9,-D/2+.9],[W/2-.9,D/2-.9],[W/2-.9,-D/2+3.2]].forEach(([x,z])=>{sb(M.pot,.5,.4,.5,x,.2,z,1,0);add(S,M.leaf,new T.IcosahedronGeometry(.45,0).translate(x,.85,z))});
 G.add(finish(S));
 // battant de porte (pivote sur la charnière de gauche, s'ouvre vers l'intérieur)
 const hg=new T.Group();hg.position.set(-dW/2,0,zf);G.add(hg);b.hinge=hg;
 const lf=new T.Mesh(new T.BoxGeometry(dW-.02,dH-.04,.04),DOORG);lf.position.set(dW/2,dH/2,0);hg.add(lf);
 [[dW-.02,.1,.06,dW/2,.07],[dW-.02,.1,.06,dW/2,dH-.07],[.08,dH-.04,.06,.04,dH/2],[.08,dH-.04,.06,dW-.05,dH/2],[.05,.5,.07,dW-.14,1.05]].forEach(([w,h,d,x,y])=>{const m=new T.Mesh(new T.BoxGeometry(w,h,d),M.dark);m.position.set(x,y,0);hg.add(m)});
 b.f=[new T.Group(),new T.Group()];G.add(b.f[0],b.f[1]);noShadow(G);
 b.nW=b.walls.length;                     // collisions de la structure ; celles du mobilier viennent après
 G.updateMatrix();G.matrixAutoUpdate=false;G.matrixWorldNeedsUpdate=true;
 scene.add(G);B.push(b);
 try{furnish(b,{})}catch(e){console.warn('[BLD] mobilier simple',e)}   // tout de suite : mobilier simple, jamais de bâtiment vide
 b.furn=models().then(m=>{furnish(b,m);freeModels(m)}).catch(e=>console.warn('[BLD] mobilier',e));
 return b}

/* ---------- mobilier : modèles R2 si dispo, sinon boîtes ---------- */
function retroItems(root){root.updateWorldMatrix(true,true);let n=root;while(n.children.length===1&&!n.children[0].isMesh)n=n.children[0];
 const its=n.children.length>1?n.children.slice():[n],info=[];
 its.forEach(it=>{const bx=new T.Box3().setFromObject(it);if(bx.isEmpty())return;const s=bx.getSize(new T.Vector3()),h=Math.max(s.x,s.z);if(h>1e-6&&s.y>.04*h)info.push({it,h,y:s.y})});
 info.sort((a,b)=>b.h-a.h);const top=info.slice(0,30);if(!top.length)return{big:[],small:[]};
 const med=top[Math.floor(top.length/2)].h,s=Math.min(3,Math.max(.2,.6/med)),big=[],small=[];
 top.forEach(o=>{const k=Math.min(s,3/o.h,2.4/o.y);(o.h*k>.9||o.y*k>1.1?big:small).push({it:o.it,k})});
 return{big,small}}
function freeModels(m){try{Object.keys(m).forEach(k=>{if(m[k])m[k].traverse(o=>{if(o.geometry)o.geometry.dispose()})})}catch(e){}MP=null}   // les modèles d'origine ne servent plus (tout est copié, fusionné)

function furnish(b,m){const W=b.W,D=b.D,t=CFG.T,FH=CFG.FH,PI=Math.PI,hx1=b.st.hx1,bk=[{},{}],walls=b.walls;
 walls.length=b.nW;USED=0;SKIP=0;
 [0,1].forEach(i=>{const g=b.f[i];g.children.slice().forEach(c=>{if(c.geometry)c.geometry.dispose();g.remove(c)})});
 const ch=m.chair&&prep(m.chair,{h:1.05,front:true}),pc=m.pc&&prep(m.pc,{w:1}),dk=m.desk&&prep(m.desk,{w:2.13});
 const chair=(k,x,y,z,r)=>ch?put(bk[k],ch,x,y,z,r,0,b,k):chairP(bk[k],x,y,z,r);
 const xa=hx1+.4,xb=W/2-t-.3;
 // niveau 0 : postes le long du mur du fond (bureau du GLB, ou bureau simple + écran + chaise)
 {const w=(dk?dk.sx:2.1)+.15,n=Math.max(0,Math.floor((xb-xa)/w)),off=((xb-xa)-n*w)/2;
  for(let i=0;i<n;i++){const x=xa+off+w/2+i*w;
   if(dk)put(bk[0],dk,x,0,-D/2+t+dk.sz/2+.03,0,1,b,0);
   else{const z=-D/2+t+.5;deskP(bk[0],x,0,z,w-.15,b,0);pcP(bk[0],x,.76,z);chairP(bk[0],x,0,z+.8,PI)}}}
 // niveau 0 : rangée de bureaux simples avec ordinateur + chaise
 {const ya=hx1+1.6,yb=W/2-1.2,w=2.4,n=Math.min(4,Math.max(0,Math.floor((yb-ya)/w))),off=((yb-ya)-n*w)/2,z=-.4;
  for(let i=0;i<n;i++){const x=ya+off+w/2+i*w;
   add(bk[0],M.desk,bxg(1.6,.04,.8,x,.74,z));add(bk[0],M.desk,bxg(.04,.72,.78,x-.78,.36,z));add(bk[0],M.desk,bxg(.04,.72,.78,x+.78,.36,z));add(bk[0],M.desk,bxg(1.5,.4,.03,x,.5,z-.36));
   walls.push({x0:x-.8,x1:x+.8,z0:z-.4,z1:z+.4,lv:0});
   if(pc)put(bk[0],pc,x-.1,.76,z-.05,0,0,b,0);else pcP(bk[0],x-.1,.76,z-.05);
   chair(0,x,0,z+.95,PI)}}
 // niveau 1 : salle de réunion (table + chaises)
 const len=Math.min(5.2,W-8.5);let tb=m.table&&prep(m.table,{long:len,alignLong:true}),tbP=false;
 if(!(tb&&tb.sx>=3)){tb=len>=3?{sx:len,sz:1.4}:null;tbP=!!tb}
 let tcz=0;
 if(tb){const tx=W/2-t-tb.sx/2-1.6,tz=.8;tcz=tz;
  if(tbP)tableP(bk[1],tx,FH,tz,tb.sx,tb.sz,b);else put(bk[1],tb,tx,FH,tz,0,1,b,1);
  const n=Math.max(2,Math.floor(tb.sx/1.35));for(let i=0;i<n;i++){const o=(i-(n-1)/2)*1.35;chair(1,tx+o,FH,tz-tb.sz/2-.45,0);chair(1,tx+o,FH,tz+tb.sz/2+.45,PI)}
  chair(1,tx+tb.sx/2+.5,FH,tz,-PI/2);chair(1,tx-tb.sx/2-.5,FH,tz,PI/2)}
 // niveau 1 : pack rétro (grands objets le long du fond, petits objets sur un comptoir à droite) ; sinon étagères simples
 if(m.retro){const R=retroItems(m.retro);let cur=hx1+1,end=W/2-t-.3,zr=-D/2+t+.05,deep=0;
  R.big.forEach(o=>{const rec=prep(o.it,{k:o.k});if(cur+rec.sx>end)return;put(bk[1],rec,cur+rec.sx/2,FH,zr+rec.sz/2,0,1,b,1);cur+=rec.sx+.35;deep=Math.max(deep,rec.sz)});
  const z0=zr+deep+.8,z1=(tcz?tcz-(tb?tb.sz/2:1)-1.3:D/2-3);
  if(z1-z0>1){const cxr=W/2-t-.4;add(bk[1],M.wood,bxg(.7,.8,z1-z0,cxr,FH+.4,(z0+z1)/2));walls.push({x0:cxr-.35,x1:cxr+.35,z0,z1,lv:1});
   let zc=z0+.15;R.small.forEach(o=>{const rec=prep(o.it,{k:o.k}),len2=Math.max(rec.sx,rec.sz);if(zc+len2>z1)return;put(bk[1],rec,cxr,FH+.8,zc+len2/2,-PI/2,0,b,1);zc+=len2+.15})}}
 else{let cur=hx1+1.2;const end=W/2-t-.3;while(cur+1.2<end){shelfP(bk[1],cur+.6,FH,-D/2+t+.3,1.2,b);cur+=1.4}}
 b.f[0].add(finish(bk[0]));b.f[1].add(finish(bk[1]));noShadow(b.g);
 log('mobilier prêt',{chair:!!ch,table:!!(tb&&!tbP),pc:!!pc,desk:!!dk,retro:!!m.retro,triangles:Math.round(USED),ignorés:SKIP})}

/* ---------- repères monde <-> local ---------- */
const toLocal=(b,x,z)=>{const dx=x-b.cx,dz=z-b.cz;return[(dx*b.c-dz*b.s)/CFG.K,(dx*b.s+dz*b.c)/CFG.K]};
const toWorld=(b,lx,lz)=>[b.cx+(lx*b.c+lz*b.s)*CFG.K,b.cz+(-lx*b.s+lz*b.c)*CFG.K];
const outside=(b,d)=>toWorld(b,0,b.D/2+(d||1.6));
const inside=(b,d)=>toWorld(b,0,b.D/2-(d||1.6));
const rampH=(b,lx,lz)=>{const s=b.st;return(lx>s.hx0&&lx<s.hx1&&lz>s.zB&&lz<s.zA)?CFG.FH*(s.zA-lz)/(s.zA-s.zB):null};

/* ---------- collisions, sol, caméra : on enveloppe canStand(), groundAt(), topAt() du jeu ---------- */
function test(b,x,z){const dx=x-b.cx,dz=z-b.cz;if(dx*dx+dz*dz>b.R2)return -1;
 const r=CFG.rad,o=[[0,0],[r,0],[-r,0],[0,r],[0,-r]],dW=CFG.doorW;let ins=false;
 for(let i=0;i<5;i++){const ex=dx+o[i][0],ez=dz+o[i][1],lx=(ex*b.c-ez*b.s)/CFG.K,lz=(ex*b.s+ez*b.c)/CFG.K;
  if(i===0)ins=Math.abs(lx)<b.W/2&&Math.abs(lz)<b.D/2;
  for(const w of b.walls)if((w.lv<0||w.lv===b.lvl)&&lx>w.x0&&lx<w.x1&&lz>w.z0&&lz<w.z1)return 0;
  if(b.door.p<.85&&lx>-dW/2&&lx<dW/2&&lz>b.D/2-.2&&lz<b.D/2+.02)return 0}
 return ins?1:2}
function floorY(b,x,z){const dx=x-b.cx,dz=z-b.cz;if(dx*dx+dz*dz>b.R2)return null;const l=toLocal(b,x,z),lx=l[0],lz=l[1];
 if(Math.abs(lx)<b.W/2&&Math.abs(lz)<b.D/2){const h=rampH(b,lx,lz);return b.fy+CFG.K*(h!==null?h:b.lvl*CFG.FH)}
 if(Math.abs(lx)<b.W/2+.45&&lz>-b.D/2-.45&&lz<b.D/2+CFG.AP)return b.fy;return null}
function hook(){
 const oc=window.canStand,og=window.groundAt,ot=window.topAt,ob=window.buildMap,oa=window.applyShadows;
 window.canStand=function(x,z){for(const b of B){const r=test(b,x,z);if(r===0)return false;if(r===1)return true}return oc(x,z)};
 window.groundAt=function(x,z){for(const b of B){const y=floorY(b,x,z);if(y!==null)return y}return og(x,z)};
 window.topAt=function(x,z){for(const b of B){if(b.pin)continue;const dx=x-b.cx,dz=z-b.cz;if(dx*dx+dz*dz>b.R2)continue;const l=toLocal(b,x,z);
   if(Math.abs(l[0])<b.W/2+.1&&Math.abs(l[1])<b.D/2+.1)return b.fy+CFG.K*CFG.FH*2}return ot(x,z)}
 // la carte de collision de la ville est « photographiée » par le dessus : le bureau doit être invisible pendant la photo, sinon il redevient un obstacle plein
 if(typeof ob==='function')window.buildMap=function(){const hid=[];B.forEach(b=>{if(b.g.visible){b.g.visible=false;hid.push(b)}});try{return ob.apply(this,arguments)}finally{hid.forEach(b=>{b.g.visible=true})}};
 // le bouton « Ombres » remet tous les objets en projeteurs d'ombre : on retire ça au bureau (gros gain de fluidité)
 if(typeof oa==='function')window.applyShadows=function(){const r0=oa.apply(this,arguments);B.forEach(b=>noShadow(b.g));return r0}}
// caméra à l'intérieur : reste dans la pièce (murs + plafond de l'étage), appelée par updateCam() de index.html ; null = dehors, la ville décide
function camDist(hx,hy,hz,dx,dy,dz,want){const K=CFG.K,FH=CFG.FH;
 for(const b of B){if(!b.pin)continue;const top=b.fy+K*((b.lvl+1)*FH-.3);
  for(let t=.6;t<=want;t+=.3){const x=hx+dx*t,y=hy+dy*t,z=hz+dz*t,l=toLocal(b,x,z);
   if(Math.abs(l[0])>b.W/2-.4||Math.abs(l[1])>b.D/2-.4||y>top)return Math.max(1.4,t-.5)}
  return want}
 return null}

/* ---------- blocs de la ville : on cherche un bâtiment du fichier à REMPLACER par le bureau ---------- */
function cityBlocks(px,pz,range){const out=[];
 try{const s=wrap.scale.x;
  for(const t of TILEG){if(!t.sl||!t.bm)continue;if(!t._orig)t._orig=new Set(t.bm);
   const tx=t.g.position.x,tz=t.g.position.z,kx=t.g.scale.x,kz=t.g.scale.z;
   for(let i=0;i<t.sl.length;i++){if(!t.bm[i])continue;const a=t.sl[i],x=(tx+kx*a.cx)*s,z=(tz+kz*a.cz)*s,hw=a.w*s/2,hd=a.d*s/2;
    if(Math.hypot(x-px,z-pz)>range)continue;out.push({t,i,x0:x-hw,x1:x+hw,z0:z-hd,z1:z+hd})}}}
 catch(e){console.warn('[BLD] blocs',e)}
 return out}
const ovl=(R,o)=>Math.min(R.x1,o.x1)-Math.max(R.x0,o.x0)>.3&&Math.min(R.z1,o.z1)-Math.max(R.z0,o.z0)>.3;
function findLot(){
 if(typeof TILEG==='undefined'||!TILEG.length||typeof wrap==='undefined'||!wrap)return null;
 const K=CFG.K,blocks=cityBlocks(P.x,P.z,CFG.lotRange);if(!blocks.length)return null;
 blocks.forEach(o=>{o.d=Math.hypot((o.x0+o.x1)/2-P.x,(o.z0+o.z1)/2-P.z)});blocks.sort((a,b)=>a.d-b.d);
 const flat=(x,z)=>Math.abs(groundAtCity(x,z)-MAP.g)<.6;
 for(const[W,D]of CFG.sizes){let best=null,tried=0;
  for(const bl of blocks){if(bl.d<10)continue;if(++tried>90)break;
   const bx=(bl.x0+bl.x1)/2,bz=(bl.z0+bl.z1)/2,hw=(bl.x1-bl.x0)/2,hd=(bl.z1-bl.z0)/2;
   for(let rot=0;rot<4;rot++){
    const th=rot*Math.PI/2,c=Math.round(Math.cos(th)),s=Math.round(Math.sin(th)),fx=s,fz=c,sx=c,sz=-s;   // (fx,fz) = direction de la façade, (sx,sz) = côté droit
    const half=(D/2+.45)*K,hf=fx?hw:hd,off=hf-half,cx=bx+fx*off,cz=bz+fz*off;                           // façade collée au bord du bloc, côté rue
    const ex=((rot%2?D:W)/2+.45)*K,ez=((rot%2?W:D)/2+.45)*K,R={x0:cx-ex,x1:cx+ex,z0:cz-ez,z1:cz+ez};
    const hid=blocks.filter(o=>ovl(R,o));if(!hid.length||hid.length>4)continue;
    const inH=(x,z)=>{for(const o of hid)if(x>o.x0-.4&&x<o.x1+.4&&z>o.z0-.4&&z<o.z1+.4)return true;return false};
    const ok=(x,z)=>inH(x,z)||(canStandCity(x,z)&&flat(x,z));
    let n=0,nh=0,bad=0;
    for(let x=R.x0+.5;x<=R.x1-.5;x+=2)for(let z=R.z0+.5;z<=R.z1-.5;z+=2){n++;if(inH(x,z))nh++;else if(!(canStandCity(x,z)&&flat(x,z)))bad++}
    if(!n||bad>n*.06||nh<n*.35)continue;
    let pp=0,pk=0,door=true;                                                                              // devant la porte : doit être du sol libre (rue / trottoir)
    for(const dd of[1.2,2.4,3.6])for(const lt of[-W/4,0,W/4]){const dist=half+dd,x=cx+fx*dist+sx*lt*K,z=cz+fz*dist+sz*lt*K;pp++;if(ok(x,z))pk++;else if(lt===0&&dd<3)door=false}
    if(!door||pk<pp*.75)continue;
    const cost=hid.length*10+(1-nh/n)*6+bl.d/40;
    if(!best||cost<best.cost)best={x:cx,z:cz,rot,W,D,hide:hid,R,cost}}}
  if(best)return best}
 return null}
function hideBlocks(list,R){let n=0;
 for(const o of list){const t=o.t,i=o.i,node=t.bm[i];
  if(node){node.visible=false;node.userData._lv=false;t.bm[i]=null;n++}      // null : le LOD de la ville ne le remontrera plus jamais
  const q=i*16;
  if(t.bs&&t.bs[i]){t.bs[i]=0;t.nb=Math.max(0,t.nb-1)}
  if(t.px){const a=t.px.instanceMatrix.array;a[q]=a[q+5]=a[q+10]=0;if(t.pb)t.pb[q]=t.pb[q+5]=t.pb[q+10]=0;t.px.instanceMatrix.needsUpdate=true}}
 // copies échangées (un bâtiment posé à la place d'un autre) : retrouvées par leur boîte
 try{const bb=new T.Box3();
  for(const t of TILEG){if(!t.bld||!t._orig)continue;
   for(const node of t.bld){if(t._orig.has(node)||node.visible===false)continue;bb.setFromObject(node);if(bb.isEmpty())continue;
    if(ovl(R,{x0:bb.min.x,x1:bb.max.x,z0:bb.min.z,z1:bb.max.z})){node.visible=false;node.userData._lv=false;n++}}}}
 catch(e){console.warn('[BLD] copies',e)}
 return n}

/* ---------- repli : zone libre et plate (si aucun bloc ne convient) ---------- */
function clear(x,z,hw,hd){let g0=null,sw=0,n=0;for(let i=-hw;i<=hw;i+=2){for(let j=-hd;j<=hd;j+=2){if(!canStandCity(x+i,z+j))return -1;
  const g=groundAtCity(x+i,z+j);if(g0===null)g0=g;else if(Math.abs(g-g0)>.5)return -1;n++;if(g>MAP.g+.05)sw++}}return n?sw/n:0}
function findSpot(){const K=CFG.K,c=[],L=MAP.list;
 for(let a=0;a<L.length;a+=3){const[x,z]=cellXZ(L[a]),d=Math.hypot(x-P.x,z-P.z);if(d>14&&d<160)c.push([x,z,d])}
 c.sort((p,q)=>p[2]-q[2]);
 for(const[W,D]of CFG.sizes){let best=null,bs=-1,n=0;
  for(const[x,z]of c.slice(0,600)){for(let rot=0;rot<4;rot++){
    const hw=((rot%2?D:W)*K)/2+2.5,hd=((rot%2?W:D)*K)/2+2.5+CFG.AP*K,f=clear(x,z,hw,hd);if(f<0)continue;
    if(f>bs){bs=f;best={x,z,rot,W,D}}if(++n>=10)break}
   if(n>=10)break}
  if(best)return best}
 return null}

/* ---------- porte, boutons, boucle ---------- */
let btnGo,btnDoor,last=performance.now(),busy=false;
function ui(){const st=document.createElement('style');
 st.textContent='.bldB{position:fixed;z-index:40;padding:10px 14px;border:0;border-radius:14px;background:rgba(0,0,0,.62);color:#fff;font:600 14px system-ui,sans-serif;-webkit-tap-highlight-color:transparent;touch-action:manipulation}';
 document.head.appendChild(st);
 btnGo=document.createElement('button');btnGo.className='bldB';btnGo.style.cssText=CFG.btnGo;btnGo.textContent='🏢 Bâtiment';document.body.appendChild(btnGo);
 btnDoor=document.createElement('button');btnDoor.className='bldB';btnDoor.style.cssText='left:50%;bottom:34%;transform:translateX(-50%);display:none;font-size:16px;padding:12px 20px';document.body.appendChild(btnDoor);
 btnGo.onclick=()=>{if(busy)return;if(!B.length){busy=true;try{place()}catch(e){console.warn('[BLD] échec',e);say('Erreur : '+e.message)}busy=false;return}const b=B[0],p=outside(b,2.5);P.x=p[0];P.z=p[1];P.y=window.groundAt(P.x,P.z);say('Devant la porte : appuie sur « Ouvrir »')};
 btnDoor.onclick=()=>{const b=nearDoor();if(b){b.door.target=b.door.target?0:1;b.door.t=0}}}
function place(){let s=null,how='';
 try{s=findLot()}catch(e){console.warn('[BLD] bloc',e)}
 let b,hidden=0;
 if(s){hidden=hideBlocks(s.hide,s.R);b=build(s.x,s.z,s.rot,s.W,s.D);how='à la place d\'un bloc de la ville ('+hidden+' masqué'+(hidden>1?'s':'')+')'}
 else{s=findSpot();
  if(s){b=build(s.x,s.z,s.rot,s.W,s.D);how='sur une zone libre'}
  else{const W=CFG.sizes[2][0],D=CFG.sizes[2][1];b=build(P.x+(W/2*CFG.K+8),P.z,0,W,D);how='à côté de toi (aucune place trouvée)'}}
 say('Bâtiment posé '+how+' · '+b.W+'×'+b.D);
 const p=outside(b,2.5);P.x=p[0];P.z=p[1];P.y=window.groundAt(P.x,P.z);log('posé',how,b);
 if(hidden)setTimeout(()=>{try{(window.rebuild||window.buildMap)()}catch(e){console.warn('[BLD] carte',e)}},400)}   // la ville recalcule sa carte de collision : le bloc masqué devient du sol libre
function nearDoor(){let best=null,bd=1e9;for(const b of B){const o=toWorld(b,0,b.D/2),d=Math.hypot(P.x-o[0],P.z-o[1]);if(d<bd){bd=d;best=b}}return bd<CFG.K*3.2?best:null}
function track(b){const l=toLocal(b,P.x,P.z),lx=l[0],lz=l[1];
 b.pin=Math.abs(lx)<b.W/2-.05&&Math.abs(lz)<b.D/2-.05;
 if(!b.pin)b.lvl=0;else{const h=rampH(b,lx,lz);if(h!==null){if(h>=CFG.FH-.25)b.lvl=1;else if(h<=.12)b.lvl=0}}
 b.f[0].visible=!(b.pin&&b.lvl===1);b.f[1].visible=!(b.pin&&b.lvl===0)}   // on ne dessine que l'étage où l'on est
function tick(b,dt){const d=b.door,ease=p=>p*p*(3-2*p);
 d.p+=(d.target?1:-1)*dt/.6;d.p=Math.max(0,Math.min(1,d.p));b.hinge.rotation.y=ease(d.p)*1.75;
 if(d.target){d.t+=dt;const o=toWorld(b,0,b.D/2);if(d.t>5&&Math.hypot(P.x-o[0],P.z-o[1])>CFG.K*5)d.target=0}}
function loop(now){requestAnimationFrame(loop);const dt=Math.min(.1,(now-last)/1000);last=now;
 if(TQ.length){try{r.initTexture(TQ.shift())}catch(e){}}   // les textures montent sur le GPU une par image (pas de gros blocage)
 if(!B.length){if(btnDoor)btnDoor.style.display='none';return}
 for(const b of B){tick(b,dt);track(b)}
 const n=nearDoor();if(n){btnDoor.style.display='block';btnDoor.textContent=n.door.target?'🚪 Fermer':'🚪 Ouvrir'}else btnDoor.style.display='none'}

/* ---------- démarrage : on attend que la ville soit prête (RIEN n'est téléchargé avant l'appui sur « Bâtiment ») ---------- */
function ready(){try{return !!(MAP&&P&&scene&&window.canStand&&window.topAt&&window.groundAt&&canStandCity&&groundAtCity)}catch(e){return false}}
(function wait(){if(!ready())return setTimeout(wait,400);
 try{hook();ui();requestAnimationFrame(loop);log('prêt : touche « 🏢 Bâtiment »')}catch(e){console.warn('[BLD] échec',e)}})();

window.BLD={list:B,cfg:CFG,build,place,outside,inside,nearDoor,test,camDist,findLot};
})();
