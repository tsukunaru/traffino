import test from 'node:test';
import assert from 'node:assert/strict';
import { Simulation } from '../src/simulation.js';
import { insideWorkZone, ROAD_DUTY } from '../src/highway.js';
import { overlaps } from '../src/routes.js';
import { Progress } from '../src/progress.js';

function tick(g,seconds) { for(let i=0;i<Math.ceil(seconds*60)&&g.running;i++)g.tick(); }

test('a lift waits for the last bumper, preserves a queued signal and can be cancelled with all stop',()=>{
  const g=new Simulation({mode:'highway',incident:'river',director:false,seed:2}),h=g.highway;
  g.command({type:'lift'});assert.equal(h.phase,'open');
  tick(g,6);g.command({type:'toggle',direction:0});tick(g,2.1);
  assert.ok(h.calling&&g.vehicles.some(insideWorkZone));
  g.command({type:'lift'});g.command({type:'lift'});
  assert.ok(g.greenQueued(0)&&!g.signals[0]);
  g.command({type:'stopAll'});assert.ok(!g.greenQueued(0));
  g.command({type:'direct',direction:2});
  assert.ok(!g.greenQueued(0)&&g.greenQueued(2));
  let sawTail=false;
  while(h.resume&&g.time<40){
    if(g.vehicles.some(insideWorkZone)){
      if(g.vehicles.some(v=>insideWorkZone(v)&&v.s>v.route.exitS))sawTail=true;
      assert.equal(h.gate,0);
    }
    assert.ok(!g.signals.some(Boolean));g.tick();
  }
  assert.ok(sawTail);assert.equal(g.stats.sailings,1);
  assert.deepEqual(g.signals,[false,false,true,false]);
});

test('drawbridge payroll requires both timetables, with one premium for all six trips',()=>{
  for(const [delays,paid,perfect] of [[[7,0,9],true,true],[[7,16,9],true,false],[[0,0,0],false,false],[[16,16,16],false,false]]){
    const g=new Simulation({mode:'highway',incident:'river',seed:2}),h=g.highway,p=new Progress();p.start();
    for(const direction of g.directions)g.command({type:'toggle',direction});
    while(g.running){
      if(h.calling&&g.elapsed>=g.level.calls[h.trip]+delays[h.trip])g.command({type:'lift'});
      g.tick();
      if(h.gate>0)assert.ok(!g.vehicles.some(insideWorkZone));
      if(h.angle>0)assert.equal(h.gate,1);
      if(Math.abs(h.x)<9)assert.equal(h.angle,1);
    }
    assert.equal(g.stats.collisions,0);assert.equal(g.reason,paid?'complete':'goal');
    assert.equal(g.stats.sailings,delays.filter(t=>t<g.level.window).length);
    const reward=p.finish(g);
    assert.equal(reward.perfect??0,perfect?12:0);
    assert.equal(reward.bonus,paid?28+(perfect?12:0):0);
    assert.equal(reward.coins,paid?g.stats.passed+reward.bonus:0);
    assert.equal(p.finish(g),reward);assert.equal(p.data.coins,reward.coins);
  }
});

test('a queue cannot time out while the recovery crew controls both signals',()=>{
  const g=new Simulation({mode:'highway',director:false}),lane=g.lanes[0];
  for(const car of g.vehicles.filter(v=>v.active&&v.direction===0)){car.held=true;car.length=10;lane.push(car);}
  g.queues[0].jam=g.jamLimit-.1;g.highway.phase='draining';
  g.updateQueues(1);assert.ok(g.running);
  g.highway.phase='open';g.highway.releasedAt[0]=g.time;g.signal(0,true);
  g.updateQueues(1);assert.ok(g.running);
  g.time+=3;g.updateQueues(1);assert.equal(g.reason,'jam');
});

test('only a requested handoff protects a long queue while the opposite tail clears',()=>{
  for(const cancel of [false,true]){
    const g=new Simulation({mode:'highway',incident:'crash',seed:415,director:false});
    g.spawn(2,'bus',0);tick(g,3);g.command({type:'toggle',direction:0});tick(g,2);
    const q=g.queues[2],before=q.longest,requestedAt=g.time;
    assert.equal(q.count,3);assert.ok(g.vehicles.some(insideWorkZone));
    g.command({type:'toggle',direction:2});
    const debt=g.jamLimit-.1;q.jam=debt;tick(g,1);
    assert.ok(g.running&&!g.signals[2]);assert.equal(q.jam,debt);assert.ok(q.longest>before);
    if(cancel){g.command({type:'stopAll'});tick(g,.15);assert.equal(g.reason,'jam');}
    else {
      tick(g,8);assert.ok(g.running&&g.signals[2]);assert.ok(g.highway.releasedAt[2]>requestedAt);
      const releasedAt=g.highway.releasedAt[2];
      g.command({type:'stopAll'});g.command({type:'toggle',direction:2});
      assert.equal(g.highway.releasedAt[2],releasedAt);
    }
  }
});

