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
 modele:[
  'https://pub-7b4d28c9c7ac495bb95eceec5b276d84.r2.dev/PERSONNAGE/Ch01_nonPBR-compressed.glb',
  'Ch01_nonPBR-compressed.glb'],
 anims:{
  idle:['https://pub-7b4d28c9c7ac495bb95eceec5b276d84.r2.dev/idle/Catwalk%20Idle%2002.fbx','Catwalk Idle 02.fbx'], // Idle « Catwalk Idle 02 » (R2 d'abord, puis à côté de index.html en secours)
  walk:['https://pub-7b4d28c9c7ac495bb95eceec5b276d84.r2.dev/walking/Walking.fbx?v=2','Walking.fbx'], // Walking.fbx remplacé sur R2 le 02/12 par la nouvelle marche ; « ?v=2 » force le téléchargement de la nouvelle version (sinon le cache du jeu peut garder l'ancienne) · pour la changer encore : ?v=3, ?v=4…
  run :['https://pub-7b4d28c9c7ac495bb95eceec5b276d84.r2.dev/run/Running%20(1).fbx','Running.fbx','Running__1_.fbx']
 },
 texCouleur:1024,      // taille max (px) de la texture de couleur de chaque vêtement / peau : 1024 = net · 512 = plus léger · 2048 = très net mais lourd pour Safari
 texNormal:1024,       // taille max (px) du relief (normal map) : 1024 = réaliste (avant : 256, trop flou) · baisse à 512 si Safari plante
 texAutres:512,        // taille max (px) des autres textures (rugosité…)
 rugosite:.95,        // rugosité minimale des matériaux (peau, habits) : plus haut = moins de reflet brillant « délavé » sur la peau · 1 = mat · baisse (.6) pour plus de brillance
 envPerso:.06,        // reflet du ciel sur le personnage (avant .35 : donnait une peau pâle) : 0 = aucun
 saturation:1.14,      // 1 = couleurs d'origine · 1,14 = peau et habits un peu plus vivants (moins fades)
 versionCache:'2',    // les fichiers du personnage (FBX) sont gardés sur l'iPhone après le 1er chargement : les fois suivantes, plus aucun téléchargement. Si tu REMPLACES un fichier sur R2 sans changer son nom, change ce chiffre ('2', '3'…) pour forcer un nouveau téléchargement
 prechargement:true,   // true : le modèle et les animations se TÉLÉCHARGENT pendant que la ville se télécharge (gain de temps) ; le décodage, lui, attend la fin de la ville (mémoire de l'iPhone) · false = comme avant
 hauteur:3.1,          // hauteur du joueur en mètres (le modèle est mis à l'échelle tout seul) · 0 = le personnage garde SA PROPRE taille d'origine (≈ 1,8 m)
 echelle:1,            // agrandissement quand hauteur = 0 : 1 = taille d'origine · 1,7 = 70 % plus grand (à régler une fois les os bien placés)
 seuilMarche:.3,       // en dessous de cette vitesse : idle
 seuilCourse:2.7,      // à partir de cette vitesse : course (avant 3.6 : la marche était accélérée à fond avant de passer en course)
 contactSol:.015,     // hauteur (m) du point le plus bas des chaussures au-dessus du goudron : 0,2 cm (avant : 1,5 cm, donc des pieds qui flottaient)
 rebond:1,            // 0 à 1 : montée/descente du corps en marche et en course, reprise du fichier d'animation (hanche). C'est ce qui garde le pied d'appui POSÉ sur le sol à la même hauteur qu'à l'Idle (sans ça, le corps restait à hauteur fixe et le pied d'appui flottait). 0 = désactivé · 1 = comme l'animation · 0,5 = moitié
 fondu:.25,            // durée du fondu marche ↔ course (secondes)
 idleDepart:1,          // secondes : à l'arrêt, l'Idle démarre déjà un peu avancé dans son animation (et non à son tout début) → pas de « redémarrage » visible ; mets 0 pour repartir du début, augmente pour avancer plus
 attenteFoulee:.25,     // secondes : joystick lâché en pleine foulée → on laisse la foulée aller jusqu'au prochain appui de pied (au plus cette durée) avant de passer à l'Idle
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
 pinPieds:false,        // true : à l'arrêt les pieds restent plantés au sol (ils ne glissent plus quand le corps joue l'animation) · false : désactivé
 habitsRouge:false,    // true : les habits passent au rouge en gardant leur texture (plis, relief) · false : couleurs d'origine
 habitsClair:0,       // 0 à 1 : éclaircit les tons très sombres (habits / casquette noirs) AVANT l'éclairage, donc proportionnellement à la lumière : à la lumière du soleil les plis et le relief restent visibles au lieu d'un noir pur · 0 = désactivé · 1 = fort
 reliefHabits:1.5,     // force du relief (normal map) des vêtements : 1 = d'origine · 1,3 = plis un peu plus marqués
 contactPieds:false,    // true : en marche / course, chaque pied qui approche du sol est posé dessus, à la même hauteur que le pied à l'Idle (contactSol) · false : désactivé
 contactBande:[.07,.16], // en mètres : un pied à moins de 7 cm du sol est posé à fond ; entre 7 et 16 cm la correction s'estompe ; au-delà (pied en l'air) rien ne bouge
 diagMarche:false,    // true : en marche / course, affiche toutes les 2 s l'écart du pied le plus bas au sol (0 = bien posé) → mets false quand c'est réglé
 normalMap:true,       // mettre false pour alléger sur mobile (enlève le relief, garde la couleur)
 debug:false
};

const log=(...a)=>CFG.debug&&console.log('[PERSO]',...a);
const warn=(...a)=>console.warn('[PERSO]',...a);

function status(txt,ms){try{if(typeof msg!=='undefined'&&msg){msg.style.opacity=1;msg.textContent=txt;setTimeout(()=>{try{msg.style.opacity=0}catch(e){}},ms||6000)}}catch(e){}}

// ---------- chargeurs ----------
let gltfLoader=null;
function getGLTF(){
 if(gltfLoader)return gltfLoader;
 gltfLoader=new THREE.GLTFLoader();
 try{if(THREE.DRACOLoader){const d=new THREE.DRACOLoader();d.setDecoderPath('https://www.gstatic.com/draco/versioned/decoders/1.5.5/');gltfLoader.setDRACOLoader(d)}}catch(e){warn('Draco',e)}
 try{if(window.MeshoptDecoder)gltfLoader.setMeshoptDecoder(window.MeshoptDecoder)}catch(e){}
 return gltfLoader;
}

