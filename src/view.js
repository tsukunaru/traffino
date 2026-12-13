import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { BALANCE as B, TRAM, FAIR, VEHICLES, COSMETICS, SCHOOL_PATH, SAILINGS } from './config.js';
import { rotate, indicator } from './routes.js';
import { PALETTE as P, SKY, OFFICER_POST, lightPhase, drawTram, tramParts, vehicleParts, buildCity, drawPortCrane, animateCity, sidewalkWalker } from './art.js';

import { figureParts, joints, residents, residentAt, classmates, belongings, outerwear, roadWorker, paintUniform } from './figures.js';

import { insideWorkZone } from './highway.js';
import { drawRoadSite, drawHazards, drawImpactRoutes, drawSignalPaddle } from './incidents.js';

const carPaint=[VEHICLES.car.color,0x699eab,0xeccfad,0x88aa80,0xa08397,0x526783];
// Orthographic framing: orbit radius, camera height and height of the point in focus.
const framing={
  officer:[3.4,3.18,1.78],street:[8.5,6.9,1.28],crewFocus:[8.5,6.9,1.28],tram:[8.5,4.65,1.28],
  incident:[11,9,1.3],replay:[44,32.1,1.3],quay:[16,14,2.4],post:[46,34,2.5],
  wheel:[25,15,7.68],platform:[13,10.3,1.28],square:[23,15,5.25],lighthouse:[19,13,3.68]
};
const busStop={x:3.37,z:-FAIR.stop},square={x:-16,z:-14};