test('opposite requests wait for the tail, are cancellable, and clearance restores normal lanes',()=>{
  const g=new Simulation({mode:'highway',incident:'crash',seed:902,director:false});
  const h=g.highway, first=g.vehicles[0], opposite=g.vehicles[2];
  assert.equal(h.vehicles.length,2);
  assert.deepEqual(g.signals,[false,false,false,false]);
  g.command({type:'toggle',direction:0});tick(g,1.6);
  assert.ok(insideWorkZone(first));
  g.command({type:'toggle',direction:2});
  assert.equal(h.requested,2);assert.ok(g.signals.every(s=>!s));
  g.command({type:'stopAll'});assert.equal(h.requested,null);
  g.command({type:'toggle',direction:2});
  let sawRear=false;
  for(let i=0;i<900&&!g.signals[2];i++){
    if(first.s>first.route.exitS && insideWorkZone(first))sawRear=true;
    assert.ok(!opposite.committed);g.tick();
  }
  assert.ok(sawRear);assert.ok(g.signals[2]);assert.equal(insideWorkZone(first),false);
  tick(g,1.5);assert.ok(insideWorkZone(opposite));
  h.remaining=.02;tick(g,.05);assert.equal(h.phase,'draining');assert.ok(g.signals.every(s=>!s));
  while(g.vehicles.some(insideWorkZone)&&g.time<35)g.tick();
  tick(g,3);assert.ok(h.clearance>0&&h.clearance<1);assert.ok(h.vehicles[0].active&&Math.abs(h.vehicles[0].z)>1);assert.ok(g.signals.every(s=>!s));
  tick(g,3);assert.equal(h.phase,'open');assert.ok(g.signals[0]&&g.signals[2]);
  assert.ok(h.vehicles.every(v=>!v.active));assert.equal(g.stats.collisions,0);
  assert.ok(!g.spawn(2,'taxi',0).route.bypass);
});

test('both dispatches have variable repair times and can pay through ordinary convoy commands',()=>{
  const durations={repair:new Set(),crash:new Set()};
  const sides=new Set();
  for(const incident of ['repair','crash','freight'])for(const seed of [92,2032,8675309,448765]){
    const g=new Simulation({mode:'highway',incident,seed}),h=g.highway;
    durations[h.kind].add(h.duration);sides.add(h.blocked);
    assert.ok(h.duration>=ROAD_DUTY[h.kind][0]&&h.duration<=ROAD_DUTY[h.kind][1]);
    const p=new Progress();p.start();let next=0,lastGreen=-99,active=null;
    for(let i=0;i<9100&&g.running;i++){
      if(h.phase==='closed'){
        const green=g.directions.find(d=>g.signals[d]);
        if(green!==undefined && green!==active){active=green;lastGreen=g.time;next=2-green;}
        if(h.requested===null || green!==undefined && g.time-lastGreen>=5 && g.vehicles.some(v=>v.active&&!v.committed&&v.direction===next)){
          g.command({type:'toggle',direction:next});
        }
        const traffic=g.vehicles.filter(insideWorkZone);
        assert.ok(new Set(traffic.map(v=>v.direction)).size<=1);
        for(const v of traffic)for(const obstacle of h.vehicles){
          assert.ok(!overlaps(v,obstacle,.05),'vehicle strikes blocked lane');
        }
      }
      g.tick();
    }
    assert.equal(g.reason,'complete',JSON.stringify([incident,seed,g.stats,g.queues]));
    assert.ok(g.stats.northConvoy>=2 && g.stats.southConvoy>=2);
    const reward=p.finish(g);assert.ok(reward.coins>0);assert.equal(p.data.best.highway,g.stats.score);
    assert.equal(g.stats.collisions,0);
    if(incident==='freight'){assert.ok(g.stats.onSchedule>=2);assert.equal(reward.bonus,4+g.contract.fee);}
  }
  assert.equal(sides.size,2);
  assert.ok(durations.repair.size>1&&durations.crash.size>1);
  assert.ok(Math.max(...durations.crash)>=ROAD_DUTY.duration/2);
});