// Préchargement : les octets des FBX (modèle + animations) arrivent pendant le téléchargement de la ville ; ils ne sont décodés qu'ensuite
const PREF=new Map(),PREFN={},TM={octets:0,decodage:0,os:0,chauffe:0};let PERSO_CACHE=0;
// Télécharge un fichier en comptant les octets reçus (la progression s'affiche dans l'écran de chargement)
function lireOctets(u){
 const st=PREFN[u]={n:0,tot:0,fin:false};
 const ouvrir=(typeof caches!=='undefined')?caches.open('perso-fbx-'+CFG.versionCache).catch(()=>null):Promise.resolve(null);
 const reseau=cache=>fetch(u).then(r=>{if(!r.ok)throw new Error('http '+r.status);st.tot=+(r.headers.get('content-length')||0);
  if(!r.body||!r.body.getReader)return r.arrayBuffer().then(b=>{st.n=b.byteLength;return b});
  const rd=r.body.getReader(),ch=[];
  const lire=()=>rd.read().then(x=>{
   if(x.done){const out=new Uint8Array(st.n);let o=0;ch.forEach(c=>{out.set(c,o);o+=c.length});ch.length=0;return out.buffer}
   ch.push(x.value);st.n+=x.value.length;return lire()});
  return lire()}).then(b=>{if(cache)try{cache.put(u,new Response(b,{headers:{'Content-Type':'application/octet-stream'}})).catch(()=>{})}catch(e){}return b});
 return ouvrir.then(cache=>{
  if(!cache)return reseau(null);
  return cache.match(u).catch(()=>null).then(r=>r?r.arrayBuffer().then(b=>{st.n=st.tot=b.byteLength;PERSO_CACHE=1;return b}):reseau(cache))})
  .then(b=>{st.fin=true;return b},e=>{st.fin=true;throw e})}
function precharger(){
 if(!CFG.prechargement||typeof fetch==='undefined')return;
 const L=[CFG.modele[0]];Object.keys(CFG.anims).forEach(k=>L.push(CFG.anims[k][0]));
 L.forEach(u=>{if(!u||PREF.has(u))return;
  try{PREF.set(u,lireOctets(u).catch(e=>{warn('préchargement',u,e.message||e);return null}))}catch(e){}})}
// Textures du personnage : décodées UNE par UNE et réduites tout de suite (avant : toutes les grandes images d'un coup en mémoire = très lent, risque de plantage Safari)
let FILE_TEX=Promise.resolve(),TexReduite=null;
function creerTexReduite(){
 if(TexReduite)return TexReduite;
 TexReduite=class extends THREE.TextureLoader{
  load(url,onLoad,onProgress,onError){
   const tex=new THREE.Texture();
   const full=/^(blob:|data:|https?:)/i.test(url)?url:(this.path||'')+url;
   const src=this.manager&&this.manager.resolveURL?this.manager.resolveURL(full):full;
   FILE_TEX=FILE_TEX.then(()=>new Promise(fin=>{
    let fini=false;const fermer=()=>{if(fini)return;fini=true;clearTimeout(to);fin()};
    const to=setTimeout(()=>{if(onError)onError(new Error('texture trop lente'));fermer()},20000);
    const im=new Image();if(!/^(blob:|data:)/i.test(src))im.crossOrigin='anonymous';
    im.onload=()=>{try{
      const mx=Math.max(CFG.texCouleur,CFG.texNormal),w0=im.naturalWidth||im.width,h0=im.naturalHeight||im.height;
      if(w0&&h0&&Math.max(w0,h0)>mx){const sc=mx/Math.max(w0,h0),w=Math.max(1,Math.round(w0*sc)),h=Math.max(1,Math.round(h0*sc)),cv=document.createElement('canvas');cv.width=w;cv.height=h;
       const cx=cv.getContext('2d');cx.imageSmoothingEnabled=true;cx.imageSmoothingQuality='high';cx.drawImage(im,0,0,w,h);tex.image=cv;im.onload=im.onerror=null;im.src=''}
      else tex.image=im;
      tex.needsUpdate=true;if(onLoad)onLoad(tex)}catch(e){if(onError)onError(e)}
     fermer()};
    im.onerror=e=>{if(onError)onError(e);fermer()};
    im.src=src})).catch(()=>{});
   return tex}};
 return TexReduite}
// Décodage du FBX : les textures passent par le chargeur ci-dessus ; pour une animation, aucune texture n'est chargée (inutile)
function parseFBX(loader,buf,u){
 const anim=Object.keys(CFG.anims).some(k=>CFG.anims[k].indexOf(u)>=0);
 const TL0=THREE.TextureLoader;let change=false;
 try{THREE.TextureLoader=anim?class extends TL0{load(){return new THREE.Texture()}}:creerTexReduite();change=true}catch(e){}
 try{return loader.parse(buf,THREE.LoaderUtils.extractUrlBase(u))}finally{if(change)try{THREE.TextureLoader=TL0}catch(e){}}}
function chargerUrl(loader,u,ok,ko){
 const isFBX=THREE.FBXLoader&&loader instanceof THREE.FBXLoader;
 const isGLTF=THREE.GLTFLoader&&loader instanceof THREE.GLTFLoader;
 if(!isFBX&&!isGLTF)return loader.load(u,ok,undefined,ko);
 const p=PREF.get(u);PREF.delete(u);
 const t0=performance.now();
 (p||lireOctets(u)).then(buf=>{
  if(!buf)throw new Error('fichier non reçu');
  const t1=performance.now();TM.octets+=t1-t0;
  if(isFBX){const o=parseFBX(loader,buf,u);TM.decodage+=performance.now()-t1;return o;}
  return new Promise((res,rej)=>loader.parse(buf,THREE.LoaderUtils.extractUrlBase(u),o=>{TM.decodage+=performance.now()-t1;res(o)},rej));
 }).then(o=>ok(o),e=>{warn('chargement',u,e&&e.message||e);ko(e)})}
try{precharger()}catch(e){}

