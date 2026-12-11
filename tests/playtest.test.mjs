import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtempSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {Simulation} from '../src/simulation.js';
import {Progress,SAVE_KEY,freshSave} from '../src/progress.js';
import {desktopStorage} from '../src/desktop-storage.js';
import files from '../desktop/profile.cjs';
import {residentAt,residentLooks,belongings,outerwear} from '../src/figures.js';
import {AudioSystem} from '../src/audio.js';
import {CONTRACTS,SERVICE} from '../src/config.js';

test('each of 72 residents reaches the street with a unique outfit and a consistent identity',()=>{
  const looks=Array.from({length:72},(_,id)=>residentAt(id,731));
  assert.equal(new Set(looks).size,72);
  assert.equal(new Set(looks.map(o=>o.style+'/'+o.kit)).size,72);
  assert.equal(residentAt(72,731),looks[0]);
  assert.equal(residentLooks.length,72);
  for(let kit=0;kit<6;kit++)for(const model of [outerwear(kit),belongings(kit)]){
    model.computeBoundingSphere();assert.ok(model.boundingSphere.radius>.09);model.dispose();
  }
});

test('all-stop can interrupt and resume the first lesson before or after commitment',()=>{
  for(const committed of [false,true]){
    const g=new Simulation({mode:'story',director:false}),first=g.vehicles.find(v=>v.active);
    g.command({type:'toggle',direction:0});
    if(committed)for(let i=0;i<1800&&!first.committed;i++)g.tick();
    assert.equal(first.committed,committed);
    g.command({type:'stopAll'});assert.ok(g.signals.every(s=>!s));
    if(!committed){assert.equal(g.tutorial,0);g.command({type:'toggle',direction:0});}
    for(let i=0;i<1800&&!g.stats.passed;i++)g.tick();
    assert.equal(g.stats.passed,1);g.command({type:'stopAll'});g.tick();
    assert.equal(g.tutorial,2);assert.equal(g.vehicles.filter(v=>v.active&&v.direction===1).length,1);
  }
});
test('closing east to drain traffic during the final lesson keeps the shift clock running',()=>{
  const g=new Simulation({mode:'story',director:false});g.clearTraffic();g.tutorial=3;g.stats.passed=1;
  g.spawn(1,'taxi',0);g.signal(1,true);g.tick();
  g.command({type:'toggle',direction:1});const elapsed=g.elapsed;
  for(let i=0;i<120;i++)g.tick();
  assert.equal(g.tutorial,3);assert.ok(g.elapsed>elapsed+1);
});
test('failed purchase or promotion rolls back; a failed payroll write can retry exactly once',()=>{
  const store=new Map();let broken=false;
  const storage={getItem:k=>store.get(k),setItem:(k,v)=>{if(broken&&k===SAVE_KEY)throw Error('disk');store.set(k,v);}};
  const p=new Progress({storage});p.data.coins=200;p.save();broken=true;
  assert.equal(p.learn('ledger'),false);assert.equal(p.data.coins,200);assert.equal(p.hasSkill('ledger'),false);
  broken=false;assert.ok(p.learn('ledger'));assert.ok(p.learn('dividend'));p.data.career.served=90;p.save();
  broken=true;assert.equal(p.promote('ledger'),false);assert.equal(p.grade,0);assert.equal(p.data.career.served,90);
  const g=new Simulation({mode:'rush'});g.stats.passed=26;g.end('complete');
  const result=p.finish(g),balance=p.data.coins;assert.ok(p.dirty&&result.coins>0);
  broken=false;assert.equal(p.finish(g),result);assert.ok(p.save());
  assert.equal(new Progress({storage}).data.coins,balance);assert.ok(!p.dirty);
});
test('tight schedules are optional, shorten actual deadlines and pay the extra quota at settlement',()=>{
  for(const owned of [false,true])for(const selected of [false,true])for(const extra of [0,1]){
    const p=new Progress(),skills=owned?['volume']:[],g=new Simulation({mode:'dockRun',skills,tightPlan:selected});
    p.data.career.learned=skills;const enabled=owned&&selected;
    assert.equal(g.orders[0].due,CONTRACTS.dockRun.runs[0].due-(enabled?SERVICE.planAdvance:0));
    g.stats.onSchedule=4+extra;g.stats.passed=24;g.end('complete');
    const paid=p.finish(g);assert.equal(paid.plan,enabled&&extra?SERVICE.planBonus:0);
    assert.equal(p.finish(g).coins,paid.coins);assert.equal(p.data.coins,paid.coins);
  }
});
test('a crossing incident keeps the actual pedestrian and does not blame a driver who only received a warning',()=>{
  const g=new Simulation({director:false}),car=g.spawn(1,'reckless',0);
  g.waitingPeople[3]=1;g.cross(3);g.updatePeople(.2);
  const person=g.people.find(p=>p.active);
  Object.assign(car,{x:person.x,z:person.z,runnerAt:g.time+3,speed:1});
  g.collisions();
  assert.equal(g.reason,'pedestrian');assert.equal(g.impact.pedestrian,person);
  assert.equal(g.impact.pedestrian.direction,3);assert.deepEqual(g.impact.vehicles,[car]);
  assert.equal(g.impact.runner,undefined);
  const atImpact=g.time;g.tick();assert.equal(g.time,atImpact);
});
test('one siren follows the live dispatch even when another service arrives or a vehicle slot is reused',()=>{
  const g=new Simulation({director:false}),urgent=g.spawn(3,'ambulance',0),other=g.spawn(1,'police',0);
  urgent.emergencyLeft=3;other.emergencyLeft=12;assert.equal(g.urgentVehicle,urgent);
  const a=new AudioSystem(car=>car.x/100),calls=[];a.paused=false;a.ctx={currentTime:1};a.musicLayers={};a.engines={};
  a.play=(name,volume,channel,cooldown,pan)=>{if(['ambulance','police','firetruck'].includes(name))calls.push([name,pan]);return true;};
  a.update(g);a.event('emergency',other);a.update(g);
  assert.deepEqual(calls,[['ambulance',urgent.x/100]]);
  urgent.crashLeft=4;assert.equal(g.urgentVehicle,other);
  a.ctx.currentTime=1.5;a.update(g);assert.equal(calls.length,1);
  a.ctx.currentTime=1.8;a.update(g);assert.deepEqual(calls.at(-1),['police',other.x/100]);
  other.active=false;const replacement=g.spawn(2,'firetruck',0);
  assert.equal(replacement,other);
  a.ctx.currentTime=2.6;a.update(g);assert.deepEqual(calls.at(-1),['firetruck',replacement.x/100]);
  replacement.emergencyFailed=true;a.ctx.currentTime=8;a.update(g);assert.equal(calls.length,3);
});
test('Windows profile imports legacy money, separates device preferences and recovers a backup',()=>{
  const dir=mkdtempSync(join(tmpdir(),'traffino-profile-')),mem=new Map();
  const bridge={read:b=>files.careerFile(dir,'read',b),write:(b,v)=>files.careerFile(dir,'write',b,v),remove:b=>files.careerFile(dir,'remove',b)};
  const local={getItem:k=>mem.get(k),setItem:(k,v)=>mem.set(k,v),removeItem:k=>mem.delete(k)};
  try{
    const old=freshSave();old.coins=100;old.settings.quality='low';mem.set(SAVE_KEY,JSON.stringify(old));
    const storage=desktopStorage(bridge,local),p=new Progress({storage});assert.equal(p.data.coins,100);
    assert.ok(p.learn('ledger'));assert.equal(JSON.parse(bridge.read(false)).settings,undefined);
    assert.equal(new Progress({storage}).data.settings.quality,'low');
    assert.equal(new Progress({storage:desktopStorage(bridge,null)}).data.coins,52);
    assert.equal(new Progress({storage:desktopStorage(bridge,null)}).data.settings.quality,'medium');
    assert.throws(()=>files.careerFile(dir,'write',false,'invalid'));
    assert.equal(JSON.parse(bridge.read(false)).coins,52);
    bridge.remove(false);mem.delete(SAVE_KEY);
    assert.equal(new Progress({storage}).data.coins,100);
  }finally{rmSync(dir,{recursive:true,force:true});}
});
