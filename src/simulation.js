import { BALANCE as B, VEHICLES, STORY, INTERSECTIONS, districtJob, EVENTS, SERVICE, DUTY, RUSH, TRAM, FAIR, SCHOOL_PATH, HOIST_SECONDS, timetable } from './config.js';
import { makeRoutes, conflictMatrix, sample, overlaps, rotate } from './routes.js';
import { random, difficulty, flowAfter, passScore, clamp, storyGoalMet } from './systems.js';

import { HIGHWAY, ROAD_DUTY, BRIDGE_FREIGHT, RIVER_DUTY, requestLift, highwayIncident, highwayRoute, selectConvoy, updateConvoy, bridgeHoldsQueue } from './highway.js';

const WAVE_WARNING=4;
// Repeated 1/60 steps can put a car a fraction of a tick on the wrong side of an exact second.
function advanceClock(time,dt){
  const next=time+dt,second=Math.round(next);
  return Math.abs(next-second)<1e-9?second:next;
}
const onCrosswalk=p=>p.active&&!p.schoolStep&&p.platform==null;

export class Simulation {
  constructor({ mode='endless', shift=0, map=INTERSECTIONS[0], seed, emit=()=>{}, director=true, skills=[], radio=skills.includes('radio'), survey=skills.includes('survey'), crew=skills.includes('crew'), incident='repair', tightPlan=false, signedBefore=0 } = {}) {
    seed ??= mode==='story'?(STORY[shift].seed??1000+shift):Date.now();
    this.signedBefore=signedBefore;
    this.contract=districtJob(mode,signedBefore);
    this.tightPlan=Boolean(this.contract&&tightPlan&&skills.includes('volume'));
    if(this.contract){
      this.contract={...this.contract,runs:timetable(this.contract,radio,this.tightPlan)};
      map=INTERSECTIONS.find(m=>m.id===this.contract.district);
    }
    if(mode==='highway'){
      map=HIGHWAY;
      if(incident==='freight')this.contract=BRIDGE_FREIGHT;
      if(incident==='river'){map={...HIGHWAY,lift:true};this.contract=RIVER_DUTY;}
    }
    this.mode=mode; this.shift=shift; this.map=map; this.emit=emit; this.rng=random(seed); this.seed=seed;
    this.emergencyLimit = B.emergencyTimer + (radio ? SERVICE.radioSeconds : 0);
    this.warningSeconds = B.eventWarning + (survey ? SERVICE.warningLead : 0);
    this.recoveryDiscount = crew ? SERVICE.crewSeconds : 0;
    this.towDiscount=this.recoveryDiscount+(skills.includes('tow')?SERVICE.towSeconds:0);
    this.jamLimit=(mode==='hardcore'?B.hardJamGrace:B.jamGrace)+(skills.includes('reserve')?SERVICE.jamSeconds:0);
    this.flowDecay=B.flowDecay*(skills.includes('rhythm')?1-SERVICE.flowRetention:1);
    this.priorityBoost=skills.includes('priority')?SERVICE.priorityAcceleration:0;
    this.duty = { number: 1, passed: 0, promptPasses: 0, collisions:0, pedestrians:0 };
    this.finishAfterDuty=false;
    this.routes=makeRoutes(map); this.conflicts=conflictMatrix(this.routes);
    this.directions=map.directions??[0,1,2,3];this.routesByDirection=this.directions.map(d=>this.routes.filter(r=>r.direction===d));
    this.vehicles=Array.from({length:B.capacity}, (_,id)=>({ id, active:false, x:0,z:0,dx:0,dz:1 }));
    this.people=Array.from({length:B.pedestrianCapacity}, (_,id)=>({id,active:false,x:0,z:0,dx:1,dz:0,length:.45,width:.45}));
    this.signals=[false,false,false,false];this.handoff=null;
    this.wrecks=[];this.lookAhead={};
    this.dangerStates=[false,false,false,false];this.dangerClock=0;
    this.queues=Array.from({length:4},()=>({count:0,length:0,average:0,longest:0,jam:0}));
    this.lanes=Array.from({length:4},()=>[]); this.grid=Array.from({length:144},()=>[]);
    this.waitingPeople=[0,0,0,0];this.pedestrianHead=[0,0,0,0]; this.pedClock=8; this.eventClock=B.eventInterval-SERVICE.warningLead;
    this.time=0; this.elapsed=0; this.day=1; this.timeOfDay=mode==='nightRun'?.88:mode==='fairRun'?.71:.22; this.flow=1; this.running=true; this.director=director;
    this.trafficProfile={};this.spawnClock=1; this.serial=0; this.event=null; this.tutorial=mode==='story'&&shift===0 ? 0 : 4;
    this.densityScale=1; this.invulnerable=false; this.guaranteed=false;
    this.stats={score:0,playTime:0,day:1,passed:0,cars:0,buses:0,emergencyPassed:0,emergencyFailed:0,pedestrians:0,collisions:0,jams:0,maxFlow:1,averageWait:0,totalWait:0,longestWait:0,longestQueue:0,rushHours:0,eventsCompleted:0,nights:0,cleanShifts:0};
    this.level=mode==='story'?STORY[shift]:mode==='highway'?(this.contract??ROAD_DUTY):this.contract; this.duration=this.level?.duration??(mode==='rush'?B.rushDuration:Infinity);
    this.assignment=this.level??(mode==='rush'?RUSH:DUTY);
    this.nextWave=!this.level||mode==='story'&&shift>0?(shift===1?25:18):Infinity;
    if(this.level?.objectives?.some(o=>o.stat==='pedestrians'))this.waitingPeople[1]=3;
    if(mode==='tramRun'){
      const terminal=map.extent-TRAM.length/2-.35;
      this.tram={phase:'idle',trip:0,direction:0,terminal,x:0,z:-terminal,speed:0};
      this.stats.alongside=0;
    }
    if(mode==='fairRun'){this.waitingPeople[0]=FAIR.group;this.stats.boarded=0;}
    if(mode==='schoolRun'){this.waitingPeople[0]=3;this.stats.pupils=0;}
    if(mode==='dockRun'){this.stats.gullCargo=0;this.stats.waveCargo=0;this.craneFreeAt=0;}
    // Rush Hour rewards clearing every approach between collisions.
    this.circuit = mode === 'rush' ? new Set() : null;
    this.stats.circuits = 0;
    this.stats.promptPasses = 0;
    this.forcedQueue=[];
    if(this.contract){
      this.stats.onSchedule=0;
      this.orders=this.contract.runs.map(run=>({...run,status:'scheduled',tryAt:run.at}));
      if(signedBefore){
        this.requiredOrders=this.orders.filter(o=>o.required);
        if(this.contract.crossTraffic)this.nextWave=this.contract.crossTraffic.at;
        this.stats.requiredRuns=0;
      }
    }
    this.renderVehicles=this.vehicles;
    if(mode==='highway'){
      this.highway=highwayIncident(this,incident==='freight'?'crash':incident);
      if(map.lift)this.stats.sailings=0;
      this.renderVehicles=this.vehicles.concat(this.highway.vehicles);
      this.stats.northConvoy=this.stats.southConvoy=0;
      for(const d of this.directions){
        const lead=this.spawn(d,d===0?'bus':'truck',0);lead.s=lead.route.entry-B.stopMargin-lead.length/2;sample(lead.route,lead.s,lead);
        const second=this.spawn(d,'car',0);second.s=lead.s-(lead.length+second.length)/2-B.gap;sample(second.route,second.s,second);
      }
    }
    if (this.tutorial===0) this.spawn(0,'car',0);
  }

