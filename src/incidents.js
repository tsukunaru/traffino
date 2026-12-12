import { VEHICLES } from './config.js';
import { rotate, sample } from './routes.js';

// Show the last stretch of each actual route in the stopped scene, ending at its bumper.
export function drawImpactRoutes(view,impact,game){
  const pose={};
  impact.vehicles.forEach((car,i)=>{
    const ink=i?0x9de3ff:0xffcf65;
    if(game.recorded){
      const actor=game.vehicles.find(v=>v.serial===car.serial);
      if(actor)for(const side of [-1,1])view.instance(view.lights,actor.x+actor.dz*side*.32,2.52,actor.z-actor.dx*side*.32,
        .9,.21,.23,ink,0,Math.atan2(actor.dx,actor.dz),side*.67);
    }
    for(let behind=car.length/2+.5;behind<=11&&behind<car.s;behind+=1.35){
      sample(car.route,car.s-behind,pose);
      const yaw=Math.atan2(pose.dx,pose.dz);
      if(i){
        for(const offset of [-.15,.15])
          view.instance(view.lights,pose.x+pose.dz*offset,.245,pose.z-pose.dx*offset,.12,.038,.82,ink,0,yaw);
      }else view.instance(view.lights,pose.x,.245,pose.z,.36,.038,.82,ink,0,yaw);
    }
  });
}

const amber=0xffbe43, cream=0xffedc0, orange=0xdc6630, iron=0x48515a;

// Two faces keep the hand signal legible from either bank and in photo mode.
export function drawSignalPaddle(view,base,open){
  const box=(x,y,z,w,h,d,c,roll=0)=>view.instance(view.cars,x,y,z,w,h,d,c,0,0,roll,base);
  box(0,.16,0,.085,.53,.085,iron);
  box(0,.23,0,.09,.08,.09,cream);
  view.instance(view.wheels,0,.64,0,.77,.096,.77,cream,Math.PI/2,0,0,base);
  view.instance(view.wheels,0,.64,0,.66,.108,.66,open?0x20806f:0xb64435,Math.PI/2,0,0,base);
  for(const z of [-.059,.059]){
    if(open){
      for(const side of [-1,1])box(side*.074,.67,z,.072,.235,.026,cream,side*.73);
      box(0,.57,z,.077,.19,.026,cream);
    }else box(0,.64,z,.40,.10,.026,cream);
  }
}

