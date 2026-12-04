/* =====================================================================
   perso.js : personnage joueur (GLB) + animations (FBX), branché sur le jeu existant.
   - Ne remplace PAS le système de déplacement : il lit seulement P.spd (vitesse) chaque image.
   - Si un fichier manque ou échoue, le petit bonhomme d'origine reste affiché (rien ne casse).
   - Tout ce qui se règle est dans CFG, juste en dessous.
   ===================================================================== */
(function(){
'use strict';

const CFG={
 // Où chercher les fichiers : on essaie dans l'ordre (R2 d'abord, puis à côté de index.html)
 // Chaque fichier est cherché d'abord à son adresse R2 (liens complets), puis à côté de index.html en secours
 // perso1.fbx UNIQUEMENT : d'abord à son adresse R2, puis à côté de index.html en secours (plus d'ancien perso, plus de capsule)
 modele:[
  'https://pub-7b4d28c9c7ac495bb95eceec5b276d84.r2.dev/GTA%20PERSONNAGE/perso1.fbx',
  'perso1.fbx'],
 anims:{
  idle:['https://pub-7b4d28c9c7ac495bb95eceec5b276d84.r2.dev/idle/Catwalk%20Idle%2002.fbx','Catwalk Idle 02.fbx'], // Idle « Catwalk Idle 02 » (R2 d'abord, puis à côté de index.html en secours)
  walk:['https://pub-7b4d28c9c7ac495bb95eceec5b276d84.r2.dev/walking/Walking.fbx?v=2','Walking.fbx'], // Walking.fbx remplacé sur R2 le 02/12 par la nouvelle marche ; « ?v=2 » force le téléchargement de la nouvelle version (sinon le cache du jeu peut garder l'ancienne) · pour la changer encore : ?v=3, ?v=4…
  run :['https://pub-7b4d28c9c7ac495bb95eceec5b276d84.r2.dev/run/Running%20(1).fbx','Running.fbx','Running__1_.fbx']
 },
 hauteur:3.05,         // taille du joueur en mètres, mesurée sur les vrais sommets de la peau puis vérifiée (doit rester entre 3,0 et 3,1 m)
 seuilMarche:.3,       // en dessous de cette vitesse : idle
 seuilCourse:2.7,      // à partir de cette vitesse : course (avant 3.6 : la marche était accélérée à fond avant de passer en course)
 contactSol:-.025,     // hauteur (m) du point le plus bas des chaussures au-dessus du goudron : 0,2 cm (avant : 1,5 cm, donc des pieds qui flottaient)
 rebond:1,            // 0 à 1 : montée/descente du corps en marche et en course, reprise du fichier d'animation (hanche). C'est ce qui garde le pied d'appui POSÉ sur le sol à la même hauteur qu'à l'Idle (sans ça, le corps restait à hauteur fixe et le pied d'appui flottait). 0 = désactivé · 1 = comme l'animation · 0,5 = moitié
 fondu:.25,            // durée du fondu marche ↔ course (secondes)
 idleDepart:1,          // secondes : à l'arrêt, l'Idle démarre déjà un peu avancé dans son animation (et non à son tout début) → pas de « redémarrage » visible ; mets 0 pour repartir du début, augmente pour avancer plus
 attenteFoulee:.4,     // secondes : joystick lâché en pleine foulée → on laisse la foulée aller jusqu'au prochain appui de pied (au plus cette durée) avant de passer à l'Idle
 fonduIdle:.5,         // durée du fondu vers / depuis l'idle (secondes) : démarre dès que le joystick est lâché, en même temps que le freinage (très court)
 vitesseMarche:1.7,    // vitesse (m/s) à laquelle l'animation de marche paraît « normale »
 vitesseCourse:4.8,    // idem pour la course
 cadenceMarche:1.15,   // multiplicateur de la cadence des pas à la MARCHE (1 = comme avant · 1,15 = pas 15 % plus rapides). La marche paraissait lente et les pieds traînaient (le corps avançait plus vite que le pas) : plus haut = pas plus rapides · si les pieds partent vers l'arrière au contraire, baisse-le (1,05 ; 1)
 redresse:1,           // 0 à 1 : à quel point le buste est remis droit (1 = bien droit) en marche / arrêt
 redresseCourse:.35,   // idem en course (un léger penchement vers l'avant reste naturel quand on court)
 ombreReelle:false,     // true : l'ombre au sol est la vraie silhouette du personnage (suit l'animation) · false : ancienne ombre capsule
 doigtsRepos:false,    // true : les doigts gardent la pose naturelle du modèle (évite les mains tordues) · false : doigts animés par le FBX
 ambiance:.16,        // part de la lumière du jeu (hémisphère + soleil) ajoutée en « remplissage » sur le personnage : 0 = aucune · plus haut = plus clair (suit le jour/la nuit)
 nuitLum:.26,         // force de la lumière « naturelle » ajoutée sur le personnage quand il fait nuit / soir (suit le cycle jour-nuit, rien en plein jour) : 0 = aucune · .45 = doux · 1 = fort (il devient grisâtre)
 diagPieds:false,       // true : affiche UNE fois, quand le joueur est à l'arrêt, la hauteur de chaque pied au-dessus du goudron (mets false quand c'est réglé)
 pinPieds:true,        // true : à l'arrêt les pieds restent plantés au sol (ils ne glissent plus quand le corps joue l'animation) · false : désactivé
 habitsRouge:false,    // true : les habits passent au rouge en gardant leur texture (plis, relief) · false : couleurs d'origine
 habitsClair:0,       // 0 à 1 : éclaircit les tons très sombres (habits / casquette noirs) AVANT l'éclairage, donc proportionnellement à la lumière : à la lumière du soleil les plis et le relief restent visibles au lieu d'un noir pur · 0 = désactivé · 1 = fort
 reliefHabits:1.5,     // force du relief (normal map) des vêtements : 1 = d'origine · 1,3 = plis un peu plus marqués
 contactPieds:true,    // true : en marche / course, chaque pied qui approche du sol est posé dessus, à la même hauteur que le pied à l'Idle (contactSol) · false : désactivé
 contactBande:[.07,.16], // en mètres : un pied à moins de 7 cm du sol est posé à fond ; entre 7 et 16 cm la correction s'estompe ; au-delà (pied en l'air) rien ne bouge
 diagMarche:false,    // true : en marche / course, affiche toutes les 2 s l'écart du pied le plus bas au sol (0 = bien posé) → mets false quand c'est réglé
 decoupeCheveux:false, // false : AUCUNE transparence sur aucun matériau (alphaTest = 0) · true : cils / cheveux gardent une découpe nette (alphaTest .5, sans mélange transparent) si leurs cartes d'alpha s'affichent en carrés pleins
 retargetDirect:'auto', // 'auto' : si le squelette est de type Mixamo (os « mixamorig… »), les rotations des animations sont COPIÉES telles quelles (même squelette = même repère : rien ne peut plier le corps) · true : toujours copie directe · false : ancien calcul de recalage entre deux poses de repos
 normalMap:true,       // mettre false pour alléger sur mobile (enlève le relief, garde la couleur)
 debug:false
};

const log=(...a)=>CFG.debug&&console.log('[PERSO]',...a);
const warn=(...a)=>console.warn('[PERSO]',...a);

function status(txt,ms){try{if(typeof msg!=='undefined'&&msg){msg.style.opacity=1;msg.textContent=txt;setTimeout(()=>{try{msg.style.opacity=0}catch(e){}},ms||6000)}}catch(e){}}

// ---------- chargeurs : FBXLoader uniquement ----------
// Essaie chaque combinaison dossier + fichier jusqu'à ce qu'une marche
function essayer(loader,noms,onok,onfail){
 const bases=[(typeof R2!=='undefined'?R2:''),''];
 const urls=[];noms.forEach(n=>{if(/^(https?:|\.\/|\/)/.test(n))urls.push(n);else bases.forEach(d=>urls.push(d+n))});
 const uniq=[...new Set(urls)];
 (function next(){
  const u=uniq.shift();
  if(!u)return onfail();
  loader.load(u,o=>{log('chargé',u);onok(o,u)},undefined,()=>next())
 })();
}
const charger=(loader,noms)=>new Promise((ok,ko)=>essayer(loader,noms,ok,()=>ko(new Error('introuvable : '+noms.join(' / ')))));


// ---------- textures : attendre leur chargement, réduire à 512 px (256 px pour les normales), libérer les images d'origine ----------
// FBXLoader rend le modèle AVANT que ses images soient décodées : il faut donc attendre, sinon la réduction ne se fait jamais et les images pleine taille restent en mémoire (cause fréquente de plantage Safari).
const TEXS=['map','normalMap','roughnessMap','metalnessMap','aoMap','bumpMap','emissiveMap'];
const PIXEL='data:image/gif;base64,R0lGODlhAQABAAAAACwAAAAAAQABAAA=';
const pause=ms=>new Promise(r=>setTimeout(r,ms));
function texturesPretes(root,ms){
 return new Promise(ok=>{const t0=Date.now();
  (function w(){let att=false;
   root.traverse(o=>{if(!o.isMesh)return;[].concat(o.material).forEach(m=>{if(!m)return;
    for(const k of TEXS){const tx=m[k];if(!tx)continue;const im=tx.image;
     if(!im||(typeof HTMLImageElement!=='undefined'&&im instanceof HTMLImageElement&&!(im.complete&&im.naturalWidth>0)))att=true}})});
   if(!att||Date.now()-t0>ms)ok();else setTimeout(w,60)})()})}
function libererImage(im){ // rend la mémoire de l'image d'origine (Safari garde sinon l'image décodée)
 try{
  if(typeof ImageBitmap!=='undefined'&&im instanceof ImageBitmap){im.close();return}
  if(typeof HTMLImageElement!=='undefined'&&im instanceof HTMLImageElement){const u=im.src;im.onload=im.onerror=null;im.src=PIXEL;if(u&&u.indexOf('blob:')===0)URL.revokeObjectURL(u);return}
  if(typeof HTMLCanvasElement!=='undefined'&&im instanceof HTMLCanvasElement){im.width=im.height=1}
 }catch(_){}}
function reduireTextures(root){
 const G=new Map(),vus=new Set();
 root.traverse(o=>{if(!o.isMesh)return;[].concat(o.material).forEach(m=>{if(!m)return;
  for(const k of TEXS){const tx=m[k];if(!tx||vus.has(tx))continue;vus.add(tx);tx.anisotropy=k==='map'?2:1;
   if(!tx.image)continue;let a=G.get(tx.image);if(!a){a=[];G.set(tx.image,a)}a.push({tx,mx:k==='map'?512:256})}})});
 G.forEach((a,im)=>{ // une image à la fois : le pic de mémoire reste bas
  const w0=im.naturalWidth||im.width,h0=im.naturalHeight||im.height;if(!(w0&&h0))return;
  const cv={};let tous=true;
  a.forEach(({tx,mx})=>{
   if(Math.max(w0,h0)<=mx){tous=false;return}
   try{let c=cv[mx];
    if(!c){const sc=mx/Math.max(w0,h0),w=Math.max(1,Math.round(w0*sc)),h=Math.max(1,Math.round(h0*sc));c=document.createElement('canvas');c.width=w;c.height=h;const cx=c.getContext('2d');cx.imageSmoothingEnabled=true;cx.imageSmoothingQuality='high';cx.drawImage(im,0,0,w,h);cv[mx]=c}
    tx.image=c;tx.needsUpdate=true}catch(e){tous=false;warn('texture',e)}});
  if(tous)libererImage(im)})}
function libererSource(src){ // un FBX d'animation n'est plus utile une fois les pistes copiées : on rend sa mémoire
 try{src.traverse(o=>{if(o.geometry&&o.geometry.dispose)o.geometry.dispose();
  if(o.material)[].concat(o.material).forEach(m=>{if(!m)return;for(const k of TEXS){const tx=m[k];if(tx){if(tx.image)libererImage(tx.image);if(tx.dispose)tx.dispose()}}if(m.dispose)m.dispose()})})}catch(_){}}


// ---------- calibrage d'orientation : on MESURE la vraie pose (Idle) et on redresse le corps s'il reste couché / de travers après le retarget ----------
// Le défaut vient d'une différence de repère entre la pose de repos du FBX et celle des animations : il se corrige en tournant l'os « Hips » d'une rotation fixe (dans son repère local), pour TOUTES les animations.
const _Y=new THREE.Vector3(0,1,0);
function fixHanches(clip,hips,E){ // pistes de rotation du bassin : q ← q · E
 const t=clip.tracks.find(t=>t.name===hips.name+'.quaternion');if(!t)return;
 const v=t.values,a=new THREE.Quaternion();
 for(let j=0;j<v.length;j+=4){a.set(v[j],v[j+1],v[j+2],v[j+3]).multiply(E).normalize();v[j]=a.x;v[j+1]=a.y;v[j+2]=a.z;v[j+3]=a.w}}
function calibrer(root,holder,bones,mixer,act){
 const B={};bones.forEach(b=>{B[cle(b.name).toLowerCase()]=b});
 const hips=B.hips,head=B.head||B.neck,lu=B.leftupleg,ru=B.rightupleg;
 if(!hips||!head||!lu||!ru||!act)return null;
 const mesure=()=>{ // pose Idle à t = 0 : « haut du corps » et « côté gauche » dans le repère du holder
  act.setEffectiveWeight(1);act.time=0;mixer.update(0);holder.updateMatrixWorld(true);
  const H=new THREE.Vector3(),T=new THREE.Vector3(),L=new THREE.Vector3(),R=new THREE.Vector3();
  hips.getWorldPosition(H);head.getWorldPosition(T);lu.getWorldPosition(L);ru.getWorldPosition(R);
  const u=T.sub(H),l=L.sub(R);if(u.lengthSq()<1e-10||l.lengthSq()<1e-10)return null;
  u.normalize();l.addScaledVector(u,-l.dot(u));if(l.lengthSq()<1e-10)return null;l.normalize();return{u,l}};
 const ecart=m=>{const Rt=new THREE.Quaternion().setFromUnitVectors(m.u,_Y),l2=m.l.clone().applyQuaternion(Rt);l2.y=0;
  return{tilt:m.u.angleTo(_Y),phi:l2.lengthSq()>1e-8?Math.atan2(-l2.z,l2.x):0,Rt}};
 const m0=mesure();if(!m0){act.setEffectiveWeight(0);return null}
 const e0=ecart(m0),D=Math.PI/180;let e1=e0,fait=false;
 if(e0.tilt>20*D||Math.abs(e0.phi)>46*D){ // clairement couché ou de travers (une légère inclinaison naturelle de l'Idle n'est pas touchée)
  const Rf=new THREE.Quaternion().setFromAxisAngle(_Y,Math.abs(e0.phi)>46*D?-e0.phi:0).multiply(e0.Rt);
  const Hq=hips.getWorldQuaternion(new THREE.Quaternion()),E=Hq.clone().invert().multiply(Rf).multiply(Hq).normalize();
  fixHanches(act.getClip(),hips,E);
  const m1=mesure();e1=m1?ecart(m1):e0;
  if(m1&&e1.tilt+Math.abs(e1.phi)<e0.tilt+Math.abs(e0.phi)){PERSO.hipsFix=E;PERSO.hipsBone=hips;fait=true}
  else{fixHanches(act.getClip(),hips,E.clone().invert());e1=e0}} // la correction n'améliore rien : on l'annule
 act.setEffectiveWeight(0);
 return{avant:Math.round(e0.tilt/D),lacet:Math.round(e0.phi/D),apres:Math.round(e1.tilt/D),fait}}


// ---------- anti-déchirure : détecte les triangles de la peau étirés à l'extrême (pointes qui « s'envolent ») et les rattache aux os de leurs voisins ----------
// Cause typique : des sommets (bottes, bas de pantalon, veste) rattachés à un os trop lointain ou à de mauvais poids. On compare chaque arête dans la pose Idle et dans la pose d'origine : une arête devenue plus de 4 fois plus longue est une déchirure.
function reparerPeau(root,holder,mixer,act){
 const res={total:0,txt:[]};if(!act)return res;
 act.setEffectiveWeight(1);act.time=0;mixer.update(0);holder.updateMatrixWorld(true);
 root.traverse(o=>{
  if(!o.isSkinnedMesh||!o.geometry||!o.skeleton)return;
  const g=o.geometry,pa=g.attributes.position,si=g.attributes.skinIndex,sw=g.attributes.skinWeight;
  if(!pa||!si||!sw||pa.count<3)return;
  const n=pa.count,idx=g.index?g.index.array:null,nc=idx?idx.length:n,bind=new Float32Array(3*n),pos=new Float32Array(3*n),v=new THREE.Vector3();
  let mn=[1e9,1e9,1e9],mx=[-1e9,-1e9,-1e9];
  for(let i=0;i<n;i++){v.fromBufferAttribute(pa,i);bind[3*i]=v.x;bind[3*i+1]=v.y;bind[3*i+2]=v.z;
   if(v.x<mn[0])mn[0]=v.x;if(v.y<mn[1])mn[1]=v.y;if(v.z<mn[2])mn[2]=v.z;if(v.x>mx[0])mx[0]=v.x;if(v.y>mx[1])mx[1]=v.y;if(v.z>mx[2])mx[2]=v.z}
  const sz=Math.hypot(mx[0]-mn[0],mx[1]-mn[1],mx[2]-mn[2]);if(!(sz>0))return;
  const poser=()=>{o.skeleton.update();for(let i=0;i<n;i++){v.set(bind[3*i],bind[3*i+1],bind[3*i+2]);if(o.applyBoneTransform)o.applyBoneTransform(i,v);else if(o.boneTransform)o.boneTransform(i,v);pos[3*i]=v.x;pos[3*i+1]=v.y;pos[3*i+2]=v.z}};
  const d=(A,p,q)=>Math.hypot(A[3*p]-A[3*q],A[3*p+1]-A[3*q+1],A[3*p+2]-A[3*q+2]);
  const detecter=()=>{const fl=new Uint8Array(n);let c=0;
   for(let t=0;t+2<nc;t+=3){const tri=idx?[idx[t],idx[t+1],idx[t+2]]:[t,t+1,t+2];
    for(let k=0;k<3;k++){const p=tri[k],q=tri[(k+1)%3],pl=d(pos,p,q);
     if(pl>sz*.01&&pl>4*Math.max(d(bind,p,q),sz*.002)){if(!fl[p]){fl[p]=1;c++}if(!fl[q]){fl[q]=1;c++}}}}
   return{fl,c}};
  const corriger=fl=>{const bad=[],ok=[];for(let i=0;i<n;i++)(fl[i]?bad:ok).push(i);if(!bad.length||!ok.length)return;
   const pas=Math.max(1,Math.ceil(ok.length*bad.length/4e7));
   for(const b of bad){let best=-1,bd=1e30;
    for(let k=0;k<ok.length;k+=pas){const j=ok[k],dx=bind[3*j]-bind[3*b],dy=bind[3*j+1]-bind[3*b+1],dz=bind[3*j+2]-bind[3*b+2],d2=dx*dx+dy*dy+dz*dz;if(d2<bd){bd=d2;best=j}}
    if(best>=0){si.setXYZW(b,si.getX(best),si.getY(best),si.getZ(best),si.getW(best));sw.setXYZW(b,sw.getX(best),sw.getY(best),sw.getZ(best),sw.getW(best))}}
   si.needsUpdate=true;sw.needsUpdate=true};
  let premier=0,os={};
  for(let pass=0;pass<3;pass++){
   poser();const r=detecter();
   if(!r.c)break;
   if(pass===0){premier=r.c;
    for(let i=0;i<n;i++)if(r.fl[i]){let bk=0,bw=-1;for(let k=0;k<4;k++){const w=k===0?sw.getX(i):k===1?sw.getY(i):k===2?sw.getZ(i):sw.getW(i);if(w>bw){bw=w;bk=k}}
     const bi=bk===0?si.getX(i):bk===1?si.getY(i):bk===2?si.getZ(i):si.getW(i),b=o.skeleton.bones[bi],nm=b?cle(b.name):'?';os[nm]=(os[nm]||0)+1}
    if(r.c>n*.05){res.txt.push((o.name||'mesh')+' : '+r.c+' (trop, ignoré)');return}}
   corriger(r.fl)}
  if(premier){res.total+=premier;const top=Object.keys(os).sort((a,b)=>os[b]-os[a])[0];res.txt.push((o.name||'mesh')+' : '+premier+' ['+top+']')}});
 act.setEffectiveWeight(0);
 return res}

// ---------- retargeting : « mixamorig:Hips » (FBX) -> os réel du personnage (« mixamorig9:Hips ») ----------
const BM={hips:'Hips',spine1:'Spine',spine2:'Spine1',spine3:'Spine2',neck:'Neck',head:'Head'};
const cle=n=>{let s=String(n).replace(/^mixamorig\d*[:_]?/,'').replace(/_\d+$/,'').trim();const lo=s.toLowerCase();if(BM[lo])return BM[lo];const m=lo.match(/^([lr])\s+(.+)$/);if(m){const sd=m[1]==='l'?'Left':'Right',p=m[2];if(p==='leg')return sd+'UpLeg';if(p==='knee')return sd+'Leg';if(p==='foot')return sd+'Foot';if(p==='toes')return sd+'ToeBase';if(p==='shoulder')return sd+'Shoulder';if(p==='arm')return sd+'Arm';if(p==='forearm')return sd+'ForeArm';if(p==='hand')return sd+'Hand';const f=p.match(/^(thumb|index|middle|ring|pinky)(\d)$/);if(f)return sd+'Hand'+f[1][0].toUpperCase()+f[1].slice(1)+f[2]}return s};
// rotation monde d'un objet, exprimée dans le repère de SON modèle : indépendante de l'échelle / de l'orientation du conteneur
const _qr=new THREE.Quaternion();
function relQ(o,root,out){
 if(!o||o===root)return out.identity();
 o.getWorldQuaternion(out);
 root.getWorldQuaternion(_qr).invert();
 return out.premultiply(_qr)}
// pose de repos du personnage, mesurée UNE SEULE FOIS avant toute animation
// (avant : elle était relue à chaque chargement de clip, donc pendant que « idle » jouait déjà → bras repliés dans le dos)
function relever(root,bones){
 root.updateMatrixWorld(true);
 const ref=root.parent||root; // repère du holder : il INCLUT le redressement du modèle (sinon un FBX exporté couché reste animé « couché »)
 const m=new Map();
 bones.forEach(b=>m.set(b,{W:relQ(b,ref,new THREE.Quaternion()),P:relQ(b.parent,ref,new THREE.Quaternion())}));
 return m}
function retarget(clip,bones,nom,srcRoot,tgtRoot,rest){
 // Formule : q_cible = Pcible⁻¹ · Psource · q_source · Wsource⁻¹ · Wcible
 // (P = rotation du parent au repos, W = rotation de l'os au repos, toutes deux dans le repère de leur modèle).
 const parNom=new Map();bones.forEach(b=>parNom.set(cle(b.name),b));
 const srcPar=new Map();
 if(srcRoot){srcRoot.updateMatrixWorld(true);srcRoot.traverse(o=>{if(o.isBone)srcPar.set(cle(o.name),o)})}
 const qa=new THREE.Quaternion(),qb=new THREE.Quaternion();
 const tracks=[];let perdus=0;
 clip.tracks.forEach(t=>{
  const i=t.name.indexOf('.');if(i<0)return;
  const prop=t.name.slice(i+1);
  if(prop!=='quaternion')return;            // on garde seulement les rotations : le personnage reste « sur place », le jeu gère le déplacement
  const k=cle(t.name.slice(0,i)),bone=parNom.get(k);
  if(CFG.doigtsRepos&&/(thumb|index|middle|ring|pinky)\d/i.test(k))return;
  if(!bone){perdus++;return}
  const nt=t.clone();nt.name=bone.name+'.quaternion';
  const sb=srcPar.get(k),rt=rest&&rest.get(bone);
  if(!CFG._direct&&sb&&rt){
   const Ps=relQ(sb.parent,srcRoot,new THREE.Quaternion()),Ws=relQ(sb,srcRoot,new THREE.Quaternion());
   const left=rt.P.clone().invert().multiply(Ps),right=Ws.clone().invert().multiply(rt.W);
   const v=nt.values;
   for(let j=0;j<v.length;j+=4){
    qa.set(v[j],v[j+1],v[j+2],v[j+3]);
    qb.copy(left).multiply(qa).multiply(right).normalize();
    v[j]=qb.x;v[j+1]=qb.y;v[j+2]=qb.z;v[j+3]=qb.w}
  }
  tracks.push(nt)});
 const c=new THREE.AnimationClip(nom,clip.duration,tracks);
 log(nom,tracks.length,'pistes,',perdus,'ignorées');
 return c;
}


// ---------- lumière : le personnage reçoit la même « carte de lumière » des lampadaires que le sol ----------
// (le patch du jeu ne lit que les surfaces tournées vers le haut : un personnage debout restait donc noir la nuit)
const PUNI={uPPos:{value:new THREE.Vector3()},uPAmb:{value:new THREE.Vector3(.035,.04,.055)},uPLift:{value:0},uPDir:{value:new THREE.Vector3(.3,.8,.5).normalize()},uPNight:{value:1},uPClair:{value:CFG.habitsClair}};
function lumiere(m){
 if(!m||m.userData.persoLum)return;m.userData.persoLum=true;m.userData.lampOn=true; // lampOn : le jeu (patchLampLight) ne remplace plus ce shader par le sien

 const rouge=CFG.habitsRouge&&!/hair|lash|brow|eye|teeth|tongue|cil|cheveux|dent|langue/i.test(m.name||''); // yeux, dents, cheveux : jamais teintés
 // éclaircissement des tons très sombres : un habit noir (albédo ~0) × lumière du soleil = noir pur, sans plis. On remonte la couleur de base des pixels quasi noirs (en gardant leurs variations, donc les plis de la texture), puis c'est la vraie lumière du jeu qui les révèle avec le relief. Yeux, dents, cils : jamais touchés.
 const clair=/eye|teeth|tongue|lash|brow|oeil|dent|langue|cil/i.test(m.name||'')?'vec3 plO=diffuseColor.rgb;':'vec3 plO=diffuseColor.rgb;float plLo=dot(plO,vec3(.299,.587,.114));diffuseColor.rgb=mix(plO,pow(max(plO,vec3(.0001)),vec3(.62)),uPClair*(1.0-smoothstep(.025,.10,plLo)));float plHi=smoothstep(.50,.92,dot(diffuseColor.rgb,vec3(.299,.587,.114)));diffuseColor.rgb*=mix(1.0,.80,plHi);';
 m.onBeforeCompile=sh=>{
  try{
   Object.assign(sh.uniforms,PUNI);
   ['uLampMap','uLampP','uLampCol','uLampOn'].forEach(k=>{if(typeof LAMPU!=='undefined'&&LAMPU[k])sh.uniforms[k]=LAMPU[k]});
   sh.fragmentShader=sh.fragmentShader
    .replace('#include <common>','#include <common>\nuniform sampler2D uLampMap;uniform vec4 uLampP;uniform vec3 uLampCol;uniform float uLampOn;uniform vec3 uPPos;uniform vec3 uPAmb;uniform float uPLift;uniform vec3 uPDir;uniform float uPNight;uniform float uPClair;')
    .replace('#include <map_fragment>','#include <map_fragment>\n'+(rouge?
     // habits : les pixels peu colorés (noir / gris) deviennent rouges ; la luminosité de la texture est gardée, donc plis et détails restent. Peau (colorée), blanc (t-shirt, yeux) et chaussures rouges ne bougent pas.
     'float rgL=dot(diffuseColor.rgb,vec3(.299,.587,.114));float rgS=(max(diffuseColor.r,max(diffuseColor.g,diffuseColor.b))-min(diffuseColor.r,min(diffuseColor.g,diffuseColor.b)))/max(max(diffuseColor.r,max(diffuseColor.g,diffuseColor.b)),.04);'+
     'float rgM=(1.0-smoothstep(.16,.30,rgS))*(1.0-smoothstep(.55,.75,rgL));float rgR=clamp(rgL*3.2+.10,0.0,1.0);'+
     'diffuseColor.rgb=mix(diffuseColor.rgb,vec3(rgR,rgR*.07,rgR*.05),rgM);':'')+clair)
    .replace('#include <emissivemap_fragment>','#include <emissivemap_fragment>\n'+
     'vec3 plU=normalize((viewMatrix*vec4(0.0,1.0,0.0,0.0)).xyz);vec3 plN=normalize(normal);float plH=dot(plN,plU)*.5+.5;'+ // 1 = surface tournée vers le haut, 0 = vers le bas
     'vec3 plD=normalize((viewMatrix*vec4(uPDir,0.0)).xyz);float plNL=clamp(dot(plN,plD)*.5+.5,0.0,1.0);plNL*=plNL;'+ // 1 = surface tournée vers la lune / le soleil : donne du relief au corps (côté éclairé, côté ombre) au lieu d'un aplat
     'vec2 plq=vec2((uPPos.x-uLampP.x)*uLampP.z,(uLampP.y-uPPos.z)*uLampP.z);'+
     'float pll=texture2D(uLampMap,clamp(plq,0.0,1.0)).r*step(0.0,min(plq.x,plq.y))*step(max(plq.x,plq.y),1.0);'+
     'float plL=dot(plO,vec3(.299,.587,.114));vec3 plB=plO;'+
     'vec3 plA=mix(plO,pow(max(plO,vec3(.0001)),vec3(.78)),.25);'+ // couleur « relevée » : un habit noir reflète quand même un peu la lumière (sinon noir × lumière = noir), sans changer sa teinte
     'vec3 plC=mix(vec3(dot(uLampCol,vec3(.333))),uLampCol,.20);'+ // lampadaire un peu moins orange : un habit noir ne doit pas virer au marron
     'float plW=1.0-.5*smoothstep(.3,.8,plL);'+ // les tons clairs (t-shirt) sont moins relevés : ils ne brûlent pas
     'totalEmissiveRadiance+=plB*uPAmb*(.6+.4*plH);'+
     'totalEmissiveRadiance+=plA*plC*pll*uLampOn*(.25+.75*plH)*.58*plW;'+ // lumière des lampadaires (même carte de lumière que le sol)
     'totalEmissiveRadiance+=plB*uPLift*uPNight*(.15*(.4+.6*plH)+.85*plNL)*plW;') // lumière naturelle de nuit : fond doux + côté tourné vers la lune, couleur quasi neutre
  }catch(e){warn('lumière',e)}};
 m.customProgramCacheKey=()=>'persoLum2'+(rouge?'R':'')+(clair.length>30?'C':'');
 m.needsUpdate=true}

// ---------- matériau : garantit que le personnage réagit au soleil, à l'hémisphère et au ciel ----------
function standard(m){
 if(!m||m.isMeshStandardMaterial||m.isMeshPhysicalMaterial)return m;
 // matériau « sans lumière » (Basic / unlit) : on le remplace par un matériau éclairé en gardant la texture
 const n=new THREE.MeshStandardMaterial({name:m.name,map:m.map||null,normalMap:m.normalMap||null,normalScale:m.normalScale?m.normalScale.clone():new THREE.Vector2(1,1),color:m.color?m.color.clone():new THREE.Color(1,1,1),transparent:!!m.transparent,opacity:m.opacity,alphaTest:m.alphaTest||0,side:m.side,roughness:.75,metalness:0});
 try{m.dispose()}catch(e){}
 return n}
function eclairer(m){
 if(!m)return;
 m.vertexColors=false;                                   // couleurs de sommets noires = personnage sombre quelle que soit la lumière
 if(m.emissive)m.emissive.setRGB(0,0,0);m.emissiveMap=null;if(m.emissiveIntensity!==undefined)m.emissiveIntensity=0;
 m.aoMap=null;m.lightMap=null;m.flatShading=false;
 if(m.color&&m.map&&(m.color.r+m.color.g+m.color.b)/3<.3)m.color.setRGB(1,1,1); // teinte quasi noire × texture = noir
 if(m.envMapIntensity!==undefined)m.envMapIntensity=.35}

// ---------- pieds au sol : on suit les VRAIS sommets de la peau des pieds (pas seulement les os) ----------
function installerSol(root){
 root.updateMatrixWorld(true);
 const pieds=new Set();root.traverse(o=>{if(o.isBone&&/(foot|toe)/i.test(o.name))pieds.add(o)});
 const lots=[];
 root.traverse(o=>{
  if(!o.isSkinnedMesh||!o.geometry||!o.geometry.attributes.skinIndex||!o.skeleton)return;
  const g=o.geometry,si=g.attributes.skinIndex,sw=g.attributes.skinWeight,bs=o.skeleton.bones,idx=[],gs=[];
  const C=(at,i,k)=>k===0?at.getX(i):k===1?at.getY(i):k===2?at.getZ(i):at.getW(i); // getComponent n'existe pas dans three r147
  for(let i=0;i<si.count;i++){let fw=0,lw=0,rw=0; // poids total sur les os du pied (pied + orteils) : une semelle à plat est partagée entre pied et orteils, l'ancien test (un seul os > 50 %) l'ignorait et le personnage flottait à l'arrêt
   for(let k=0;k<4;k++){const w=C(sw,i,k),b=bs[C(si,i,k)];if(w>0&&pieds.has(b)){fw+=w;if(/left/i.test(cle(b.name)))lw+=w;else rw+=w}}
   if(fw>.35){idx.push(i);gs.push(lw>=rw?1:0)}}if(idx.length>80){const st=Math.ceil(idx.length/80),i2=[],g2=[];for(let q=0;q<idx.length;q+=st){i2.push(idx[q]);g2.push(gs[q])}idx.length=0;gs.length=0;idx.push(...i2);gs.push(...g2)}
  if(idx.length)lots.push({m:o,idx,gs})});
 if(!lots.length)return null;
 const v=new THREE.Vector3();
 return{bas(){ // hauteur monde du point le plus bas des pieds, pose actuelle
  let mn=1e9;
  lots.forEach(({m,idx})=>{const pos=m.geometry.attributes.position;
   for(let j=0;j<idx.length;j++){v.fromBufferAttribute(pos,idx[j]);
    if(m.applyBoneTransform)m.applyBoneTransform(idx[j],v);else if(m.boneTransform)m.boneTransform(idx[j],v);
    v.applyMatrix4(m.matrixWorld);if(v.y<mn)mn=v.y}});
  return mn},
  deux(){ // [point le plus bas du pied gauche, du pied droit] : sert à vérifier que les deux pieds touchent le sol en même temps
  let a=1e9,b=1e9;
  lots.forEach(({m,idx,gs})=>{const pos=m.geometry.attributes.position;
   for(let j=0;j<idx.length;j++){v.fromBufferAttribute(pos,idx[j]);
    if(m.applyBoneTransform)m.applyBoneTransform(idx[j],v);else if(m.boneTransform)m.boneTransform(idx[j],v);
    v.applyMatrix4(m.matrixWorld);if(gs[j]){if(v.y<a)a=v.y}else if(v.y<b)b=v.y}});
  return[a,b]}}}


// ---------- ombre au sol = vraie silhouette du personnage (suit l'animation) ----------
// Une copie « plate » de chaque pièce du corps (même squelette, donc même animation) est écrasée sur le sol dans la direction du soleil.
const OMBRE={uSG:{value:new THREE.Vector3(0,0,0)},mat:null,meshes:[]};
function creerOmbre(root){
 const mat=new THREE.MeshBasicMaterial({color:0x000000,transparent:true,opacity:.32,depthWrite:false,side:THREE.DoubleSide,polygonOffset:true,polygonOffsetFactor:-4,polygonOffsetUnits:-4,
  stencilWrite:true,stencilRef:1,stencilFunc:THREE.NotEqualStencilFunc,stencilZPass:THREE.ReplaceStencilOp}); // même pochoir que l'ombre des autres personnages : jamais plus sombre là où deux pièces se recouvrent
 mat.userData.lampOn=true;
 mat.onBeforeCompile=sh=>{
  sh.uniforms.uSG=OMBRE.uSG;
  sh.vertexShader=sh.vertexShader
   .replace('#include <common>','#include <common>\nuniform vec3 uSG;')
   .replace('#include <project_vertex>',
    'vec4 swp=modelMatrix*vec4(transformed,1.0);float shy=swp.y-uSG.x;swp.x-=uSG.y*shy;swp.z-=uSG.z*shy;swp.y=uSG.x+.03;'+
    'vec4 mvPosition=viewMatrix*swp;gl_Position=projectionMatrix*mvPosition;')};
 mat.customProgramCacheKey=()=>'persoOmbre';
 OMBRE.mat=mat;
 const liste=[];
 root.traverse(o=>{if(o.isSkinnedMesh&&o.skeleton&&!/lash|eye|cil|teeth|tongue|dent|langue/i.test(o.name||''))liste.push(o)});
 liste.forEach(o=>{
  const s=new THREE.SkinnedMesh(o.geometry,mat);
  s.position.copy(o.position);s.quaternion.copy(o.quaternion);s.scale.copy(o.scale);
  s.bind(o.skeleton,o.bindMatrix);
  s.frustumCulled=false;s.renderOrder=3;s.castShadow=false;s.receiveShadow=false;s.visible=false;
  s.userData.noCast=true;s.userData.decal=true;
  o.parent.add(s);OMBRE.meshes.push(s)});
 return OMBRE.meshes.length>0}

// ---------- posture globale : tout le corps (pieds → cou) est remis droit, avec une correction lissée (ne retire que le penchement fixe, pas le balancement naturel) ----------
function posture(k,dt){
 const o=PERSO.os;if(!o||!o.fl||!o.fr||!(k>0))return;
 if(!PERSO.corr)PERSO.corr=new THREE.Quaternion();
 o.fl.getWorldPosition(_rv);o.fr.getWorldPosition(_rw);_rv.add(_rw).multiplyScalar(.5);
 o.top.getWorldPosition(_rw);_rw.sub(_rv);
 if(_rw.lengthSq()<1e-8)return;
 _rw.normalize();
 const ang=_rw.angleTo(_UP),kk=ang>.26?k*.26/ang:k; // jamais plus de ~15° de correction
 _ra.setFromUnitVectors(_rw,_UP);_rb.identity().slerp(_ra,Math.min(1,kk));
 PERSO.holder.parent.getWorldQuaternion(_rc);
 _ra.copy(_rc).invert().multiply(_rb).multiply(_rc); // même correction, exprimée dans le repère du joueur
 PERSO.corr.slerp(_ra,Math.min(1,4*dt));
 PERSO.holder.quaternion.copy(PERSO.corr);
 PERSO.holder.updateMatrixWorld(true)}

// ---------- buste droit : on remet le haut du corps à la verticale (l'animation le laissait penché à la hanche) ----------
const _rv=new THREE.Vector3(),_rw=new THREE.Vector3(),_ra=new THREE.Quaternion(),_rb=new THREE.Quaternion(),_rc=new THREE.Quaternion(),_UP=new THREE.Vector3(0,1,0);
function redresser(k){
 const o=PERSO.os;if(!o||!(k>0))return;
 o.spine.getWorldPosition(_rv);o.top.getWorldPosition(_rw);_rw.sub(_rv);
 if(_rw.lengthSq()<1e-8)return;
 _rw.normalize();
 _ra.setFromUnitVectors(_rw,_UP);                // rotation qui ramène l'axe du buste à la verticale
 _rb.identity().slerp(_ra,Math.min(1,k));        // k = part de la correction appliquée
 o.spine.getWorldQuaternion(_rc);_rc.premultiply(_rb);
 o.spine.parent.getWorldQuaternion(_ra).invert();
 o.spine.quaternion.copy(_ra.multiply(_rc)).normalize();
 o.spine.updateMatrixWorld(true)}

// ---------- mesure de la vitesse réelle d'une animation de marche / course (anti-patinage) ----------
// Pendant l'appui, le pied reste immobile par rapport au sol : sa vitesse vers l'arrière = la vitesse à laquelle le personnage doit avancer.
function mesurerVitesse(clip,root,holder,bones){
 const fl=bones.find(b=>cle(b.name).toLowerCase()==='leftfoot'),fr=bones.find(b=>cle(b.name).toLowerCase()==='rightfoot');
 if(!fl||!fr||!(clip.duration>0.2))return null;
 const tmp=new THREE.AnimationMixer(root),act=tmp.clipAction(clip);act.play();
 const N=60,dt=clip.duration/N,v=new THREE.Vector3(),Z=[[],[]],Y=[[],[]];
 for(let i=0;i<=N;i++){
  tmp.setTime(clip.duration*i/N);holder.updateMatrixWorld(true);
  [fl,fr].forEach((b,j)=>{b.getWorldPosition(v);holder.worldToLocal(v);Z[j].push(v.z);Y[j].push(v.y)})}
 tmp.stopAllAction();tmp.uncacheRoot(root);
 const vit=[];
 for(let j=0;j<2;j++){const ym=Math.min(...Y[j]);
  for(let i=1;i<N;i++)if(Y[j][i]<ym+.06)vit.push(-(Z[j][i+1]-Z[j][i-1])/(2*dt))}
 vit.sort((a,b)=>a-b);
 const m=vit.length?vit[Math.floor(vit.length/2)]:NaN;
 return(m>.4&&m<9)?m:null}

// ---------- appuis de pied : phases (0..1) du cycle où un pied touche le sol (sert à ne pas couper une foulée en plein milieu) ----------
function phasesContact(clip,root,holder,bones){
 const fl=bones.find(b=>cle(b.name).toLowerCase()==='leftfoot'),fr=bones.find(b=>cle(b.name).toLowerCase()==='rightfoot');
 if(!fl||!fr||!(clip.duration>0.2))return null;
 const tmp=new THREE.AnimationMixer(root),act=tmp.clipAction(clip);act.play();
 const N=48,v=new THREE.Vector3(),Y=[[],[]];
 for(let i=0;i<N;i++){tmp.setTime(clip.duration*i/N);holder.updateMatrixWorld(true);[fl,fr].forEach((b,j)=>{b.getWorldPosition(v);holder.worldToLocal(v);Y[j].push(v.y)})}
 tmp.stopAllAction();tmp.uncacheRoot(root);
 const ph=[];
 for(let j=0;j<2;j++){const mean=Y[j].reduce((a,b)=>a+b,0)/N;
  for(let i=0;i<N;i++){const a=Y[j][(i+N-1)%N],b=Y[j][i],c=Y[j][(i+1)%N];if(b<=a&&b<c&&b<mean)ph.push(i/N)}}
 return ph.length?ph.sort((a,b)=>a-b):null}

// ---------- vitesse réelle d'une animation = déplacement de la hanche dans le fichier FBX d'origine, ramené à la taille du personnage ----------
// (c'est la mesure la plus fiable : en course, les pieds décollent du sol, donc mesurer leur vitesse d'appui sous-estime la vitesse)
function vitesseRacine(clip,src,hipsH){
 if(!clip||!src||!(hipsH>0))return null;
 const tr=clip.tracks.find(t=>/hips\.position$/i.test(t.name));
 if(!tr||tr.times.length<2)return null;
 const v=tr.values,n=tr.times.length,dur=tr.times[n-1]-tr.times[0];
 if(!(dur>.2))return null;
 const dx=v[(n-1)*3]-v[0],dz=v[(n-1)*3+2]-v[2];
 let hb=null;src.traverse(o=>{if(o.isBone&&cle(o.name).toLowerCase()==='hips')hb=o});
 let hs=hb?hb.position.y:0;
 if(!(hs>1)){let s=0;for(let i=1;i<v.length;i+=3)s+=v[i];hs=s/n}
 const m=Math.hypot(dx,dz)/dur*(hipsH/hs);
 return(m>.4&&m<12)?m:null}

// ---------- rebond vertical du corps (hanche) repris du fichier FBX ----------
// Le retargeting ne garde que les rotations : la hanche restait donc à hauteur fixe (celle de l'Idle, debout). En course le vrai corps descend sur l'appui
// (genoux fléchis) et remonte en l'air : sans ça, le pied d'appui ne touche jamais le sol. On reprend ici la courbe verticale de la hanche, ramenée à la taille du personnage.
function courbeRebond(clip,src,hipsH){
 if(!clip||!src||!(hipsH>0))return null;
 const tr=clip.tracks.find(t=>/hips\.position$/i.test(t.name));
 if(!tr||tr.times.length<4)return null;
 const n=tr.times.length,v=tr.values;
 let hb=null;src.traverse(o=>{if(o.isBone&&cle(o.name).toLowerCase()==='hips')hb=o});
 let hs=hb?hb.position.y:0,mean=0;
 for(let i=0;i<n;i++)mean+=v[i*3+1];mean/=n;
 if(!(hs>1))hs=mean;
 if(!(hs>0))return null;
 const sc=hipsH/hs,y=new Float32Array(n);let mn=1e9,mx=-1e9;
 for(let i=0;i<n;i++){y[i]=(v[i*3+1]-mean)*sc;if(y[i]<mn)mn=y[i];if(y[i]>mx)mx=y[i]}
 if(!(mx-mn<hipsH*.4))return null; // amplitude absurde (unités inattendues) : on ignore plutôt que de secouer le personnage
 return{t:Float32Array.from(tr.times),y,n,pp:mx-mn}}
function valRebond(c,t){ // hauteur (m) du corps à l'instant t du cycle (interpolation, temps bouclé)
 const T=c.t,n=c.n,t0=T[0],L=T[n-1]-t0;let x=t;
 if(L>0)x=(((t-t0)%L)+L)%L+t0;
 let lo=0,hi=n-1;while(hi-lo>1){const m=(lo+hi)>>1;if(T[m]>x)hi=m;else lo=m}
 const f=Math.min(1,Math.max(0,(x-T[lo])/Math.max(1e-6,T[hi]-T[lo])));
 return c.y[lo]+(c.y[hi]-c.y[lo])*f}

// ---------- pieds plantés à l'arrêt : le pied reste EXACTEMENT là où il est posé, le corps joue l'animation, les jambes se plient pour suivre (IK à 2 os) ----------
const _sr=new THREE.Vector3(),_sq=new THREE.Quaternion(),_ja=new THREE.Vector3(),_jb=new THREE.Vector3(),_jc=new THREE.Vector3(),_jt=new THREE.Vector3(),_ju=new THREE.Vector3(),_jp=new THREE.Vector3(),_jk=new THREE.Vector3(),_jr=new THREE.Vector3(),_jq=new THREE.Quaternion(),_jq2=new THREE.Quaternion(),_jq3=new THREE.Quaternion();
function viser(bone,enfant,but){ // tourne l'os pour que la direction os → enfant pointe vers le point « but » (monde)
 bone.updateMatrixWorld(true);
 bone.getWorldPosition(_ja);enfant.getWorldPosition(_jb);
 _jb.sub(_ja);_jr.copy(but).sub(_ja);
 if(_jb.lengthSq()<1e-10||_jr.lengthSq()<1e-10)return;
 _jq.setFromUnitVectors(_jb.normalize(),_jr.normalize());
 bone.getWorldQuaternion(_jq2);_jq2.premultiply(_jq);
 bone.parent.getWorldQuaternion(_jq3).invert();
 bone.quaternion.copy(_jq3.multiply(_jq2)).normalize();
 bone.updateMatrixWorld(true)}
function trouverJambes(root){
 const b={};root.traverse(o=>{if(o.isBone)b[cle(o.name).toLowerCase()]=o});
 const mk=c=>(b[c+'upleg']&&b[c+'leg']&&b[c+'foot'])?{up:b[c+'upleg'],leg:b[c+'leg'],foot:b[c+'foot'],pin:new THREE.Vector3(),pq:new THREE.Quaternion(),pinW:new THREE.Vector3(),pqW:new THREE.Quaternion(),p0:new THREE.Vector3(),q0:new THREE.Quaternion(),stop:false,wst:0,st:-1,done:false,gp:0,lift:0}:null;
 const L=mk('left'),R=mk('right');return(L&&R)?[L,R]:null}
function planter(J,P){ // mémorise la place des pieds (repère du joueur)
 P.m.updateMatrixWorld(true);P.m.getWorldQuaternion(_jq2);_jq2.invert();
 J.forEach(L=>{if(L.stop){L.pin.copy(L.pinW);P.m.worldToLocal(L.pin);L.pq.copy(L.pqW).premultiply(_jq2);L.stop=false;L.wst=0;return} // pied déjà posé à l'arrêt : il garde SA place (pas de saut)
  L.foot.getWorldPosition(_jc);L.pin.copy(_jc);P.m.worldToLocal(L.pin);L.foot.getWorldQuaternion(L.pq);L.pq.premultiply(_jq2)})}
function jambe(L,w,P,gap){
 const{up,leg,foot}=L;
 up.getWorldPosition(_ja);leg.getWorldPosition(_jb);foot.getWorldPosition(_jc);
 const l1=_ja.distanceTo(_jb),l2=_jb.distanceTo(_jc);
 if(L.stop)_jt.copy(L.pinW);else{_jt.copy(L.pin);P.m.localToWorld(_jt)}_jt.y=_jc.y-(gap||0);     // la hauteur reste celle de l'animation, sauf un pied qui flotte (gap) : il est posé sur le sol
 _jt.sub(_jc).multiplyScalar(w).add(_jc);                       // w : 0 = pas de correction · 1 = pied planté
 const d=THREE.MathUtils.clamp(_jt.distanceTo(_ja),Math.abs(l1-l2)+1e-3,(l1+l2)*.998);
 _ju.copy(_jt).sub(_ja).normalize();
 const a=(l1*l1-l2*l2+d*d)/(2*d),h=Math.sqrt(Math.max(0,l1*l1-a*a));
 _jp.copy(_jb).sub(_ja);_jp.addScaledVector(_ju,-_jp.dot(_ju));    // le genou garde son sens de pliure
 {majAvant(P);_ko.copy(_fwd).addScaledVector(_ju,-_fwd.dot(_ju));
  const pl=THREE.MathUtils.smoothstep(_jp.length()/(l1+l2),.004,.02); // jambe tendue : sens du genou peu fiable → l'avant du personnage
  if(_ko.lengthSq()>1e-8){_ko.normalize();if(_jp.lengthSq()>1e-12){_jp.normalize();if(_jp.dot(_ko)<0&&pl<1)_jp.copy(_ko);else _jp.lerp(_ko,1-pl)}else _jp.copy(_ko)}
  if(_jp.lengthSq()<1e-8)return;
  _jp.normalize()}
 _jk.copy(_ja).addScaledVector(_ju,a).addScaledVector(_jp,h);
 viser(up,leg,_jk);
 _jt.copy(_ja).addScaledVector(_ju,d);                           // cheville atteignable
 viser(leg,foot,_jt);
 // le pied garde aussi son orientation (il ne pivote plus sur le sol)
 if(L.stop)_jq2.copy(L.pqW);else{P.m.getWorldQuaternion(_jq2);_jq2.multiply(L.pq)}
 foot.getWorldQuaternion(_jq);_jq.slerp(_jq2,w);
 foot.parent.getWorldQuaternion(_jq3).invert();
 foot.quaternion.copy(_jq3.multiply(_jq)).normalize();foot.updateMatrixWorld(true)}

// ---------- pied posé sur le sol en marche / course : on descend la cheville de « gap » mètres (IK à 2 os), le pied garde sa place horizontale ET son orientation ----------
const _kq=new THREE.Quaternion();
const _fwd=new THREE.Vector3(0,0,1),_kfq=new THREE.Quaternion(),_kf=new THREE.Vector3(),_ko=new THREE.Vector3();
function majAvant(P){P.m.getWorldQuaternion(_kfq);_fwd.set(0,0,1).applyQuaternion(_kfq)} // avant du personnage dans le monde (le modèle regarde vers +Z, le jeu avance vers +Z du joueur)
function collerPied(L,gap){
 const{up,leg,foot}=L;
 up.getWorldPosition(_ja);leg.getWorldPosition(_jb);foot.getWorldPosition(_jc);
 foot.getWorldQuaternion(_kq); // orientation du pied (celle de l'animation) à rendre après
 const l1=_ja.distanceTo(_jb),l2=_jb.distanceTo(_jc),Lt=l1+l2,dOld=_ja.distanceTo(_jc);
 _jt.copy(_jc);_jt.y-=gap;
 let d=_jt.distanceTo(_ja);
 // jambe jamais tendue à fond : tout près de l'extension maximale, un millimètre de plus fait « claquer » le genou (la pliure varie à toute vitesse).
 // On écrase donc en douceur la distance hanche → cheville avant la limite ; une jambe déjà tendue dans l'animation n'est pas touchée (pas de saut).
 {const lim=Math.max(Lt*.994,dOld),s0=Math.min(lim-1e-4,Math.max(Lt*.95,dOld));
  if(d>s0){const span=lim-s0;d=s0+span*(1-Math.exp(-(d-s0)/span))}
  d=THREE.MathUtils.clamp(d,Math.abs(l1-l2)+1e-3,Lt-1e-3)}
 _ju.copy(_jt).sub(_ja).normalize();
 const a=(l1*l1-l2*l2+d*d)/(2*d),h=Math.sqrt(Math.max(0,l1*l1-a*a));
 // sens de pliure du genou : toujours celui de l'animation (même plan de pliure → pas de saut), ramené perpendiculaire au nouvel axe.
 // Jambe presque tendue, la direction de l'animation n'est plus fiable : on glisse CONTINÛMENT vers l'avant du personnage (jamais de bascule brusque, jamais vers l'arrière).
 _ko.copy(_jb).sub(_ja);_kf.copy(_jc).sub(_ja);_kf.divideScalar(_kf.length()||1);
 _ko.addScaledVector(_kf,-_ko.dot(_kf));                        // vraie pliure du genou dans l'animation (par rapport à l'ANCIEN axe)
 const pli=THREE.MathUtils.smoothstep(_ko.length()/Lt,.004,.02); // 0 = jambe tendue (direction peu fiable) → 1 = genou nettement plié
 _jp.copy(_fwd).addScaledVector(_ju,-_fwd.dot(_ju));            // l'avant du personnage, ramené perpendiculaire au nouvel axe
 if(_jp.lengthSq()<1e-6)return;
 _jp.normalize();
 _ko.addScaledVector(_ju,-_ko.dot(_ju));
 if(_ko.lengthSq()>1e-10){_ko.normalize();
  const w=pli*THREE.MathUtils.smoothstep(_ko.dot(_jp),-.1,.45);   // progressif : plus le genou de l'animation regarde vers l'avant, plus on le suit
  if(w>0){_jp.lerp(_ko,w);if(_jp.lengthSq()<1e-8)return;_jp.normalize()}}
 _jk.copy(_ja).addScaledVector(_ju,a).addScaledVector(_jp,h);
 viser(up,leg,_jk);
 _jt.copy(_ja).addScaledVector(_ju,d);
 viser(leg,foot,_jt);
 foot.parent.getWorldQuaternion(_jq3).invert();
 foot.quaternion.copy(_jq3.multiply(_kq)).normalize();foot.updateMatrixWorld(true)}

// de combien (m) la cheville peut encore descendre avant que la jambe soit tendue au maximum (au-delà, l'IK ne peut plus poser le pied : c'est le bassin qui doit descendre)
function capaciteBas(L){
 L.up.getWorldPosition(_ja);L.leg.getWorldPosition(_jb);L.foot.getWorldPosition(_jc);
 const l=_ja.distanceTo(_jb)+_jb.distanceTo(_jc)-.002,dx=_jc.x-_ja.x,dy=_jc.y-_ja.y,dz=_jc.z-_ja.z,n2=dx*dx+dy*dy+dz*dz;
 return dy+Math.sqrt(Math.max(0,dy*dy-n2+l*l))}

// ---------- joueur ----------
const PERSO={cfg:CFG,_dn:0,ready:false,mixer:null,actions:{},cur:null,model:null,skel:null};
PERSO.pret=new Promise(ok=>{PERSO._fini=ok}); // se résout quand le personnage est prêt (ou a échoué) : l'écran de chargement du jeu l'attend, pour que le personnage apparaisse AVEC la ville

// On attend que la ville soit construite avant de charger le personnage : jamais deux gros chargements en même temps (mémoire de l'iPhone)
function villePrete(){return new Promise(ok=>{const t0=Date.now();(function w(){let pret=false;try{pret=!!MAP}catch(e){}
 if(pret||Date.now()-t0>90000)setTimeout(ok,pret?250:1500);else setTimeout(w,500)})()})}

PERSO._started=false;
PERSO.initPlayer=function(P){PERSO.P=P;};
PERSO.startLoad=function(){
 const P=PERSO.P;if(!P||PERSO._started)return PERSO.pret;PERSO._started=true;
 if(typeof THREE==='undefined'||!THREE.FBXLoader){warn('FBXLoader absent');PERSO._fini();return PERSO.pret}
 const mLoader=new THREE.FBXLoader();
 // séquentiel : on ne démarre qu'une fois la ville construite (écran #boot encore affiché), jamais en parallèle
 villePrete().then(()=>charger(mLoader,CFG.modele)).then(fbxRoot=>{
  const root=fbxRoot;
  const holder=new THREE.Group();holder.name='PersoJoueur';holder.add(root);

  // redressement universel (debout +Y, regard vers +Z) quel que soit l'export FBX/GLB + mesure réelle sur les sommets skinnés
  holder.updateMatrixWorld(true);
  {let hb=null,tp=null,lf=null,lt=null;root.traverse(o=>{if(o.isBone){const k=cle(o.name).toLowerCase();if(k==='hips')hb=o;else if(k==='head'||k==='neck')tp=o;else if(k==='leftfoot')lf=o;else if(k==='lefttoebase')lt=o}});
   if(hb&&tp){const vh=new THREE.Vector3(),vt=new THREE.Vector3();hb.getWorldPosition(vh);tp.getWorldPosition(vt);vt.sub(vh);
    if(vt.lengthSq()>1e-6){vt.normalize();if(vt.y<.95){const q=new THREE.Quaternion().setFromUnitVectors(vt,new THREE.Vector3(0,1,0));root.quaternion.premultiply(q);holder.updateMatrixWorld(true)}}}
   if(lf&&lt){const vf=new THREE.Vector3(),vt2=new THREE.Vector3();lf.getWorldPosition(vf);lt.getWorldPosition(vt2);vt2.sub(vf);vt2.y=0;
    if(vt2.lengthSq()>1e-6){const ang=Math.atan2(vt2.x,vt2.z);if(Math.abs(ang)>.1){root.quaternion.premultiply(new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0,1,0),-ang));holder.updateMatrixWorld(true)}}}}
  const skinnedBox=()=>{let mnY=1e9,mxY=-1e9;const vv=new THREE.Vector3();holder.updateMatrixWorld(true);
   root.traverse(o=>{if(!o.isSkinnedMesh||!o.geometry||!o.geometry.attributes.position)return;if(o.skeleton)o.skeleton.update();
    const pa=o.geometry.attributes.position,st=Math.max(1,Math.ceil(pa.count/40000)); // quasi tous les sommets (40 000 au plus par pièce) : vraie taille, pas une estimation
    for(let i=0;i<pa.count;i+=st){vv.fromBufferAttribute(pa,i);if(o.applyBoneTransform)o.applyBoneTransform(i,vv);else if(o.boneTransform)o.boneTransform(i,vv);vv.applyMatrix4(o.matrixWorld);if(vv.y<mnY)mnY=vv.y;if(vv.y>mxY)mxY=vv.y}});
   if(mnY>mxY){const b=new THREE.Box3().setFromObject(root);return{mnY:b.min.y,mxY:b.max.y}}return{mnY,mxY}};
  const box=skinnedBox(),h=box.mxY-box.mnY;
  if(!(h>0)){throw new Error('modèle vide')}
  const s=CFG.hauteur/h;root.scale.multiplyScalar(s);
  holder.updateMatrixWorld(true);
  const b2=skinnedBox();root.position.y-=b2.mnY; // pieds à y = 0
  {const b3=skinnedBox(),h3=b3.mxY-b3.mnY; // vérification : la taille réelle doit être dans 3,0 – 3,1 m, sinon une seconde correction
   if(h3>0&&(h3<3.0||h3>3.1)){root.scale.multiplyScalar(CFG.hauteur/h3);holder.updateMatrixWorld(true);const b4=skinnedBox();root.position.y-=b4.mnY;holder.updateMatrixWorld(true)}
   log('taille finale',(skinnedBox().mxY-skinnedBox().mnY).toFixed(3),'m')}
  log('hauteur brute',h.toFixed(2),'échelle',s.toFixed(4));

  const bones=[];
  root.traverse(o=>{
   if(o.isBone)bones.push(o);
   if(o.isMesh){
    o.frustumCulled=false;          // un mesh animé peut sortir de sa boîte de départ : on ne le masque jamais par erreur
    o.castShadow=false;o.receiveShadow=false;o.userData.noCast=true; // l'ombre au sol est déjà gérée par le jeu
    if(o.geometry&&!o.geometry.attributes.normal)o.geometry.computeVertexNormals(); // sans normales : aucune lumière ne peut se poser dessus
    o.material=Array.isArray(o.material)?o.material.map(standard):standard(o.material);
    const ms=[].concat(o.material);
    ms.forEach(m=>{
     if(!m)return;
     eclairer(m);m.visible=true;m.transparent=false;m.depthWrite=true;m.alphaTest=0;m.opacity=1;m.alphaMap=null;m.blending=THREE.NormalBlending; // aucune transparence : corps, habits, cheveux
     // (réduction des textures à 512 / 256 px : plus bas, reduireTextures(), une fois les images chargées)
     if(!CFG.normalMap&&m.normalMap){m.normalMap=null}
     if(m.metalness!==undefined){m.metalness=Math.min(m.metalness,.1);m.metalnessMap=null} // un métal sans reflet = noir : c'était la cause des vêtements tout noirs
     if(m.roughness!==undefined)m.roughness=Math.max(m.roughness,.55);
     if(m.normalMap&&m.normalScale&&!m.userData.relief&&CFG.reliefHabits!==1){m.userData.relief=1;m.normalScale.multiplyScalar(CFG.reliefHabits)} // plis un peu plus marqués
     lumiere(m);
     if(CFG.decoupeCheveux&&/lash|hair|cil/i.test(m.name||'')){m.alphaTest=.5;m.transparent=false;m.side=THREE.DoubleSide}
     m.needsUpdate=true})}
  });
  if(!bones.length)throw new Error('aucun os dans le modèle');
  holder.updateMatrixWorld(true);
  {const par=n=>bones.find(b=>cle(b.name).toLowerCase()===n);
   const sp=par('spine'),tp=par('neck')||par('spine2')||par('head');
   PERSO.os=(sp&&tp&&sp.parent)?{spine:sp,top:tp,fl:par('leftfoot'),fr:par('rightfoot')}:null;if(!PERSO.os)warn('os du buste introuvables : redressement désactivé')}
  let ombreOk=false;if(CFG.ombreReelle){try{ombreOk=creerOmbre(root)}catch(e){warn('ombre réelle',e)}}
  {const hb=bones.find(b=>cle(b.name).toLowerCase()==='hips');if(hb){const hv=new THREE.Vector3();hb.getWorldPosition(hv);PERSO.hipsH=hv.y}}
  CFG._direct=CFG.retargetDirect==='auto'?bones.some(b=>/mixamorig/i.test(b.name)):!!CFG.retargetDirect;
  const REST=relever(root,bones); // pose de repos figée AVANT que le moindre clip ne joue

  // animations (FBX)
  const fbx=THREE.FBXLoader?new THREE.FBXLoader():null;
  if(!fbx)throw new Error('FBXLoader absent');
  const noms=Object.keys(CFG.anims);
  const mixer=new THREE.AnimationMixer(root);
  const ajouter=(k,clip,src)=>{if(!clip)return;
   const rc=retarget(clip,bones,k,src,root,REST);
   if(PERSO.hipsFix&&PERSO.hipsBone)fixHanches(rc,PERSO.hipsBone,PERSO.hipsFix); // même redressement que l'Idle pour la marche et la course
   if(k==='walk'||k==='run'){try{let m=vitesseRacine(clip,src,PERSO.hipsH);if(!m)m=mesurerVitesse(rc,root,holder,bones);if(m){PERSO.vAnim=PERSO.vAnim||{};PERSO.vAnim[k]=m;log('vitesse réelle',k,m.toFixed(2),'m/s')}}catch(e){warn('mesure vitesse',e)}}
   if(k==='walk'||k==='run'){try{PERSO.bob=PERSO.bob||{};PERSO.bob[k]=courbeRebond(clip,src,PERSO.hipsH);log('rebond',k,PERSO.bob[k]?(PERSO.bob[k].pp*100).toFixed(1)+' cm':'aucun')}catch(e){warn('rebond',e)}}
   if(k==='walk'||k==='run'){try{PERSO.cont=PERSO.cont||{};PERSO.cont[k]=phasesContact(rc,root,holder,bones)}catch(e){warn('appuis de pied',e)}}
   const a=mixer.clipAction(rc);a.enabled=true;a.setLoop(THREE.LoopRepeat,Infinity);a.play();a.setEffectiveWeight(0);PERSO.actions[k]=a};
  // le personnage apparaît DÈS que l'animation « idle » est prête ; marche et course s'ajoutent ensuite sans bloquer
  const montrer=()=>{
   if(PERSO.ready||!Object.keys(PERSO.actions).length)return;
   PERSO.mixer=mixer;PERSO.model=root;PERSO.holder=holder;
   {const a0=PERSO.actions.idle||Object.values(PERSO.actions)[0];let c=null,rp=null;
    try{c=calibrer(root,holder,bones,mixer,a0);PERSO.calib=c}catch(e){warn('calibrage',e)}
    try{rp=reparerPeau(root,holder,mixer,a0)}catch(e){warn('anti-déchirure',e)}
    status((c?'Orientation : inclinaison '+c.avant+'°, lacet '+c.lacet+'°'+(c.fait?' → corrigée, reste '+c.apres+'°':' (rien à corriger)')+' · ':'')+'animations : '+(CFG._direct?'copie directe':'recalage calculé')+' · peau : '+(rp&&rp.total?rp.total+' sommets déchirés réparés ['+rp.txt.join(' ; ')+']':'aucun sommet déchiré'),12000)}
   try{PERSO.sol=installerSol(root)}catch(e){warn('sol',e);PERSO.sol=null} // si le recalage échoue, le personnage s'affiche quand même
   P.m.add(holder); // la capsule d'origine reste cachée (elle ne sert qu'à l'ombre au sol)
   PERSO.cur=PERSO.actions.idle||Object.values(PERSO.actions)[0];
   PERSO.cur.play();
   PERSO.ombreOk=ombreOk; // true : le jeu ne dessine plus la capsule pour le joueur
   PERSO.holder.visible=false;PERSO._fr=0;PERSO.ready=true};
  return texturesPretes(root,8000).then(()=>{reduireTextures(root)}).then(()=>pause(150)).then(()=>noms.reduce((p,k)=>p.then(()=>charger(fbx,CFG.anims[k])
   .then(o=>{ajouter(k,o.animations&&o.animations[0],o);libererSource(o);if(k==='idle')montrer()})
   .catch(e=>warn('animation',k,e.message))),Promise.resolve()))
   .then(()=>{montrer();PERSO._fini();if(!PERSO.ready)throw new Error('aucune animation chargée');status('Personnage chargé ('+Object.keys(PERSO.actions).length+' animations'+(PERSO.vAnim?' · pas mesurés : marche '+(PERSO.vAnim.walk?PERSO.vAnim.walk.toFixed(1):'?')+' m/s, course '+(PERSO.vAnim.run?PERSO.vAnim.run.toFixed(1):'?')+' m/s':'')+(PERSO.bob&&PERSO.bob.run?' · rebond course '+Math.round(PERSO.bob.run.pp*100)+' cm':'')+')')});
 }).catch(e=>{PERSO._fini();warn('échec',e);try{P.m.traverse(o=>{if(o!==P.m&&o.isMesh&&!(PERSO.holder&&PERSO.holder.getObjectById(o.id)))o.visible=true})}catch(_){} 
 status('Personnage : '+e.message,20000)});
 return PERSO.pret; // l'écran de chargement attend CETTE promesse : sans ce return, #boot disparaissait tout de suite et le personnage arrivait après
};

