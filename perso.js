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
 modele:[   // version allégée (0,5 Mo au lieu de 19 Mo) : l'ancienne est volontairement absente, elle faisait planter Safari
  'https://pub-7b4d28c9c7ac495bb95eceec5b276d84.r2.dev/GTA%20PERSONNAGE/Ch06_light.glb',
  'Ch06_light.glb'],
 anims:{
  idle:['https://pub-7b4d28c9c7ac495bb95eceec5b276d84.r2.dev/idle/Catwalk%20Idle%2002.fbx','Catwalk Idle 02.fbx'], // Idle « Catwalk Idle 02 » (R2 d'abord, puis à côté de index.html en secours)
  walk:['https://pub-7b4d28c9c7ac495bb95eceec5b276d84.r2.dev/walking/Walking.fbx?v=2','Walking.fbx'], // Walking.fbx remplacé sur R2 le 02/12 par la nouvelle marche ; « ?v=2 » force le téléchargement de la nouvelle version (sinon le cache du jeu peut garder l'ancienne) · pour la changer encore : ?v=3, ?v=4…
  run :['https://pub-7b4d28c9c7ac495bb95eceec5b276d84.r2.dev/run/Running%20(1).fbx','Running.fbx','Running__1_.fbx']
 },
 hauteur:3,          // taille du joueur en mètres (le modèle est mis à l'échelle tout seul)
 seuilMarche:.3,       // en dessous de cette vitesse : idle
 seuilCourse:2.7,      // à partir de cette vitesse : course (avant 3.6 : la marche était accélérée à fond avant de passer en course)
 contactSol:.002,     // hauteur (m) du point le plus bas des chaussures au-dessus du goudron : 0,2 cm (avant : 1,5 cm, donc des pieds qui flottaient)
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
 ombreReelle:true,     // true : l'ombre au sol est la vraie silhouette du personnage (suit l'animation) · false : ancienne ombre capsule
 doigtsRepos:true,    // true : les doigts gardent la pose naturelle du modèle (évite les mains tordues) · false : doigts animés par le FBX
 ambiance:.25,        // part de la lumière du jeu (hémisphère + soleil) ajoutée en « remplissage » sur le personnage : 0 = aucune · plus haut = plus clair (suit le jour/la nuit)
 nuitLum:.45,         // force de la lumière « naturelle » ajoutée sur le personnage quand il fait nuit / soir (suit le cycle jour-nuit, rien en plein jour) : 0 = aucune · .45 = doux · 1 = fort (il devient grisâtre)
 diagPieds:true,       // true : affiche UNE fois, quand le joueur est à l'arrêt, la hauteur de chaque pied au-dessus du goudron (mets false quand c'est réglé)
 pinPieds:true,        // true : à l'arrêt les pieds restent plantés au sol (ils ne glissent plus quand le corps joue l'animation) · false : désactivé
 habitsRouge:false,    // true : les habits passent au rouge en gardant leur texture (plis, relief) · false : couleurs d'origine
 habitsClair:.8,       // 0 à 1 : éclaircit les tons très sombres (habits / casquette noirs) AVANT l'éclairage, donc proportionnellement à la lumière : à la lumière du soleil les plis et le relief restent visibles au lieu d'un noir pur · 0 = désactivé · 1 = fort
 reliefHabits:1.3,     // force du relief (normal map) des vêtements : 1 = d'origine · 1,3 = plis un peu plus marqués
 contactPieds:true,    // true : en marche / course, chaque pied qui approche du sol est posé dessus, à la même hauteur que le pied à l'Idle (contactSol) · false : désactivé
 contactBande:[.07,.16], // en mètres : un pied à moins de 7 cm du sol est posé à fond ; entre 7 et 16 cm la correction s'estompe ; au-delà (pied en l'air) rien ne bouge
 diagMarche:true,    // true : en marche / course, affiche toutes les 2 s l'écart du pied le plus bas au sol (0 = bien posé) → mets false quand c'est réglé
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

// ---------- retargeting : « mixamorig:Hips » (FBX) -> os réel du personnage (« mixamorig9:Hips ») ----------
const cle=n=>String(n).replace(/^mixamorig\d*[:_]?/,'');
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