  get pendingGreen(){return this.highway?.requested??this.handoff;}
  greenQueued(d){
    if(this.tram?.phase==='clearing'&&d%2===0)return this.tram.release[d];
    return this.highway?.resume?.[d]??(this.pendingGreen===d&&!this.signals[d]);
  }
  handoffBusy(direction){
    return this.vehicles.some(v=>v.active&&v.direction!==direction&&v.committed&&v.s-v.length/2<=v.route.exitS+1.6)
      ||this.people.some(onCrosswalk);
  }
  command({type,direction}) {
    if (!this.running) return;
    if(type==='tram'&&this.tram?.phase==='calling'){
      this.command({type:'stopAll'});
      this.tram.phase='clearing';
      this.tram.release=[true,false,true,false];
      return;
    }
    if(type==='lift')return requestLift(this);
    if(type==='pedestrian'&&this.mode==='fairRun'&&direction===0){
      if(this.waitingPeople[0]&&!this.escort){
        this.command({type:'stopAll'});
        this.escort=true;
      }
      return;
    }
    if (type === 'stopAll') {
      if(this.escort&&this.waitingPeople[0])this.escort=false;
      this.highway?.resume?.fill(false);
      this.tram?.release?.fill(false);
      this.handoff=null;
      if(this.highway)this.highway.requested=null;
      for (const car of this.vehicles) if (car.active && car.runnerAt !== null && !car.committed) {
        car.runnerAt = null;
        car.obey = true;
      }
      for (const d of this.directions) if (this.signals[d]) {
        this.signal(d,false);
      }
      if(this.tutorial===1&&this.stats.passed===0&&!this.vehicles.some(v=>v.active&&v.committed))this.tutorial=0;
      return;
    }
    if(type==='detour') {
      const option=this.detourOption();
      if(option && option.car.serial===direction) {
        option.car.route=option.route;option.car.turn=option.route.turn;
        this.emit('detourSet',option.car);
      }
      return;
    }
    if (!Number.isInteger(direction) || !this.directions.includes(direction)) return;
    if(type==='toggle'||type==='direct'||type==='close') {
      if(this.tutorial===2 && direction!==1) return;
      if(this.tutorial<2 && direction!==0) return;
      if(this.tutorial===1 && this.stats.passed===0 && this.signals[0]) return;
      // A sweep is a deliberate state, even if a convoy is already queued.
      const selected=this.signals[direction]||this.greenQueued(direction);
      if(this.escort){
        if(type!=='close'||selected)this.handoff=type==='direct'||type==='toggle'&&!selected?direction:null;
        return;
      }
      if(this.tram?.release){
        // Cross traffic may queue one exit from the protected phase, never enter it.
        if(direction%2){
          if(type!=='close'||selected)this.handoff=type==='direct'||type==='toggle'&&!selected?direction:null;
        }else{
          const open=type==='direct'||type==='toggle'&&!this.tram.release[direction];
          this.tram.release[direction]=open;
          if(this.tram.phase==='passing')this.signal(direction,open);
        }
        return;
      }
      const resume=this.highway?.resume;
      if(resume){
        if(type==='direct')resume.fill(false);
        resume[direction]=type==='direct'||type==='toggle'&&!selected;
        return;
      }
      if(this.handoff!==null){
        if(type==='close'&&this.handoff!==direction)return;
        if(type==='direct'&&this.handoff===direction)return;
        this.handoff=null;
        if(selected)return;
      }
      if(type==='direct'){
        if(!this.highway||this.highway.phase==='open'){
          for(const d of this.directions)if(d!==direction)this.signal(d,false);
        }
        if(selected)return;
        if(!this.highway&&this.handoffBusy(direction)){this.handoff=direction;return;}
      }
      if(type==='close'&&!selected)return;
      if(this.highway && this.highway.phase!=='open'){
        if(this.highway.phase==='closed')selectConvoy(this,direction);
        return;
      }
      this.signal(direction,!this.signals[direction]);
      if(this.tutorial===0) this.tutorial=1;
      else if(this.tutorial===1&&!this.signals[0]) { this.tutorial=2; this.spawn(1,'taxi',0); }
      else if(this.tutorial===2&&direction===1&&this.signals[1])this.tutorial=3;
    } else if(type==='pedestrian') this.cross(direction);
  }

