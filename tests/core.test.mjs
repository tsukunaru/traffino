import { playBot } from './bot.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import { Simulation } from '../src/simulation.js';
import { makeRoutes, conflictMatrix, sample, overlaps } from '../src/routes.js';
import { INTERSECTIONS, BALANCE as B, VEHICLES, STORY, TRAINING } from '../src/config.js';
import { difficulty, flowAfter, passScore, medalFor, medalGaps, PauseState, InputCommands } from '../src/systems.js';
import { freshSave, parseSave, selectSave, Progress, SAVE_KEY } from '../src/progress.js';
import { strings, assignmentCars } from '../src/i18n.js';
const run=(g,seconds)=>{for(let i=0;i<Math.round(seconds/B.step)&&g.running;i++)g.tick();};
const isolated=options=>new Simulation({director:false,seed:77,...options});
const memory=()=>{const map=new Map();return {getItem:k=>map.get(k)??null,setItem:(k,v)=>map.set(k,v),removeItem:k=>map.delete(k)};};

test('routes are continuous, correctly directed, and geometry generates symmetric conflicts',()=>{
  for(const map of INTERSECTIONS) {
    const routes=makeRoutes(map),matrix=conflictMatrix(routes);assert.equal(routes.length,12);
    for(const a of routes) {
      let prev={};sample(a,0,prev);
      for(let s=.05;s<a.length;s+=.05){const next=sample(a,s,{});assert.ok(Math.hypot(next.x-prev.x,next.z-prev.z)<=.05001);assert.ok(Number.isFinite(next.dx));prev=next;}
      for(const b of routes)assert.equal(matrix[a.id][b.id],matrix[b.id][a.id]);
    }
    assert.equal(matrix[0][3],true,'north/east straight conflict');
    assert.equal(matrix[0][6],false,'opposite straight lanes do not conflict');
  }
});
test('the same simulation supports a T-junction and configured custom polylines',()=>{
  const map={...INTERSECTIONS[0],directions:[0,1,2]},g=isolated({map});assert.equal(g.spawn(3,'car',0),null);assert.ok(g.routes.every(r=>r.exit!==3&&r.direction!==3));g.signals[1]=true;g.spawn(1,'car',0);run(g,20);assert.equal(g.stats.passed,1);
  const custom={...map,routes:[{direction:0,turn:0,exit:2,entryIndex:1,exitIndex:2,points:[[-1,-25],[-1,-6],[-1,6],[-1,25]]}]};const route=makeRoutes(custom)[0];assert.equal(route.entry,19);assert.equal(route.exitS,31);assert.equal(sample(route,25,{}).z,0);
});
test('STOP brakes at the line; committed vehicles finish and cannot be recalled',()=>{
  const g=isolated(),v=g.spawn(0,'car',1);run(g,8);
  assert.equal(v.state,'Waiting');assert.ok(!v.committed);assert.equal(v.speed,0);
  const stop=v.s;g.command({type:'toggle',direction:0});run(g,.5);assert.ok(v.committed);assert.ok(v.s>stop);
  g.command({type:'toggle',direction:0});run(g,15);assert.equal(g.stats.passed,1);assert.equal(g.stats.collisions,0);
});
test('one direction with mixed turning vehicles respects following distance',()=>{
  const g=isolated();g.signals[0]=true;
  for(let i=0;i<60*75;i++){if(i%90===0)g.spawn(0,i%180===0?'bus':'car',(i/90)%3);g.tick();}
  assert.equal(g.stats.collisions,0);assert.ok(g.stats.passed>20,JSON.stringify(g.stats));
});
test('conflicting GO signals allow real errors and hardcore ends on the first collision',()=>{
  const g=isolated({mode:'hardcore'});g.spawn(0,'car',0);g.spawn(1,'car',0);g.signals.fill(true);run(g,15);
  assert.equal(g.running,false);assert.equal(g.reason,'collision');assert.equal(g.stats.collisions,1);
});
test('opposite straight traffic can pass simultaneously without false collisions',()=>{
  const g=isolated();g.spawn(0,'car',0);g.spawn(2,'truck',0);g.signals.fill(true);run(g,18);
  assert.equal(g.stats.collisions,0);assert.equal(g.stats.passed,2);
});
test('destination clearance holds new traffic until the exit becomes available',()=>{
  const g=isolated(),v=g.spawn(0,'car',0);g.signals[0]=true;
  g.event={kind:'works',direction:2,phase:'active',remaining:8,collisions:0};run(g,6);assert.ok(!v.committed);run(g,15);assert.equal(g.stats.passed,1);
});
test('low-speed shallow collider contact does not register as a crash',()=>{
  const g=isolated();const a=g.spawn(0,'car',0),b=g.spawn(1,'car',0);a.x=b.x=0;a.z=b.z=0;a.speed=b.speed=.1;g.collisions();assert.equal(g.stats.collisions,0);
  assert.ok(overlaps(a,b));
});
test('physical queues cause independent jam timers, including long vehicles',()=>{
  for(const kind of ['car','truck']) {
    const g=isolated();for(let i=0;i<2400&&g.running;i++){if(i%20===0){g.spawn(0,kind,0);g.spawn(1,kind,0);}g.tick();}
    assert.equal(g.reason,'jam',kind);assert.ok(g.queues[0].jam>0);assert.ok(g.queues[1].jam>0);
  }
});
test('hardcore jam expires on the last tick of the grace period',()=>{
  const g=isolated({mode:'hardcore'});
  for(let i=0;i<600&&!g.queues[0].jam;i++){if(i%30===0)g.spawn(0,'car',0);g.tick();}
  run(g,g.jamLimit-2*B.step);
  assert.ok(g.running);g.tick();assert.equal(g.reason,'jam');
});
test('opening a jammed approach during grace clears the countdown',()=>{
  const g=isolated();for(let i=0;i<1800&&!g.queues[0].jam;i++){if(i%30===0)g.spawn(0,'car',0);g.tick();}
  assert.ok(g.queues[0].jam>0);g.command({type:'toggle',direction:0});run(g,8);assert.ok(g.running);assert.equal(g.queues[0].jam,0);
});
test('emergencies award success and timeout exactly once',()=>{
  const pass=isolated();pass.signals[0]=true;pass.spawn(0,'ambulance',0);run(pass,15);assert.equal(pass.stats.emergencyPassed,1);
  const fail=isolated();fail.spawn(0,'ambulance',0);run(fail,fail.emergencyLimit-B.step);
  assert.equal(fail.stats.emergencyFailed,0);
  fail.tick();assert.equal(fail.stats.emergencyFailed,1);
  run(fail,10);assert.equal(fail.stats.emergencyFailed,1);assert.equal(fail.stats.emergencyPassed,0);
});
test('pedestrians are pooled and share collision responsibility',()=>{
  const g=isolated();g.waitingPeople[0]=4;g.cross(0);assert.equal(g.waitingPeople[0],0);
  const walkers=g.people.filter(p=>p.active);
  assert.deepEqual(walkers.map(p=>p.appearance),[0,1,2,3]);
  assert.equal(new Set(walkers.map(p=>p.x+','+p.z)).size,4);
  g.tick();assert.equal(walkers[3].x,walkers[3].fromX);assert.equal(g.pedestrianHead[0],4);
  run(g,9);assert.equal(g.stats.pedestrians,4);assert.equal(g.people.filter(p=>p.active).length,0);
  const bad=isolated();const p=bad.people[0];Object.assign(p,{active:true,x:0,z:0});const v=bad.spawn(0,'car',0);Object.assign(v,{x:0,z:0,speed:3});bad.collisions();assert.equal(bad.reason,'pedestrian');
});
test('events warn, activate, finish; termination does not tick events again',()=>{
  const g=isolated();g.triggerEvent('wave',2);assert.equal(g.event.phase,'warning');run(g,4.1);assert.equal(g.event.phase,'active');assert.equal(g.waitingPeople[2],8);run(g,17);assert.equal(g.event,null);assert.equal(g.stats.eventsCompleted,1);
  g.triggerEvent('surge',0);g.end('quit');const time=g.time;run(g,30);assert.equal(g.time,time);
});
test('work crews wait for the outgoing lane to drain and dispatch gear shortens the closure',()=>{
  for(const map of INTERSECTIONS){
    const g=isolated({map,survey:true,crew:true}),outgoing=g.spawn(0,'bus',0);
    g.signals[0]=true;
    run(g,4.9);
    assert.ok(outgoing.committed);
    g.triggerEvent('works',outgoing.route.exit);
    assert.equal(g.event.remaining,8);
    g.updateEvent(8);assert.equal(g.event.phase,'clearing');
    const incoming=g.spawn(0,'car',0);assert.ok(!g.destinationClear(incoming));
    g.updateEvent(.1);assert.equal(g.event.phase,'clearing');
    run(g,5);assert.equal(g.event.phase,'active');assert.ok(g.event.remaining<=13);
    run(g,15);assert.equal(g.event,null);assert.ok(incoming.committed||!incoming.active);
  }
});