// ---------- lumière : le personnage reçoit la même « carte de lumière » des lampadaires que le sol ----------
// (le patch du jeu ne lit que les surfaces tournées vers le haut : un personnage debout restait donc noir la nuit)
const PUNI={uPPos:{value:new THREE.Vector3()},uPAmb:{value:new THREE.Vector3(.035,.04,.055)},uPLift:{value:0},uPDir:{value:new THREE.Vector3(.3,.8,.5).normalize()},uPNight:{value:1},uPClair:{value:CFG.habitsClair}};
function lumiere(m){
 if(!m||m.userData.persoLum)return;m.userData.persoLum=true;m.userData.lampOn=true; // lampOn : le jeu (patchLampLight) ne remplace plus ce shader par le sien

 const rouge=CFG.habitsRouge&&!/hair|lash|brow|eye|teeth|tongue|cil|cheveux|dent|langue/i.test(m.name||''); // yeux, dents, cheveux : jamais teintés
 // éclaircissement des tons très sombres : un habit noir (albédo ~0) × lumière du soleil = noir pur, sans plis. On remonte la couleur de base des pixels quasi noirs (en gardant leurs variations, donc les plis de la texture), puis c'est la vraie lumière du jeu qui les révèle avec le relief. Yeux, dents, cils : jamais touchés.
 const clair=/eye|teeth|tongue|lash|brow|oeil|dent|langue|cil/i.test(m.name||'')?'vec3 plO=diffuseColor.rgb;':'vec3 plO=diffuseColor.rgb;float plLo=dot(plO,vec3(.299,.587,.114));diffuseColor.rgb=mix(plO,pow(max(plO,vec3(.0001)),vec3(.62)),uPClair*(1.0-smoothstep(.025,.10,plLo)));';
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
     'vec3 plA=pow(max(plO,vec3(.0001)),vec3(.78));'+ // couleur « relevée » : un habit noir reflète quand même un peu la lumière (sinon noir × lumière = noir), sans changer sa teinte
     'vec3 plC=mix(vec3(dot(uLampCol,vec3(.333))),uLampCol,.25);'+ // lampadaire un peu moins orange : un habit noir ne doit pas virer au marron
     'float plW=1.0-.5*smoothstep(.3,.8,plL);'+ // les tons clairs (t-shirt) sont moins relevés : ils ne brûlent pas
     'totalEmissiveRadiance+=plB*uPAmb*(.6+.4*plH);'+
     'totalEmissiveRadiance+=plA*plC*pll*uLampOn*(.3+.7*plH)*.6*plW;'+ // lumière des lampadaires (même carte de lumière que le sol)
     'totalEmissiveRadiance+=plA*uPLift*uPNight*(.4*(.5+.5*plH)+.8*plNL)*plW;') // lumière naturelle de nuit : fond doux + côté tourné vers la lune, couleur quasi neutre
  }catch(e){warn('lumière',e)}};
 m.customProgramCacheKey=()=>'persoLum2'+(rouge?'R':'')+(clair.length>30?'C':'');
 m.needsUpdate=true}

// ---------- matériau : garantit que le personnage réagit au soleil, à l'hémisphère et au ciel ----------
function standard(m){
 if(!m||m.isMeshStandardMaterial||m.isMeshPhysicalMaterial)return m;
 // matériau « sans lumière » (Basic / unlit) : on le remplace par un matériau éclairé en gardant la texture
 const n=new THREE.MeshStandardMaterial({name:m.name,map:m.map||null,color:m.color?m.color.clone():new THREE.Color(1,1,1),transparent:!!m.transparent,opacity:m.opacity,alphaTest:m.alphaTest||0,side:m.side,roughness:.75,metalness:0});
 return n}