  signal(direction,open){
    if(this.signals[direction]===open)return;
    this.signals[direction]=open;
    this.emit(open?'directionOpened':'directionClosed',{direction});
  }

  spawn(direction, kind, turn) {
    if(direction===undefined)direction=this.directions[Math.floor(this.rng()*this.directions.length)];
    if(!this.directions.includes(direction))return null;
    kind ??= this.pickVehicle();
    if(!VEHICLES[kind])return null;
    const def=VEHICLES[kind];
    for(const v of this.vehicles) if(v.active&&v.direction===direction&&v.s<(v.length+def.length)/2+B.gap)return null;
    const v=this.vehicles.find(v=>!v.active); if(!v)return null;
    if(turn===undefined) { const r=this.rng(); turn=this.level&&!this.level.turns?0:r<this.profile().left?1:r<.4?2:0; }
    if(this.event?.phase==='active'&&this.event.kind==='turn'&&this.event.direction===direction&&turn===1)turn=0;
    if(this.tram&&direction%2===0)turn=0;
    const choices=this.routesByDirection[this.directions.indexOf(direction)];
    const route=this.highway?highwayRoute(this,direction):choices.find(r=>r.turn===turn)??choices[0];if(!route)return null;turn=route.turn;
    Object.assign(v,{order:null,active:true,serial:++this.serial,kind,direction,route,turn,s:0,speed:0,maxSpeed:def.speed*(.94+this.rng()*.12),length:def.length,width:def.width,wait:0,age:0,committed:false,state:'Spawning',emergencyLeft:this.emergencyLimit,emergencyFailed:false,crashLeft:0,broken:0,runnerAt:null,obey:Boolean(this.highway),convoy:false});
    sample(route,0,v); this.emit('vehicleSpawned',v);
    if(def.emergencyPriority)this.emit('emergency',v);
    return v;
  }

  pickVehicle() {
    const tier=this.level?.tier??3, p=this.profile();
    if(tier>=2&&this.rng()<p.emergency)return ['ambulance','firetruck','police'][Math.floor(this.rng()*3)];
    const choices=Object.entries(VEHICLES).filter(([id,v])=>!v.emergencyPriority&&(tier>=3||!v.reckless)&& (tier>=1||id==='car'||id==='taxi'));
    const busFactor=.8+Math.sin(this.timeOfDay*Math.PI)**2*.6;
    let total=0; for(const [,v] of choices)total+=v.weight*(v.bus?busFactor:1);
    let r=this.rng()*total; for(const [id,v] of choices) { r-=v.weight*(v.bus?busFactor:1); if(r<=0)return id; }
    return 'car';
  }

  profile() { return difficulty(this.day,this.timeOfDay,this.mode,this.trafficProfile); }

  blockedByEvent(v) {
    const e=this.event;
    if(e?.kind==='turn')return e.phase==='active'&&e.direction===v.direction&&v.turn===1;
    return e?.kind==='works'&&(e.phase==='clearing'||e.phase==='active')&&e.direction===v.route.exit;
  }

  detourOption() {
    const site=this.event;
    if(!site||site.kind!=='works'&&site.kind!=='turn')return null;
    let car, route;
    for(const lane of this.lanes){
      const lead=lane.find(v=>v.active&&!v.committed);
      if(!lead||lead.s<lead.route.entry-7||!this.blockedByEvent(lead)||lead.broken>0||lead.crashLeft>0)continue;
      if(car&&car.wait>=lead.wait)continue;
      const choices=this.routesByDirection[this.directions.indexOf(lead.direction)];
      const alternate=choices.find(r=>r.exit!==site.direction && r.turn!==1);
      if(alternate){car=lead;route=alternate;}
    }
    return car?{car,route}:null;
  }

  destinationClear(v) {
    if(this.blockedByEvent(v))return false;
    for (const wreck of this.wrecks) if (wreck.active
      && (wreck.s >= wreck.route.entry - wreck.length && wreck.s <= wreck.route.exitS + wreck.length
        ? this.conflicts[v.route.id][wreck.route.id] || v.route === wreck.route
        : wreck.route.exit === v.route.exit && wreck.s >= wreck.route.exitS)) return false;
    const needed=v.length+B.gap+1;
    for(const other of this.vehicles) if(other.active&&other!==v&&other.route.exit===v.route.exit) {
      const tail=other.s-other.route.exitS-other.length/2;
      if(other.s>other.route.exitS-1&&tail<needed)return false;
    }
    return true;
  }

  get missedRun(){
    if(this.reason==='goal')return this.requiredOrders?.find(o=>o.status==='missed');
  }

  get runWait(){
    const order=this.practice??this.missedRun;
    if(order)return this.vehicles.find(v=>v.order===order)?.wait;
  }

  practiceRun(){
    const checkpoint=this.checkpoint;
    if(!checkpoint||checkpoint.at!==this.missedRun?.at)return null;
    const run=Object.assign(Object.create(Simulation.prototype),structuredClone(checkpoint.state),{
      rng:random(checkpoint.seed),emit:this.emit,source:this
    });
    run.practice=run.requiredOrders[run.stats.requiredRuns];
    return run;
  }

