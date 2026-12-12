import { BALANCE as B, VEHICLES } from './config.js';
import { rotate, sample } from './routes.js';

// The first and last 19 metres of every route coincide with its normal lane.
// Both tapers are entirely inside the protected section between the two stop lines.
export const HIGHWAY={id:'highway',extent:32,entry:13,lane:1.95,width:8.0,directions:[0,2],routes:[]};
for(const direction of HIGHWAY.directions) for(const bypass of [false,true]){
  const points=[];
  for(const z of [-32,-13,-12,-11,-10,-9,-8,-7,-6,-5,-4,0,4,5,6,7,8,9,10,11,12,13,32]){
    const t=Math.max(0,Math.min(1,(13-Math.abs(z))/8));
    const x=-HIGHWAY.lane+(bypass?2*HIGHWAY.lane*t*t*(3-2*t):0);
    const p=rotate(x,z,direction);points.push([p.x,p.z]);
  }
  HIGHWAY.routes.push({direction,turn:0,exit:(direction+2)%4,bypass,points,entryIndex:1,exitIndex:points.length-2});
}
export const ROAD_DUTY={duration:150,goal:22,density:.36,tier:1,turns:false,objectives:[{stat:'northConvoy',target:2},{stat:'southConvoy',target:2}],repair:[36,58],crash:[64,88]};

export const BRIDGE_FREIGHT={...ROAD_DUTY,vehicle:'truck',fee:18,
  objectives:[...ROAD_DUTY.objectives,{stat:'onSchedule',target:2}],
  runs:[{at:4,due:49,direction:0,turn:0},{at:24,due:86,direction:2,turn:0},{at:80,due:137,direction:0,turn:0}]};

export const RIVER_DUTY={duration:135,goal:40,density:.39,tier:1,turns:false,vehicle:'truck',fee:24,perfect:12,
  objectives:[{stat:'sailings',target:2},{stat:'onSchedule',target:2}],
  runs:[{at:4,due:25,direction:0,turn:0},{at:60,due:81,direction:2,turn:0},{at:86,due:107,direction:0,turn:0}],
  calls:[8,48,88],window:15};
const gateSeconds=1,raiseSeconds=2.2,sailSeconds=6.6;
const sailAt=gateSeconds+raiseSeconds,cycleSeconds=2*sailAt+sailSeconds;

function smooth(n){
  const x=Math.max(0,Math.min(1,n));
  return x*x*(3-2*x);
}

export function requestLift(game){
  const h=game.highway;
  if(!h?.calling)return;
  h.calling=false;h.phase='lifting';h.resume=game.signals.slice();
  for(const d of game.directions)game.signal(d,false);
  game.emit('liftRequested');
}

function updateFerry(game,h,dt){
  if(h.phase==='open'){
    const at=RIVER_DUTY.calls[h.trip];
    if(at===undefined||game.elapsed<at)return;
    if(!h.calling){h.calling=true;game.emit('ferryCall');}
    if(game.elapsed>=at+RIVER_DUTY.window){
      h.calling=false;h.trip++;game.emit('ferryMissed');
    }
    return;
  }
  // Even the last trailer must be past the far barrier before the first gate moves.
  if(!h.liftTime&&game.vehicles.some(insideWorkZone))return;
  const t=h.liftTime+=dt,edge=Math.min(t,cycleSeconds-t);
  h.remaining=Math.max(0,cycleSeconds-t);
  h.gate=smooth(edge/gateSeconds);
  h.angle=smooth((edge-gateSeconds)/raiseSeconds);
  h.x=h.bank*(1-2*smooth((t-sailAt)/sailSeconds));
  if(t<cycleSeconds)return;
  h.bank=-h.bank;h.x=h.bank;h.liftTime=0;h.phase='open';h.trip++;
  game.stats.sailings++;
  h.releasedAt.fill(game.time);
  for(const d of game.directions)game.signal(d,h.resume[d]);
  h.resume=null;
  game.emit('ferryPassed');
}