test('a breakdown pauses only its blocked queue and the existing countdown resumes after repairs',()=>{
  const g=isolated();
  for(let i=0;i<600&&!g.queues[0].jam;i++){if(i%30===0)g.spawn(0,'car',0);g.tick();}
  const q=g.queues[0],before=q.jam;
  assert.ok(before>0);
  g.triggerEvent('broken',0);g.updateEvent(g.warningSeconds);
  const repaired=g.lanes[0][0];
  run(g,B.eventDuration-2);
  assert.ok(g.running&&q.held);assert.equal(q.jam,before);
  assert.equal(g.queueHeld(1),false);
  run(g,3);
  assert.ok(!q.held&&q.jam>before);
  g.command({type:'toggle',direction:0});run(g,6);
  assert.ok(g.running&&repaired.committed);assert.equal(q.jam,0);
});

test('a breakdown selects the front vehicle even when a follower reuses an older slot',()=>{
  const g=isolated(),slot=g.spawn(1,'car',0),lead=g.spawn(0,'bus',0);
  slot.active=false;
  const stop=lead.route.entry-B.stopMargin-lead.length/2;
  lead.s=stop-.05;lead.speed=4;
  const follower=g.spawn(0,'taxi',0);
  assert.ok(follower.id<lead.id);
  g.command({type:'direct',direction:0});
  g.triggerEvent('broken',0);g.updateEvent(g.warningSeconds);
  run(g,1);
  assert.ok(lead.broken>0&&lead.s<=stop&&!lead.committed);
  assert.equal(follower.broken,0);
});