  tick(dt=B.step) {
    if(!this.running)return;
    const next=this.requiredOrders?.[this.stats.requiredRuns];
    if(next&&!this.practice&&this.checkpoint?.at!==next.at){
      const side=this.stats.requiredRuns&&this.contract.crossTraffic;
      if(this.elapsed>=(side?side.at-WAVE_WARNING:next.at-12)){
        // Clone the graph together so cars, lanes and orders stay linked. Keep just the next run.
        const {emit,recording,rng,checkpoint,...state}=this;
        this.checkpoint={at:next.at,seed:rng.state(),state:structuredClone(state)};
      }
    }
    this.recording?.capture(this);
    this.time=advanceClock(this.time,dt);this.stats.playTime=this.time;
    if(this.tutorial>=3)this.elapsed=advanceClock(this.elapsed,dt);
    const oldDay=this.day, oldPhase=this.timeOfDay;
    const cycle=this.mode==='nightRun'?.88+this.elapsed/300:this.mode==='fairRun'?.71+this.elapsed/600:this.elapsed/B.dayDuration+.22;
    this.day=1+Math.floor(cycle); this.timeOfDay=cycle%1; this.stats.day=this.day;
    if(this.day>oldDay) { this.stats.nights++; this.stats.score+=B.score.day; this.emit('day',{day:this.day}); }
    if((oldPhase<.36&&this.timeOfDay>=.36)||(oldPhase<.70&&this.timeOfDay>=.70))this.stats.rushHours++;
    if(this.tutorial===1&&!this.signals[0]&&this.stats.passed>0){this.tutorial=2;this.spawn(1,'taxi',0);}
    if(this.tutorial===3&&this.stats.passed>=2)this.tutorial=4;
    if(this.tram)this.updateTram(dt);
    else if(this.orders)this.updateTimetable();
    if(this.director&&this.tutorial>=3)this.updateDirector(dt);
    this.updateEvent(dt);
    if(this.highway)updateConvoy(this,dt);
    if(this.escort){
      if(this.waitingPeople[0]&&!this.northCrossingBusy)this.cross(0);
      if(!this.waitingPeople[0]&&!this.crossingOccupied(0))this.escort=false;
    }
    if(!this.escort&&this.handoff!==null&&!this.tram?.release&&!this.handoffBusy(this.handoff)){
      const d=this.handoff;this.handoff=null;
      this.command({type:'toggle',direction:d});
    }
    const p=this.profile();
    for(const lane of this.lanes)lane.length=0;
    this.wrecks.length=0;
    for(const v of this.vehicles)if(v.active){
      this.lanes[v.direction].push(v);
      if(v.crashLeft>0)this.wrecks.push(v);
    }
    for(const lane of this.lanes)lane.sort((a,b)=>b.s-a.s);
    for(const lane of this.lanes)for(let i=0;i<lane.length;i++)this.move(lane[i],lane,i,dt,p);
    this.updatePeople(dt);
    this.collisions();
    if(!this.running)return;
    this.updateQueues(dt);
    if(!this.running)return;
    if(this.requiredOrders){
      this.stats.requiredRuns=0;
      for(const order of this.requiredOrders){
        if(order.status==='delivered')this.stats.requiredRuns++;
        else if(order.status==='missed'||this.elapsed>order.due){
          order.status='missed';
          this.end('goal');return;
        }
      }
      if(this.practice?.status==='delivered'){this.end('complete');return;}
    }
    this.dangerClock-=dt;
    if(this.dangerClock<=0){this.dangerClock=.1;this.updateDanger();}
    const bad=this.queues.some(q=>q.longest>B.timelyWait||q.jam>0);
    this.flow=clamp(this.flow-dt*this.flowDecay*(bad?5:1),1,B.flowMax);
    this.stats.maxFlow=Math.max(this.stats.maxFlow,this.flow);
    if (this.elapsed >= this.duration) {
      const met=storyGoalMet(this.stats,this.assignment);
      this.end(met ? 'complete' : 'goal');
    } else if (!Number.isFinite(this.duration) && this.elapsed >= this.duty.number * SERVICE.dutySeconds) {
      const record=this.dutyRecord(),qualified=storyGoalMet(record,DUTY);
      if(qualified&&!record.collisions)this.stats.cleanShifts++;
      this.emit('dutyClosed',record);
      if(this.finishAfterDuty){this.end(qualified?'relieved':'goal');return;}
      this.duty={number:record.number+1,passed:this.stats.passed,promptPasses:this.stats.promptPasses,
        collisions:this.stats.collisions,pedestrians:this.stats.pedestrians};
    }
  }

  get urgentVehicle() {
    let urgent=null;
    for(const car of this.vehicles){
      if(!car.active||car.crashLeft>0||car.emergencyFailed||!VEHICLES[car.kind].emergencyPriority)continue;
      if(!urgent||car.emergencyLeft<urgent.emergencyLeft||car.emergencyLeft===urgent.emergencyLeft&&car.serial<urgent.serial)urgent=car;
    }
    return urgent;
  }

  dutyRecord() {
    return { number:this.duty.number, passed:this.stats.passed-this.duty.passed, pedestrians:this.stats.pedestrians-this.duty.pedestrians,
      promptPasses:this.stats.promptPasses-this.duty.promptPasses, collisions:this.stats.collisions-this.duty.collisions };
  }