export function highwayIncident(game,kind) {
  if(kind==='river')return {kind,phase:'open',vehicles:[],requested:null,releasedAt:Array(4).fill(-Infinity),
    trip:0,bank:-15,x:-15,z:-.52,calling:false,liftTime:0,gate:0,angle:0};
  const blocked=game.rng()<.5?0:2;
  const [min,max]=ROAD_DUTY[kind],duration=min+Math.floor(game.rng()*(max-min+1))-game.towDiscount;
  const vehicles=(kind==='crash'?['taxi','van']:['bus']).map((kindId,i)=>{
    const def=VEHICLES[kindId],p=rotate(-HIGHWAY.lane,i?2.4:kind==='crash'?-.8:0,blocked);
    const angle=-blocked*Math.PI/2+(kind==='crash'?(i?.10:-.19):0);
    return {...p,active:true,id:B.capacity+i,serial:-10-i,kind:kindId,direction:blocked,dx:Math.sin(angle),dz:Math.cos(angle),speed:0,
      length:def.length,width:def.width,turn:0,runnerAt:null,broken:kind==='repair'?duration:0,crashLeft:kind==='crash'?duration:0};
  });
  return {kind,blocked,clearance:0,releasedAt:Array(4).fill(-Infinity),remaining:duration,duration,phase:'closed',requested:null,vehicles};
}

export function highwayRoute(game,direction){
  const bypass=game.highway.phase!=='open' && direction===game.highway.blocked;
  return game.routes.find(r=>r.direction===direction && r.bypass===bypass);
}

export function insideWorkZone(car){
  return car.active && car.committed && car.s<=car.route.exitS+car.length/2+.25;
}

export function bridgeHoldsQueue(game,d){
  const h=game.highway;
  return h&&(h.phase==='lifting'||h.phase==='draining'||(h.requested===d&&!game.signals[d])||
    (game.signals[d]&&game.time-h.releasedAt[d]<2));
}

export function selectConvoy(game,direction){
  const h=game.highway;
  h.requested=h.requested===direction||game.signals[direction]?null:direction;
  for(const d of game.directions)game.signal(d,false);
  updateConvoy(game,0);
}

export function updateConvoy(game,dt){
  const h=game.highway;
  if(h.kind==='river')return updateFerry(game,h,dt);
  if(h.phase==='open')return;
  if(h.phase==='closed'){
    h.remaining=Math.max(0,h.remaining-dt);
    if(h.remaining<=1e-8){
      h.phase='draining';h.requested=null;
      for(const d of game.directions)game.signal(d,false);
    }
  }
  if(h.phase==='draining'){
    if(game.vehicles.some(insideWorkZone))return;
    h.clearance=Math.min(1,h.clearance+dt/5.4);
    // Leave via the shoulder beyond the guardrail before releasing either queue.
    const t=Math.max(0,(h.clearance-.16)/.84),side=h.blocked===0?1:-1;
    for(const [i,car] of h.vehicles.entries()){
      const turn=Math.max(0,(t-.64)/.36),advance=14*t;
      car.x=-side*(HIGHWAY.lane+turn*turn*11);
      car.z=side*(advance+(h.kind==='crash'?(i?2.4:-.8):0));
      const angle=Math.atan2(-side*turn*1.6,side);
      car.dx=Math.sin(angle);car.dz=Math.cos(angle);
    }
    if(h.clearance<1)return;
    h.phase='open';h.releasedAt.fill(game.time);
    for(const obstacle of h.vehicles)obstacle.active=false;
    for(const car of game.vehicles)if(car.active&&!car.committed){
      car.route=highwayRoute(game,car.direction);sample(car.route,car.s,car);
    }
    for(const d of game.directions)game.signal(d,true);
    game.emit('highwayClear');return;
  }
  if(h.requested!==null && !game.signals[h.requested] && !game.vehicles.some(car=>car.direction!==h.requested&&insideWorkZone(car))){
    // A request granted on a later tick waited for the other convoy. A direct tap uses dt=0.
    if(dt>0)h.releasedAt[h.requested]=game.time;
    game.signal(h.requested,true);
  }
}