function eclairer(m){
 if(!m)return;
 m.vertexColors=false;                                   // couleurs de sommets noires = personnage sombre quelle que soit la lumière
 if(m.emissive)m.emissive.setRGB(0,0,0);m.emissiveMap=null;if(m.emissiveIntensity!==undefined)m.emissiveIntensity=0;
 m.aoMap=null;m.lightMap=null;m.flatShading=false;
 if(m.color&&m.map&&(m.color.r+m.color.g+m.color.b)/3<.3)m.color.setRGB(1,1,1); // teinte quasi noire × texture = noir
 if(m.envMapIntensity!==undefined)m.envMapIntensity=1}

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
   for(let k=0;k<4;k++){const w=C(sw,i,k),b=bs[C(si,i,k)];if(w>0&&pieds.has(b)){fw+=w;if(/left/i.test(b.name))lw+=w;else rw+=w}}
   if(fw>.35){idx.push(i);gs.push(lw>=rw?1:0)}}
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
 if(pret||Date.now()-t0>90000)setTimeout(ok,1500);else setTimeout(w,500)})()})}

PERSO.initPlayer=function(P){
 PERSO.P=P;
 // le petit bonhomme d'origine est caché tout de suite : seul le GLB doit apparaître (rien n'est visible le temps du chargement)
 P.m.traverse(o=>{if(o!==P.m&&(o.isMesh||o.isSprite||o.isLine))o.visible=false});
 if(typeof THREE==='undefined'||!THREE.GLTFLoader){warn('GLTFLoader absent');PERSO._fini();return}
 charger(getGLTF(),CFG.modele).then(gltf=>{
  const root=gltf.scene;
  const holder=new THREE.Group();holder.name='PersoJoueur';holder.add(root);

  // mise à l'échelle : on mesure le modèle et on le ramène à CFG.hauteur
  holder.updateMatrixWorld(true);
  const box=new THREE.Box3().setFromObject(root),h=box.max.y-box.min.y;
  if(!(h>0)){throw new Error('modèle vide')}
  const s=CFG.hauteur/h;root.scale.multiplyScalar(s);
  holder.updateMatrixWorld(true);
  const b2=new THREE.Box3().setFromObject(root);root.position.y-=b2.min.y; // pieds à y = 0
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
     eclairer(m);
     if(m.map)m.map.anisotropy=Math.min(4,m.map.anisotropy||4);
     if(!CFG.normalMap&&m.normalMap){m.normalMap=null}
     if(m.metalness!==undefined){m.metalness=Math.min(m.metalness,.1);m.metalnessMap=null} // un métal sans reflet = noir : c'était la cause des vêtements tout noirs
     if(m.roughness!==undefined)m.roughness=Math.max(m.roughness,.55);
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
  const REST=relever(root,bones); // pose de repos figée AVANT que le moindre clip ne joue

  // animations (FBX)
  const fbx=THREE.FBXLoader?new THREE.FBXLoader():null;
  if(!fbx)throw new Error('FBXLoader absent');
  const noms=Object.keys(CFG.anims);
  const mixer=new THREE.AnimationMixer(root);
  const ajouter=(k,clip,src)=>{if(!clip)return;
   const rc=retarget(clip,bones,k,src,root,REST);
   if(k==='walk'||k==='run'){try{let m=vitesseRacine(clip,src,PERSO.hipsH);if(!m)m=mesurerVitesse(rc,root,holder,bones);if(m){PERSO.vAnim=PERSO.vAnim||{};PERSO.vAnim[k]=m;log('vitesse réelle',k,m.toFixed(2),'m/s')}}catch(e){warn('mesure vitesse',e)}}
   if(k==='walk'||k==='run'){try{PERSO.bob=PERSO.bob||{};PERSO.bob[k]=courbeRebond(clip,src,PERSO.hipsH);log('rebond',k,PERSO.bob[k]?(PERSO.bob[k].pp*100).toFixed(1)+' cm':'aucun')}catch(e){warn('rebond',e)}}
   if(k==='walk'||k==='run'){try{PERSO.cont=PERSO.cont||{};PERSO.cont[k]=phasesContact(rc,root,holder,bones)}catch(e){warn('appuis de pied',e)}}
   const a=mixer.clipAction(rc);a.enabled=true;a.setLoop(THREE.LoopRepeat,Infinity);a.play();a.setEffectiveWeight(0);PERSO.actions[k]=a};
  // le personnage apparaît DÈS que l'animation « idle » est prête ; marche et course s'ajoutent ensuite sans bloquer
  const montrer=()=>{
   if(PERSO.ready||!Object.keys(PERSO.actions).length)return;
   PERSO.mixer=mixer;PERSO.model=root;PERSO.holder=holder;
   try{PERSO.sol=installerSol(root)}catch(e){warn('sol',e);PERSO.sol=null} // si le recalage échoue, le personnage s'affiche quand même
   P.m.add(holder); // la capsule d'origine reste cachée (elle ne sert qu'à l'ombre au sol)
   PERSO.cur=PERSO.actions.idle||Object.values(PERSO.actions)[0];
   PERSO.cur.play();
   PERSO.ombreOk=ombreOk; // true : le jeu ne dessine plus la capsule pour le joueur
   PERSO.ready=true};
  return Promise.all(noms.map(k=>charger(fbx,CFG.anims[k])
   .then(o=>{ajouter(k,o.animations&&o.animations[0],o);if(k==='idle')montrer()})
   .catch(e=>warn('animation',k,e.message))))
   .then(()=>{montrer();PERSO._fini();if(!PERSO.ready)throw new Error('aucune animation chargée');status('Personnage chargé ('+Object.keys(PERSO.actions).length+' animations'+(PERSO.vAnim?' · pas mesurés : marche '+(PERSO.vAnim.walk?PERSO.vAnim.walk.toFixed(1):'?')+' m/s, course '+(PERSO.vAnim.run?PERSO.vAnim.run.toFixed(1):'?')+' m/s':'')+(PERSO.bob&&PERSO.bob.run?' · rebond course '+Math.round(PERSO.bob.run.pp*100)+' cm':'')+')')});
 }).catch(e=>{PERSO._fini();warn('échec',e);try{P.m.traverse(o=>{if(o!==P.m&&o.isMesh&&!(PERSO.holder&&PERSO.holder.getObjectById(o.id)))o.visible=true})}catch(_){} // secours : si le GLB échoue, on remet la capsule pour ne pas avoir de joueur invisible
 status('Personnage : '+e.message+' (bonhomme d’origine conservé)',20000)});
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
 PERSO.mixer.update(dt);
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
   if(J){if(!PERSO._pin&&wi>.95&&!J.some(L=>L.stop&&!L.done)){J.forEach(L=>{L.on=true});planter(J,P);PERSO._pin=true;PERSO._stopOn=false}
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
 tex:{chair:256,table:256,pc:256,desk:256,retro:0},   // taille max (px) des textures par fichier ; 0 = AUCUNE texture : couleur moyenne (le pack rétro a 160 images = ~650 Mo de GPU)
 deskMax:4,                               // nombre max de bureaux complets au rez-de-chaussée (12 500 triangles chacun)
 retroPlan:['cubicle','cubicle','printer1','printer2','cooler','cabinet','desk','plant'],   // unités du pack rétro posées le long du mur du fond (étage)
 maxTris:170000,                          // budget de triangles pour tout le mobilier (au-delà : les objets en trop sont ignorés)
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
let anis=2,CUR=256;
function shrink(t,mx){
 if(!t||t.userData.q)return t;t.userData.q=1;
 try{const im=t.image;
  if(im&&im.width&&im.height&&(im instanceof HTMLImageElement||im instanceof HTMLCanvasElement||(typeof ImageBitmap!=='undefined'&&im instanceof ImageBitmap))){
   const sc=Math.min(1,(mx||256)/Math.max(im.width,im.height));
   if(sc<1){const w=Math.max(1,Math.round(im.width*sc)),h=Math.max(1,Math.round(im.height*sc)),cv=document.createElement('canvas');cv.width=w;cv.height=h;
    const cx=cv.getContext('2d');cx.imageSmoothingEnabled=true;cx.imageSmoothingQuality='high';cx.drawImage(im,0,0,w,h);
    if(im.close)try{im.close()}catch(e){}
    t.image=cv;t.needsUpdate=true}}}catch(e){console.warn('[BLD] texture',e)}
 t.anisotropy=anis;TQ.push(t);return t}
// couleur moyenne d'une texture (pour les objets « sans texture » : 1 matériau par couleur = très peu d'appels de dessin)
let _acx=null;
function avgColor(t){try{const im=t&&t.image;if(!im||!im.width)return null;if(!_acx){const cv=document.createElement('canvas');cv.width=cv.height=16;_acx=cv.getContext('2d',{willReadFrequently:true})}
 _acx.clearRect(0,0,16,16);_acx.imageSmoothingQuality='high';_acx.drawImage(im,0,0,16,16);const d=_acx.getImageData(0,0,16,16).data;let R=0,G=0,Bl=0,n=0;
 for(let i=0;i<d.length;i+=4){if(d[i+3]<20)continue;R+=d[i];G+=d[i+1];Bl+=d[i+2];n++}return n?[R/n,G/n,Bl/n]:null}catch(e){return null}}
const FLAT=new Map();
function flatMat(a,col){let lin=false;try{lin=r.outputEncoding===T.sRGBEncoding}catch(e){}
 const f=v=>{v=Math.min(255,Math.max(0,v));return Math.min(255,Math.round(v/32)*32+16)/255},c=[f(a[0]),f(a[1]),f(a[2])];   // 8 niveaux par canal : les couleurs voisines partagent le même matériau
 if(lin)for(let i=0;i<3;i++)c[i]=Math.pow(c[i],2.2);
 if(col){c[0]*=col.r;c[1]*=col.g;c[2]*=col.b}
 const k=c.map(v=>Math.round(v*40)).join(',');if(FLAT.has(k))return FLAT.get(k);
 const m=new T.MeshLambertMaterial({color:new T.Color(c[0],c[1],c[2])});m.emissive=m.color.clone();m.emissiveIntensity=.22;FLAT.set(k,m);return m}
const CONV=new Map();
function lam(m){
 if(!m)return M.wood;if(CONV.has(m))return CONV.get(m);let o=m;
 if(!(m.isMeshLambertMaterial||m.isMeshBasicMaterial)){
  if(CUR===0&&m.map&&!m.transparent&&!m.alphaTest&&!m.emissiveMap){const a=avgColor(m.map);if(a){o=flatMat(a,m.color);CONV.set(m,o);return o}}
  const mx=CUR||128;
  o=new T.MeshLambertMaterial({color:m.color?m.color.clone():new T.Color(0xcccccc),map:m.map?shrink(m.map,mx):null,side:m.side,transparent:!!m.transparent,opacity:m.opacity==null?1:m.opacity,alphaTest:m.alphaTest||0,vertexColors:!!m.vertexColors});
  if(m.emissiveMap){o.emissiveMap=shrink(m.emissiveMap,mx);o.emissive=m.emissive?m.emissive.clone():new T.Color(0xffffff);o.emissiveIntensity=m.emissiveIntensity==null?1:m.emissiveIntensity}
  else if(m.map){o.emissive=new T.Color(0xffffff);o.emissiveMap=o.map;o.emissiveIntensity=.22}
  else{o.emissive=(m.color?m.color.clone():new T.Color(0x888888));o.emissiveIntensity=.22}
  o.name=m.name||''}
 CONV.set(m,o);return o}
function glow(root,k){
 try{anis=Math.min(2,r.capabilities.getMaxAnisotropy())}catch(e){}
 CUR=CFG.tex[k]==null?256:CFG.tex[k];
 root.traverse(o=>{if(!o.isMesh)return;o.material=Array.isArray(o.material)?o.material.map(lam):lam(o.material)})}

/* ---------- chargement des modèles : un fichier à la fois, avec 2 adresses possibles et un délai maximum ---------- */
let MP=null;
function loadOne(k){return new Promise(res=>{
 const GLd=typeof loader!=='undefined'?loader:new T.GLTFLoader(),urls=CFG.bases.map(b=>b+CFG.files[k]);let done=false;
 const fin=v=>{if(!done){done=true;clearTimeout(tm);res(v)}};
 const tm=setTimeout(()=>{console.warn('[BLD] trop long',k);fin(null)},CFG.loadTimeout);
 const next=()=>{const u=urls.shift();if(!u){console.warn('[BLD] modèle introuvable',k);fin(null);return}
  try{GLd.load(u,g=>{try{glow(g.scene,k)}catch(e){console.warn('[BLD] matériaux',k,e)}fin(g.scene)},undefined,()=>next())}catch(e){next()}};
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
// le pack rétro est un CATALOGUE (141 objets posés à plat sur 2 zones) : on en extrait des ensembles cohérents par zone de coordonnées
function retroUnits(root){root.updateWorldMatrix(true,true);let n=root;while(n.children.length===1&&!n.children[0].isMesh)n=n.children[0];
 const bx=new T.Box3(),v=new T.Vector3(),sz=new T.Vector3(),info=[];
 n.children.slice().forEach(k=>{bx.setFromObject(k);if(bx.isEmpty())return;bx.getSize(sz);if(Math.max(sz.x,sz.z)>8)return;bx.getCenter(v);info.push({k,x:v.x,z:v.z})});   // > 8 m : le grand plan de sol du pack
 const take=(x0,x1,z0,z1)=>{const sel=info.filter(o=>!o.used&&o.x>=x0&&o.x<=x1&&o.z>=z0&&o.z<=z1);if(!sel.length)return null;const g=new T.Group();sel.forEach(o=>{o.used=1;g.attach(o.k)});return g};
 return{cubicle:take(3.3,7,2.4,5.8),   // 2 postes complets avec cloisons, chaises, ordinateurs (≈ 3 × 3,5 m)
  printer1:take(-.6,.5,-3.2,-2),printer2:take(-.6,.5,-2,-1),cooler:take(-.6,.6,-1,-.3),cabinet:take(-.6,.1,-.3,.15),desk:take(-.6,.9,.15,1.5),plant:take(1.7,2.3,1.6,2.1)}}
function freeModels(m){try{Object.keys(m).forEach(k=>{if(m[k])m[k].traverse(o=>{if(o.geometry)o.geometry.dispose()})})}catch(e){}MP=null}   // les modèles d'origine ne servent plus (tout est copié, fusionné)

function furnish(b,m){const W=b.W,D=b.D,t=CFG.T,FH=CFG.FH,PI=Math.PI,hx1=b.st.hx1,bk=[{},{}],walls=b.walls;
 walls.length=b.nW;USED=0;SKIP=0;
 [0,1].forEach(i=>{const g=b.f[i];g.children.slice().forEach(c=>{if(c.geometry)c.geometry.dispose();g.remove(c)})});
 const ch=m.chair&&prep(m.chair,{h:1.05,front:true}),pc=m.pc&&prep(m.pc,{w:1}),dk=m.desk&&prep(m.desk,{w:2.13});
 const chair=(k,x,y,z,r)=>ch?put(bk[k],ch,x,y,z,r,0,b,k):chairP(bk[k],x,y,z,r);
 const xa=hx1+.4,xb=W/2-t-.3;
 // niveau 0 : postes le long du mur du fond (bureau du GLB, ou bureau simple + écran + chaise), répartis régulièrement
 {const w=(dk?dk.sx:2.1)+.15,n=Math.max(0,Math.min(CFG.deskMax,Math.floor((xb-xa)/w))),st=n?(xb-xa)/n:0;
  for(let i=0;i<n;i++){const x=xa+st*(i+.5);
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
  if(tb){const tx=W/2-t-tb.sx/2-1.6,tz=.8;
  if(tbP)tableP(bk[1],tx,FH,tz,tb.sx,tb.sz,b);else put(bk[1],tb,tx,FH,tz,0,1,b,1);
  const n=Math.max(2,Math.floor(tb.sx/1.35));for(let i=0;i<n;i++){const o=(i-(n-1)/2)*1.35;chair(1,tx+o,FH,tz-tb.sz/2-.45,0);chair(1,tx+o,FH,tz+tb.sz/2+.45,PI)}
  chair(1,tx+tb.sx/2+.5,FH,tz,-PI/2);chair(1,tx-tb.sx/2-.5,FH,tz,PI/2)}
 // niveau 1 : pack rétro (cubicules, imprimantes, fontaine, classeurs…) le long du mur du fond ; sinon étagères simples
 if(m.retro){const U=retroUnits(m.retro),rec={};let cur=hx1+1;const end=W/2-t-.3,zr=-D/2+t+.05;
  for(const name of CFG.retroPlan){const g=U[name];if(!g)continue;const rc=rec[name]||(rec[name]=prep(g,{k:1}));if(cur+rc.sx>end)continue;
   put(bk[1],rc,cur+rc.sx/2,FH,zr+rc.sz/2,0,1,b,1);cur+=rc.sx+.35}}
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