  move(v,lane,index,dt,profile) {
    const def=VEHICLES[v.kind]; v.age+=dt;
    if(v.crashLeft>0) { v.crashLeft-=dt; if(v.crashLeft<=0)v.active=false; return; }
    if(def.emergencyPriority&&!v.emergencyFailed) {
      v.emergencyLeft=v.order?v.order.due-this.elapsed:advanceClock(v.emergencyLeft,-dt);
      if(v.order?v.order.status==='missed':v.emergencyLeft<=0) { v.emergencyFailed=true; this.stats.emergencyFailed++; this.stats.score=Math.max(0,this.stats.score-B.emergencyPenalty); this.flow=Math.max(1,this.flow-.35); this.emit('emergencyFailed',v); }
    }
    let limit=Infinity;
    const stop=v.route.entry-B.stopMargin-v.length/2;
    if (!v.committed) {
      const clear = (this.signals[v.direction] || def.reckless && !v.obey && v.s>=stop-.15) && this.destinationClear(v);
      if (def.reckless && !v.obey && !this.signals[v.direction] && clear && index===0 && v.s >= stop-.15 && v.runnerAt===null) {
        v.runnerAt = this.time + SERVICE.runnerWarning;
        this.emit('reckless',v);
      }
      const runningRed = v.runnerAt !== null && this.time >= v.runnerAt;
      if (v.broken>0 || !clear || (!this.signals[v.direction] && !runningRed)) limit=stop;
    }
    if(index>0) {
      const ahead=lane[index-1];
      if((v.s<v.route.entry+2&&ahead.s<ahead.route.entry+8)||ahead.route===v.route)limit=Math.min(limit,ahead.s-(ahead.length+v.length)/2-B.gap);
    }
    // Shared exits need following distance even when cars arrived from different approaches.
    if(v.s>v.route.exitS-2)for(const other of this.vehicles)if(other.active&&other!==v&&other.route.exit===v.route.exit&&other.s>other.route.exitS-2) {
      const gap=(other.s-other.route.exitS)-(v.s-v.route.exitS);
      if(gap>0)limit=Math.min(limit,v.s+gap-(other.length+v.length)/2-B.gap);
    }
    // Drivers already inside the junction brake short of a wreck in their swept path.
    for (const wreck of this.wrecks) if (wreck.active && wreck!==v && v.committed) {
      const braking=1+v.speed*v.speed/(2*def.brake);
      if(Math.hypot(wreck.x-v.x,wreck.z-v.z)>braking+(v.length+wreck.length)/2+1)continue;
      const pose=this.lookAhead;pose.length=v.length;pose.width=v.width;
      for(let ahead=.25;ahead<=braking+.5;ahead+=.5){
        sample(v.route,v.s+ahead,pose);
        if(overlaps(pose,wreck)){limit=Math.min(limit,v.s+Math.max(0,ahead-.55));break;}
      }
    }
    if(this.mode==='fairRun'&&v.order){
      const o=v.order,stopAt=v.route.exitS+FAIR.stop-this.map.entry;
      // A late coach can pass empty, but never pull away during boarding.
      if(o.status==='enroute'&&!o.openAt&&v.s>=stopAt-.015&&v.speed===0){
        o.atStop=true;
        const tail=this.people.find(p=>p.active&&p.platform!=null&&p.slot===FAIR.group-1);
        if(tail?.waiting){
          o.openAt=this.time;o.boarded=0;o.first=tail.appearance-tail.slot;
        }
      }
      const boarding=o.openAt&&(!o.closeAt||this.time<o.closeAt+FAIR.doorTime);
      if(boarding||!o.openAt&&o.status==='enroute')limit=Math.min(limit,stopAt);
    }
    let target=v.maxSpeed*profile.speed;
    if(v.turn&&v.s>v.route.entry-1&&v.s<v.route.exitS)target*=.72;
    const gap=Math.max(0,limit-v.s);
    target=Math.min(target,Math.sqrt(2*def.brake*gap));
    if(v.broken>0){v.broken=Math.max(0,v.broken-dt);target=0;}
    const acceleration=def.accel*(def.bus||def.emergencyPriority?1+this.priorityBoost:1);
    v.speed=Math.max(0,v.speed+clamp(target-v.speed,-def.brake*dt,acceleration*dt));
    v.s=Math.max(v.s,Math.min(v.s+v.speed*dt,limit));
    if(limit-v.s<.015)v.speed=0;
    if(!v.committed && v.s>stop+.025){
      if(this.signals[v.direction])v.runnerAt=null;
      v.convoy=this.highway?.phase==='closed';v.committed=true;
      if(this.tram?.phase==='passing'&&v.direction%2===0)this.stats.alongside++;
      this.emit('vehicleEntered',v);
    }
    if(v.convoy && v.s>v.route.exitS+v.length/2+.25){
      this.stats[v.direction===0?'northConvoy':'southConvoy']++;v.convoy=false;
    }
    v.held=limit-v.s<1.5||v.broken>0;
    if(!v.committed&&v.held&&v.speed<1) {v.wait=advanceClock(v.wait,dt);this.stats.longestWait=Math.max(this.stats.longestWait,v.wait);}
    v.state=v.broken>0?'Broken':v.s>v.route.exitS?'Leaving':v.committed?'Crossing':v.speed<.1?'Waiting':v.speed<2?'Starting':'Approaching';
    sample(v.route,v.s,v);
    if(v.s>=v.route.length-.05)this.pass(v);
  }

  pass(v) {
    v.active=false;
    const def=VEHICLES[v.kind], timely=def.emergencyPriority?!v.emergencyFailed:v.wait<(def.scheduleTolerance??B.timelyWait);
    this.flow=flowAfter(this.flow,v.wait,timely&&(def.bus||def.emergencyPriority));
    this.stats.score+=passScore(def,this.flow,timely,this.mode);
    if (v.wait < B.timelyWait && this.flow >= SERVICE.premiumFlow) this.stats.promptPasses++;
    if(v.order?.status==='enroute'){
      v.order.status='delivered';
      this.stats.onSchedule++;
      if(v.order.sailing){
        this.stats[v.order.sailing]++;
        v.order.liftAt=Math.max(this.time,this.craneFreeAt);
        this.craneFreeAt=v.order.liftAt+HOIST_SECONDS;
      }
      this.emit('orderDelivered',v);
    }
    this.stats.passed++; if(def.bus)this.stats.buses++; else this.stats.cars++;
    if(def.emergencyPriority&&timely)this.stats.emergencyPassed++;
    this.stats.totalWait+=v.wait; this.stats.averageWait=this.stats.totalWait/this.stats.passed;
    this.stats.maxFlow=Math.max(this.flow,this.stats.maxFlow);
    if (this.circuit) {
      this.circuit.add(v.direction);
      if (this.circuit.size === this.directions.length) {
        this.circuit.clear();
        this.stats.circuits++;
        this.stats.score += B.circuitBonus;
        this.emit('circuitComplete');
      }
    }
    this.emit('vehiclePassed',v);
    if(this.flow>=4)this.emit('highFlow',{flow:this.flow});
  }

  queueHeld(d){
    if(this.escort||this.lanes[d].find(v=>v.active&&!v.committed)?.broken>0)return true;
    if(this.tram)return this.tram.release?d%2===1:this.handoff===d;
    return Boolean(bridgeHoldsQueue(this,d));
  }