// ---------- à appeler à chaque image ----------
// appelée par le jeu (updateCharShadows) : affiche / cache la vraie ombre et lui donne la direction du soleil
PERSO.ombre=function(on,g,kx,kz,op){
 if(!PERSO.ombreOk)return;
 on=!!on&&PERSO.ready;
 OMBRE.meshes.forEach(m=>m.visible=on);
 if(on){OMBRE.uSG.value.set(g,kx,kz);OMBRE.mat.opacity=op}};

PERSO.update=function(P,dt){
 if(!PERSO.ready)return;
 PERSO._fr++;if(PERSO._fr===5)PERSO.holder.visible=true; // visible à partir de la 5e image (même si le calage du sol échoue)
 dt=Math.min(Math.max(dt,0),.05); // une image trop longue ne fait plus « sauter » l'animation
 const A=PERSO.actions,v=P.spd||0,keys=Object.keys(A);
 // le jeu lisse déjà l'accélération et le freinage (inertie) : l'animation suit donc la VRAIE vitesse du corps, sans retard au freinage (sinon les jambes continuent de courir alors que le corps ralentit = pieds qui glissent)
 if(PERSO.vs===undefined)PERSO.vs=v;else PERSO.vs+=(v-PERSO.vs)*Math.min(1,(v<PERSO.vs?7:14)*dt); // montée vive, descente plus douce : la course / marche continue un court instant pendant que l'Idle se fond (au lieu de se figer d'un coup)
 const vs=PERSO.vs;
 if(!PERSO.pw){PERSO.pw={};PERSO.curK=keys.find(k=>A[k]===PERSO.cur)||keys[0]}
 const PW=PERSO.pw;keys.forEach(k=>{if(PW[k]===undefined)PW[k]=k===PERSO.curK?1:0});
 const curK=PERSO.curK;
 // petite marge (hystérésis) : plus de va-et-vient entre deux animations quand la vitesse flotte autour d'un seuil
 const VA=PERSO.vAnim||{},vW=VA.walk||CFG.vitesseMarche,vR=VA.run||CFG.vitesseCourse;
 const seuilC=(VA.walk&&VA.run)?Math.min(3.0,Math.sqrt(vW*1.7*vR*.55)):CFG.seuilCourse; // passe en course là où marche et course patinent le moins (jamais au-delà de 3 m/s : au-dessus, la marche serait trop accélérée)
 const sc=curK==='run'?seuilC-.4:seuilC,sm=(curK==='walk'||curK==='run')?CFG.seuilMarche-.1:CFG.seuilMarche;
 let wantK=A.idle?'idle':curK;
 if(P.run!==undefined){ // le jeu gère un bouton « Course » : joystick seul = marche, bouton actif = course (plus de passage en course selon la force du joystick)
  if(vs>sm){const vm=(P.vWalkMax||2.2)+.6; // en freinant après une course (bouton coupé), on reste en course tant que le corps va plus vite qu'une marche
   if((P.run||(curK==='run'&&vs>vm))&&A.run)wantK='run';
   else if(A.walk)wantK='walk';
   else if(A.run)wantK='run'}}
 else{
 if(vs>sc&&A.run)wantK='run';
 else if(vs>sm&&A.walk)wantK='walk';
 else if(vs>sm&&A.run)wantK='run'}
 // joystick lâché : l'Idle démarre TOUT DE SUITE, en même temps que le freinage du corps (avant : on attendait que la vitesse soit presque nulle, le corps se figeait d'abord, puis l'Idle arrivait)
 if(P.tv===0&&A.idle){
  // joystick lâché en pleine foulée : la foulée en cours va jusqu'au prochain appui de pied (max CFG.attenteFoulee), puis l'Idle se fond
  const a=A[curK],cs=PERSO.cont&&PERSO.cont[curK];
  if(a&&cs&&(curK==='walk'||curK==='run')&&PW[curK]>.9&&vs>.5){
   const ph=a.time/a.getClip().duration;
   if(PERSO._att===undefined){PERSO._att=0;PERSO._ph=ph}
   PERSO._att+=dt;
   let fini=PERSO._att>CFG.attenteFoulee;const p0=PERSO._ph;
   if(!fini)cs.forEach(c=>{if(p0<=ph?(c>p0&&c<=ph):(c>p0||c<=ph))fini=true});
   PERSO._ph=ph;
   wantK=fini?'idle':curK}
  else wantK='idle'
  // dernier appui de pied atteint : le corps s'arrête LÀ (plus de glissement) ; les pieds, eux, rejoignent naturellement leur position Idle (aucun pied n'est bloqué)
  if(wantK==='idle'&&!PERSO._hold&&PW.idle<.95){PERSO._hold=true;try{if(typeof MV!=='undefined')MV.v=0}catch(e){}}}
 else{PERSO._att=undefined;PERSO._hold=false}

 if(wantK!==curK){
  // marche ↔ course : on garde la même phase du pas (pied gauche/droit au bon endroit) en se calant sur l'animation de marche/course la plus présente
  if(wantK!=='idle'&&PW[wantK]<.02){
   let ref=null,best=.05;['walk','run'].forEach(k=>{if(k!==wantK&&A[k]&&PW[k]>best){best=PW[k];ref=k}});
   A[wantK].time=ref?A[ref].time/A[ref].getClip().duration*A[wantK].getClip().duration:0}
  else if(wantK==='idle'&&PW.idle<.02)A.idle.time=Math.min(CFG.idleDepart,A.idle.getClip().duration*.9); // Idle déjà « en route » quand il prend la main
  PERSO.curK=wantK;PERSO.cur=A[wantK];PERSO._diag=0;PERSO._dn=0} // le contrôle des pieds se relance
 // FONDU : chaque animation a un poids qui glisse en douceur vers sa cible (1 pour l'animation voulue, 0 pour les autres).
 // Si on change d'avis en plein fondu (course → marche → idle), rien ne saute : le poids repart d'où il est.
 {const dur=wantK==='idle'?CFG.fonduIdle:CFG.fondu,E={};let som=0;
  keys.forEach(k=>{const t=k===wantK?1:0,p=PW[k],d=dt/dur;PW[k]=t>p?Math.min(t,p+d):Math.max(t,p-d);const q=PW[k];E[k]=q*q*(3-2*q);som+=E[k]}); // courbe en S : départ et arrivée du fondu sans à-coup
  keys.forEach(k=>A[k].setEffectiveWeight(som>1e-5?E[k]/som:(k===wantK?1:0)))} // somme toujours = 1 (sinon three.js mélange avec la pose en T)
 // la cadence des pas suit la vitesse réelle de CHAQUE animation (même pendant un fondu) : pas de patinage, pas d'accélération exagérée
 if(A.walk)A.walk.timeScale=THREE.MathUtils.clamp(vs/vW,.35,2.4)*CFG.cadenceMarche;
 if(A.run)A.run.timeScale=THREE.MathUtils.clamp(vs/vR,.5,1.3);
 if(A.idle)A.idle.timeScale=1;
 PERSO.mixer.update(dt);try{if(!PERSO._arms){const f=k=>{let r=null;PERSO.model.traverse(o=>{if(!r&&o.isBone&&cle(o.name).toLowerCase()===k)r=o});return r};PERSO._arms=[f('leftarm'),f('rightarm')]}const eb=(arm,ang)=>{if(!arm||!arm.parent)return;P.m.getWorldQuaternion(_ra);_rv.set(0,0,1).applyQuaternion(_ra);_rb.setFromAxisAngle(_rv,ang);arm.getWorldQuaternion(_rc);_rc.premultiply(_rb);arm.parent.getWorldQuaternion(_ra).invert();arm.quaternion.copy(_ra.multiply(_rc)).normalize();arm.updateMatrixWorld(true)};eb(PERSO._arms[0],.16);eb(PERSO._arms[1],-.16)}catch(_){}
 const wiS=A.idle?THREE.MathUtils.smoothstep(A.idle.getEffectiveWeight(),.3,1):0; // 0 en mouvement → 1 à l'arrêt complet
 // buste droit (après l'animation, avant l'affichage et le calcul des pieds)
 try{
  PERSO.holder.quaternion.identity();P.m.updateMatrixWorld(true); // pose brute de l'animation
  const rw=A.run?THREE.MathUtils.clamp(A.run.getEffectiveWeight(),0,1):0,k=CFG.redresse+(CFG.redresseCourse-CFG.redresse)*rw;
  posture(k,dt*(1+4*wiS));   // 1) tout le corps à la verticale (penchement fixe)
  redresser(k)}catch(e){}  // 2) puis le buste
 // 3) pieds plantés à l'arrêt (IK) : seulement UNE FOIS l'Idle installé (les pieds ont alors rejoint naturellement leur position Idle, en suivant le fondu) ; relâché en douceur dès qu'on repart
 try{if(CFG.pinPieds){
  const wi=A.idle?A.idle.getEffectiveWeight():0;
  if(wi<.5)PERSO._pin=false;
  else{P.m.updateMatrixWorld(true);
   if(PERSO.legs===undefined)PERSO.legs=trouverJambes(PERSO.model);
   const J=PERSO.legs;
   if(J){if(!PERSO._pin&&wi>.99&&!J.some(L=>L.stop&&!L.done)){J.forEach(L=>{L.on=true});planter(J,P);PERSO._pin=true;PERSO._stopOn=false}
    if(PERSO._pin){const w=THREE.MathUtils.smoothstep(wi,.5,1);
     let g=[0,0];try{if(PERSO.sol){const d=PERSO.sol.deux(),y0=P.m.position.y+CFG.contactSol;g=[THREE.MathUtils.clamp(d[0]-y0,0,.03),THREE.MathUtils.clamp(d[1]-y0,0,.03)]}}catch(e){} // hauteur dont chaque pied flotte au-dessus du sol (au plus 3 cm)
     J.forEach((L,i)=>{if(!L.stop)jambe(L,w,P,g[i])});P.m.updateMatrixWorld(true)}}}}}catch(e){warn('pieds plantés',e)}
 try{PUNI.uPPos.value.set(P.x,P.y,P.z)}catch(e){}
 // ambiance : suit la vraie lumière du jeu (hémisphère + soleil/lune), donc le jour et la nuit se voient sur le personnage
 try{if(CFG.ambiance>0&&typeof hemi!=='undefined'&&typeof sun!=='undefined'){
  const k=CFG.ambiance,hi=hemi.intensity*k,si=(sun.intensity+(typeof sunFill!=='undefined'?sunFill.intensity:0))*k*.4;
  PUNI.uPAmb.value.set(.035+hemi.color.r*hi+sun.color.r*si,.04+hemi.color.g*hi+sun.color.g*si,.055+hemi.color.b*hi+sun.color.b*si);
  {const V=PUNI.uPAmb.value,l=(V.x+V.y+V.z)/3;V.set(l,l,l)} // lumière d'ambiance NEUTRE : le bleu du ciel de nuit ne teinte plus le personnage // couleur du ciel/soleil atténuée (soleil couchant orange = habit marron sinon)
  // niveau de nuit : calculé directement sur la force de la lumière du jeu (hémisphère + soleil/lune) : 0 en plein jour, 1 la nuit, progressif au coucher / à l'aube
  const E=hemi.intensity+.5*(sun.intensity+(typeof sunFill!=='undefined'?sunFill.intensity:0));PUNI.uPLift.value=1-THREE.MathUtils.smoothstep(E,.2,.55)}}catch(e){}
 try{PUNI.uPClair.value=CFG.habitsClair;PUNI.uPNight.value=CFG.nuitLum;if(typeof SUNDIR!=='undefined'&&SUNDIR)PUNI.uPDir.value.copy(SUNDIR)}catch(e){}
 // recalage vertical : le point le plus bas des pieds touche le sol.
 // À l'arrêt : suivi immédiat. En marche / course : le corps ne « colle » plus au pied le plus bas à chaque image (les pieds quittent le sol à chaque foulée, ça faisait trembler tout le corps) :
 // on remonte vite si un pied s'enfonce dans le sol, mais on ne redescend que lentement, ce qui garde le rebond naturel de la course.
 const S=PERSO.sol;
 if(S){P.m.updateMatrixWorld(true);
  const wiV=A.idle?THREE.MathUtils.smoothstep(A.idle.getEffectiveWeight(),.3,.8):0;
  // hauteur du point le plus bas des pieds, mesurée SANS la correction en cours (pose seule)
  if(PERSO.base===undefined)PERSO.base=PERSO.model.position.y; // niveau de base du modèle (sans rebond) ; la hauteur réelle = base + rebond
  // rebond du corps : somme des courbes de marche / course selon leur poids du moment (l'Idle n'en a pas : pieds plantés)
  let bob=0;
  if(CFG.rebond>0&&PERSO.bob){['walk','run'].forEach(k=>{const c=PERSO.bob[k],a=A[k];if(c&&a){const w=a.getEffectiveWeight();if(w>.001)bob+=w*valRebond(c,a.time)}});bob*=CFG.rebond}
  const bNow=S.bas()-P.m.position.y-PERSO.model.position.y+bob; // pose seule + rebond de ce moment (base à 0)
  const ac=A[PERSO.curK],fen=(ac&&(PERSO.curK==='walk'||PERSO.curK==='run'))?THREE.MathUtils.clamp(ac.getClip().duration/Math.max(.2,ac.timeScale)*.6,.6,1.8):.6; // fenêtre = un pas complet au moins (marche lente : pas plus long)
  // en course / marche : on retient le point le plus bas des 0,6 dernières secondes = le moment où le pied touche le sol à chaque foulée ; le corps est calé là-dessus, donc le pied d'appui touche le goudron exactement comme à l'Idle (avant : le corps ne redescendait que lentement et le pied restait en l'air)
  PERSO._tt=(PERSO._tt||0)+dt;const H=PERSO._hist||(PERSO._hist=[]);H.push([PERSO._tt,bNow]);while(H.length>1&&PERSO._tt-H[0][0]>fen)H.shift();
  let bm=bNow;for(let i=0;i<H.length;i++)if(H[i][1]<bm)bm=H[i][1];
  const bUse=bNow+(bm-bNow)*(1-wiV); // à l'Idle : suivi immédiat
  const ecart=THREE.MathUtils.clamp(bUse+PERSO.base-CFG.contactSol,-.3,.3);
  const arret=(wantK==='idle');
  const r0=(arret?16:18)+60*wiV,r=ecart<0?Math.max(20,r0):r0;
  PERSO.base-=ecart*(PERSO._fr<=4?1:(1-Math.exp(-r*dt))); // 3 premières images : calage immédiat sur le sol (plus de « chute » à l'apparition)
  PERSO.model.position.y=PERSO.base+bob;
  // contact des pieds en marche / course. Le corps est calé sur le pied le plus bas, mais l'AUTRE pied pouvait rester en l'air à son appui (surtout le pied avant, jambe tendue, au contact du talon).
  // 1) chaque pied dont la semelle approche du sol est posé dessus, à la même hauteur que le pied à l'Idle (y du joueur + contactSol) · un pied enfoncé dans le sol est remonté
  // 2) si la jambe est déjà tendue au maximum et ne peut plus descendre, le bassin descend de la différence (sinon le pied resterait flottant) · un pied vraiment en l'air (balancier) n'est pas touché
  try{if(CFG.contactPieds){
   const wi2=A.idle?A.idle.getEffectiveWeight():0,wk=1-THREE.MathUtils.smoothstep(wi2,.25,.5); // 1 en mouvement → 0 à l'Idle (là, ce sont les pieds plantés qui prennent le relais)
   if(wk>.01&&((PW.walk||0)>.05||(PW.run||0)>.05)){
    if(PERSO.legs===undefined)PERSO.legs=trouverJambes(PERSO.model);
    const J=PERSO.legs;
    if(J){const B=CFG.contactBande,y0=P.m.position.y+CFG.contactSol;
     const vouloir=h=>h>0?Math.min(h,.14)*(1-THREE.MathUtils.smoothstep(h,B[0],B[1])):Math.max(h,-.14); // + : pied à descendre · − : pied enfoncé, à remonter
     P.m.updateMatrixWorld(true);majAvant(P);
     let d=S.deux(),need=0; // J[0] = gauche, J[1] = droit, comme deux()
     J.forEach((L,i)=>{const g=vouloir(d[i]-y0)*wk;if(g>.002)need=Math.max(need,g-capaciteBas(L))});
     const dr0=PERSO._dr||0;PERSO._dr=dr0+(Math.min(.06,need)-dr0)*Math.min(1,14*dt); // descente du bassin lissée (pas de saccade)
     if(PERSO._dr>.002){PERSO.model.position.y-=PERSO._dr;P.m.updateMatrixWorld(true);d=S.deux()}
     J.forEach((L,i)=>{const g=vouloir(d[i]-y0)*wk;if(Math.abs(g)>.0007)collerPied(L,g)});
     P.m.updateMatrixWorld(true);
     if(CFG.diagMarche&&wk>.9){const e=S.deux(),lo=Math.min(e[0],e[1])-y0,G=PERSO._dg||(PERSO._dg={t:0,n:0,s:0,mx:-1e9});G.t+=dt;G.n++;G.s+=lo;if(lo>G.mx)G.mx=lo;
      if(G.t>2){status('Marche : le pied le plus bas est à '+Math.round(G.s/G.n*1000)+' mm du sol en moyenne, pire moment '+Math.round(G.mx*1000)+' mm (0 = bien posé) · bassin −'+Math.round((PERSO._dr||0)*1000)+' mm',2500);PERSO._dg=null}}}}
   else{PERSO._dr=0;PERSO._dg=null}}}catch(e){warn('contact pieds',e)}
  if(CFG.diagPieds&&!PERSO._diag&&PW.idle>.99&&++PERSO._dn>45){PERSO._diag=1;try{const d=S.deux();status('Idle : écart de hauteur entre les deux pieds '+Math.round(Math.abs(d[0]-d[1])*1000)+' mm (gauche '+Math.round((d[0]-P.m.position.y)*1000)+' · droit '+Math.round((d[1]-P.m.position.y)*1000)+' mm au-dessus du goudron)',9000)}catch(e){}}}
};

window.PERSO=PERSO;
})();