export class CityView {
  constructor(host,map,career={learned:[],certified:[]}) {
    this.postSkills=new Set([...career.learned,...career.certified]);
    this.postGrade=career.certified.length;
    this.host=host;this.map=map;this.scene=new THREE.Scene();this.streetTarget=new THREE.Vector3();
    this.reducedMotion=matchMedia('(prefers-reduced-motion: reduce)').matches;
    this.renderer=new THREE.WebGLRenderer({antialias:true,alpha:true,powerPreference:'high-performance'});
    this.renderer.outputColorSpace=THREE.SRGBColorSpace;this.renderer.toneMapping=THREE.ACESFilmicToneMapping;this.renderer.toneMappingExposure=1.06;this.renderer.shadowMap.enabled=true;this.renderer.shadowMap.type=THREE.PCFSoftShadowMap;
    this.canvas=this.renderer.domElement;host.append(this.canvas);this.camera=new THREE.OrthographicCamera(-40,40,30,-30,.1,200);
    this.baseAngle=0;this.cameraAngle=.42;this.zoom=1;this.currentZoom=1;this.up=new THREE.Vector3(0,1,0);
    this.scratch=new THREE.Object3D();this.carRoot=new THREE.Object3D();this.matrix=new THREE.Matrix4();this.projected=new THREE.Vector3();this.roadRay=new THREE.Raycaster();this.roadPlane=new THREE.Plane(this.up,-.22);this.color=new THREE.Color();this.skyColor=new THREE.Color();this.floorColor=new THREE.Color();this.sunColor=new THREE.Color();
    this.geometry={cone:new THREE.ConeGeometry(.5,1,8),box:new RoundedBoxGeometry(1,1,1,1,.08),sphere:new THREE.IcosahedronGeometry(.5,1),cylinder:new THREE.CylinderGeometry(.5,.5,1,10),torus:new THREE.TorusGeometry(.35,.10,8,12),plane:new THREE.PlaneGeometry(1,1)};this.materials=new Map();
    const silhouette=new THREE.Shape();
    silhouette.moveTo(-.5,-.46);silhouette.lineTo(.5,-.46);silhouette.lineTo(.48,-.22);silhouette.lineTo(.29,.45);
    silhouette.quadraticCurveTo(.25,.50,.17,.50);silhouette.lineTo(-.25,.50);silhouette.lineTo(-.46,.06);silhouette.closePath();
    this.geometry.cab=new THREE.ExtrudeGeometry(silhouette,{depth:.92,bevelEnabled:true,bevelSegments:2,bevelSize:.032,bevelThickness:.034,curveSegments:3}).translate(0,0,-.46).rotateY(-Math.PI/2);
    this.windowMaterial=new THREE.MeshStandardMaterial({color:0x665363,roughness:.55,emissive:0xffc777,emissiveIntensity:0});this.lampMaterial=new THREE.MeshStandardMaterial({color:P.cream,emissive:0xffce84,emissiveIntensity:0});
    this.quietWindowMaterial=this.windowMaterial.clone();
    this.crossingLampMaterial=new THREE.MeshStandardMaterial({color:0xe9a839,emissive:0xffae33,emissiveIntensity:0});
    this.redSignal=new THREE.MeshStandardMaterial({color:0xe58972,emissive:0xff604f});
    this.greenSignal=new THREE.MeshStandardMaterial({color:0x9cdda2,emissive:0x61ff99});
    this.shopWindowMaterial=new THREE.MeshStandardMaterial({color:0x54899a,roughness:.4,emissive:0xffc983,emissiveIntensity:0});
    this.simpleBox=new THREE.BoxGeometry(1,1,1);
    this.hemi=new THREE.HemisphereLight(0xffecd6,0x988bb1,2.1);this.scene.add(this.hemi);
    this.sun=new THREE.DirectionalLight(0xffdfa7,2.6);this.sun.castShadow=true;this.sun.shadow.mapSize.set(1024,1024);Object.assign(this.sun.shadow.camera,{left:-39,right:39,top:39,bottom:-39,near:1,far:140});this.sun.shadow.bias=-.0003;this.sun.shadow.normalBias=.08;this.sun.shadow.radius=3;this.scene.add(this.sun);
    this.fill=new THREE.DirectionalLight(0xa9d8ed,.55);this.fill.position.set(25,18,-20);this.scene.add(this.fill);
    this.beaconLight=new THREE.PointLight(0xffffff,0,6);
    this.postLight=new THREE.PointLight(0xffd294,0,8);
    this.postLight.position.set(OFFICER_POST.x-.9,5.25,OFFICER_POST.z-1.6);
    this.scene.add(this.beaconLight,this.postLight);
    this.figureMaterial=new THREE.MeshStandardMaterial({vertexColors:true,roughness:.76});
    this.figureMaterial.onBeforeCompile=shader=>{
      shader.vertexShader=`attribute float fabric;
#ifdef USE_INSTANCING
attribute float flex;
vec2 bendYZ(vec2 v,float angle){float c=cos(angle),s=sin(angle);return vec2(c*v.x-s*v.y,s*v.x+c*v.y);}
#endif
`+shader.vertexShader.replace('#include <beginnormal_vertex>',`#include <beginnormal_vertex>
#ifdef USE_INSTANCING
  float bend=flex*smoothstep(.205,.34,-position.y);
  objectNormal.yz=bendYZ(objectNormal.yz,bend);
#endif`).replace('#include <begin_vertex>',`#include <begin_vertex>
#ifdef USE_INSTANCING
  transformed.yz=bendYZ(transformed.yz+vec2(.265,0.),bend)-vec2(.265,0.);
  if(fabric < -1.) transformed.y += (fabric+2.) * flex;
#endif`).replace('#include <color_vertex>',
        '#include <color_vertex>\n#if defined(USE_INSTANCING_COLOR) && defined(USE_COLOR)\n vColor.xyz = fabric>0.0 ? instanceColor.xyz*fabric : color.xyz;\n#endif');
    };
    this.officerParts=figureParts('officer');
    this.environment=new THREE.Group();this.scene.add(this.environment);this.buildEnvironment();
    const sidewall=new THREE.Shape();
    sidewall.moveTo(-.50,-.35);sidewall.quadraticCurveTo(-.50,-.48,-.446,-.49);
    for(const axle of [-.31,.31]){
      sidewall.lineTo(axle-.117,-.49);sidewall.bezierCurveTo(axle-.114,.23,axle+.114,.23,axle+.117,-.49);
    }
    sidewall.lineTo(.466,-.49);sidewall.quadraticCurveTo(.512,-.43,.498,.11);
    sidewall.quadraticCurveTo(.487,.36,.363,.408);sidewall.lineTo(.14,.474);
    sidewall.lineTo(-.32,.48);sidewall.quadraticCurveTo(-.50,.45,-.50,.21);sidewall.closePath();
    this.geometry.chassis=new THREE.ExtrudeGeometry(sidewall,{depth:.91,bevelEnabled:true,bevelSize:.034,bevelThickness:.036,bevelSegments:2,curveSegments:6}).translate(0,0,-.455).rotateY(-Math.PI/2);
    const fleet=B.capacity+2; // The highway adds two wrecks outside the traffic pool.
    this.chassis=this.instances(fleet,'chassis');
    this.models=Object.fromEntries(Object.keys(VEHICLES).map(kind=>[kind,vehicleParts(kind)]));
    this.dutyModels={...this.models,tram:tramParts(),tourist:vehicleParts('tourist',true),truck:vehicleParts('truck',true),schoolbus:vehicleParts('schoolbus',true)};
    this.cars=this.instances(fleet*58,'box');this.cabs=this.instances(fleet,'cab');
    // Cones and the recovery truck share the wheel batch; the school bell uses one hub.
    this.wheels=this.instances(fleet*4+25,'cylinder');this.hubs=this.instances(fleet*4+1,'cylinder');
    this.lights=this.instances(fleet*13+88,'box',new THREE.MeshBasicMaterial({toneMapped:false}));this.lights.castShadow=false;
    this.figureStyles=[...residents.keys(),'worker'];
    this.residentModels=this.figureStyles.map(style=>figureParts(style));
    this.crowd=this.residentModels.map(parts=>Object.fromEntries(Object.entries(parts).map(([joint,geometry])=>{
      geometry.setAttribute('flex',new THREE.InstancedBufferAttribute(new Float32Array(B.pedestrianCapacity+40),1).setUsage(THREE.DynamicDrawUsage));
      const batch=new THREE.InstancedMesh(geometry,this.figureMaterial,B.pedestrianCapacity+40);
      batch.frustumCulled=false;batch.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
      batch.castShadow=true;batch.receiveShadow=joint!=='head';batch.count=0;this.scene.add(batch);return [joint,batch];
    })));
    const wardrobeMaterial=new THREE.MeshStandardMaterial({vertexColors:true,roughness:.82});
    const wardrobeBatches=make=>Array.from({length:6},(_,kit)=>{
      const batch=new THREE.InstancedMesh(make(kit),wardrobeMaterial,B.pedestrianCapacity+40);
      batch.count=0;batch.frustumCulled=false;batch.castShadow=true;this.scene.add(batch);return batch;
    });
    this.luggage=wardrobeBatches(belongings);this.garments=wardrobeBatches(outerwear);
    this.crowdBatches=[...this.crowd.flatMap(rig=>Object.values(rig)),...this.luggage,...this.garments];const glow=this.radialTexture();
    // ponytail: pooled light decals do not light nearby geometry; use clustered lights only if that becomes necessary.
    this.contact=this.instances(B.pedestrianCapacity+48,'plane',new THREE.MeshBasicMaterial({map:glow,transparent:true,color:0x47312a,opacity:.54,depthWrite:false}));
    this.contact.castShadow=this.contact.receiveShadow=false;
    this.lightPools=this.instances(28+fleet*5,'plane',new THREE.MeshBasicMaterial({map:glow,transparent:true,opacity:0,depthWrite:false,blending:THREE.AdditiveBlending}));this.lightPools.castShadow=false;
    this.beams=this.instances(fleet*2,'plane',new THREE.MeshBasicMaterial({map:glow,color:0xffe4ad,transparent:true,opacity:0,depthWrite:false,blending:THREE.AdditiveBlending}));this.beams.castShadow=false;
    this.fumes=this.instances(fleet*4,'plane',new THREE.MeshBasicMaterial({map:glow,transparent:true,opacity:.85,depthWrite:false}));this.fumes.castShadow=this.fumes.receiveShadow=false;
    this.particles=this.instances(72+64,'sphere',new THREE.MeshBasicMaterial({toneMapped:false}));this.particles.castShadow=false;this.effects=Array.from({length:72},()=>({life:0}));this.effectIndex=0;
    this.motion=Array.from({length:fleet},()=>({serial:-1,speed:0,yaw:0,pitch:0,roll:0,wheel:0}));
    this.routeGroup=new THREE.Group();this.scene.add(this.routeGroup);this.routeLines=[];this.showRoutes=true;this.debugRoutes=false;this.shakeLeft=0;
    this.skyKeys=SKY.map(k=>({top:new THREE.Color(k[1]),bottom:new THREE.Color(k[2]),sun:new THREE.Color(k[3])}));this.phase={};this.lastSky=-1;this.qualityLevel='medium';
    if(globalThis.ResizeObserver){this.resizeObserver=new ResizeObserver(()=>this.resize());this.resizeObserver.observe(host);}else addEventListener('resize',()=>this.resize());this.resize();
    this.canvas.addEventListener('webglcontextlost',e=>{e.preventDefault();this.onContextLost?.();});this.canvas.addEventListener('webglcontextrestored',()=>location.reload());
  }
  material(color) {if(!this.materials.has(color))this.materials.set(color,new THREE.MeshStandardMaterial({color,roughness:.74}));return this.materials.get(color);}
  mesh(parent,kind,x,y,z,w,h,d,color,rx=0) {const m=new THREE.Mesh(this.geometry[kind],this.material(color));m.position.set(x,y,z);m.scale.set(w,h,d);m.rotation.x=rx;m.castShadow=true;m.receiveShadow=true;parent.add(m);return m;}
  box(parent,...args) {return this.mesh(parent,'box',...args);}
  sign(parent,text,x,y,z,w,h,color) {
    const canvas=document.createElement('canvas');canvas.width=512;canvas.height=128;const c=canvas.getContext('2d');c.fillStyle=color;c.font='900 90px Arial';c.textAlign='center';c.textBaseline='middle';c.shadowColor='#684c4c';c.shadowOffsetY=5;c.fillText(text,256,66,490);
    const texture=new THREE.CanvasTexture(canvas);texture.colorSpace=THREE.SRGBColorSpace;const m=new THREE.Mesh(this.geometry.plane,new THREE.MeshBasicMaterial({map:texture,transparent:true,side:THREE.DoubleSide,toneMapped:false}));m.position.set(x,y,z);m.scale.set(w,h,1);parent.add(m);
  }
  radialTexture() {const c=document.createElement('canvas');c.width=c.height=64;const x=c.getContext('2d'),g=x.createRadialGradient(32,32,0,32,32,32);g.addColorStop(0,'rgba(255,255,255,.65)');g.addColorStop(.4,'rgba(255,255,255,.2)');g.addColorStop(1,'rgba(255,255,255,0)');x.fillStyle=g;x.fillRect(0,0,64,64);return new THREE.CanvasTexture(c);}
  instances(count,kind='box',material) {const m=new THREE.InstancedMesh(this.geometry[kind],material??new THREE.MeshStandardMaterial({roughness:.72}),count);m.instanceMatrix.setUsage(THREE.DynamicDrawUsage);m.castShadow=true;m.receiveShadow=true;m.frustumCulled=false;m.count=0;this.scene.add(m);return m;}
  instance(mesh,x,y,z,w,h,l,color,rx=0,ry=0,rz=0,parentMatrix=null) {const o=this.scratch;o.position.set(x,y,z);o.rotation.set(rx,ry,rz);o.scale.set(w,h,l);o.updateMatrix();if(parentMatrix)this.matrix.multiplyMatrices(parentMatrix,o.matrix);else this.matrix.copy(o.matrix);const i=mesh.count++;mesh.setMatrixAt(i,this.matrix);if(color!==undefined)mesh.setColorAt(i,this.color.setHex(color));}
  buildEnvironment() {
    this.environment.traverse(o=>{if(o.isInstancedMesh)o.dispose();if(o.material?.map){o.material.map.dispose();o.material.dispose();}});this.environment.clear();this.city=new THREE.Group();this.environment.add(this.city);this.lampPositions=[];buildCity(this);
    const poleX=-this.map.width/2-.68,poleZ=-this.map.entry-1;
    this.signs=[];
    for(const d of this.map.directions??[0,1,2,3]){
      const mount=new THREE.Group(),lamps=new THREE.Group();
      mount.rotation.y=lamps.rotation.y=-d*Math.PI/2;
      this.city.add(mount);this.environment.add(lamps);
      this.mesh(mount,'cylinder',poleX,1.43,poleZ,.18,2.5,.18,P.ink);
      this.box(mount,poleX,2.67,poleZ,.72,1.08,.5,P.ink);
      this.signs[d]={
        red:this.mesh(lamps,'cylinder',poleX,2.91,poleZ,.38,.57,.38,0xe58972,Math.PI/2),
        green:this.mesh(lamps,'cylinder',poleX,2.45,poleZ,.38,.57,.38,0x354c48,Math.PI/2),
        line:this.box(lamps,-this.map.lane,.23,-this.map.entry-1.97,this.map.width/2-.4,.025,.15,0xe58972)
      };
    }
    // Static facade detail is batched once per district; shared materials also drive window lighting.
    this.city.updateMatrixWorld(true);
    const batches=new Map(),labels=[],standard=new Set(this.materials.values()),plain=this.material(0xffffff);
    this.city.traverse(o=>{
      if(!o.isMesh)return;
      if(o.material.map){o.matrix.copy(o.matrixWorld);o.matrixAutoUpdate=false;labels.push(o);return;}
      const painted=standard.has(o.material), material=painted?plain:o.material, key=o.geometry.uuid+material.uuid;
      if(!batches.has(key))batches.set(key,{geometry:o.geometry,material,items:[],painted});
      batches.get(key).items.push(o);
    });
    this.city.clear();this.movingScenery=[];this.swayBatches=new Set();this.lastBreeze=null;
    for(const b of batches.values()){
      const m=new THREE.InstancedMesh(b.geometry,b.material,b.items.length);
      b.items.forEach((o,i)=>{
        m.setMatrixAt(i,o.matrixWorld);if(b.painted)m.setColorAt(i,o.material.color);
        const {wind,bob,ripple}=o.userData;
        if(wind===undefined&&!bob&&ripple===undefined)return;
        const [x,y,z]=o.matrixWorld.elements.slice(12);
        this.movingScenery.push({batch:m,index:i,x,y,z,wind,bob,ripple});
        this.swayBatches.add(m);
      });
      m.castShadow=m.receiveShadow=true;this.city.add(m);
    }
    for(const label of labels)this.city.add(label);
    this.neonSigns=labels;this.neonHalo=new THREE.Sprite(new THREE.SpriteMaterial({map:this.radialTexture(),color:0xffce83,transparent:true,opacity:0,depthWrite:false,blending:THREE.AdditiveBlending}));this.neonHalo.position.set(-17.5,6.9,17.8);this.neonHalo.scale.set(6,5,1);this.environment.add(this.neonHalo);
    this.character=new THREE.Group();this.character.position.set(OFFICER_POST.x,this.map.id==='highway'?.24:.27,OFFICER_POST.z);this.character.scale.setScalar(1.56);this.environment.add(this.character);
    this.heroBody=new THREE.Group();this.character.add(this.heroBody);
    const limbs=this.uniformLimbs={};this.lastUniform=null;
    for(const [joint,geometry] of Object.entries(this.officerParts)){
      const m=new THREE.Mesh(geometry,this.figureMaterial);m.position.set(...joints[joint]);m.castShadow=m.receiveShadow=true;
      this.heroBody.add(m);limbs[joint]=m;
    }
    this.face=limbs.head;this.face.receiveShadow=false;this.boots=[limbs.leftLeg,limbs.rightLeg];this.arm=limbs.leftArm;this.batonArm=limbs.rightArm;
    this.heroState='idle';this.heroUntil=0;this.heroFacing=-2.48;this.heroAngle=-2.48;
    this.eventBarrier=new THREE.Group();this.environment.add(this.eventBarrier);this.box(this.eventBarrier,0,.72,0,3.4,.65,.2,P.cream);for(let i=0;i<5;i++){const stripe=this.box(this.eventBarrier,-1.25+i*.62,.72,.12,.27,.65,.04,0xdb8e5f);stripe.rotation.z=-.4;}for(const x of [-1.25,1.25])this.box(this.eventBarrier,x,.34,0,.18,.65,.6,P.ink);this.eventBarrier.visible=false;

  }
  setMap(map,career) {
    let rebuild=this.map.id!==map.id||this.map.lift!==map.lift;
    if (career) {
      const skills=new Set([...career.learned,...career.certified]);
      rebuild=rebuild || this.postGrade!==career.certified.length || skills.size!==this.postSkills.size || [...skills].some(id=>!this.postSkills.has(id));
      this.postSkills=skills;this.postGrade=career.certified.length;
    }
    this.map=map;
    if(rebuild){this.buildEnvironment();this.quality(this.qualityLevel);}else this.resize();
  }
  vehiclePreviews(kinds=Object.keys(this.models),onDuty=false) {
    const models=onDuty?this.dutyModels:this.models;
    const images=onDuty?(this.dutyPreviews??={}):(this.previews??={}),missing=kinds.filter(kind=>!images[kind]);if(!missing.length)return images;
    const renderer=this.renderer,ratio=renderer.getPixelRatio(),scene=new THREE.Scene(),camera=new THREE.OrthographicCamera(-3.3,3.3,2.475,-2.475,.1,50);
    camera.position.set(7,5.8,9);camera.lookAt(0,.8,0);scene.add(new THREE.HemisphereLight(0xfff1d8,0x8b90b4,2));const sun=new THREE.DirectionalLight(0xffe1b8,2.8);sun.position.set(-4,8,6);scene.add(sun);
    const model=new THREE.Group();scene.add(model);
    try {renderer.setPixelRatio(1);renderer.setSize(240,180,false);
      for(const kind of missing){const parts=models[kind];model.clear();for(const p of parts)this.mesh(model,p.shape??'box',p.x,p.y,p.z,p.sx,p.sy,p.sz,p.color).rotation.set(p.rx??0,p.yaw??0,p.rz??0);const v=kind==='tram'?TRAM:VEHICLES[kind];for(const side of [-1,1])for(const end of [-1,1]){const wheel=this.mesh(model,'cylinder',side*v.width*.49,.31,end*v.length*.30,.62,.20,.62,0x39404c);wheel.rotation.z=Math.PI/2;}
        camera.zoom=Math.min(2.2,6.1/Math.max(v.length,v.width*1.9));camera.updateProjectionMatrix();
        renderer.render(scene,camera);images[kind]=this.canvas.toDataURL('image/png');}
    }finally {renderer.setPixelRatio(ratio);renderer.setSize(this.width,this.height);renderer.renderLists.dispose();}
    return images;
  }
  bind(game) {
    this.schoolDoorAngle=0;
    this.dirty=true;this.lastDelivery=-10;this.boundGame=game;this.lastSimTime=game.time;this.heroUntil=0;this.heroState='idle';this.cameraImpulse=0;this.shakeLeft=0;for(const m of this.motion)m.serial=-1;for(const e of this.effects)e.life=0;
    this.routeGroup.traverse(o=>{o.geometry?.dispose();o.material?.dispose();});this.routeGroup.clear();this.routeLines=[];
    for(const r of game.routes){const geometry=new THREE.BufferGeometry().setFromPoints(r.points.map(p=>new THREE.Vector3(p.x,.235,p.z)));const line=new THREE.Line(geometry,new THREE.LineDashedMaterial({color:[0xffdf97,0x9cdeee,0xe9a995,0xc7b6eb][r.direction],dashSize:.42,gapSize:.45,transparent:true,opacity:.50}));line.computeLineDistances();line.visible=false;this.routeGroup.add(line);this.routeLines.push(line);}
    if(__DEV__){this.debugMarkers=new THREE.Group();this.routeGroup.add(this.debugMarkers);const dots=(pts,color,size)=>this.debugMarkers.add(new THREE.Points(new THREE.BufferGeometry().setFromPoints(pts),new THREE.PointsMaterial({color,size,depthTest:false})));
      dots(game.routes.flatMap(r=>r.points.filter((_,i)=>i%8===0).map(p=>new THREE.Vector3(p.x,.32,p.z))),0xffffff,.25);dots(game.routes.map(r=>new THREE.Vector3(r.points[0].x,.3,r.points[0].z)),0x48e099,.9);dots(game.routes.map(r=>new THREE.Vector3(r.points.at(-1).x,.3,r.points.at(-1).z)),0xed6371,.9);
      const pts=[];for(const a of game.routes)for(const b of game.routes)if(a.id<b.id&&a.direction!==b.direction)for(let i=2;i<a.points.length-2;i+=5)for(let j=2;j<b.points.length-2;j+=5){const p=a.points[i],q=b.points[j];if(Math.hypot(p.x-q.x,p.z-q.z)<.6)pts.push(new THREE.Vector3(p.x,.32,p.z));}dots(pts,0xf270a6,.55);this.debugMarkers.visible=false;}
  }
  quality(level) {this.qualityLevel=level;
    if(level==='low')this.lowResidents??=this.figureStyles.map(style=>figureParts(style,true));
    const models=level==='low'?this.lowResidents:this.residentModels;
    this.crowd.forEach((rig,i)=>{for(const joint in rig){const geo=models[i][joint];if(!geo.hasAttribute('flex'))geo.setAttribute('flex',rig[joint].geometry.getAttribute('flex'));rig[joint].geometry=geo;}});this.scene.traverse(o=>{if(o.geometry===this.geometry.box||o.geometry===this.simpleBox)o.geometry=level==='low'?this.simpleBox:this.geometry.box;});this.renderer.setPixelRatio(Math.min(devicePixelRatio||1,{low:1,medium:1.5,high:2}[level]));this.renderer.shadowMap.enabled=level!=='low';const size=level==='high'?2048:1024;if(this.sun.shadow.mapSize.x!==size){this.sun.shadow.map?.dispose();this.sun.shadow.map=null;this.sun.shadow.mapSize.set(size,size);}this.resize();}
  resize() {this.dirty=true;const w=this.host.clientWidth,h=this.host.clientHeight;if(!w||!h)return;this.width=w;this.height=h;this.renderer.setSize(w,h);this.setProjection();}
  setProjection() {const a=this.width/this.height,span=this.previewBridge?Math.max(31,43/a):Math.max(this.map.id==='fair'&&!this.photoSubject?58:53,(this.map.lift&&a<1?68:this.map.extent*2+21)/a)/this.currentZoom;this.camera.left=-span*a/2;this.camera.right=span*a/2;this.camera.top=span*(this.previewBridge?.273:.5);this.camera.bottom=this.camera.top-span;this.camera.updateProjectionMatrix();}
  project(x,z,y=0) {this.projected.set(x,y,z).project(this.camera);return {x:(this.projected.x*.5+.5)*this.width,y:(-.5*this.projected.y+.5)*this.height};}
  streetAt(x,y,game,touch=false) {
    const option=game.detourOption(),radius=touch?22:14;
    const near=(p,r=radius)=>Math.hypot(p.x-x,p.y-y)<=r;
    if(game.tram?.phase==='calling'){
      this.roadRay.setFromCamera({x:2*x/this.width-1,y:1-2*y/this.height},this.camera);
      const {z}=game.tram;
      if(near(this.project(0,z,3.85),radius*1.15))return {type:'tram'};
      const box=this.tramBounds??=new THREE.Box3();
      box.min.set(-.91,.24,z-TRAM.length/2);box.max.set(.91,2.85,z+TRAM.length/2);
      if(this.roadRay.ray.intersectsBox(box))return {type:'tram'};
    }
    if(game.highway?.calling){
      for(const dx of [-2.7,0,2.7])for(const y of [.65,2.45,4.7])
        if(near(this.project(game.highway.x+dx,game.highway.z,y),Math.max(radius,this.width/(this.camera.right-this.camera.left)*1.85)))return {type:'lift'};
    }
    if(option&&near(this.project(option.car.x,option.car.z,1.1),Math.max(radius,this.width/(this.camera.right-this.camera.left)*1.5))){
      return {type:'detour',direction:option.car.serial};
    }
    // Test the people and their zebra before the much larger road surface.
    for(const d of game.directions)if(near(this.crossingPoint(d))&&(game.waitingPeople[d]||game.crossingOccupied(d)))return {type:'pedestrian',direction:d};
    for(const d of game.directions)if(near(this.roadPoint(d),touch?22:17))return {type:'toggle',direction:d};
    this.roadRay.setFromCamera({x:2*x/this.width-1,y:1-2*y/this.height},this.camera);
    const hit=this.roadRay.ray.intersectPlane(this.roadPlane,this.projected);
    if(!hit)return;
    for(const d of game.directions){
      const lane=rotate(hit.x,hit.z,(4-d)%4);
      if(Math.abs(lane.z+this.map.entry+.8)<1.2&&Math.abs(lane.x)<5.5&&(game.waitingPeople[d]||game.crossingOccupied(d)))return {type:'pedestrian',direction:d};
      if(Math.abs(lane.x)<=this.map.width/2+(touch?1.5:.4)&&lane.z>=-this.map.extent-1&&lane.z<=-this.map.entry)return {type:'toggle',direction:d};
    }
    if(Math.hypot(hit.x,hit.z)<this.map.entry*.84||near(this.project(0,0,.22)))return {type:'stopAll'};
  }
  roadPoint(direction) {const p=rotate(-this.map.width/2-2.1,-this.map.entry-8.5,direction);return this.project(p.x,p.z,.4);}
  crossingPoint(direction) {const p=rotate(-this.map.width/2-1.6,-this.map.entry-.8,direction);return this.project(p.x,p.z,1.7);}
  sweep(start,dx,dy,directions){
    const center=this.project(0,0),length=Math.hypot(dx,dy);
    let best=.52,command;
    // Follow the projected axis, including the perspective of the two-bank bridge.
    for(const d of directions){
      if(start?.type==='toggle'&&start.direction!==d)continue;
      const axis=rotate(0,-10,d),p=this.project(axis.x,axis.z);
      const x=p.x-center.x,y=p.y-center.y;
      const dot=(x*dx+y*dy)/(Math.hypot(x,y)*length);
      const score=start?.type==='toggle'?Math.abs(dot):dot;
      if(score>best){
        best=score;
        command={type:start?.type==='toggle'&&dot>0?'close':'direct',direction:d};
      }
    }
    return command;
  }
  guideTraffic(game){
    const {entry,lane,width,extent}=this.map,aim=this.aim;
    for(const d of game.directions){
      const yaw=-d*Math.PI/2,focused=aim?.direction===d;
      const paint=(x,z,w,l,color,angle=0)=>{
        const p=rotate(x,z,d,this.paintPoint??={});
        this.instance(this.lights,p.x,.255,p.z,w,.018,l,color,0,yaw+angle);
      };
      if(game.waitingPeople[d]){
        const selected=focused&&aim.type==='pedestrian';
        for(const offset of [-.67,.67])paint(0,-entry-.8+offset,width,selected?.18:.08,selected?0xffef99:0xffba57);
      }
      const pending=game.greenQueued(d),open=game.signals[d];
      const preview=focused&&aim.type!=='pedestrian'&&aim.type!=='detour';
      const closing=aim?.type==='stopAll'||aim?.type==='direct'&&!focused&&(open||pending)
        ||preview&&(aim.type==='close'||aim.type==='toggle'&&(open||pending));
      const guided=preview||!aim&&this.lesson===d;
      const color=closing?0xff7656:guided?0xffe682:pending?0xffb543:open?0x71ffba:0xff7963;
      const z=-entry-2;
      paint(-lane,z,width/2-.28,closing||guided?.44:.25,color);
      if(guided||open||pending||closing){
        const length=extent-entry-3;
        for(const edge of [-width/2+.18,-.21])paint(edge,z-length/2,guided?.17:.09,length,color);
      }
      if(closing)paint(-lane,z-1,width/2-.28,.32,color);
      else if(guided||open){
        const shift=this.reducedMotion?0:(game.time*3)%2;
        for(const side of [-1,1])for(let n=0;n<2;n++)paint(-lane+side*.51,z-7.5-n*2+shift,1.35,.27,color,side*.66);
      }
    }
  }
  burst(x,z,color=0xffd780,count=9) {if(this.qualityLevel==='low')count=Math.min(count,4);for(let i=0;i<count;i++){const p=this.effects[this.effectIndex++%this.effects.length],a=i*2.399+this.effectIndex;Object.assign(p,{x,z,y:.6,life:.7+i%3*.09,vx:Math.sin(a)*(1+i%3),vz:Math.cos(a)*(1+i%3),vy:1.6+i%3*.55,color,size:.12+i%3*.05});}}
  event(name,data={}) {
    const now=this.boundGame?.time??0;
    if(name==='directionOpened'||name==='directionClosed'){this.heroState=name==='directionOpened'?'go':'stop';const lead=this.boundGame?.lanes[data.direction]?.find(car=>car.active&&!car.committed);
      const approach=lead??rotate(-this.map.lane,-this.map.entry-4,data.direction);
      this.heroFacing=Math.atan2(approach.x-this.character.position.x,approach.z-this.character.position.z);
      this.heroStart=now;this.heroUntil=now+1.32;const p=rotate(-this.map.lane,-this.map.entry-2,data.direction);this.burst(p.x,p.z,name==='directionOpened'?0xaad8a3:0xf2b08c,5);}
    if(name==='danger'){this.heroState=data.active?'danger':'relief';this.heroUntil=now+.8;}
    if(name==='collision'){this.impact=data;this.heroState='collision';this.heroUntil=now+1.2;this.burst(data.x,data.z,0xffdc9a,16);}
    if(name==='highFlow'&&now>(this.lastCelebration??-10)+5){this.lastCelebration=now;this.heroState='celebrate';this.heroUntil=now+1.1;this.burst(5.25,5.65,0xffda75,9);}
    if(name==='classArrived'||name==='orderDelivered'&&!VEHICLES[data.kind].emergencyPriority)this.lastDelivery=now;
    if(name==='emergency')this.burst(data.x,data.z,0xbadfec,10);
    if(name==='pedestriansStarted'){const p=rotate(0,-this.map.entry-.8,data.direction);this.burst(p.x,p.z,0xa4d7bc,6);}
    if(name==='pedestrianPassed')this.burst(data.x,data.z,0xb3ddb0,3);
    if(name==='jamResolved'){const p=rotate(-this.map.lane,-this.map.entry-2,data.direction);this.burst(p.x,p.z,0xaad8a3,7);this.heroState='relief';this.heroUntil=now+.7;}
    if(name==='emergency'||name==='highFlow')this.cameraImpulse=name==='emergency'?.012:.006;
    if(name==='reward'||name==='unlock'||name==='circuitComplete'){this.heroState='celebrate';this.heroUntil=now+1.3;this.burst(5.25,5.65,0xffd978,15);}
  }
  person(x,z,id,time,walking,angle=0,activity=null,pupil=null) {
    const working=activity==='drill';
    const waving=activity==='waveThrough',signaler=waving||activity==='holdTraffic';
    const outfit=pupil??(activity==='drive'?residentAt(40):id>=0?residentAt(id,this.boundGame?.seed):null);
    const style=outfit?.style??residents.length,rig=this.crowd[style],look=residents[style]??roadWorker;
    const rider=activity==='ride'||activity==='drive',size=rider?.72:pupil?.size??look.size;
    const phase=time*(pupil||style===3?7.7:style===11?4.5:5.8)*(outfit?.stride??1)+id*2.3;
    const swing=walking?Math.sin(phase)*(style===11?.31:.49)*Number(walking):0;
    const blink=this.qualityLevel==='low'?0:Math.max(0,1-Math.abs((time+Math.abs(id)*.635)%(3.34+style*.105)-1.77)/.11)*.96;
    const onLanding=this.map.id==='harbor'&&x>21.3&&id<0;
    const edge=Math.min(Math.abs(x),Math.abs(z))-this.map.width/2;
    const ground=activity==='drive'?.48:rider?.63:pupil&&z< -14?.34+Math.min(.12,(-14-z)*.06):onLanding?.27:this.map.id==='highway'?.21:
      .204+.116*THREE.MathUtils.smoothstep(edge,.03,.69);
    if(!rider)this.instance(this.contact,x,ground+(pupil&&edge>.7?.032:.009),z,1.21*size,.872*size,1,undefined,-Math.PI/2);
    this.carRoot.position.set(x,ground-.044*size+(walking?-(1-Math.cos(swing))*.57*size:Math.sin(time*2+id)*.009),z);
    this.carRoot.rotation.set(0,angle,walking?Math.sin(phase)*.03:0);this.carRoot.scale.set(size*(outfit?.build??1),size,size);
    this.carRoot.updateMatrix();
    for(const joint in rig){
      const [px,py,pz]=joints[joint],left=joint.startsWith('left'),leg=joint.endsWith('Leg');
      if(rider&&leg)continue;
      let rx=working&&joint.endsWith('Arm') ? -.82+Math.sin(time*14)*.07 : joint==='body'?0:leg?(left?swing:-swing):(left?-swing:swing)*.76-.12;
      if(activity==='guide'&&joint==='rightArm')rx=-2.30+Math.sin(time*4)*.24;
      if(signaler&&joint==='rightArm')rx=waving?-1.35+.32*Math.sin(time*3.2):-.92;
      if(waving&&joint==='leftArm')rx=-1.05-.51*Math.sin(time*3.2);
      const head=joint==='head', scan=walking?Math.sin(phase*.5)*.09:Math.sin(time*1.4+id)*.48;
      const lean=joint==='body'?(working?.16:style===11?.12:walking?.05:0):0;
      const bend=leg&&walking?.60*Number(walking)*Math.max(0,left?-Math.cos(phase):Math.cos(phase)):joint==='leftArm'?(working?-.58:-.25-(walking?.22*Math.max(0,-swing):0)):0;
      const mesh=pupil&&joint==='body'?this.crowd[3].body:rig[joint];
      mesh.geometry.attributes.flex.setX(mesh.count,head?blink:bend);
      const faceWidth=head&&outfit?.kit%2===1?.94:1, headHeight=head&&outfit?.kit%3===2?1.06:1;
      this.instance(mesh,px,py,pz,faceWidth,headHeight,1,outfit?.coat??look.coat,head?(working?.20:-.038+.067*Math.sin(time*1.94+id)):rx+lean,head?scan:0,
        head?Math.sin(phase*.5)*.032:joint==='body'?Math.sin(phase*.5)*.027:joint.endsWith('Arm')?(left?-1:1)*(.075+.035*Math.cos(phase)):0,this.carRoot.matrix);
      if(signaler&&joint==='rightArm'){
        const paddle=this.paddleRoot??=new THREE.Object3D();
        paddle.position.set(.047,-.49,.055).applyMatrix4(this.matrix);
        paddle.rotation.set(0,angle,waving?.17*Math.sin(time*3.2):-.06,'YXZ');
        paddle.updateMatrix();drawSignalPaddle(this,paddle.matrix,waving);
      }
      // Leave aprons, backpacks, the camera and medical kit exposed.
      if(outfit&&!pupil&&joint==='body'&&![2,3,4,7,8,10].includes(style))this.instance(this.garments[(outfit.kit+style)%6],px,py,pz,1,1,1,undefined,lean,0,Math.sin(phase*.5)*.027,this.carRoot.matrix);
      if(outfit&&!rider&&joint==='rightArm')this.instance(this.luggage[outfit.kit],px,py,pz,1,1,1,undefined,rx,0,.075+.035*Math.cos(phase),this.carRoot.matrix);
    }
  }
  render(game,dt,settings) {
    const step=Math.min(.1,Math.max(0,game.time-this.lastSimTime));this.lastSimTime=game.time;lightPhase(game.timeOfDay,this.phase);const phase=this.phase,a=this.skyKeys[phase.index],b=this.skyKeys[phase.index+1],night=phase.night;
    this.skyColor.lerpColors(a.top,b.top,phase.blend);this.floorColor.lerpColors(a.bottom,b.bottom,phase.blend);this.sunColor.lerpColors(a.sun,b.sun,phase.blend);
    const skyTick=Math.floor(game.timeOfDay*500);if(skyTick!==this.lastSky){this.lastSky=skyTick;this.host.style.background=`radial-gradient(ellipse at 50% 90%,#${this.floorColor.getHexString()} 0%,transparent 70%),linear-gradient(#${this.skyColor.getHexString()},#${this.floorColor.getHexString()})`;}
    this.sun.color.copy(this.sunColor);this.sun.intensity=THREE.MathUtils.lerp(SKY[phase.index][4],SKY[phase.index+1][4],phase.blend);this.hemi.color.copy(this.skyColor).lerp(this.floorColor,.32);this.hemi.intensity=1.65-night*.55;this.fill.intensity=.65+night*.22;
    const arc=(game.timeOfDay-.25)*Math.PI*2;this.sun.position.set(-28*Math.cos(arc),28+16*Math.max(0,Math.sin(arc)),20+8*Math.sin(arc));this.sun.shadow.radius=night?4:3;
    this.windowMaterial.emissiveIntensity=night*1.5;this.lampMaterial.emissiveIntensity=night*2.1;this.lightPools.material.opacity=night*(this.qualityLevel==='low'?.23:.40);this.beams.material.opacity=night*.24;
    this.quietWindowMaterial.emissiveIntensity=night*.16;this.shopWindowMaterial.emissiveIntensity=night*.75;const neon=night*(.94+.06*Math.sin(game.time*3));this.neonHalo.material.opacity=neon*.29;this.neonHalo.visible=this.qualityLevel!=='low'&&this.map.id!=='highway';for(const sign of this.neonSigns)sign.material.color.setScalar(.83+neon*.42);
    for(const mesh of [this.chassis,this.cars,this.cabs,this.wheels,this.hubs,this.lights,...this.crowdBatches,this.contact,this.beams,this.lightPools,this.fumes,this.particles])mesh.count=0;
    for(const pos of this.lampPositions)this.instance(this.lightPools,pos.x,.232,pos.z,5.7,6.8,1,0xffd386,-Math.PI/2);
    if(night>.05&&!game.highway)for(const direction of game.directions){
      const crossing=rotate(0,-this.map.entry-.8,direction);
      this.instance(this.lightPools,crossing.x,.226,crossing.z,4,7,1,0xffdfa5,-Math.PI/2,0,-direction*Math.PI/2);
    }
    const h=game.highway;
    const priorityCrew=night>.05&&this.qualityLevel!=='low'?game.urgentVehicle:null;
    this.postLight.intensity=night*13;
    this.beaconLight.intensity=0;
    let tail=null;
    if(h&&(h.phase==='draining'||h.phase==='lifting'||h.requested!==null&&!game.signals[h.requested])){
      for(const car of game.vehicles)if(insideWorkZone(car)&&(!tail||car.s-car.length/2<tail.s-tail.length/2))tail=car;
    }
    for(const v of game.renderVehicles){
      if(!v.active)continue;const m=this.motion[v.id],yaw=Math.atan2(v.dx,v.dz);
      if(m.serial!==v.serial)Object.assign(m,{serial:v.serial,speed:v.speed,yaw,pitch:0,roll:0,wheel:0});
      const turn=THREE.MathUtils.euclideanModulo(yaw-m.yaw+Math.PI,Math.PI*2)-Math.PI,acc=step?(v.speed-m.speed)/step:0;
      if(step){m.pitch+=(THREE.MathUtils.clamp(acc*.015,-.07,.07)-m.pitch)*Math.min(1,step*7);m.roll+=(THREE.MathUtils.clamp(-turn/step*v.speed*.018,-.08,.08)-m.roll)*Math.min(1,step*6);m.wheel+=v.speed*step/.31;}
      if(!game.recorded&&((m.speed<.2&&v.speed>=.2)||(m.speed>1&&v.speed<.2)))this.burst(v.x-v.dx*v.length*.46,v.z-v.dz*v.length*.46,0xe4d5bd,3);m.speed=v.speed;m.yaw=yaw;
      this.carRoot.position.set(v.x,.10+Math.sin(game.time*12+v.id)*Math.min(.025,v.speed*.004),v.z);this.carRoot.rotation.set(v.crashLeft>0?.065:0,yaw,v.crashLeft>0?(v.id%2?-.08:.08):0);this.carRoot.scale.set(1,1,1);this.carRoot.updateMatrix();const base=this.carRoot.matrix;
      const paint=v.kind==='car'?carPaint[v.serial%carPaint.length]:null;
      const blink=indicator(v,game.time),braking=m.pitch<-.009||v.held||v.speed<.1;
      const coach=v.kind==='tourist'&&v.order;
      const door=coach?.openAt?THREE.MathUtils.smoothstep(coach.closeAt?FAIR.doorTime-(game.time-coach.closeAt):game.time-coach.openAt,0,FAIR.doorTime):0;
      for(const p of (v.order?this.dutyModels:this.models)[v.kind]){
        const glow=p.role!=='body';
        let color=p.container&&v.order?.sailing?SAILINGS[v.order.sailing].color:p.color;
        if(paint&&p.color===VEHICLES.car.color)color=paint;
        if(p.role==='headlight')color=night>.2?0xffedb5:0xe5d5b0;
        if(p.role==='brake')color=braking?0xff5240:0x9e544f;
        if(p.role==='indicator')color=blink===2||blink===Math.sign(p.x)?0xffc342:0x987861;
        if(p.role==='siren')color=Math.sin(game.time*12+(p.x<0?0:Math.PI))>0?p.color:0x647888;
        let {x,z,yaw=0}=p;
        if(p.hinge&&door){
          yaw=-p.hinge*door*Math.PI/2;
          const pivot=FAIR.door+p.hinge*.54;
          x=-.8+(p.x+.8)*Math.cos(yaw)+(p.z-pivot)*Math.sin(yaw);
          z=pivot+(p.z-pivot)*Math.cos(yaw)-(p.x+.8)*Math.sin(yaw);
        }
        this.instance(glow?this.lights:p.shape==='cab'?this.cabs:p.shape==='chassis'?this.chassis:this.cars,x,p.y+z*m.pitch+x*m.roll,z,p.sx,p.sy,p.sz,color,m.pitch,yaw,m.roll,base);
      }
      for(const side of [-1,1])for(const end of [-1,1]){const x=side*v.width*.49,z=end*v.length*.30,steer=end>0?THREE.MathUtils.clamp(turn*10,-.25,.25):0;this.instance(this.wheels,x,.31,z,.62,.20,.62,0x39404c,m.wheel,steer,Math.PI/2,base);this.instance(this.hubs,x+side*.105,.31,z,.30,.034,.30,0xc9ccbd,m.wheel,steer,Math.PI/2,base);}
      if(v.order?.sailing){
        const bars=SAILINGS[v.order.sailing].mark.length;
        for(let i=0;i<bars;i++)this.instance(this.cars,(i-(bars-1)/2)*.22,2.01,-.8,.095,.03,.45,P.ink,0,0,0,base);
      }
      if(v===tail)for(const side of [-1,1])this.instance(this.lights,side*v.width*.36,.72,-v.length*.51,.30,.18,.11,0xffb36c,0,0,0,base);
      // A soft contact shadow stays under the chassis even with dynamic shadows off.
      this.instance(this.fumes,0,.138,0,v.width*1.95,v.length*1.56,1,0x231e2b,-Math.PI/2,0,0,base);
      drawHazards(this,v,game.time,base,paint);
      if(night>.05&&VEHICLES[v.kind].emergencyPriority&&!v.emergencyFailed&&!v.crashLeft){
        const flash=Math.sin(game.time*12),side=flash>0?-1:1,color=side<0?0xff493d:0x499dff;
        const radius=1.5+Math.abs(flash);
        this.instance(this.lightPools,side*1.35,.145,.2,6,7,1,color,-Math.PI/2,0,0,base);
        const lens=this.projected.set(side*v.width*.236,v.kind==='police'?1.61:1.70,v.kind==='police'?0:v.length*.24).applyMatrix4(base);
        const facing=this.camera.rotation;
        this.instance(this.lightPools,lens.x,lens.y,lens.z,radius,radius,1,color,facing.x,facing.y,facing.z);
        if(v===priorityCrew){
          this.beaconLight.position.copy(lens);
          this.beaconLight.position.y+=.50;
          this.beaconLight.color.setHex(color);
          this.beaconLight.intensity=night*4.5*Math.abs(flash);
        }
      }
      if(night>.05){
        const reach=v.held?1.1:2.55+v.speed*.08;
        for(const side of [-1,1]){
          if(!v.crashLeft)this.instance(this.beams,side*v.width*.36,.15,v.length*.5+reach*.57,1.9,reach*2.35,1,undefined,-Math.PI/2,0,side*.07,base);
          if(blink===2||blink===side)this.instance(this.lightPools,side*v.width*.59,.154,-v.length*.46,1.72,2.4,1,0xff9f25,-Math.PI/2,0,0,base);
        }
        if(braking)this.instance(this.lightPools,0,.153,-v.length*.5-.31,v.width*2.25,2.8,1,0xff3522,-Math.PI/2,0,0,base);
      }
      if(coach){
        this.person(v.x+v.dx*1.86+v.dz*.35,v.z+v.dz*1.86-v.dx*.35,36,game.time,false,yaw,'drive');
        for(let i=0;i<coach.boarded;i++){
          const z=-1.87+i*.78;
          this.person(v.x+v.dx*z-v.dz*.38,v.z+v.dz*z+v.dx*.38,coach.first+i,game.time,false,yaw-1.08,'ride');
        }
      }
    }
    if(game.tram)drawTram(this,game);
    const delivery=Math.min(1,Math.max(0,(game.time-this.lastDelivery)/3.4));
    if(this.map.id==='harbor'){
      drawPortCrane(this,game);
    }else if(this.map.id==='garden'){
      const ringing=delivery<1?Math.sin(delivery*22)*(1-delivery):0;
      const x=15+ringing*.11;
      this.instance(this.wheels,x,7.61,-19.7,.49,.47,.49,0xcd9449,0,0,ringing*.28);
      this.instance(this.wheels,x+ringing*.055,7.38,-19.7,.69,.13,.69,0xe0af59,0,0,ringing*.28);
      this.instance(this.hubs,x+ringing*.13,7.28,-19.7,.13,.19,.13,0x745343);
      const patrol=game.mode==='schoolRun'&&(game.pedestrianHead[0]<3||game.crossingOccupied(0));
      this.crossingLampMaterial.emissiveIntensity=patrol?.8-.65*Math.cos(game.time*5):night*.35;
      const entering=game.mode==='schoolRun'&&game.people.some(p=>p.active&&p.schoolStep>=SCHOOL_PATH.length-2);
      this.schoolDoorAngle=THREE.MathUtils.damp(this.schoolDoorAngle,entering?1.32:0,4,step);
      const [doorX,doorZ]=SCHOOL_PATH.at(-1);
      for(const side of [-1,1]){
        const hinge=this.carRoot;
        hinge.position.set(doorX+side*.84,0,doorZ);hinge.rotation.set(0,side*this.schoolDoorAngle,0);hinge.scale.set(1,1,1);hinge.updateMatrix();
        this.instance(this.cars,-side*.42,1.36,0,.83,2.1,.12,0x345b5c,0,0,0,hinge.matrix);
        this.instance(this.cars,-side*.42,1.67,.074,.61,.85,.047,P.glass,0,0,0,hinge.matrix);
        this.instance(this.cars,-side*.735,1.25,.11,.052,.28,.05,0xd79a48,0,0,0,hinge.matrix);
      }
    }
    drawRoadSite(this,game);
    const reviewing=this.photoSubject==='incident'&&game.impact;
    if(reviewing){
      drawImpactRoutes(this,reviewing,game);
      const person=reviewing.pedestrian;
      if(person&&!game.recorded)this.person(person.x,person.z,person.appearance,game.time,false,(1-person.direction)*Math.PI/2,false,game.isPupil(person.appearance)?classmates[person.appearance]:null);
    }
    const hazard=game.vehicles.find(v=>v.active&&(v.crashLeft>0||v.broken>0||v.runnerAt!==null));
    const site=game.event?.kind==='works'&&game.event.phase!=='scheduled'?game.event:null;
    this.incidentPoint=(game.reason==='jam'?game.lanes[game.jamDirection]?.find(v=>v.active&&!v.committed):null)??(!game.running&&['collision','pedestrian'].includes(game.reason)?this.impact:null)??hazard??(site?rotate(site.phase==='active'?this.map.lane:this.map.width/2+1.35,-this.map.entry-6,site.direction,this.sitePoint??={}):game.highway?.vehicles.find(v=>v.active));
    this.incidentAngle=-((hazard?.direction??site?.direction??game.highway?.blocked??0)*Math.PI/2)+.15;
    const queueTail=this.queueTail??=new Float32Array(4);queueTail.fill(0);
    for(const p of game.people)if(p.active){
      const id=p.appearance??p.id;
      const turn=THREE.MathUtils.smoothstep(p.t,-.041,.041);
      const angle=p.schoolStep||p.platform!=null?Math.atan2(p.dx,p.dz):(turn-p.direction)*Math.PI/2;
      if(p.t<.12)queueTail[p.direction]=Math.max(queueTail[p.direction],1-p.t/.12);
      this.person(p.x,p.z,id,game.time,!p.waiting,angle,false,game.isPupil(id)?classmates[id]:null);
    }
    for(let d=0;d<4;d++)for(let i=0;i<game.waitingPeople[d]&&i+queueTail[d]<(this.qualityLevel==='low'?3:8);i++){
      const p=game.queuePoint(d,i+queueTail[d]),id=game.pedestrianHead[d]+i+d*8;
      this.person(p.x,p.z,id,game.time,false,((i===0?1:0)-d)*Math.PI/2,false,game.isPupil(id)?classmates[id]:null);
    }
    if(!game.highway && (this.qualityLevel!=='low'||this.photoSubject==='street'))for(let i=0;i<8;i++){
      const p=sidewalkWalker(this.map,i,game.time,this.walker??={});
      if(i===0)this.streetTarget.set(p.x,0,p.z);
      this.person(p.x,p.z,24+i,game.time,p.stride,p.heading);
    }
    if(!game.recorded)for(const p of this.effects)if(p.life>0){p.life=Math.max(0,p.life-step);p.x+=p.vx*step;p.z+=p.vz*step;p.y+=p.vy*step;p.vy-=3.8*step;const size=p.size*Math.min(1,p.life*5);this.instance(this.particles,p.x,Math.max(.25,p.y),p.z,size,size,size,p.color);}
    animateCity(this,game,night);
    if(this.controlling)this.guideTraffic(game);
    for(const mesh of [this.chassis,this.cars,this.cabs,this.wheels,this.hubs,this.lights,...this.crowdBatches,this.contact,this.beams,this.lightPools,this.fumes,this.particles]){if(!mesh.count)continue;mesh.instanceMatrix.needsUpdate=true;if(mesh.geometry.attributes.flex)mesh.geometry.attributes.flex.needsUpdate=true;if(mesh.instanceColor)mesh.instanceColor.needsUpdate=true;}
    if(this.debugMarkers)this.debugMarkers.visible=this.debugRoutes;for(const line of this.routeLines)line.visible=this.debugRoutes;if(this.showRoutes&&!this.debugRoutes&&!reviewing&&!h?.angle)for(const lane of game.lanes){const lead=lane.find(v=>v.active&&!v.committed);if(lead)this.routeLines[lead.route.id].visible=true;}
    if(this.aim?.type==='detour'){
      const option=game.detourOption();
      if(option){this.routeLines[option.car.route.id].visible=false;this.routeLines[option.route.id].visible=true;}
    }
    this.redSignal.emissiveIntensity=this.greenSignal.emissiveIntensity=.08+night*.82;
    this.signs.forEach(({red,green,line},d)=>{
      const open=game.signals[d];
      red.material=open?this.material(0x503d3c):this.redSignal;
      green.material=open?this.greenSignal:this.material(0x354c48);
      line.material=open?green.material:red.material;
    });
    if(this.lastUniform!==settings.selectedCosmetic){
      this.lastUniform=settings.selectedCosmetic;
      const parts=this.lastUniform==='parade'?(this.paradeParts??=figureParts('parade')):this.officerParts;
      paintUniform(parts,COSMETICS.find(c=>c.id===this.lastUniform)?.color??0x32675f);
      for(const key in parts)this.uniformLimbs[key].geometry=parts[key];
    }
    if(game.time>this.heroUntil)this.heroState='idle';const state=game.recorded?'idle':this.heroState;this.heroAngle+=(THREE.MathUtils.euclideanModulo(this.heroFacing-this.heroAngle+Math.PI,Math.PI*2)-Math.PI)*Math.min(1,dt*7);this.character.rotation.y=this.heroAngle;
    this.heroBody.position.y=state==='celebrate'?Math.abs(Math.sin(game.time*10))*.19:Math.sin(game.time*2)*.018;this.heroBody.rotation.z=state==='collision'?Math.sin(game.time*18)*.15:state==='relief'?.07:0;
    this.heroClock=game.liveTour!==undefined?game.time:(this.heroClock??0)+Math.min(.1,dt);if(!step&&state==='idle')this.heroBody.position.y=Math.sin(this.heroClock*2)*.018;
    this.arm.rotation.z=state==='stop'?-2.48:state==='danger'?-1.25:state==='celebrate'?-2.5:state==='collision'?-2:Math.sin(game.time*2)*.04;this.batonArm.rotation.z=state==='go'?1.4:state==='danger'?1.7:state==='celebrate'?2.5:state==='collision'?2:night>.5?.18:.32;this.batonArm.rotation.x=state==='go'?Math.sin(game.time*14)*.23:-.38;this.heroBody.rotation.x=state==='idle'&&night>.5?.07:0;
    const directing=state==='go'||state==='stop';
    const elapsed=game.time-(this.heroStart??0);
    const ease=t=>{const n=Math.max(0,Math.min(1,t));return n*n*(3-2*n);};
    const weight=directing?ease(elapsed/.21)*ease((1.32-elapsed)/.35):0;
    const sweep=state==='go'?Math.sin(ease((elapsed-.19)/.49)*Math.PI):0;
    if(directing){
      this.arm.rotation.z=-.15-(state==='stop'?2.38:.38)*weight;
      this.arm.rotation.x=-.18-weight*.40;
      this.batonArm.rotation.z=.24+weight*(state==='go'?1.34:2.25);
      this.batonArm.rotation.x=-.28-weight*(.34+.62*sweep);
      this.heroBody.position.x=-.076*weight;this.heroBody.rotation.z=-.076*weight;
    }else{this.arm.rotation.x=-.12;this.heroBody.position.x=0;}
    this.face.rotation.y=Math.max(-.53,Math.min(.53,Math.sin(this.heroFacing-this.heroAngle)*.9))+(directing?.08*sweep:Math.sin(this.heroClock*.72)*.10);
    this.face.rotation.x=-.06+weight*.085;
    this.boots[0].rotation.z=-.072-weight*.05;this.boots[1].rotation.z=.092;
    this.eventBarrier.visible=game.event?.kind==='turn'&&game.event.phase!=='scheduled';if(this.eventBarrier.visible){const p=rotate(-this.map.width/2-1,-this.map.entry-2,game.event.direction);this.eventBarrier.position.set(p.x,.08,p.z);this.eventBarrier.rotation.y=-game.event.direction*Math.PI/2;}
    this.shakeLeft=Math.max(0,this.shakeLeft-step);const shake=this.shakeLeft>0&&settings.shake?Math.sin(this.shakeLeft*80)*this.shakeLeft*.18:0;this.cameraAngle+=(this.baseAngle+.42-this.cameraAngle)*Math.min(1,dt*9);const z=this.currentZoom;this.currentZoom+=(this.zoom-this.currentZoom)*Math.min(1,dt*10);if(Math.abs(z-this.currentZoom)>.0001)this.setProjection();
    this.cameraImpulse=Math.max(0,(this.cameraImpulse??0)-dt*.025);this.face.morphTargetInfluences[0]=Math.max(0,1-Math.abs(this.heroClock%4.17-3.94)/.105);
    if(this.photoSubject==='street'&&game.mode==='schoolRun'){
      const pupil=game.people.find(p=>p.active&&game.isPupil(p.appearance));
      if(pupil)this.streetTarget.set(pupil.x,0,pupil.z);
      else if(game.stats.pupils===3){const [x,z]=SCHOOL_PATH.at(-1);this.streetTarget.set(x,0,z);}
      else game.queuePoint(0,0,this.streetTarget);
    }
    const subject=this.inspectPost?'post':this.photoSubject;
    const target=subject==='wheel'?this.wheelPosition:subject==='platform'?busStop:subject==='square'?square:
      subject==='tram'?game.tram:subject==='crewFocus'?game.urgentVehicle:subject==='officer'?this.character.position:
      subject==='street'?this.streetTarget:subject==='incident'?this.incidentPoint:subject==='quay'?this.quayTarget:subject==='lighthouse'?this.lighthouseTarget:this.inspectPost?this.postPosition:null;
    const cx=target?.x??0,cz=target?.z??0,frame=framing[game.recorded?'replay':subject];
    const distance=frame?.[0]??46,height=frame?.[1]??(48-(settings.shake?this.cameraImpulse*30:0));
    this.camera.position.set(cx+Math.sin(this.cameraAngle)*distance+shake,height,cz+Math.cos(this.cameraAngle)*distance);
    this.camera.lookAt(cx,frame?.[2]??1.3,cz);this.camera.updateMatrixWorld();this.renderer.render(this.scene,this.camera);
  }
}