  updateQueues(dt) {
    for(let d=0;d<4;d++) {
      const q=this.queues[d]; q.count=0;q.length=0;q.longest=0;q.average=0;
      for(const v of this.lanes[d])if(v.active&&!v.committed&&v.held&&v.speed<2) {q.count++;q.length+=v.length+B.gap;q.longest=Math.max(q.longest,v.wait);q.average+=v.wait;}
      if(q.count)q.average/=q.count;
      this.stats.longestQueue=Math.max(this.stats.longestQueue,q.count);
      const critical=Math.min(B.jamLength,(this.map.extent-this.map.entry-B.stopMargin)*.83);
      q.held=q.length>=critical&&this.queueHeld(d);
      if(q.held)continue;
      if(q.length>=critical) {
        if(q.jam===0)this.emit('jam',{direction:d});
        // Signal immediately, but only count a jam that lasts a full second against gold.
        const next=advanceClock(q.jam,dt);
        if(q.jam<1&&next>=1)this.stats.jams++;
        q.jam=next;
      }
      else {if(q.jam>0)this.emit('jamResolved',{direction:d});q.jam=0;}
      if(q.jam>=this.jamLimit&&!this.invulnerable){this.jamDirection=d;this.end('jam');return;}
    }
  }

  collisions() {
    for(const cell of this.grid)cell.length=0;
    for(const v of this.vehicles)if(v.active&&!v.crashLeft) {
      const gx=clamp(Math.floor(v.x/6)+6,0,11),gz=clamp(Math.floor(v.z/6)+6,0,11);
      for(let x=Math.max(0,gx-1);x<=Math.min(11,gx+1);x++)for(let z=Math.max(0,gz-1);z<=Math.min(11,gz+1);z++)for(const other of this.grid[z*12+x]) {
        if(v.crashLeft||other.crashLeft)continue;
        if(Math.hypot(v.speed*v.dx-other.speed*other.dx,v.speed*v.dz-other.speed*other.dz)<B.collisionSpeed)continue;
        if(overlaps(v,other,B.collisionInset)){this.crash(v,other);if(!this.running)return;}
      }
      this.grid[gz*12+gx].push(v);
    }
    for(const person of this.people)if(onCrosswalk(person))for(const v of this.vehicles)if(v.active&&!v.crashLeft&&v.speed>.4&&overlaps(v,person)) {
      person.active=false;this.crash(v,null,person);if(!this.running)return;break;
    }
  }

  crash(a,b,pedestrian) {
    if(this.invulnerable)return;
    this.circuit?.clear();
    const terminal=!b||this.mode==='hardcore'||this.stats.collisions+1>=3;
    if(terminal){
      // These actors belong to the finished shift. Its pools stop advancing at impact.
      const vehicles=b?[a,b]:[a];
      this.impact={vehicles,pedestrian,runner:vehicles.find(v=>v.committed&&v.runnerAt!==null)};
    }
    for(const car of [a,b])if(car?.order?.status==='enroute')car.order.status='missed';
    a.runnerAt=null;a.crashLeft=B.wreckTime-this.towDiscount;a.speed=0;a.state='Crashed';
    if(b){b.runnerAt=null;b.crashLeft=a.crashLeft;b.speed=0;b.state='Crashed';}
    this.stats.collisions++;this.flow=Math.max(1,this.flow-.85);this.stats.score=Math.max(0,this.stats.score-B.collisionPenalty);
    this.emit('collision',{x:a.x,z:a.z,direction:a.direction,pedestrian:!b});
    if(terminal)this.end(!b?'pedestrian':'collision');
  }

  queuePoint(direction,index,out) {
    return rotate(-this.map.width/2-1.6,-this.map.entry-.8-index*1.11,direction,out);
  }
  isPupil(appearance) {return this.mode==='schoolRun' && appearance<3;}
  get northCrossingBusy() {
    // Wait for all stop, then check the rear of traffic traversing this zebra.
    return this.signals.some(Boolean)||this.vehicles.some(v=>v.active && v.committed && (
      (v.direction===0 && v.s-v.length/2<=v.route.entry) ||
      (v.route.exit===0 && v.s-v.length/2<=v.route.exitS+1.6)));
  }
  crossingOccupied(direction){return this.people.some(p=>onCrosswalk(p)&&p.direction===direction);}
  cross(direction) {
    if(this.crossingOccupied(direction))return;
    if(direction===0 && (this.isPupil(this.pedestrianHead[0])||this.mode==='fairRun') && this.northCrossingBusy)return;
    const count=Math.min(this.waitingPeople[direction],8);let started=0;
    for(let i=0;i<count;i++) {
      const p=this.people.find(p=>!p.active);if(!p)break;
      this.queuePoint(direction,i,p);
      Object.assign(p,{active:true,direction,appearance:direction*8+this.pedestrianHead[direction]+i,schoolStep:0,platform:null,waiting:false,slot:i,fromX:p.x,fromZ:p.z,t:-i*.12,speed:.169+this.rng()*.002});started++;
    }
    this.waitingPeople[direction]-=started;this.pedestrianHead[direction]+=started;
    if(started)this.emit('pedestriansStarted',{direction,count:started});
  }