test('a driver already waiting to turn left can be sent straight when a ban takes effect',()=>{
  const g=isolated(),car=g.spawn(0,'car',1);
  run(g,5);g.triggerEvent('turn',0);
  assert.equal(g.detourOption(),null);
  g.updateEvent(g.warningSeconds);g.command({type:'toggle',direction:0});run(g,1);
  assert.ok(!car.committed);
  assert.equal(g.detourOption()?.car,car);
  g.command({type:'detour',direction:car.serial});run(g,1);
  assert.equal(car.turn,0);assert.ok(car.committed);assert.equal(g.detourOption(),null);
});

test('a works detour reroutes only the offered lead car and still requires a green signal',()=>{
  const g=isolated();g.triggerEvent('works',2);g.updateEvent(4);g.updateEvent(.1);
  const car=g.spawn(0,'car',0);run(g,6);
  const next=g.spawn(0,'taxi',0);run(g,3);
  const offer=g.detourOption();
  assert.equal(offer.car,car);assert.notEqual(offer.route.exit,2);
  g.command({type:'detour',direction:next.serial});assert.equal(car.route.exit,2);
  g.command({type:'detour',direction:car.serial});run(g,.2);
  assert.equal(car.route,offer.route);assert.equal(car.committed,false);assert.equal(next.route.exit,2);
  g.command({type:'toggle',direction:0});run(g,2);assert.ok(car.committed);
});

