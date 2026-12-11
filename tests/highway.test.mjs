import test from 'node:test';
import assert from 'node:assert/strict';
import { Simulation } from '../src/simulation.js';
import { insideWorkZone, ROAD_DUTY } from '../src/highway.js';
import { overlaps } from '../src/routes.js';
import { Progress } from '../src/progress.js';

function tick(g,seconds) { for(let i=0;i<Math.ceil(seconds*60)&&g.running;i++)g.tick(); }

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