  updatePeople(dt) {
    for(const p of this.people)if(p.active) {
      if(p.platform!=null){
        const bus=this.orders.find(o=>o.openAt&&!o.closeAt);
        const boarding=bus&&this.time>=bus.openAt+FAIR.doorTime;
        const target=boarding?4.7-this.map.lane-VEHICLES.tourist.width/2:-p.slot*1.12;
        p.platform=Math.min(target,p.platform+dt*1.65);
        p.waiting=p.platform===target;
        p.z=-FAIR.stop-FAIR.door-Math.min(0,p.platform);
        p.x=4.7-Math.max(0,p.platform);
        p.dx=p.waiting||p.platform>0?-1:0;p.dz=p.dx?0:-1;
        if(boarding&&p.waiting){
          p.active=false;this.stats.boarded++;
          if(++bus.boarded===FAIR.group)bus.closeAt=this.time;
        }
        continue;
      }
      if(p.schoolStep){
        const [x,z]=SCHOOL_PATH[p.schoolStep],dx=x-p.x,dz=z-p.z,length=Math.hypot(dx,dz);
        const advance=dt*1.65;
        if(length<=advance){
          p.x=x;p.z=z;
          if(++p.schoolStep===SCHOOL_PATH.length){
            p.active=false;this.stats.pupils++;
            if(this.stats.pupils===3)this.emit('classArrived',p);
          }
        }else{
          p.dx=dx/length;p.dz=dz/length;p.x+=p.dx*advance;p.z+=p.dz*advance;
        }
        continue;
      }
      p.t+=dt*p.speed;
      // Feed the crossing in single file. The tail walks up the pavement as the head steps out.
      if(p.t<0){this.queuePoint(p.direction,-p.t/.12,p);continue;}
      const start=this.map.width/2+1.6;
      rotate(-start+(start+4.7)*Math.min(p.t,1),-this.map.entry-.8,p.direction,p);
      if(p.t>=1){
        if(this.isPupil(p.appearance)){p.schoolStep=1;p.dx=1;p.dz=0;}
        else if(this.mode==='fairRun'){p.platform=-p.z-FAIR.stop-FAIR.door;p.dx=0;p.dz=-1;}
        else p.active=false;
        this.stats.pedestrians++;this.stats.score+=Math.round(B.score.pedestrian*this.flow);this.emit('pedestrianPassed',p);
      }
    }
  }

  get waitingFreight(){
    let best=null;
    for(const lane of this.lanes){
      let ahead=0;
      for(const car of lane){
        if(!car.active||car.committed)continue;
        const order=car.order;
        if(order?.sailing&&order.status==='enroute'){
          const distance=car.route.entry-car.s;
          if(order.required)return {order,ahead,distance};
          if(!best||order.due<best.order.due||order.due===best.order.due&&
            (ahead<best.ahead||ahead===best.ahead&&distance<best.distance))best={order,ahead,distance};
        }
        ahead++;
      }
    }
    return best;
  }

  updateTram(dt) {
    const t=this.tram,order=this.orders[t.trip];
    if(!order||this.elapsed<order.at-TRAM.approach)return;
    const sign=order.direction===0?1:-1;
    if(t.phase==='idle'){
      t.phase='approaching';t.direction=order.direction;t.started=this.elapsed;
    }
    if(t.phase==='approaching'){
      const u=Math.min(1,(this.elapsed-t.started)/TRAM.approach);
      t.z=sign*((t.terminal-TRAM.stop)*u*u*(3-2*u)-t.terminal);
      if(u<1)return;
      t.phase='calling';order.status='enroute';
      if(this.director)for(const d of [0,2])this.spawn(d,'car',0);
      this.emit('tramCall',t);
    }
    if(t.phase==='calling'){
      if(this.elapsed<order.due)return;
      // A missed slot still has to clear the rails, but must not reopen road traffic.
      this.command({type:'tram'});
      t.release.fill(false);
    }
    if(t.phase==='clearing'){
      if(this.vehicles.some(v=>v.active&&v.committed&&v.direction%2&&v.s-v.length/2<v.route.exitS+1.6))return;
      t.phase='passing';
      for(const d of [0,2])this.signal(d,t.release[d]);
    }
    const distance=t.terminal-sign*t.z;
    t.speed=Math.min(TRAM.maxSpeed,t.speed+TRAM.accel*dt,Math.sqrt(2*TRAM.accel*distance));
    t.z+=sign*Math.min(distance,t.speed*dt);
    const tail=sign*t.z-TRAM.length/2;
    if(t.phase==='passing'&&tail>=this.map.entry+1.6){
      t.phase='leaving';t.release=null;
      for(const d of [0,2])this.signal(d,false);
      const onTime=this.elapsed<=order.due;
      order.status=onTime?'delivered':'missed';
      if(onTime)this.stats.onSchedule++;
      this.emit(onTime?'tramPassed':'tramMissed',t);
    }
    if(sign*t.z>=t.terminal){t.phase='idle';t.speed=0;t.trip++;}
  }

  updateTimetable() {
    for(const order of this.orders){
      if(order.status==='delivered'||order.status==='missed')continue;
      if(this.mode==='fairRun'&&!order.called&&this.elapsed>=order.at-FAIR.lead&&!this.orders.some(o=>o.openAt&&!o.closeAt)){
        order.called=true;
        if(!this.waitingPeople[0]&&!this.people.some(p=>p.active)){
          this.waitingPeople[0]=FAIR.group;this.emit('fairCall');
        }
      }
      if(this.elapsed>order.due){order.status='missed';continue;}
      if(order.status==='scheduled'&&this.elapsed>=order.tryAt){
        const car=this.spawn(order.direction,order.vehicle??this.contract.vehicle,order.turn);
        if(car){car.order=order;order.status='enroute';}
        else order.tryAt=this.elapsed+.5;
      }
    }
  }