test('flow, scores, difficulty and medals have meaningful independent criteria',()=>{
  assert.ok(flowAfter(1,2)>flowAfter(1,40));assert.equal(flowAfter(5,0,true),5);
  assert.ok(passScore(VEHICLES.bus,2,true,'endless')>passScore(VEHICLES.car,2,true,'endless'));
  assert.ok(difficulty(9,.3).density>difficulty(1,.3).density);assert.ok(difficulty(999,.3).density<2);
  const stats={passed:20,score:1000,averageWait:2,maxFlow:5,collisions:0,jams:0};assert.equal(medalFor(stats,0),3);assert.equal(medalFor({...stats,collisions:2},0),1);
});
test('pause reasons compose; clearing an ad never clears a manual pause',()=>{
  const changes=[],p=new PauseState(v=>changes.push(v));p.set('user',true);p.set('ad',true);p.set('ad',false);assert.ok(p.paused);p.set('user',false);assert.ok(!p.paused);assert.deepEqual(changes,[true,false]);
  const q=new InputCommands(),g=isolated();for(let i=0;i<1000;i++)q.push('toggle',0);assert.equal(q.queue.length,16);q.drain(g);assert.equal(g.signals[0],false);
});
test('all-stop reaches the junction even when the input queue is full',()=>{
  const q=new InputCommands(),g=isolated();
  for(let i=0;i<16;i++)q.push('direct',2);
  q.push('stopAll');q.drain(g);
  assert.ok(!g.signals.some(Boolean));
  assert.equal(g.pendingGreen,null);
});

test('one minute is exactly 3600 ticks and a delivery on the deadline still counts',()=>{
  const shift=isolated({mode:'story',shift:0});
  shift.tutorial=4;
  run(shift,60);
  assert.equal(shift.running,false);
  assert.equal(shift.elapsed,60);
  const g=isolated({mode:'dockRun',signedBefore:3});
  const first=g.requiredOrders[0];
  run(g,first.at);
  assert.equal(first.status,'enroute');
  run(g,first.due-first.at-B.step);
  const truck=g.vehicles.find(v=>v.order===first);
  truck.s=truck.route.length-.01;truck.committed=true;
  g.tick();
  assert.equal(g.elapsed,first.due);
  assert.equal(first.status,'delivered');
});