// These props use the same instance buffers and traffic clock as the cars.
export function drawRoadSite(view,game) {
  const h=game.highway;
  if(h){
    for(const d of game.directions){
      const north=d===0,side=north?-1:1;
      const x=side*(game.map.width/2+.63),z=side*(game.map.entry+2.6);
      view.person(x,z,-3-d,game.time,false,north?Math.PI-.46:-.46,game.signals[d]?'waveThrough':'holdTraffic');
      if(d===(h.requested??h.blocked??0))view.streetTarget.set(x,0,z);
    }
    if(h.phase==='open'||h.kind==='river')return;
    const lane=h.blocked===0?-game.map.lane:game.map.lane, side=Math.sign(lane);
    const cleared=h.clearance??0;
    for(const end of [-1,1]){
      for(let i=0;i<4;i++){
        if(cleared>(1+i+(end>0?4:0))*.035)continue;
        const x=lane-side*(.84-i*.5),z=end*(3.8+i*1.20);
        view.instance(view.cars,x,.28,z,.43,.12,.43,iron);
        view.instance(view.wheels,x,.48,z,.31,.32,.31,orange);
        view.instance(view.wheels,x,.69,z,.18,.13,.18,cream);
      }
      if(cleared>.63)continue;
      const x=lane+side*1.22,z=end*7.5;
      view.instance(view.cars,x,.34,z,.81,.17,.62,iron);
      view.instance(view.cars,x,.99,z,.15,1.40,.14,iron);
      view.instance(view.cars,x,1.69,z,1.25,.76,.14,iron);
      for(let i=0;i<3;i++)for(const sign of [-1,1])
        view.instance(view.lights,x+side*(i*.21-.21),1.69+sign*i*.115,z,.15,.15,.17,Math.floor(game.time*3)%3===i?cream:amber);
    }
    const workerZ=h.kind==='crash'?1.3:-1.5;
    view.person(lane+side*(1.20+cleared*1.38),workerZ-cleared*8,-1,game.time,cleared>0,-side*Math.PI/2,cleared===0?'drill':null);
    if(cleared>.06&&cleared<.67){
      const x=lane+side*(1.20+cleared*1.38);
      view.instance(view.wheels,x+.26,.98,workerZ-cleared*8,.21,.34,.21,orange);
    }
    // The recovery truck, boom and rear wheel lift travel with the disabled vehicle.
    const lead=h.vehicles.at(-1), yaw=Math.atan2(lead.dx,lead.dz);
    const root=view.carRoot;root.position.set(lead.x+lead.dx*(lead.length/2+2.3),.22,lead.z+lead.dz*(lead.length/2+2.3));
    root.rotation.set(0,yaw,0);root.scale.set(1,1,1);root.updateMatrix();const base=root.matrix;
    const box=(x,y,z,w,height,d,color,rx=0)=>view.instance(view.cars,x,y,z,w,height,d,color,rx,0,0,base);
    box(0,.43,0,1.48,.32,3.35,iron);box(0,.76,-.61,1.65,.28,2.14,0x2f7476);
    box(0,.92,1.09,1.52,.74,1.28,amber);box(0,1.43,.88,1.39,.64,.97,0x547986);
    box(0,1.79,.89,1.52,.14,1.1,cream);box(0,1.52,.34,.12,.55,.12,cream);
    for(const side of [-1,1]){
      box(side*.71,1.42,.92,.075,.56,.09,cream);
      for(const z of [-1.05,1.12])view.instance(view.wheels,side*.755,.36,z,.65,.20,.65,iron,0,0,Math.PI/2,base);
      view.instance(view.lights,side*.37,1.92,.9,.22,.19,.24,Math.sin(game.time*7+side)>0?amber:cream,0,0,0,base);
      box(side*.55,.49,-1.96,.11,.12,.85,iron);
    }
    box(0,1.18,-.69,.28,.28,1.76,amber,.38);box(0,1.24,-1.50,.075,.66,.075,iron);
    box(0,.43,-2.30,1.19,.13,.18,cream);
    return;
  }
  const site=game.event;
  if(site?.kind!=='works'||site.phase==='scheduled')return;
  const deployed=site.phase==='active', {lane,entry,width}=game.map;
  const angle=-site.direction*Math.PI/2;
  const origin=rotate(deployed?lane:width/2+1.35,-entry-6,site.direction);
  const root=view.carRoot;
  root.position.set(origin.x,.21,origin.z);root.rotation.set(0,angle,0);root.scale.set(1,1,1);root.updateMatrix();
  const box=(x,y,z,w,h,d,color,rz=0)=>view.instance(view.cars,x,y,z,w,h,d,color,0,0,rz,root.matrix);
  const lamp=(x,y,z,w,h,d,color)=>view.instance(view.lights,x,y,z,w,h,d,color,0,0,0,root.matrix);
  function fence(z) {
    for(const x of [-.92,.92]){
      box(x,.4,z,.13,.78,.14,iron);
      box(x,.075,z,.42,.14,.58,iron);
    }
    box(0,.76,z,2.45,.42,.16,cream);
    for(let i=-2;i<=2;i++)box(i*.45,.76,z+.005,.22,.40,.18,orange,-.37);
    for(const x of [-1,1])lamp(x,1.07,z,.19,.21,.19,Math.sin(game.time*5)>0?amber:orange);
  }
  fence(2.05);
  if(deployed){
    fence(-2.16);
    box(0,.031,-.12,2.18,.06,3.36,0x665d59);
    box(-.2,.073,-.4,.77,.04,2.25,0x403e42);
    for(let i=0;i<5;i++)box(-.69+i*.29,.097,-1.13,.13,.11,.18,0xa49680);
    for(const z of [-1.38,0,1.34]){
      box(-1.08,.055,z,.42,.11,.42,iron);
      view.instance(view.wheels,-1.08,.26,z,.34,.41,.34,orange,0,0,0,root.matrix);
      view.instance(view.wheels,-1.08,.51,z,.21,.13,.21,cream,0,0,0,root.matrix);
      view.instance(view.wheels,-1.08,.63,z,.15,.15,.15,orange,0,0,0,root.matrix);
    }
    // Pallet of replacement paving blocks beyond the hammer operator.
    box(.70,.09,-1.50,.77,.13,.55,0x936f50);
    for(const x of [.49,.85])for(const z of [-1.65,-1.36])box(x,.245,z,.33,.18,.26,0xa99e8d);
    // A hammer with handles, motor housing and a bit seated in the opened asphalt.
    const lift=Math.sin(game.time*14)*.028;
    box(.07,.52+lift,-.24,.11,.89,.12,iron);
    box(.07,.83+lift,-.24,.36,.46,.32,amber);
    box(.07,1.1+lift,-.24,.71,.1,.12,iron);
  }
  const driller=rotate(.07,deployed?-.73:-.4,site.direction);
  const lookout=rotate(deployed?1.22:.48,deployed?1.28:-1.48,site.direction);
  view.person(origin.x+driller.x,origin.z+driller.z,-1,game.time,false,angle,deployed?'drill':null);
  view.person(origin.x+lookout.x,origin.z+lookout.z,-2,game.time,false,angle+2.65);
}

export function drawHazards(view,v,time,base,paint) {
  const wreck=v.crashLeft>0, broken=v.broken>0;
  if(!wreck&&!broken&&(v.runnerAt===null||v.s>v.route.exitS))return;
  const box=(batch,x,y,z,w,h,d,color,rz=0)=>view.instance(batch,x,y,z,w,h,d,color,0,0,rz,base);
  const top=1.92+(Math.sin(time*4)*.09);
  if(!wreck&&!broken){
    // Discrete yellow exclamation mark over the driver, legible from either side.
    box(view.lights,0,top+.49,0,.21,.59,.21,amber);
    box(view.lights,0,top+.03,0,.20,.19,.20,cream);
    return;
  }
  const nose=v.length*.39;
  box(view.cars,0,.87,nose,v.width*.83,.12,.67,wreck?0x755349:iron);
  view.instance(view.cars,-.04,1.04,nose-.01,v.width*.78,.09,.65,paint??VEHICLES[v.kind].color,
    wreck?-.39:-.72,.05,wreck?.12:0,base);
  for(let i=0;i<3;i++){
    const t=(time*.64+i/3+v.id*.19)%1, size=(.32+.95*t)*Math.sin(t*Math.PI)**.45;
    const x=v.x+v.dx*nose+.28*t+.09*Math.sin(t*4+v.id);
    const z=v.z+v.dz*nose+.18*t;
    const camera=view.camera.rotation;
    view.instance(view.fumes,x,1.18+t*1.61,z,size,size*1.25,1,0x625b58,camera.x,camera.y,camera.z);
  }
  // Folding warning triangle directly behind the disabled vehicle.
  const z=-v.length*.5-.45;
  box(view.cars,0,.19,z,.70,.08,.31,iron);
  box(view.lights,0,.31,z,.65,.10,.08,orange);
  for(const side of [-1,1])box(view.lights,side*.16,.57,z,.095,.64,.08,orange,side*.50);
}