// Essaie chaque combinaison dossier + fichier jusqu'à ce qu'une marche
function essayer(loader,noms,onok,onfail){
 const bases=[(typeof R2!=='undefined'?R2:''),''];
 const urls=[];noms.forEach(n=>{if(/^(https?:|\.\/|\/)/.test(n))urls.push(n);else bases.forEach(d=>urls.push(d+n))});
 const uniq=[...new Set(urls)];
 (function next(){
  const u=uniq.shift();
  if(!u)return onfail();
  chargerUrl(loader,u,o=>{log('chargé',u);onok(o,u)},()=>next())
 })();
}
const charger=(loader,noms)=>new Promise((ok,ko)=>essayer(loader,noms,ok,()=>ko(new Error('introuvable : '+noms.join(' / ')))));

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
 const m=new Map();
 bones.forEach(b=>m.set(b,{W:relQ(b,root,new THREE.Quaternion()),P:relQ(b.parent,root,new THREE.Quaternion())}));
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
  if(sb&&rt){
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


// Mixamo -> Mixamo (même squelette, mêmes noms d'os) : les rotations du fichier d'animation sont posées TELLES QUELLES sur les os du personnage, sans aucun calcul de repère (c'est ce calcul qui pliait le corps)
function retargetDirect(clip,bones,nom){
 const parNom=new Map();bones.forEach(b=>parNom.set(cle(b.name),b));
 const tracks=[];
 clip.tracks.forEach(t=>{const i=t.name.indexOf('.');if(i<0||t.name.slice(i+1)!=='quaternion')return;
  const k=cle(t.name.slice(0,i)),bone=parNom.get(k);
  if(!bone||(CFG.doigtsRepos&&/(thumb|index|middle|ring|pinky)\d/i.test(k)))return;
  const nt=t.clone();nt.name=bone.name+'.quaternion';tracks.push(nt)});
 return new THREE.AnimationClip(nom,clip.duration,tracks)}

// ---------- lumière : le personnage reçoit la même « carte de lumière » des lampadaires que le sol ----------
// (le patch du jeu ne lit que les surfaces tournées vers le haut : un personnage debout restait donc noir la nuit)
const PUNI={uPPos:{value:new THREE.Vector3()},uPAmb:{value:new THREE.Vector3(.035,.04,.055)},uPLift:{value:0},uPDir:{value:new THREE.Vector3(.3,.8,.5).normalize()},uPNight:{value:1},uPClair:{value:CFG.habitsClair}};
function lumiere(m){
 if(!m||m.userData.persoLum)return;m.userData.persoLum=true;m.userData.lampOn=true; // lampOn : le jeu (patchLampLight) ne remplace plus ce shader par le sien

 const rouge=CFG.habitsRouge&&!/hair|lash|brow|eye|teeth|tongue|cil|cheveux|dent|langue/i.test(m.name||''); // yeux, dents, cheveux : jamais teintés
 // éclaircissement des tons très sombres : un habit noir (albédo ~0) × lumière du soleil = noir pur, sans plis. On remonte la couleur de base des pixels quasi noirs (en gardant leurs variations, donc les plis de la texture), puis c'est la vraie lumière du jeu qui les révèle avec le relief. Yeux, dents, cils : jamais touchés.
 const clair=/eye|teeth|tongue|lash|brow|oeil|dent|langue|cil/i.test(m.name||'')?'vec3 plO=diffuseColor.rgb;':'vec3 plO=diffuseColor.rgb;float plLo=dot(plO,vec3(.299,.587,.114));diffuseColor.rgb=mix(plO,pow(max(plO,vec3(.0001)),vec3(.62)),uPClair*(1.0-smoothstep(.025,.10,plLo)));float plHi=smoothstep(.50,.92,dot(diffuseColor.rgb,vec3(.299,.587,.114)));diffuseColor.rgb*=mix(1.0,.80,plHi);diffuseColor.rgb=mix(vec3(dot(diffuseColor.rgb,vec3(.299,.587,.114))),diffuseColor.rgb,'+CFG.saturation.toFixed(2)+');';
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
 return n}
function eclairer(m){
 if(!m)return;
 m.vertexColors=false;                                   // couleurs de sommets noires = personnage sombre quelle que soit la lumière
 if(m.emissive)m.emissive.setRGB(0,0,0);m.emissiveMap=null;if(m.emissiveIntensity!==undefined)m.emissiveIntensity=0;
 m.aoMap=null;m.lightMap=null;m.flatShading=false;
 if(m.color&&m.map&&(m.color.r+m.color.g+m.color.b)/3<.3)m.color.setRGB(1,1,1); // teinte quasi noire × texture = noir
 if(m.envMapIntensity!==undefined)m.envMapIntensity=CFG.envPerso}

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
   if(fw>.35){idx.push(i);gs.push(lw>=rw?1:0)}}if(idx.length>80){
    const pos=g.attributes.position,vv=new THREE.Vector3(),pts=[];
    for(let q=0;q<idx.length;q++){vv.fromBufferAttribute(pos,idx[q]);if(o.applyBoneTransform)o.applyBoneTransform(idx[q],vv);else if(o.boneTransform)o.boneTransform(idx[q],vv);vv.applyMatrix4(o.matrixWorld);pts.push([vv.y,idx[q],gs[q]]);}
    const L=pts.filter(p=>p[2]===1).sort((a,b)=>a[0]-b[0]).slice(0,40);
    const R=pts.filter(p=>p[2]===0).sort((a,b)=>a[0]-b[0]).slice(0,40);
    idx.length=0;gs.length=0;
    L.concat(R).forEach(p=>{idx.push(p[1]);gs.push(p[2]);});
   }
  if(idx.length)lots.push({m:o,idx,gs})});
 if(!lots.length)return null;
 const v=new THREE.Vector3();
 return{bas(){ // hauteur monde du point le plus bas des pieds, pose actuelle
  let mn=1e9;
  lots.forEach(({m,idx})=>{if(m.skeleton)m.skeleton.update();const pos=m.geometry.attributes.position;
   for(let j=0;j<idx.length;j++){v.fromBufferAttribute(pos,idx[j]);
    if(m.applyBoneTransform)m.applyBoneTransform(idx[j],v);else if(m.boneTransform)m.boneTransform(idx[j],v);
    v.applyMatrix4(m.matrixWorld);if(v.y<mn)mn=v.y}});
  return mn},
  deux(){ // [point le plus bas du pied gauche, du pied droit] : sert à vérifier que les deux pieds touchent le sol en même temps
  let a=1e9,b=1e9;
  lots.forEach(({m,idx,gs})=>{if(m.skeleton)m.skeleton.update();const pos=m.geometry.attributes.position;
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
  if(_ko.lengthSq()>1e-8){_ko.normalize();if(_jp.lengthSq()>1e-12){_jp.normalize();if(_jp.dot(_ko)<0)_jp.copy(_ko);else _jp.lerp(_ko,1-pl)}else _jp.copy(_ko)}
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

// ---------- peau (skinning) : poids des sommets réparés ----------
// Des sommets (souvent ceux des chaussures) peuvent avoir des poids qui ne totalisent pas 1, ou aucun poids : ils sont alors tirés vers l'origine / la hanche et forment des « traits » étirés vers le haut.
// On remet chaque poids à total 1 ; un sommet sans aucun poids est collé à l'os le plus proche.
function reparerPoids(root){
 let n=0;const v=new THREE.Vector3();
 root.updateMatrixWorld(true);
 // repère du squelette au repos : haut, hauteur du personnage, hauteur de la cheville
 let REF=null;try{const B={};root.traverse(o=>{if(o.isBone)B[cle(o.name).toLowerCase()]=o});
  if(B.hips&&B.head&&B.leftfoot&&B.rightfoot){const ph=B.hips.getWorldPosition(new THREE.Vector3()),pt=B.head.getWorldPosition(new THREE.Vector3()),pl=B.leftfoot.getWorldPosition(new THREE.Vector3()),pr=B.rightfoot.getWorldPosition(new THREE.Vector3());
   const up=pt.clone().sub(ph).normalize(),sol=Math.min(pl.dot(up),pr.dot(up));REF={up,sol,H:Math.max(1e-6,pt.dot(up)-sol)}}}catch(e){}
 root.traverse(o=>{
  if(!o.isSkinnedMesh||!o.geometry||!o.skeleton)return;
  const g=o.geometry,si=g.attributes.skinIndex,sw=g.attributes.skinWeight,pos=g.attributes.position;if(!si||!sw||!pos)return;
  const orph=[];let chg=false;
  for(let i=0;i<sw.count;i++){const a=sw.getX(i),b=sw.getY(i),c=sw.getZ(i),d=sw.getW(i),t=a+b+c+d;
   if(!(t>1e-4))orph.push(i);else if(Math.abs(t-1)>.002){sw.setXYZW(i,a/t,b/t,c/t,d/t);chg=true;n++}}
  if(orph.length){
   const bp=o.skeleton.bones.map(b=>b.getWorldPosition(new THREE.Vector3()));bp.forEach(q=>o.worldToLocal(q));
   orph.forEach(i=>{v.fromBufferAttribute(pos,i);let bj=0,bd=1e30;for(let j=0;j<bp.length;j++){const dd=v.distanceToSquared(bp[j]);if(dd<bd){bd=dd;bj=j}}
    si.setXYZW(i,bj,0,0,0);sw.setXYZW(i,1,0,0,0);n++});chg=true;si.needsUpdate=true}
  if(chg)sw.needsUpdate=true;
  // --- chaussures : un sommet de chaussure rattaché à un os LOIN du pied (genou, hanche…) est étiré en longue languette quand la jambe bouge → on le rattache au pied / orteil le plus proche
  try{if(!REF)return;
   const wv=new THREE.Vector3(),bw=o.skeleton.bones.map(b=>b.getWorldPosition(new THREE.Vector3()));
   let top=-1e30;const N=pos.count;
   for(let i=0;i<N;i++){wv.fromBufferAttribute(pos,i);o.localToWorld(wv);const hh=wv.dot(REF.up)-REF.sol;if(hh>top)top=hh}
   if(top>.16*REF.H)return;                    // ce maillage n'est pas une paire de chaussures (il monte bien plus haut que la cheville)
   const pieds=[];o.skeleton.bones.forEach((b,j)=>{const k=cle(b.name).toLowerCase();if(/foot|toe/.test(k))pieds.push(j)});if(!pieds.length)return;
   let fix=0;
   for(let i=0;i<N;i++){
    const w=[sw.getX(i),sw.getY(i),sw.getZ(i),sw.getW(i)],ix=[si.getX(i),si.getY(i),si.getZ(i),si.getW(i)];
    let k=0;for(let q=1;q<4;q++)if(w[q]>w[k])k=q;
    wv.fromBufferAttribute(pos,i);o.localToWorld(wv);
    if(wv.distanceTo(bw[ix[k]])<=.16*REF.H)continue;
    let bj=pieds[0],bd=1e30;for(const j of pieds){const dd=wv.distanceToSquared(bw[j]);if(dd<bd){bd=dd;bj=j}}
    si.setXYZW(i,bj,0,0,0);sw.setXYZW(i,1,0,0,0);fix++}
   if(fix){si.needsUpdate=true;sw.needsUpdate=true;n+=fix}}catch(e){warn('chaussures',e)}});
 return n}

// ---------- pointes étirées : détection par le MOUVEMENT ----------
// On fait jouer des poses de marche / course, on calcule où chaque sommet de peau va réellement, et on le compare à ses voisins (triangles) : un sommet qui part à des dizaines de cm
// de ses voisins est une « pointe » (poids de peau faux). Il reprend alors les os de son voisin sain le plus proche. Marche quelle que soit la cause et quel que soit le maillage.
function reparerPointes(root,mixer,actions){
 const meshes=[];root.traverse(o=>{if(o.isSkinnedMesh&&o.geometry&&o.geometry.index&&o.skeleton&&(o.applyBoneTransform||o.boneTransform)&&o.geometry.attributes.skinIndex)meshes.push(o)});
 if(!meshes.length)return 0;
 const bb=new THREE.Box3(),tmp=new THREE.Box3();
 meshes.forEach(m=>{m.geometry.computeBoundingBox();tmp.copy(m.geometry.boundingBox);bb.union(tmp)});
 const sz=bb.getSize(new THREE.Vector3()),Hl=Math.max(sz.x,sz.y,sz.z),seuil=.05*Hl; // seuil : 5 % de la hauteur du corps (≈ 9 cm)
 // voisins de chaque sommet (triangles)
 const info=meshes.map(m=>{const idx=m.geometry.index.array,N=m.geometry.attributes.position.count,deg=new Uint32Array(N+1);
  for(let t=0;t<idx.length;t++)deg[idx[t]+1]+=2;for(let i=0;i<N;i++)deg[i+1]+=deg[i];
  const nb=new Uint32Array(deg[N]),pos=deg.slice(0,N);
  for(let t=0;t+2<idx.length;t+=3){const a=idx[t],b=idx[t+1],c=idx[t+2];nb[pos[a]++]=b;nb[pos[a]++]=c;nb[pos[b]++]=a;nb[pos[b]++]=c;nb[pos[c]++]=a;nb[pos[c]++]=b}
  return{m,N,deg,nb,bad:new Uint8Array(N),d:new Float32Array(N*3)}});
 // zone des pieds (jusqu'à ~14 % de la hauteur au-dessus de la cheville) : chaque sommet y est comparé à ce qu'il ferait s'il était collé à son os le plus proche (pied, orteil, genou)
 info.forEach(I=>{I.reg=null;try{const m=I.m,sk=m.skeleton,bpos=sk.bones.map((b,j)=>new THREE.Vector3().setFromMatrixPosition(new THREE.Matrix4().copy(sk.boneInverses[j]).invert()));
  const nm=sk.bones.map(b=>cle(b.name).toLowerCase()),ih=nm.indexOf('hips'),ihd=nm.indexOf('head'),ilf=nm.indexOf('leftfoot'),irf=nm.indexOf('rightfoot'),jf=[];
  nm.forEach((k,j)=>{if(/foot|toe/.test(k)||/^(left|right)leg$/.test(k))jf.push(j)});
  if(ih<0||ihd<0||ilf<0||irf<0||!jf.length)return;
  const up=bpos[ihd].clone().sub(bpos[ih]).normalize(),sol=Math.min(bpos[ilf].dot(up),bpos[irf].dot(up)),H=bpos[ihd].dot(up)-sol,pa=m.geometry.attributes.position,w=new THREE.Vector3(),reg=[],near=[];
  for(let i=0;i<I.N;i++){w.fromBufferAttribute(pa,i).applyMatrix4(m.bindMatrix);
   if(w.dot(up)-sol<.14*H){let bj=jf[0],bd=1e30;for(const j of jf){const dd=w.distanceToSquared(bpos[j]);if(dd<bd){bd=dd;bj=j}}reg.push(i);near.push(bj)}}
  I.reg=reg;I.near=near;I.jf=jf;I.rig=new Uint8Array(I.N);I.Mj={};jf.forEach(j=>I.Mj[j]=new THREE.Matrix4())}catch(e){warn('zone pieds',e)}});
 const RV=new THREE.Vector3(),seuilR=.06*Hl;
 const v=new THREE.Vector3(),poses=[['idle',.2],['walk',.12],['walk',.37],['walk',.62],['walk',.87],['run',.12],['run',.37],['run',.62],['run',.87]];
 const noms=Object.keys(actions);
 poses.forEach(([k,f])=>{const A=actions[k];if(!A)return;
  noms.forEach(n=>actions[n].setEffectiveWeight(n===k?1:0));A.time=A.getClip().duration*f;mixer.update(0);root.updateMatrixWorld(true);
  info.forEach(I=>{const pa=I.m.geometry.attributes.position,fn=I.m.applyBoneTransform?'applyBoneTransform':'boneTransform';
   for(let i=0;i<I.N;i++){v.fromBufferAttribute(pa,i);const x=v.x,y=v.y,z=v.z;I.m[fn](i,v);I.d[i*3]=v.x-x;I.d[i*3+1]=v.y-y;I.d[i*3+2]=v.z-z}
   for(let i=0;i<I.N;i++){const a=I.deg[i],b=I.deg[i+1];if(b<=a)continue;let sx=0,sy=0,sz2=0;for(let q=a;q<b;q++){const j=I.nb[q]*3;sx+=I.d[j];sy+=I.d[j+1];sz2+=I.d[j+2]}
    const n=b-a,dx=I.d[i*3]-sx/n,dy=I.d[i*3+1]-sy/n,dz=I.d[i*3+2]-sz2/n;
    if(dx*dx+dy*dy+dz*dz>seuil*seuil)I.bad[i]=1}
   if(I.reg){const m=I.m,sk=m.skeleton;I.jf.forEach(j=>I.Mj[j].multiplyMatrices(sk.bones[j].matrixWorld,sk.boneInverses[j]));
    for(let k=0;k<I.reg.length;k++){const i=I.reg[k];v.fromBufferAttribute(pa,i);RV.copy(v).applyMatrix4(m.bindMatrix).applyMatrix4(I.Mj[I.near[k]]).applyMatrix4(m.bindMatrixInverse);
     const dx=v.x+I.d[i*3]-RV.x,dy=v.y+I.d[i*3+1]-RV.y,dz=v.z+I.d[i*3+2]-RV.z;
     if(dx*dx+dy*dy+dz*dz>seuilR*seuilR)I.rig[i]=1}}})});
 noms.forEach(n=>actions[n].setEffectiveWeight(0));
 // réparation : le sommet reprend la peau du voisin sain le plus proche (plusieurs passes si la pointe fait plusieurs sommets)
 let total=0;
 info.forEach(I=>{if(!I.reg)return;const g=I.m.geometry,si=g.attributes.skinIndex,sw=g.attributes.skinWeight;let ch=false;
  for(let k=0;k<I.reg.length;k++){const i=I.reg[k];if(!I.rig[i])continue;si.setXYZW(i,I.near[k],0,0,0);sw.setXYZW(i,1,0,0,0);I.bad[i]=0;total++;ch=true}
  if(ch){si.needsUpdate=true;sw.needsUpdate=true}});
 info.forEach(I=>{const g=I.m.geometry,pa=g.attributes.position,si=g.attributes.skinIndex,sw=g.attributes.skinWeight,w=new THREE.Vector3();let ch=false;
  for(let pass=0;pass<4;pass++){let fait=0;const aFaire=[];
   for(let i=0;i<I.N;i++)if(I.bad[i]){let best=-1,bd=1e30;v.fromBufferAttribute(pa,i);
    for(let q=I.deg[i];q<I.deg[i+1];q++){const j=I.nb[q];if(I.bad[j])continue;w.fromBufferAttribute(pa,j);const dd=v.distanceToSquared(w);if(dd<bd){bd=dd;best=j}}
    if(best>=0)aFaire.push([i,best])}
   aFaire.forEach(([i,j])=>{si.setXYZW(i,si.getX(j),si.getY(j),si.getZ(j),si.getW(j));sw.setXYZW(i,sw.getX(j),sw.getY(j),sw.getZ(j),sw.getW(j));I.bad[i]=0;fait++;total++;ch=true});
   if(!fait)break}
  if(ch){si.needsUpdate=true;sw.needsUpdate=true}});
 return total}

// ---------- vérification de la pose : le personnage doit être DEBOUT et de face avec l'Idle, sinon on corrige tout seul ----------
function verifierPose(root,holder,bones,mixer,actions,RCS){
 const par=n=>bones.find(b=>cle(b.name).toLowerCase()===n);
 const hips=par('hips'),top=par('neck')||par('head'),lf=par('leftfoot'),lt=par('lefttoebase');
 const A=actions.idle||Object.values(actions)[0];if(!hips||!top||!A)return '';
 Object.values(actions).forEach(a=>a.setEffectiveWeight(a===A?1:0));A.time=Math.min(CFG.idleDepart,A.getClip().duration*.5);
 const up=new THREE.Vector3(0,1,0),wp=new THREE.Vector3(),wq=new THREE.Vector3();
 const mesure=()=>{mixer.update(0);holder.updateMatrixWorld(true);hips.getWorldPosition(wp);top.getWorldPosition(wq);return wq.clone().sub(wp).normalize()};
 const appliquer=C=>{ // tourne tout le corps de C (repère du conteneur) en modifiant la hanche de chaque clip
  const Pw=new THREE.Quaternion();hips.parent.getWorldQuaternion(Pw);
  const M=Pw.clone().invert().multiply(C).multiply(Pw),q=new THREE.Quaternion();
  Object.values(RCS).forEach(c=>{const t=c.tracks.find(t=>t.name===hips.name+'.quaternion');if(!t)return;const v=t.values;
   for(let j=0;j<v.length;j+=4){q.set(v[j],v[j+1],v[j+2],v[j+3]);q.premultiply(M).normalize();v[j]=q.x;v[j+1]=q.y;v[j+2]=q.z;v[j+3]=q.w}})};
 let note='',d=mesure();
 if(d.y<.85){appliquer(new THREE.Quaternion().setFromUnitVectors(d,up));d=mesure();note=' · pose redressée (était couchée)'}
 if(lf&&lt){const a=new THREE.Vector3(),b=new THREE.Vector3();lf.getWorldPosition(a);lt.getWorldPosition(b);b.sub(a);b.y=0;
  if(b.lengthSq()>1e-8){const ang=Math.atan2(b.x,b.z);if(Math.abs(ang)>1.0){appliquer(new THREE.Quaternion().setFromAxisAngle(up,-ang));mesure();note+=' · orienté vers l’avant'}}}
 Object.values(actions).forEach(a=>a.setEffectiveWeight(0));
 return note}
function prechauffer(root){
 try{if(typeof r!=='undefined'&&r&&r.initTexture)root.traverse(o=>{if(!o.isMesh)return;[].concat(o.material).forEach(m=>{if(!m)return;['map','normalMap','roughnessMap'].forEach(k=>{if(m[k])try{r.initTexture(m[k])}catch(e){}})})})}catch(e){}
 try{if(typeof r!=='undefined'&&typeof scene!=='undefined'&&typeof cam!=='undefined')r.compile(scene,cam)}catch(e){}}
function tempsStats(){let n=0;Object.keys(PREFN).forEach(k=>n+=PREFN[k].n);const f=x=>(x/1000).toFixed(1)+' s';
 return ' · ⏱ attente fichiers '+f(TM.octets)+' ('+(n/1048576).toFixed(0)+' Mo'+(PERSO_CACHE?', depuis la mémoire de l’iPhone':'')+') · décodage '+f(TM.decodage)+' · os '+f(TM.os)+' · pointes '+f(TM.pointes||0)+' · préchauffage '+f(TM.chauffe)}
function triangles(root){let n=0;root.traverse(o=>{if(o.isMesh&&o.geometry){const g=o.geometry;n+=g.index?g.index.count/3:(g.attributes.position?g.attributes.position.count/3:0)}});return Math.round(n/1000)+' k'}

// ---------- joueur ----------
const PERSO={cfg:CFG,_dn:0,ready:false,mixer:null,actions:{},cur:null,model:null,skel:null};
PERSO.pret=new Promise(ok=>{PERSO._fini=ok}); // se résout quand le personnage est prêt (ou a échoué) : l'écran de chargement du jeu l'attend, pour que le personnage apparaisse AVEC la ville

// On attend que la ville soit construite avant de charger le personnage : jamais deux gros chargements en même temps (mémoire de l'iPhone)
function villePrete(){return new Promise(ok=>{const t0=Date.now();(function w(){let pret=false;try{pret=!!MAP}catch(e){}
 if(pret||Date.now()-t0>90000)setTimeout(ok,1500);else setTimeout(w,500)})()})}

PERSO._started=false;
PERSO.initPlayer=function(P){PERSO.P=P;};
PERSO.startLoad=function(){
 const P=PERSO.P;if(!P||PERSO._started)return PERSO.pret;PERSO._started=true;
 const prog=setInterval(()=>{try{if(typeof bootSet!=='function')return;let n=0,tot=0,fin=true;Object.keys(PREFN).forEach(k=>{n+=PREFN[k].n;tot+=PREFN[k].tot;if(!PREFN[k].fin)fin=false});
  if(fin)bootSet('Préparation du personnage…',.97);else bootSet('Téléchargement du personnage… '+(tot?Math.round(100*n/tot)+' %':(n/1048576).toFixed(0)+' Mo'),.94+.03*(tot?Math.min(1,n/tot):0))}catch(e){}},400);
 PERSO.pret.then(()=>clearInterval(prog));
 const isFBX=CFG.modele.some(u=>/\.fbx(\?|$)/i.test(u));
 const mLoader=isFBX?(THREE.FBXLoader?new THREE.FBXLoader():null):getGLTF();
 if(typeof THREE==='undefined'||!mLoader){warn('Chargeur modèle absent');PERSO._fini();return PERSO.pret}
 charger(mLoader,CFG.modele).then(gltf=>{
  const root=gltf.scene||gltf;
  let poidsRep=0; // skinning GLB conservé intact (pas de réécriture des poids)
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
    const pa=o.geometry.attributes.position;
    for(let i=0;i<pa.count;i++){vv.fromBufferAttribute(pa,i);if(o.applyBoneTransform)o.applyBoneTransform(i,vv);else if(o.boneTransform)o.boneTransform(i,vv);vv.applyMatrix4(o.matrixWorld);if(vv.y<mnY)mnY=vv.y;if(vv.y>mxY)mxY=vv.y}});
   if(mnY>mxY){const b=new THREE.Box3().setFromObject(root);return{mnY:b.min.y,mxY:b.max.y}}return{mnY,mxY}};
  const box=skinnedBox(),h=box.mxY-box.mnY;
  if(!(h>0)){throw new Error('modèle vide')}
  const s=CFG.hauteur>0?CFG.hauteur/h:(h>20?.01:1)*CFG.echelle;root.scale.multiplyScalar(s); // hauteur 0 : taille d'origine du modèle (un FBX Mixamo est en centimètres : ×0,01 pour avoir des mètres)
  holder.updateMatrixWorld(true);
  const b2=skinnedBox();root.position.y-=b2.mnY; // pieds à y = 0
  log('hauteur brute',h.toFixed(2),'échelle',s.toFixed(4));

  // Dans un GLB multi-maillages, plusieurs os enfants portent le même nom que leur os parent :
  // on garde l'os structurel (celui qui a des enfants / le plus haut dans la hiérarchie) et on renomme les doublons feuilles
  // pour que AnimationMixer et retarget animent tout le squelette (jambes, bras, t-shirt, chaussures) d'un bloc.
  const bones=[], _boneByKey=new Map();let _dupId=0;
  const _allBones=[];root.traverse(o=>{if(o.isBone)_allBones.push(o)});
  _allBones.forEach(o=>{
   const k=cle(o.name).toLowerCase(),prev=_boneByKey.get(k);
   if(!prev){_boneByKey.set(k,o);bones.push(o);}
   else{
    // si le nouvel os a des enfants et pas l'ancien, on garde le nouvel os comme principal
    if(o.children.length>prev.children.length){
     const idx=bones.indexOf(prev);if(idx>=0)bones[idx]=o;
     prev.name=prev.name+'__sub_'+(++_dupId);_boneByKey.set(k,o);
    }else{o.name=o.name+'__sub_'+(++_dupId);}
   }
  });
  root.traverse(o=>{
   if(o.isMesh){
    o.frustumCulled=false;          // un mesh animé peut sortir de sa boîte de départ : on ne le masque jamais par erreur
    o.castShadow=false;o.receiveShadow=false;o.userData.noCast=true; // l'ombre au sol est déjà gérée par le jeu
    if(o.geometry&&!o.geometry.attributes.normal)o.geometry.computeVertexNormals(); // sans normales : aucune lumière ne peut se poser dessus
    o.material=Array.isArray(o.material)?o.material.map(standard):standard(o.material);
    const ms=[].concat(o.material);
    ms.forEach(m=>{
     if(!m)return;
     eclairer(m);if(!/lash|hair|cil/i.test(m.name||'')){m.visible=true;m.transparent=false;m.depthWrite=true;m.alphaTest=0;m.opacity=1;m.alphaMap=null}
     for(const tk of['map','normalMap','roughnessMap','metalnessMap','aoMap']){const tx=m[tk];if(!tx||!tx.image)continue;const im=tx.image,mx=tk==='map'?CFG.texCouleur:tk==='normalMap'?CFG.texNormal:CFG.texAutres;if(im.width&&im.height&&Math.max(im.width,im.height)>mx&&(im instanceof HTMLImageElement||im instanceof HTMLCanvasElement||(typeof ImageBitmap!=='undefined'&&im instanceof ImageBitmap))){try{const sc=mx/Math.max(im.width,im.height),w=Math.max(1,Math.round(im.width*sc)),h=Math.max(1,Math.round(im.height*sc)),cv=document.createElement('canvas');cv.width=w;cv.height=h;const cx=cv.getContext('2d');cx.imageSmoothingEnabled=true;cx.imageSmoothingQuality='high';cx.drawImage(im,0,0,w,h);tx.image=cv;if(im.close)try{im.close()}catch(_){}tx.needsUpdate=true}catch(_){}}tx.anisotropy=tk==='map'?2:1}
     if(!CFG.normalMap&&m.normalMap){m.normalMap=null}
     if(m.metalness!==undefined){m.metalness=Math.min(m.metalness,.1);m.metalnessMap=null} // un métal sans reflet = noir : c'était la cause des vêtements tout noirs
     if(m.roughness!==undefined)m.roughness=Math.max(m.roughness,/eye|oeil/i.test(m.name||'')?.25:CFG.rugosite);
     if(m.normalMap&&m.normalScale&&!m.userData.relief&&CFG.reliefHabits!==1){m.userData.relief=1;m.normalScale.multiplyScalar(CFG.reliefHabits)} // plis un peu plus marqués
     lumiere(m);
     if(/lash|hair|cil/i.test(m.name||'')){m.alphaTest=.5;m.transparent=false;m.side=THREE.DoubleSide}
     m.needsUpdate=true})}
  });
  if(!bones.length)throw new Error('aucun os dans le modèle');
  holder.updateMatrixWorld(true);
  {const par=n=>bones.find(b=>cle(b.name).toLowerCase()===n);
   const sp=par('spine'),tp=par('neck')||par('spine2')||par('head');
   PERSO.os=(sp&&tp&&sp.parent)?{spine:sp,top:tp,fl:par('leftfoot'),fr:par('rightfoot')}:null;if(!PERSO.os)warn('os du buste introuvables : redressement désactivé')}
  let ombreOk=false;if(CFG.ombreReelle){try{ombreOk=creerOmbre(root)}catch(e){warn('ombre réelle',e)}}
  {const hb=bones.find(b=>cle(b.name).toLowerCase()==='hips');if(hb){const hv=new THREE.Vector3();hb.getWorldPosition(hv);PERSO.hipsH=hv.y}}
  PERSO.methode=isFBX?null:'formule'; // GLB : conversion obligatoire des rotations de repos FBX -> GLB
  const mesurePose=()=>{holder.updateMatrixWorld(true);const g=n=>bones.find(b=>cle(b.name).toLowerCase()===n);const hp=g('hips'),nk=g('neck')||g('head'),lf=g('leftfoot'),rf=g('rightfoot');if(!hp||!nk||!lf||!rf)return null;
   const a=new THREE.Vector3(),b=new THREE.Vector3(),c=new THREE.Vector3(),d=new THREE.Vector3();hp.getWorldPosition(a);nk.getWorldPosition(b);lf.getWorldPosition(c);rf.getWorldPosition(d);
   return{h:b.y-Math.min(c.y,d.y),u:b.clone().sub(a).normalize().y}}; // h = hauteur cou ↔ pieds · u = verticalité du buste (1 = droit)
  const H0=(mesurePose()||{}).h; // hauteur du personnage debout, mesurée AVANT toute animation
  const REST=relever(holder,bones); // pose de repos figée AVANT que le moindre clip ne joue · mesurée dans le repère du conteneur (redressement inclus) : avant, le redressement était annulé et le personnage pouvait finir couché

  // animations (FBX)
  const fbx=THREE.FBXLoader?new THREE.FBXLoader():null;
  if(!fbx)throw new Error('FBXLoader absent');
  const noms=Object.keys(CFG.anims);const RCS={};
  const mixer=new THREE.AnimationMixer(root);
  const ajouter=(k,clip,src)=>{if(!clip)return;
   let rc;
   if(!PERSO.methode){ // choix AUTOMATIQUE sur l'Idle : on essaie la pose directe, puis le calcul de repère ; on garde celle où le personnage est debout et à sa hauteur normale
    const essai=c=>{const a=mixer.clipAction(c);a.play();a.setEffectiveWeight(1);a.time=Math.min(CFG.idleDepart,clip.duration*.5);mixer.update(0);const m=mesurePose();a.stop();mixer.uncacheAction(c);return m};
    let best=null;
    for(const [nm,f] of [['direct',()=>retargetDirect(clip,bones,k)],['formule',()=>retarget(clip,bones,k,src,root,REST)]]){
     let c,sc=0;try{c=f();const m=essai(c);sc=(m&&H0)?(m.u>.85?m.h/H0:0):0}catch(e){warn('essai',nm,e);continue}
     if(!best||sc>best.sc)best={nm,c,sc};if(sc>.8)break}
    PERSO.methode=best?best.nm:'formule';rc=best?best.c:retarget(clip,bones,k,src,root,REST);log('méthode d\'animation',PERSO.methode,best&&best.sc.toFixed(2))}
   else rc=PERSO.methode==='direct'?retargetDirect(clip,bones,k):retarget(clip,bones,k,src,root,REST);
   if(k==='walk'||k==='run'){try{let m=vitesseRacine(clip,src,PERSO.hipsH);if(!m)m=mesurerVitesse(rc,root,holder,bones);if(m){PERSO.vAnim=PERSO.vAnim||{};PERSO.vAnim[k]=m;log('vitesse réelle',k,m.toFixed(2),'m/s')}}catch(e){warn('mesure vitesse',e)}}
   if(k==='walk'||k==='run'){try{PERSO.bob=PERSO.bob||{};PERSO.bob[k]=courbeRebond(clip,src,PERSO.hipsH);log('rebond',k,PERSO.bob[k]?(PERSO.bob[k].pp*100).toFixed(1)+' cm':'aucun')}catch(e){warn('rebond',e)}}
   if(k==='walk'||k==='run'){try{PERSO.cont=PERSO.cont||{};PERSO.cont[k]=phasesContact(rc,root,holder,bones)}catch(e){warn('appuis de pied',e)}}
   RCS[k]=rc;const a=mixer.clipAction(rc);a.enabled=true;a.setLoop(THREE.LoopRepeat,Infinity);a.play();a.setEffectiveWeight(0);PERSO.actions[k]=a};
  // le personnage apparaît DÈS que l'animation « idle » est prête ; marche et course s'ajoutent ensuite sans bloquer
  const montrer=()=>{
   if(PERSO.ready||!Object.keys(PERSO.actions).length)return;
   PERSO.mixer=mixer;PERSO.model=root;PERSO.holder=holder;PERSO.clips=RCS;
   try{PERSO.sol=installerSol(root)}catch(e){warn('sol',e);PERSO.sol=null} // si le recalage échoue, le personnage s'affiche quand même
   P.m.add(holder); // la capsule d'origine reste cachée (elle ne sert qu'à l'ombre au sol)
   PERSO.cur=PERSO.actions.idle||Object.values(PERSO.actions)[0];
   PERSO.cur.play();
   PERSO.ombreOk=ombreOk; // true : le jeu ne dessine plus la capsule pour le joueur
   PERSO.ready=true};
  return noms.reduce((p,k)=>p.then(()=>charger(fbx,CFG.anims[k])
   .then(o=>{const t=performance.now();ajouter(k,o.animations&&o.animations[0],o);TM.os+=performance.now()-t})
   .catch(e=>warn('animation',k,e.message))),Promise.resolve())
   .then(()=>{let corr='';try{corr=' · os : '+PERSO.methode+verifierPose(root,holder,bones,mixer,PERSO.actions,RCS)}catch(e){warn('vérification pose',e)}
   TM.pointes=0; // skinning GLB conservé intact
   montrer();
   {const t=performance.now();try{prechauffer(root)}catch(e){warn('préchauffage',e)}TM.chauffe=performance.now()-t} // textures envoyées à la carte graphique + shaders compilés PENDANT l'écran de chargement (sinon : saccade au premier affichage)
   PERSO._fini();if(!PERSO.ready)throw new Error('aucune animation chargée');status('Personnage chargé ('+Object.keys(PERSO.actions).length+' animations · '+triangles(root)+' triangles'+corr+(poidsRep?' · '+poidsRep+' sommets de peau réparés':'')+tempsStats()+(PERSO.vAnim?' · pas mesurés : marche '+(PERSO.vAnim.walk?PERSO.vAnim.walk.toFixed(1):'?')+' m/s, course '+(PERSO.vAnim.run?PERSO.vAnim.run.toFixed(1):'?')+' m/s':'')+(PERSO.bob&&PERSO.bob.run?' · rebond course '+Math.round(PERSO.bob.run.pp*100)+' cm':'')+')',30000)});
 }).catch(e=>{PERSO._fini();warn('échec',e);try{P.m.traverse(o=>{if(o!==P.m&&o.isMesh&&!(PERSO.holder&&PERSO.holder.getObjectById(o.id)))o.visible=true})}catch(_){} // secours : si le GLB échoue, on remet la capsule pour ne pas avoir de joueur invisible
 status('Personnage : '+e.message+' (bonhomme d’origine conservé)',20000)});
 return PERSO.pret; // l'écran de chargement du jeu attend cette promesse : le personnage est prêt (modèle + Idle + Marche + Course) AVANT que la scène s'affiche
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
 // Ancrage horizontal doux en Idle : compense le balancement des hanches sur PERSO.model.position.x/z
 // pour que le pied d'appui reste collé au goudron sans toucher aux os des genoux/chevilles (zéro bug).
 try{
  const wiA=A.idle?THREE.MathUtils.smoothstep(A.idle.getEffectiveWeight(),.65,.98):0;
  if(wiA>0.01&&PERSO.os&&PERSO.os.fl&&PERSO.os.fr){
   PERSO.model.position.x=0;PERSO.model.position.z=0;P.m.updateMatrixWorld(true);
   const fl=PERSO.os.fl,fr=PERSO.os.fr;
   fl.getWorldPosition(_rv);P.m.worldToLocal(_rv);
   fr.getWorldPosition(_rw);P.m.worldToLocal(_rw);
   // pied le plus bas = pied d'appui ; on ancre le milieu pondéré vers le pied posé
   const wl=_rv.y<=_rw.y?0.75:0.25,wr=1-wl;
   const fx=_rv.x*wl+_rw.x*wr,fz=_rv.z*wl+_rw.z*wr;
   if(!PERSO._anc||wiA<.75){PERSO._anc={x:fx,z:fz}}
   const dx=THREE.MathUtils.clamp(PERSO._anc.x-fx,-.12,.12)*wiA;
   const dz=THREE.MathUtils.clamp(PERSO._anc.z-fz,-.12,.12)*wiA;
   PERSO._ax=(PERSO._ax||0)+(dx-(PERSO._ax||0))*Math.min(1,14*dt);
   PERSO._az=(PERSO._az||0)+(dz-(PERSO._az||0))*Math.min(1,14*dt);
   PERSO.model.position.x=PERSO._ax;PERSO.model.position.z=PERSO._az;
   P.m.updateMatrixWorld(true);
  }else{
   PERSO._anc=null;
   PERSO._ax=(PERSO._ax||0)*(1-Math.min(1,12*dt));
   PERSO._az=(PERSO._az||0)*(1-Math.min(1,12*dt));
   PERSO.model.position.x=PERSO._ax;PERSO.model.position.z=PERSO._az;
  }
 }catch(e){}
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
  PERSO.base-=ecart*(1-Math.exp(-r*dt));
  PERSO.model.position.y=PERSO.base+bob;
  // Plancher dur : empêche la semelle de descendre sous le sol (en course, marge un peu plus haute pour éviter tout enfoncement)
  P.m.updateMatrixWorld(true);
  const _marge=wantK==='run'?.024:CFG.contactSol;
  const _minY=S.bas(),_solY=P.m.position.y+_marge;
  if(_minY<_solY){PERSO.model.position.y+=(_solY-_minY);P.m.updateMatrixWorld(true);}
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


// ---------- PNJ : réutilise le même rig Mixamo et les mêmes animations déjà chargées ----------
function clonerSquelette(source){
 const clone=source.clone(true);
 const osParNom=new Map();
 clone.traverse(o=>{if(o.isBone&&o.name)osParNom.set(o.name,o)});
 const origSkinned=[];source.traverse(o=>{if(o.isSkinnedMesh)origSkinned.push(o)});
 const cloneSkinned=[];clone.traverse(o=>{if(o.isSkinnedMesh)cloneSkinned.push(o)});
 for(let i=0;i<origSkinned.length;i++){
  const sm=cloneSkinned[i],om=origSkinned[i];
  if(!sm||!om||!om.skeleton)continue;
  const bones=om.skeleton.bones.map(b=>osParNom.get(b.name)||b);
  sm.bind(new THREE.Skeleton(bones,om.skeleton.boneInverses.map(m=>m.clone())),sm.bindMatrix.clone());
 }
 return clone;
}
PERSO.creerPNJ=function(cible,opts){
 if(!PERSO.ready||!PERSO.holder||!PERSO.clips)return null;
 const rig=clonerSquelette(PERSO.holder);
 const mixer=new THREE.AnimationMixer(rig),actions={};
 Object.keys(PERSO.clips).forEach(k=>{
  const a=mixer.clipAction(PERSO.clips[k]);
  a.enabled=true;a.setLoop(THREE.LoopRepeat,Infinity);a.play();a.setEffectiveWeight(k==='idle'?1:0);
  actions[k]=a;
 });
 if(cible&&cible.add)cible.add(rig);
 return{rig,mixer,actions,update(dt,spd,isRun){
  mixer.update(Math.min(Math.max(dt,0),.05));
  const v=spd||0,k=v>CFG.seuilCourse&&actions.run?'run':(v>CFG.seuilMarche&&actions.walk?'walk':'idle');
  Object.keys(actions).forEach(n=>{
   const a=actions[n],tgt=n===k?1:0,w=a.getEffectiveWeight();
   a.setEffectiveWeight(w+(tgt-w)*Math.min(1,dt*8));
   if(n==='walk')a.timeScale=THREE.MathUtils.clamp(v/CFG.vitesseMarche,.4,2.2)*CFG.cadenceMarche;
   if(n==='run')a.timeScale=THREE.MathUtils.clamp(v/CFG.vitesseCourse,.5,1.4);
  });
 }};
};

window.PERSO=PERSO;
})();