test('versioned saves validate, migrate, recover and do not overwrite future data',()=>{
  const storage=memory(),s=freshSave();s.coins=120;s.version=1;assert.equal(parseSave(JSON.stringify(s)).version,freshSave().version);
  assert.equal(parseSave('{bad'),null);assert.equal(parseSave({version:30}),null);assert.equal(parseSave({...s,coins:-12}).coins,0);
  storage.setItem(SAVE_KEY,'broken');storage.setItem(SAVE_KEY+'.backup',JSON.stringify(s));const p=new Progress({storage});assert.equal(p.data.coins,120);p.save();assert.equal(parseSave(storage.getItem(SAVE_KEY)).coins,120);
  storage.setItem(SAVE_KEY,JSON.stringify({version:30}));const future=new Progress({storage});assert.equal(future.save(),false);assert.equal(JSON.parse(storage.getItem(SAVE_KEY)).version,30);
  assert.equal(selectSave({...s,updatedAt:3},{...s,coins:90,updatedAt:4}).coins,90);
});
test('progress settlement is incremental; rewards, purchases and claims cannot repeat',()=>{
  const storage=memory(),p=new Progress({storage,now:()=>1800000000000}),g=isolated({mode:'story'});g.stats.passed=200;g.stats.maxFlow=5;
  p.sync(g.stats,'story');const coins=p.data.coins;p.sync(g.stats,'story');assert.equal(p.data.coins,coins);
  assert.ok(p.claim('cars'));const rewarded=p.data.coins;assert.ok(!p.claim('cars'));assert.equal(p.data.coins,rewarded);
  assert.equal(p.data.coins,0);g.end('complete');p.finish(g);assert.ok(p.buy('coral'));const purchased=p.data.coins;p.buy('coral');assert.equal(p.data.coins,purchased);
  const restored=new Progress({storage});assert.equal(restored.data.coins,p.data.coins);assert.ok(restored.data.cosmetics.includes('coral'));
  assert.ok(p.claim('cars',true));assert.ok(!p.claim('cars',true));
  assert.ok(p.claim('cars','session'));assert.ok(!p.claim('cars','session'));p.start();assert.deepEqual(p.data.session.claimed,[]);assert.equal(p.data.session.progress.passed,undefined);
});
test('vehicle quotas preserve the first lesson and use the correct Russian plural',()=>{
  assert.equal(assignmentCars('ru',5),'Пропусти 5 машин.');
  assert.equal(assignmentCars('ru',21),'Пропусти 21 машину.');
  assert.equal(assignmentCars('ru',23),'Пропусти 23 машины.');
  assert.equal(assignmentCars('en',23),'Guide 23 vehicles through.');
});

test('RU and EN localization keys stay in sync',()=>assert.deepEqual(Object.keys(strings.ru).sort(),Object.keys(strings.en).sort()));

test('terminal collision stops the frame before another crash can change settled results',()=>{
  let settled;const g=isolated({mode:'hardcore',emit:(name,data)=>{if(name==='ended')settled=JSON.stringify(data.stats);}});
  for(let i=0;i<4;i++){const v=g.spawn(i,'car',0);Object.assign(v,{x:i<2?0:20,z:i<2?0:20,dx:i%2,dz:1-i%2,speed:5});}
  g.collisions();assert.equal(g.stats.collisions,1);assert.equal(JSON.stringify(g.stats),settled);
});

test('danger animation hook emits transitions only and leaves the player in control',()=>{
  const events=[],g=isolated({emit:(name,data)=>{if(name==='danger')events.push(data);}});
  const a=g.spawn(0,'car',0),b=g.spawn(1,'car',0);b.committed=true;b.s=b.route.entry+2;
  g.updateDanger();g.updateDanger();assert.deepEqual(events,[{direction:0,active:true}]);
  g.command({type:'toggle',direction:0});assert.equal(g.signals[0],true);
  b.active=false;g.updateDanger();assert.deepEqual(events.at(-1),{direction:0,active:false});assert.ok(a.active);
});

test('save roundtrip retains fractional flow and waiting statistics',()=>{
  const s=freshSave();s.totals.maxFlow=4.8;s.totals.longestWait=12.75;s.daily.date='2026-09-21';s.daily.progress.maxFlow=4.8;s.session.progress.maxFlow=4.8;
  const restored=parseSave(JSON.stringify(s));assert.equal(restored.totals.maxFlow,4.8);assert.equal(restored.totals.longestWait,12.75);assert.equal(restored.daily.progress.maxFlow,4.8);assert.equal(restored.session.progress.maxFlow,4.8);
});