  updateDirector(dt) {
    if(this.level&&this.elapsed>this.duration-12){this.platoon=null;return;} // Finish by draining the final wave.
    // A neighbouring light releases a short queue. Other approaches keep their normal traffic.
    if(this.elapsed>=this.nextWave-WAVE_WARNING&&this.elapsed<=this.duration-20&&!this.event&&!this.platoon){
      const side=this.contract?.crossTraffic;
      const direction=side?.direction??((this.seed%4+this.duty.number+Math.floor(this.nextWave/20))&3);
      const at=this.elapsed+WAVE_WARNING;
      this.platoon={direction,at,next:at,left:3};
      this.nextWave=side?Infinity:this.elapsed+(this.mode==='rush'?24:this.mode==='story'?34:Math.max(24,34-this.day*2));
    }
    const group=this.platoon;
    if(group&&this.elapsed>=group.next){
      const car=this.spawn(group.direction,group.left===2?'taxi':'car',group.left===1?1:0);
      if(car)group.left--;
      group.next=this.elapsed+(car?1.65:.35);
      if(!group.left||this.elapsed>=group.at+7)this.platoon=null;
    }
    this.spawnClock-=dt;
    if(this.spawnClock<=0) {
      const density=(this.level?.density??this.profile().density)*this.densityScale;
      this.spawnClock=1/Math.max(.05,density)*(.8+this.rng()*.4);
      let d=this.directions[Math.floor(this.rng()*this.directions.length)],kind;
      if(this.shift===0&&this.mode==='story'&&this.tutorial<4)d=1;
      if(group&&this.elapsed>=group.at){
        this.spawnClock*=1.8;
        if(group.direction===d)d=(d+2)%4;
      }
      if(this.event?.phase==='active'&&['surge','delivery'].includes(this.event.kind)) { d=this.event.direction;this.spawnClock*=.6;if(this.event.kind==='delivery')kind='van'; }
      const forced=this.forcedQueue[0];
      if(forced) {d=forced.direction;kind=forced.kind;}
      if(this.spawn(d,kind)&&forced)this.forcedQueue.shift();
    }
    if(this.level?.events&&!this.announced && this.time>12-SERVICE.warningLead){
      this.announced=true;
      this.triggerEvent(this.shift===6?'works':'delivery',1,true);
    }
    if(this.level&&!this.guaranteed&&this.time>12) {
      this.guaranteed=true;
      if(this.shift===3)this.forcedQueue.push({direction:1,kind:'bus'},{direction:3,kind:'truck'});
      if(this.level.objectives?.some(o=>o.stat==='emergencyPassed'))this.forcedQueue.push({direction:2,kind:'ambulance'});
      if(this.shift===7)this.forcedQueue.push({direction:3,kind:'reckless'});
    }
    if(this.mode==='story'&&!this.secondCall&&this.elapsed>=this.duration*.53){
      this.secondCall=true;
      if(this.shift===3)this.forcedQueue.push({direction:0,kind:'bus'});
      if(this.shift===5||this.shift===7)this.waitingPeople[3]=Math.min(16,this.waitingPeople[3]+3);
      if(this.level.objectives?.some(o=>o.stat==='emergencyPassed'))this.forcedQueue.push({direction:3,kind:'firetruck'});
    }
    if(this.level?.pedestrians||!this.level) {
      this.pedClock-=dt;
      if(this.pedClock<=0) {this.pedClock=(12+this.rng()*7)/this.profile().pedestrians;const d=this.directions[Math.floor(this.rng()*this.directions.length)];this.waitingPeople[d]=Math.min(16,this.waitingPeople[d]+1+Math.floor(this.rng()*3));}
    }
    if(this.level?.events||!this.level) {
      this.eventClock-=dt;
      if(this.eventClock<=0&&!this.event&&!this.platoon){this.eventClock=B.eventInterval/this.profile().events+this.rng()*15;this.triggerEvent(undefined,undefined,true);}
    }
  }

  triggerEvent(kind=EVENTS[Math.floor(this.rng()*EVENTS.length)],direction=this.directions[Math.floor(this.rng()*this.directions.length)],planned=false) {
    if(this.event||this.highway)return;
    const delayed=planned&&this.warningSeconds===B.eventWarning;
    this.event={kind,direction,phase:delayed?'scheduled':'warning',remaining:delayed?SERVICE.warningLead:this.warningSeconds,collisions:this.stats.collisions};
    if(!delayed)this.emit('eventWarning',this.event);
  }

  updateEvent(dt) {
    const e=this.event;if(!e)return;
    if (e.phase==='clearing') {
      if (this.vehicles.some(v=>v.active && v.committed && v.route.exit===e.direction && v.s < v.route.exitS + 10 + v.length/2)) return;
    } else {
      e.remaining-=dt;
      if(e.remaining>1e-8)return;
      if(e.phase==='scheduled'){e.phase='warning';e.remaining=B.eventWarning;this.emit('eventWarning',e);return;}
      if(e.phase==='warning' && e.kind==='works') { e.phase='clearing'; e.remaining=0; return; }
    }
    if(e.phase!=='active') {
      e.phase='active';e.remaining=B.eventDuration-(e.kind==='broken'?this.towDiscount:e.kind==='works'?this.recoveryDiscount:0);
      if(e.kind==='broken') {
        let lead;
        for(const v of this.vehicles)if(v.active&&!v.committed&&v.direction===e.direction&&(!lead||v.s>lead.s))lead=v;
        lead??=this.spawn(e.direction,'car',0);
        if(lead)lead.broken=e.remaining;
      }
      if(e.kind==='wave')this.waitingPeople[e.direction]=Math.min(16,this.waitingPeople[e.direction]+8);
      this.emit('eventStarted',e);
    } else {
      if(this.stats.collisions===e.collisions){this.stats.eventsCompleted++;this.stats.score+=B.score.event;}
      this.emit('eventEnded',e);this.event=null;
    }
  }

  danger(direction) {
    for(const v of this.vehicles)if(v.active&&v.direction===direction&&!v.committed)for(const other of this.vehicles)if(other.active&&other.direction!==direction&&other.committed&&other.s<other.route.exitS+other.length/2&&this.conflicts[v.route.id][other.route.id])return true;
    return false;
  }

  updateDanger() {
    for(const direction of this.directions){const active=this.danger(direction);if(active!==this.dangerStates[direction]){this.dangerStates[direction]=active;this.emit('danger',{direction,active});}}
  }

  end(reason) { if(!this.running)return;this.running=false;this.reason=reason;if(reason==='complete'&&!this.stats.collisions)this.stats.cleanShifts=1;this.emit('ended',{reason,stats:this.stats}); }
  clearTraffic() {for(const v of this.vehicles)v.active=false;for(const p of this.people)p.active=false;}
}