test('onboarding does not spend the shift timer while the first instructions are being read',()=>{
  const g=isolated({mode:'story'});run(g,90);assert.equal(g.elapsed,0);assert.ok(g.running);g.command({type:'toggle',direction:0});run(g,12);g.command({type:'toggle',direction:0});g.command({type:'toggle',direction:1});run(g,1);assert.ok(g.elapsed>0);
});
test('endless crosses multiple days; rush ends on its configured timer',()=>{
  const endless=isolated();run(endless,400);assert.equal(endless.day,3);assert.equal(endless.stats.nights,2);assert.ok(endless.running);
  const rush=isolated({mode:'rush'});run(rush,151);assert.equal(rush.reason,'goal');assert.ok(Math.abs(rush.time-150)<.02);
});
test('seeded fixed-step traffic is reproducible and object pools are bounded',()=>{
  const a=new Simulation({mode:'endless',seed:333}),b=new Simulation({mode:'endless',seed:333});run(a,10);run(b,10);assert.deepEqual(a.stats,b.stats);assert.deepEqual(a.vehicles.map(v=>[v.active,v.s,v.kind]),b.vehicles.map(v=>[v.active,v.s,v.kind]));assert.equal(a.vehicles.length,B.capacity);assert.equal(a.people.length,B.pedestrianCapacity);
});
test('a warned runner can be held at red or can cause a real crossing collision',()=>{
  for(const intervene of [false,true]){
    const events=[],g=isolated({emit:name=>events.push(name)}),runner=g.spawn(0,'reckless',0);
    while(runner.runnerAt===null && g.time<10)g.tick();
    assert.ok(events.includes('reckless'));assert.ok(runner.runnerAt-g.time>=3.99);
    const cross=g.spawn(1,'car',0);run(g,3.4);
    assert.equal(runner.committed,false);
    if(intervene)g.command({type:'stopAll'});
    g.command({type:'toggle',direction:1});run(g,5);
    assert.equal(g.stats.collisions,intervene?0:1);
    assert.equal(runner.committed,!intervene);
    if(intervene){assert.ok(cross.committed);assert.equal(runner.runnerAt,null);}
    else {assert.equal(runner.state,'Crashed');assert.ok(cross.crashLeft>0);}
  }
});

// A deliberately conservative player bot: inspect only public game state, clear an approach,
test('a blind four-second rotation fails after the lesson on every district',()=>{
  for(const map of INTERSECTIONS){
    const g=new Simulation({mode:'story',shift:1,map});
    let last=-1;
    while(g.running&&g.elapsed<=g.duration){
      const direction=Math.floor(g.elapsed/4)%4;
      if(direction!==last)g.command({type:'direct',direction});
      last=direction;
      g.tick();
    }
    assert.equal(g.reason,'jam',map.id);
  }
});

// Wait for the crossing to empty, then choose the largest / oldest queue. No invulnerability.
test('all eight story shifts are finishable through normal commands in each district',()=>{
  for(const map of INTERSECTIONS)for(let shift=0;shift<STORY.length;shift++) {
    const g=new Simulation({mode:'story',shift,map});playBot(g);
    assert.equal(g.reason,'complete',`${map.id} shift ${shift+1}: ${JSON.stringify(g.stats)} ${JSON.stringify(g.event)} ${JSON.stringify(g.queues)} ${JSON.stringify(g.vehicles.filter(v=>v.active).map(v=>[v.kind,v.direction,v.turn,v.s,v.state]))}`);assert.ok(medalFor(g.stats,shift)>0);
  }
});
test('each story gold medal is reachable with earned talents and ordinary signals',()=>{
  // Different signal cadences and crossing windows, with the regular traffic director running.
  const routes=[[12,0],[12,0],[22,0],[12,0],[12,0],[12,82],[22,60],[12,44]];
  const skills=TRAINING.map(t=>t.id);
  for(let shift=0;shift<STORY.length;shift++){
    const g=new Simulation({mode:'story',shift,skills});
    const [decisionTicks,crossAfter]=routes[shift];
    playBot(g,undefined,{decisionTicks,pedestrianGoal:()=>g.elapsed<crossAfter?0:undefined});
    assert.equal(g.reason,'complete');
    assert.equal(medalFor(g.stats,shift),3,`shift ${shift+1} ${JSON.stringify(medalGaps(g.stats,shift,3))}`);
  }
});

test('queue alarms are immediate and only sustained jams count against gold',()=>{
  const alarms=[],g=isolated({emit:name=>alarms.push(name)});
  const lane=g.lanes[0];
  const car={active:true,held:true,speed:0,length:4,wait:2};
  lane.push(car,car,car);
  g.updateQueues(.75);
  assert.deepEqual(alarms,['jam']);assert.equal(g.stats.jams,0);
  lane.pop();g.updateQueues(.25);
  lane.push(car);g.updateQueues(.75);g.updateQueues(.25);g.updateQueues(.5);
  assert.equal(g.stats.jams,1);assert.equal(g.queues[0].jam,1.5);
  assert.deepEqual(alarms,['jam','jamResolved','jam']);
});

test('rush hour can be completed at full configured traffic density',()=>{
  const g=new Simulation({mode:'rush',seed:1007});playBot(g);assert.equal(g.reason,'complete');assert.ok(g.stats.passed>=50&&g.stats.circuits>=6);assert.equal(g.stats.collisions,0);
});

test('baton hands off only after the crossing clears and a manual stop cancels it',()=>{
  const g=isolated(),car=g.spawn(0,'bus',0);
  g.command({type:'direct',direction:0});
  while(!car.committed&&g.time<12)g.tick();
  assert.ok(car.committed);
  const direct={type:'direct',direction:1};
  g.command(direct);g.command(direct);
  assert.equal(g.pendingGreen,1);assert.ok(!g.signals.some(Boolean));
  g.command({type:'stopAll'});assert.equal(g.pendingGreen,null);
  g.command(direct);g.command({type:'toggle',direction:1});assert.equal(g.pendingGreen,null);
  g.command(direct);
  while(!g.signals[1]&&g.time<22)g.tick();
  assert.ok(car.s-car.length/2>car.route.exitS+1.6);
  assert.deepEqual(g.signals,[false,true,false,false]);
  g.command(direct);assert.ok(g.signals[1]);
  g.command({type:'close',direction:1});g.command({type:'close',direction:1});
  assert.ok(!g.signals.some(Boolean));
  g.waitingPeople[3]=1;g.command({type:'pedestrian',direction:3});
  g.command(direct);run(g,1);assert.equal(g.pendingGreen,1);
  run(g,9);assert.ok(g.signals[1]);
});

test('sweeping respects the first lesson and cannot toggle off a requested convoy',()=>{
  const lesson=isolated({mode:'story',shift:0});
  lesson.command({type:'direct',direction:2});assert.equal(lesson.tutorial,0);
  lesson.command({type:'direct',direction:0});lesson.command({type:'close',direction:0});
  assert.equal(lesson.tutorial,1);assert.ok(lesson.signals[0]);
  const bridge=isolated({mode:'highway'});
  for(const d of [0,0,2,2]){
    bridge.command({type:'direct',direction:d});
    assert.equal(bridge.pendingGreen,d);assert.equal(bridge.signals[2-d],false);
  }
  bridge.command({type:'close',direction:2});
  assert.equal(bridge.pendingGreen,null);
});

test('medal advice matches inclusive thresholds and names only failed requirements',()=>{
  const level=STORY[0];
  const stats={passed:level.goal,score:level.medals[1],maxFlow:level.flow[1],averageWait:level.wait[1],collisions:0,jams:0};
  assert.equal(medalFor(stats,0),3);
  assert.deepEqual(medalGaps(stats,0,3),[]);
  assert.equal(medalFor({...stats,maxFlow:stats.maxFlow-Number.EPSILON},0),3);
  for(const [key,delta] of Object.entries({averageWait:.001,maxFlow:-.001,score:-1,jams:1,collisions:1})){
    const missed={...stats,[key]:stats[key]+delta};
    assert.equal(medalFor(missed,0),2);
    assert.deepEqual(medalGaps(missed,0,3).map(rule=>rule.key),[key]);
  }
  assert.deepEqual(medalGaps({...stats,collisions:2,jams:1},0,2),[{key:'collisions',max:1}]);
});
