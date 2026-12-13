import test from 'node:test';
import assert from 'node:assert/strict';
import { Progress, freshSave, parseSave, SAVE_KEY } from '../src/progress.js';
import { Simulation } from '../src/simulation.js';
import { overlaps } from '../src/routes.js';
import { BALANCE, SERVICE, CONTRACTS, TRAM, FAIR, HOIST_SECONDS, STORY, INTERSECTIONS, TRAINING } from '../src/config.js';
import { playBot } from './bot.mjs';

test('school patrol waits for the tail and credits the same pupils only at the door',()=>{
  const bells=[],g=new Simulation({mode:'schoolRun',director:false,emit:name=>{if(name==='classArrived')bells.push(name);}});
  const north=()=>g.command({type:'pedestrian',direction:0});
  g.waitingPeople[3]=3;g.cross(3);
  for(let i=0;i<600;i++)g.updatePeople(1/60);
  assert.equal(g.stats.pedestrians,3);assert.equal(g.stats.pupils,0);
  g.signal(0,true);north();assert.equal(g.waitingPeople[0],3);
  const bus=g.spawn(2,'schoolbus',0);bus.committed=true;bus.s=bus.route.exitS+bus.length/2+.9;
  g.command({type:'stopAll'});north();assert.equal(g.waitingPeople[0],3);
  bus.s+=1;north();north();assert.equal(g.waitingPeople[0],0);
  const pupils=g.people.filter(p=>p.active);assert.deepEqual(pupils.map(p=>p.appearance),[0,1,2]);
  for(let i=0;i<600;i++)g.updatePeople(1/60);
  assert.equal(g.stats.pupils,0);assert.equal(g.crossingOccupied(0),false);
  assert.ok(pupils.every(p=>p.active&&p.schoolStep&&p.x>4.7));
  g.waitingPeople[0]=1;north();
  for(let i=0;i<1550;i++)g.updatePeople(1/60);
  assert.equal(g.stats.pedestrians,7);assert.equal(g.stats.pupils,3);
  assert.ok(pupils.every(p=>!p.active&&p.x===15&&p.z===-16.24));assert.equal(bells.length,1);
  const progress=new Progress();progress.sync(g.stats,g.mode);
  assert.equal(parseSave(progress.data).totals.pupils,3);
});

test('district timetables pay only signed contracts and keep the home district',()=>{
  const p=new Progress();
  p.data=parseSave({...freshSave(),version:5,contracts:undefined,coins:19});
  assert.equal(p.canTakeContract('schoolRun'),false);
  p.data.story[0]=1;p.data.reputation=419;
  assert.ok(p.canTakeContract('schoolRun'));assert.equal(p.canTakeContract('dockRun'),false);
  assert.equal(p.canTakeContract('nightRun'),false);p.data.story[4]=1;
  p.data.reputation++;
  assert.equal(p.canTakeContract('tramRun'),false);
  p.data.career.certified=['board','ledger'];
  p.data.reputation=900;
  assert.equal(p.canTakeContract('fairRun'),false);
  p.data.career.certified.push('survey');
  for(const [mode,job] of Object.entries(CONTRACTS)){
    assert.ok(p.canTakeContract(mode));p.start();
    const opening=p.data.coins,g=new Simulation({mode,seed:job.seed});
    playBot(g);assert.equal(g.reason,'complete');assert.equal(g.map.id,job.district);
    assert.ok(g.stats.onSchedule>=job.objectives[0].target);
    const receipt=p.finish(g);
    assert.equal(receipt.bonus,BALANCE.completionCoins+job.fee);
    assert.equal(p.finish(g),receipt);assert.equal(p.data.coins,opening+receipt.coins);
    const saved=parseSave(p.data);
    assert.equal(saved.contracts[mode],1);
    assert.equal(saved.journal[0].fee,job.fee);
    const replay=p.replay(0);
    assert.deepEqual([replay.mode,replay.seed,replay.map.id],[mode,job.seed,job.district]);
    p.start();const failed=new Simulation({mode,director:false});failed.stats.passed=job.goal;failed.elapsed=job.duration;failed.tick();
    assert.equal(failed.reason,'goal');assert.equal(p.finish(failed).coins,0);assert.equal(p.data.contracts[mode],1);
  }
  assert.equal(p.data.map,'garden');
});

test('returning clients mark a rotating part of the timetable and keep the first job unchanged',()=>{
  for(const [mode,base] of Object.entries(CONTRACTS)){
    for(let signedBefore=0;signedBefore<base.runs.length+4;signedBefore++){
      const count=signedBefore>=3?2:signedBefore?1:0;
      const g=new Simulation({mode,signedBefore});
      const stars=g.orders.filter(o=>o.required);
      assert.equal(stars.length,count);
      assert.equal(g.contract.goal,base.goal+2*count);
      assert.equal(g.contract.fee,base.fee+6*count);
      if(count)assert.ok(g.orders[signedBefore%base.runs.length].required);
      const side=g.contract.crossTraffic;
      assert.equal(Boolean(side),signedBefore>=5);
      if(side){
        assert.notEqual(side.direction%2,stars[1].direction%2);
        assert.equal(stars[1].at-side.at,mode==='fairRun'?16:8);
        assert.equal(g.nextWave,side.at);
      }
      if(mode==='dockRun')assert.equal(new Set(stars.map(o=>o.sailing)).size,count);
      g.orders.forEach((o,j)=>assert.equal(o.due,base.runs[j].due-(o.required&&!o.sailing?2:0)));
    }
    assert.ok(!base.runs.some(run=>run.required));
  }
});

test('one missed required run ends the order even when all other quotas are met',()=>{
  for(const mode of Object.keys(CONTRACTS)){
    const p=new Progress(),g=new Simulation({mode,director:false,signedBefore:1});
    const [order]=g.requiredOrders;
    g.stats.passed=g.contract.goal;
    for(const o of CONTRACTS[mode].objectives)g.stats[o.stat]=o.target;
    g.elapsed=order.due;g.tick();
    assert.equal(g.reason,'goal',mode);
    assert.equal(order.status,'missed');assert.equal(p.finish(g).coins,0);
    assert.equal(p.data.career.served,0);assert.equal(p.data.contracts[mode],0);
  }
});

test('signed timetables, including both stars, pay once and replay unchanged after the next invoice',()=>{
  for(const [mode,job] of Object.entries(CONTRACTS)){
    const p=new Progress(),signedBefore=mode==='fairRun'?4:3;
    p.data.contracts[mode]=signedBefore;
    const g=new Simulation({mode,seed:job.seed+signedBefore,signedBefore});
    playBot(g,undefined,{decisionTicks:mode==='fairRun'?24:12});
    assert.equal(g.reason,'complete',mode);assert.equal(g.stats.requiredRuns,2);
    const r=p.finish(g);
    assert.equal(r.fee,job.fee+12);assert.equal(p.finish(g),r);
    assert.equal(p.data.coins,r.paidCars+BALANCE.completionCoins+r.fee);
    p.data=parseSave(JSON.stringify(p.data));
    assert.equal(p.data.contracts[mode],signedBefore+1);
    const retry=new Simulation(p.replay(0));
    assert.deepEqual(retry.contract,g.contract);assert.equal(retry.seed,g.seed);
    assert.equal(retry.stats.requiredRuns,0);
  }
});

test('tight timetables still allow both required runs and the extra plan bonus on every route',()=>{
  const skills=TRAINING.map(t=>t.id);
  for(const [mode,job] of Object.entries(CONTRACTS)){
    const signedBefore=mode==='dockRun'?6:mode==='fairRun'?4:3;
    const g=new Simulation({mode,seed:job.seed+signedBefore,signedBefore,skills,tightPlan:true});
    playBot(g,undefined,{decisionTicks:mode==='fairRun'?8:12});
    assert.equal(g.reason,'complete',mode);
    assert.equal(g.stats.requiredRuns,2);
    const p=new Progress();p.data.career.learned=skills;
    const pay=p.finish(g);
    assert.equal(pay.fee,job.fee+12);
    assert.equal(pay.plan,SERVICE.planBonus);
    assert.equal(p.finish(g).coins,p.data.coins);
  }
});

test('night crews share one dispatch deadline with the radio and the tight timetable',()=>{
  const game=new Simulation({mode:'nightRun',director:false,skills:['radio','volume'],tightPlan:true});
  const [first,second]=game.orders;
  assert.equal(first.due,CONTRACTS.nightRun.runs[0].due+SERVICE.radioSeconds-SERVICE.planAdvance);
  assert.ok(game.timeOfDay>.86);
  while(game.elapsed<second.at+.1)game.tick();
  const ambulance=game.urgentVehicle;
  assert.equal(ambulance.order,first);
  assert.equal(ambulance.emergencyLeft,first.due-game.elapsed);
  while(game.elapsed<=first.due)game.tick();
  assert.equal(first.status,'missed');assert.equal(game.stats.emergencyFailed,1);
  assert.equal(game.urgentVehicle.order,second);
  game.pass(ambulance);assert.equal(game.stats.onSchedule,0);
  game.pass(game.urgentVehicle);assert.equal(game.stats.onSchedule,1);
});

test('a blocked entrance holds its manifest while other approaches can dispatch',()=>{
  const g=new Simulation({mode:'dockRun',director:false});
  const blocker=g.spawn(3,'truck',0);
  g.elapsed=10;g.tick();
  assert.deepEqual(g.orders.slice(0,2).map(o=>o.status),['scheduled','enroute']);
  // An ordinary truck in the same lane is outside the manifest.
  g.pass(blocker);assert.equal(g.stats.onSchedule,0);
  g.elapsed=11;g.tick();
  const load=g.vehicles.find(v=>v.active&&v.order===g.orders[0]);
  assert.equal(load.route.exit,1);
  g.elapsed=g.orders[0].due+1;g.tick();
  assert.equal(load.order.status,'missed');
  g.pass(load);assert.equal(g.stats.onSchedule,0);
  assert.equal(g.stats.passed,2);
});

test('each berth needs its own timely loads and simultaneous handoffs queue at the crane',()=>{
  for(const [first,second,expected] of [[3,1,'goal'],[1,3,'goal'],[2,2,'complete'],[3,2,'complete']]){
    const g=new Simulation({mode:'dockRun',director:false,skills:['volume'],tightPlan:true});
    for(const [start,count] of [[0,first],[3,second]]){
      for(const order of g.orders.slice(start,start+count)){
        g.time=g.elapsed=order.due;
        const truck=g.spawn(order.direction,'truck',order.turn);truck.order=order;order.status='enroute';g.pass(truck);
      }
    }
    const loads=g.orders.filter(o=>o.status==='delivered');
    assert.ok(loads.every((o,i)=>!i||o.liftAt>=loads[i-1].liftAt+HOIST_SECONDS));
    g.stats.passed=g.level.goal;g.elapsed=g.duration;g.tick();
    assert.deepEqual([g.stats.gullCargo,g.stats.waveCargo,g.reason],[first,second,expected]);
    const pay=new Progress().finish(g);
    assert.equal(pay.bonus,expected==='goal'?0:BALANCE.completionCoins+g.contract.fee+(first+second>4?SERVICE.planBonus:0));
    assert.equal(pay.coins>0,expected==='complete');
  }
});

test('dispatch points to actionable freight and counts the cars ahead of it',()=>{
  const g=new Simulation({mode:'dockRun',director:false});
  const lead=g.spawn(3,'car',0);lead.s=12;g.elapsed=10;g.tick();
  assert.equal(g.waitingFreight.order,g.orders[1]);assert.equal(g.waitingFreight.ahead,0);
  const north=g.vehicles.find(v=>v.active&&v.order===g.orders[1]);north.committed=true;
  assert.equal(g.waitingFreight.order,g.orders[0]);assert.equal(g.waitingFreight.ahead,1);
  g.orders[0].status='missed';assert.equal(g.waitingFreight,null);

  const repeat=new Simulation({mode:'dockRun',signedBefore:3,director:false});
  repeat.spawn(3,'car',0).s=12;repeat.elapsed=10;repeat.tick();
  assert.equal(repeat.waitingFreight.order,repeat.requiredOrders[0]);
  assert.equal(repeat.waitingFreight.ahead,1);
});

test('old profiles keep earnings and receive service credit exactly once', () => {
  for (const version of [1, 2]) {
    const old = { ...freshSave(), version, coins: 61, totals: { passed: 19 }, story: [2] };
    const migrated = parseSave(old);
    assert.equal(migrated.coins, 61);
    assert.equal(migrated.story[0], 2);
    assert.deepEqual(migrated.career, { served: 19, learned: [], certified: [] });
    migrated.career.served = 3;
    assert.equal(parseSave(migrated).career.served, 3);
  }
  const malformed = { served: -6, learned: ['radio', 'dividend', 'ledger', 'ledger'], certified: ['dividend', 'unknown'] };
  assert.deepEqual(parseSave({ ...freshSave(), career: malformed }).career, { served: 0, learned: ['ledger', 'dividend'], certified: [] });
});

test('branch choices survive migration and a capstone needs both talents',()=>{
  const p=new Progress();
  p.data=parseSave({...freshSave(),version:4,coins:500,career:{served:90,certified:[],learned:['ledger','cleanPay','volume']}});
  assert.deepEqual(p.data.career.learned,['ledger','cleanPay']);
  assert.ok(p.canPromote('ledger'));
  assert.equal(p.learn('volume'),false);
  assert.ok(p.learn('dividend'));
  assert.ok(p.learn('volume'));
  assert.equal(p.learn('volume'),false);
  assert.equal(p.data.coins,500-96-150);
  const restored=parseSave(p.data).career;
  assert.deepEqual(new Set(restored.learned),new Set(p.data.career.learned));
  assert.equal(restored.served,90);
});

test('clean-duty premiums apply to qualified periods and tight schedules require a contract',()=>{
  const p=new Progress();
  p.data.career.learned=['ledger','dividend','cleanPay','volume'];
  const g=new Simulation({mode:'endless',director:false,emit:(name,record)=>{if(name==='dutyClosed')p.closeDuty(record);}});
  for(const [period,passed,crashes,banked] of [[1,32,1,68],[2,33,0,146],[3,31,0,146]]){
    g.stats.passed+=passed;g.stats.pedestrians+=3;g.stats.collisions+=crashes;g.elapsed=period*SERVICE.dutySeconds;g.tick();
    assert.equal(p.data.coins,banked);
  }
  g.end('quit');
  assert.equal(p.finish(g).coins,146);
});

test('traffic and recovery talents change live vehicles, flow and clearance',()=>{
  const run=(skills,kind)=>{
    const g=new Simulation({director:false,skills,seed:3}),car=g.spawn(0,kind,0);
    car.speed=0;g.flow=2;g.tick();
    return {speed:car.speed,flow:g.flow,jam:g.jamLimit};
  };
  for(const kind of ['bus','ambulance','car']){
    const base=run([],kind),trained=run(['rhythm','priority','reserve'],kind);
    assert.ok(Math.abs(trained.speed-base.speed*(kind==='car'?1:1.2))<1e-8);
    assert.ok(trained.flow>base.flow);
    assert.equal(trained.jam,base.jam+SERVICE.jamSeconds);
  }
  for(const incident of ['crash','repair']){
    const scene=skills=>new Simulation({mode:'highway',incident,seed:11,skills}).highway.duration;
    assert.equal(scene([])-scene(['crew','tow']),SERVICE.crewSeconds+SERVICE.towSeconds);
  }
});

test('v3 profiles keep certified equipment, unspent savings and current term traffic',()=>{
  const old={...freshSave(),version:3,coins:76,totals:{passed:200},career:{served:12,learned:['radio'],certified:['board']}};
  const restored=parseSave(old);
  assert.equal(restored.coins,76);
  assert.deepEqual(restored.career,old.career);
  assert.deepEqual(parseSave(restored),restored);
});

test('a quit, failed quota, jam and collision leave no spendable pay even after an autosave',()=>{
  for(const reason of ['quit','goal','jam','collision','pedestrian']){
    const values=new Map(),storage={getItem:k=>values.get(k),setItem:(k,v)=>values.set(k,v)};
    const p=new Progress({storage}),g=new Simulation({mode:'story',director:false});
    p.start();g.stats.passed=10;g.stats.promptPasses=4;p.sync(g.stats,g.mode);
    assert.equal(new Progress({storage}).data.coins,0);
    g.end(reason);
    assert.equal(p.finish(g).coins,0);
    assert.equal(p.data.career.served,0);
    assert.equal(p.rewardAd(p.data.runs),false);
    const loaded=new Progress({storage});
    assert.equal(loaded.data.totals.passed,10);
    assert.equal(loaded.data.coins,0);
  }
});

test('ongoing modes bank only closed full intervals that meet their own quota',()=>{
  for(const mode of ['endless','hardcore']){
    const p=new Progress();p.start();
    let last;
    const g=new Simulation({mode,director:false,emit:(name,data)=>{
      if(name==='dutyClosed'){last=data;p.closeDuty(data);}
    }});
    g.stats.passed=32;g.stats.pedestrians=3;g.elapsed=SERVICE.dutySeconds-1;g.tick();
    assert.equal(p.data.coins,0);
    g.elapsed=SERVICE.dutySeconds;g.tick();assert.equal(p.data.coins,36);
    assert.equal(p.closeDuty(last),0);
    g.stats.passed+=31;g.stats.pedestrians+=4;g.elapsed=2*SERVICE.dutySeconds;g.tick();
    assert.equal(p.data.coins,36);
    g.stats.passed+=34;g.stats.pedestrians+=3;g.end('quit');
    assert.equal(p.finish(g).coins,36);assert.equal(p.data.career.served,32);
    const [row]=parseSave(p.data).journal;
    assert.equal(row.passed,97);assert.equal(row.paidCars,32);
    assert.equal(row.completion,BALANCE.completionCoins);assert.equal(row.coins,36);
  }
});

test('no pay for ignoring pedestrians, no carryover and no second settlement at handover',()=>{
  const p=new Progress(),g=new Simulation({director:false,emit:(name,event)=>{if(name==='dutyClosed')p.closeDuty(event);}});
  g.stats.passed=70;g.stats.pedestrians=2;g.elapsed=120;g.tick();
  assert.equal(p.data.coins,0);
  g.stats.passed+=32;g.stats.pedestrians+=3;g.finishAfterDuty=true;g.elapsed=240;g.tick();
  assert.equal(g.reason,'relieved');assert.equal(g.stats.cleanShifts,1);
  assert.equal(p.finish(g).coins,36);assert.equal(p.finish(g).coins,36);
  assert.equal(p.data.coins,36);assert.equal(p.data.reputation,102*BALANCE.reputationPerCar);
  assert.equal(parseSave(p.data).journal[0].reason,'relieved');
  p.start();
  const missed=new Simulation({mode:'hardcore',director:false,emit:(n,r)=>{if(n==='dutyClosed')p.closeDuty(r);}});
  missed.finishAfterDuty=true;missed.stats.passed=50;missed.elapsed=120;missed.tick();
  assert.equal(missed.reason,'goal');assert.equal(p.finish(missed).coins,0);assert.equal(p.data.coins,36);
});

test('three clean duties unlock the dress uniform once and the award survives promotion',()=>{
  const p=new Progress();p.start();p.data.coins=1000;
  assert.equal(p.buy('parade'),false);
  assert.equal(parseSave({...p.data,cosmetics:['parade'],selectedCosmetic:'parade'}).selectedCosmetic,'classic');
  const g=new Simulation({director:false,emit:(n,r)=>{if(n==='dutyClosed')p.closeDuty(r);}});
  for(const [cars,people,crashes,extra] of [[38,5,0,6],[42,6,1,0],[38,5,0,6],[42,5,0,0],[38,5,0,6],[42,6,0,12],[46,7,0,18],[46,7,0,18]]){
    const wallet=p.data.coins,number=g.duty.number;
    g.stats.passed+=cars;g.stats.pedestrians+=people;g.stats.collisions+=crashes;g.elapsed=number*120;g.tick();
    assert.equal(p.data.coins-wallet,cars+4+extra);
    assert.equal(p.closeDuty({number,passed:60,pedestrians:15,collisions:0}),0);
    assert.equal(p.data.cosmetics.includes('parade'),number>=7);
  }
  g.end('quit');const result=p.finish(g);
  assert.equal(result.streakBonus,66);assert.equal(result.bestStreak,4);
  assert.equal(result.coins,result.wages+result.completion+result.streakBonus);
  assert.equal(p.data.cosmetics.filter(c=>c==='parade').length,1);
  const coins=p.data.coins;
  assert.ok(p.buy('parade'));assert.equal(p.data.coins,coins);
  p.data.career.learned=['ledger','cleanPay'];assert.ok(p.promote('ledger'));
  const save=parseSave(p.data);
  assert.equal(save.journal[0].streakBonus,66);assert.equal(save.selectedCosmetic,'parade');
  p.start();assert.equal(p.streak,0);assert.equal(p.data.totals.bestStreak,4);
});

test('rush needs six distinct circuits as well as fifty vehicles',()=>{
  for(const [passed,circuits,reason] of [[49,9,'goal'],[80,5,'goal'],[50,6,'complete']]){
    const g=new Simulation({mode:'rush',director:false});Object.assign(g.stats,{passed,circuits});g.elapsed=150;g.tick();
    assert.equal(g.reason,reason);
  }
});

test('traffic groups give advance notice and bring three spaced arrivals before clearing',()=>{
  const g=new Simulation({mode:'story',shift:1});g.spawnClock=100;
  while(!g.platoon&&g.elapsed<24)g.tick();
  const {at,direction}=g.platoon,arrivals=[];
  assert.equal(at-g.elapsed,4);
  g.emit=(name,car)=>{if(name==='vehicleSpawned')arrivals.push({time:g.elapsed,direction:car.direction,turn:car.turn});};
  while(g.elapsed<at+8)g.tick();
  assert.deepEqual(arrivals.map(c=>c.direction),[direction,direction,direction]);
  assert.deepEqual(arrivals.map(c=>c.turn),[0,0,1]);
  assert.ok(arrivals[0].time>=at&&arrivals.slice(1).every((a,i)=>a.time-arrivals[i].time>=1.64));
  assert.equal(g.platoon,null);
  for(const options of [{mode:'story',shift:0},{mode:'schoolRun'},{mode:'highway'}])assert.equal(new Simulation(options).nextWave,Infinity);
});

test('migration chooses the most recent real timestamp over an older high-revision backup', () => {
  const time = Date.UTC(2026, 10, 21);
  const old = { ...freshSave(), version:2, updatedAt:time, revision:98, coins:2 };
  const recent = { ...old, updatedAt:time+1, revision:1, coins:149, totals:{passed:45} };
  for (const [primary,backup] of [[recent,old], [old,recent]]) {
    const storage = { getItem: key => JSON.stringify(key === SAVE_KEY ? primary : backup) };
    const p = new Progress({storage});
    assert.equal(p.data.updatedAt, time+1);
    assert.equal(p.data.coins, 149);
    assert.equal(p.data.career.served, 45);
  }
  const values = new Map([[SAVE_KEY, JSON.stringify(recent)]]);
  const storage = {getItem:k=>values.get(k), setItem:(k,v)=>values.set(k,v)};
  const p = new Progress({storage, now:()=>time-1000});
  assert.ok(p.learn('ledger'));
  const restored = new Progress({storage});
  assert.ok(restored.hasSkill('ledger'));
  assert.equal(restored.data.coins, 101);
});

test('three certifications require several paid duties and each settlement can only pay once', () => {
  const data = new Map();
  const storage = { getItem: k => data.get(k), setItem: (k,v) => data.set(k,v) };
  const p = new Progress({ storage });
  assert.equal(p.learn('radio'), false);
  assert.equal(p.learn('ledger'), false);
  const promotions = [];
  for (let duty = 0; duty < 26 && promotions.length<3; duty++) {
    const shift=Math.min(duty,7);
    p.start();
    const startCoins = p.data.coins;
    const game = new Simulation({ mode: 'story', shift, radio: p.hasSkill('radio'),survey:p.hasSkill('survey'),crew:p.hasSkill('crew') });
    playBot(game);
    assert.equal(game.reason, 'complete');
    const income = p.wages(game.stats);
    p.sync(game.stats, game.mode);
    p.sync(game.stats, game.mode);
    assert.equal(p.data.coins, startCoins);
    const reward = p.finish(game);
    assert.equal(p.finish(game),reward);
    assert.equal(reward.coins, income + reward.bonus);
    assert.equal(p.data.coins - startCoins, reward.coins);
    if (shift === 0) {
      assert.equal(p.learn('board'), false);
      assert.equal(p.canPromote('board'), false);
    }
    const root = ['board','ledger','survey'][p.grade];
    if (!p.hasSkill(root)) p.learn(root);
    if (p.grade < 3) {
      p.learn({board:'radio',ledger:'dividend',survey:'crew'}[root]);
      if (p.canPromote(root)) {
        const medals = [...p.data.story], nextRate = p.rateAfterPromotion(root);
        assert.ok(p.promote(root));
        assert.equal(p.payRate, nextRate);
        assert.equal(p.data.coins, 0);
        assert.equal(p.data.career.served, 0);
        assert.deepEqual(p.data.story, medals);
        assert.equal(p.promote(root), false);
        promotions.push(duty + 1);
      }
    }
  }
  assert.equal(promotions.length, 3);
  assert.ok(promotions[0]>=4 && promotions[2]>8);
  assert.ok(promotions[0] < promotions[1]);
  const restored = new Progress({ storage });
  assert.deepEqual(restored.data.career.certified, ['board','ledger','survey']);
  assert.equal(restored.grade, 3);
  assert.equal(restored.payRate, 5);
  assert.ok(restored.data.story.every(Boolean));
  assert.equal(restored.canPromote('ledger'), false);
  assert.equal(restored.promote('unknown'), false);
  data.set(SAVE_KEY, JSON.stringify({version:99}));
  const newer = new Progress({ storage });
  newer.data.coins = 500; newer.data.career = { served:100, learned:['ledger','dividend'], certified:[] };
  assert.equal(newer.learn('board'), false);
  assert.equal(newer.promote('ledger'), false);
});

test('dispatch equipment changes deadlines and awards premiums only on qualifying clears', () => {
  const p = new Progress();
  p.data.coins = 500;
  assert.equal(p.learn('dividend'), false);
  assert.ok(p.learn('ledger'));
  assert.ok(p.learn('dividend'));
  assert.equal(p.payRate, 2);
  const game = new Simulation({ director:false, radio:true });
  assert.equal(game.spawn(0,'ambulance',0).emergencyLeft, BALANCE.emergencyTimer + SERVICE.radioSeconds);
  assert.equal(new Simulation({director:false}).spawn(0,'ambulance',0).emergencyLeft, BALANCE.emergencyTimer);
  for (const [flow, wait] of [[1,0], [2,0], [3,BALANCE.timelyWait]]) {
    game.flow = flow;
    const car = game.spawn(1,'car',0);
    car.wait = wait;
    game.pass(car);
  }
  assert.equal(game.stats.promptPasses, 1);
  assert.equal(p.wages(game.stats), 3*2+SERVICE.premium);
  game.end('quit');
  assert.equal(p.finish(game).coins, 0);
  p.data.career.served = SERVICE.promotionTargets[0]-1;
  assert.equal(p.promote('ledger'), false);
  p.data.career.served++;
  assert.ok(p.promote('ledger'));
  assert.deepEqual(p.data.career.learned, []);
  assert.equal(p.payRate, 3);
  assert.ok(p.hasSkill('ledger'));
  assert.equal(p.hasSkill('dividend'), false);
});

test('a pinned route pays nothing, counts the shared skill once and survives certification',()=>{
  const p=new Progress();
  p.data.coins=369;
  assert.equal(p.pinTalent('missing'),false);
  assert.equal(p.pinTalent('priority'),true);
  assert.equal(p.data.coins,369);
  p.data=parseSave(JSON.stringify(p.data));
  assert.equal(p.trainingPlan().total,369);
  assert.equal(p.trainingPlan().next.id,'board');
  assert.equal(p.learn('board'),true);
  assert.equal(p.trainingPlan().remaining,321);
  assert.equal(p.trainingPlan().next.id,'rhythm');
  assert.equal(p.learn('rhythm'),true);
  assert.equal(p.trainingPlan().shortfall,0);
  p.data.career.served=SERVICE.promotionTargets[0];
  assert.ok(p.promote('board'));
  assert.equal(p.trainingPlan().shortfall,321);
  p.data.coins=321;
  for(const id of ['rhythm','radio','priority'])assert.ok(p.learn(id));
  assert.equal(p.data.coins,0);
  assert.equal(p.trainingPlan(),null);
  assert.equal(p.pinTalent('board'),false);
  assert.equal(parseSave({...p.data,career:{...p.data.career,goal:'priority'}}).career.goal,undefined);
  const unavailable=new Progress({storage:null});
  assert.equal(unavailable.pinTalent('tow'),false);
  assert.equal(unavailable.trainingPlan(),null);
});

test('each shift and bridge assignment retains its own record through autosaves and replays',()=>{
  const p=new Progress();
  const attempt=(job,score)=>{
    p.start();
    const g=new Simulation({...job,seed:1790000000123,director:false});
    g.stats.score=score;
    if(g.map.lift)g.stats.sailings=2;
    p.sync(g.stats,g.mode);
    g.end('quit');
    const pay=p.finish(g);
    assert.equal(p.finish(g),pay);
    p.data=parseSave(JSON.stringify(p.data));
    assert.equal(p.data.journal[0].number,p.data.runs);
    assert.equal(p.data.journal[0].coins,0);
    return pay.previousBest;
  };
  p.data.best.story=5000;
  assert.equal(attempt({mode:'story',shift:0},120),0);
  assert.equal(attempt({mode:'story',shift:1},300),0);
  assert.equal(attempt({mode:'story',shift:0},180),120);
  assert.equal(p.data.best.story,5000);
  assert.equal(p.data.best.shift0,180);
  for(const incident of ['repair','crash','freight','river']){
    p.data.career.certified=['board'];
    assert.equal(attempt({mode:'highway',incident},420),0);
    const replay=p.replay(0);
    assert.equal(replay.incident,incident);
    assert.equal(replay.seed,1790000000123);
    assert.equal(attempt(replay,350),420);
  }
  assert.equal(p.data.totals.sailings,4);
  for(let i=0;i<5;i++)attempt({mode:'rush'},i);
  assert.equal(p.data.journal.length,12);
  assert.equal(p.data.journal.at(-1).number,p.data.runs-11);
  const row=p.data.journal[0];
  p.data.journal=[null,{...row,job:'constructor'},{...row,reason:'<invalid>'},{...row,seed:'NaN'},row];
  assert.deepEqual(parseSave(p.data).journal,[row]);
  assert.equal(p.replay(9),null);
});

test('the filed pay slip adds up and stays at the shift rate after buying a raise',()=>{
  const p=new Progress(),g=new Simulation({mode:'story'});
  p.data.coins=48;p.start();playBot(g);
  const receipt=p.finish(g);
  assert.equal(receipt.medalBonus,receipt.medal*SERVICE.medalCoins);
  assert.ok(p.learn('ledger'));
  const [row]=parseSave(p.data).journal;
  assert.equal(row.rate,p.payRate-1);
  assert.equal(row.paidCars,g.stats.passed);
  assert.equal(row.coins,row.rate*row.paidCars+row.completion+row.medalBonus);
  assert.equal(p.data.coins,row.coins);
  p.start();const repeat=new Simulation(p.replay(0));playBot(repeat);
  assert.equal(p.finish(repeat).medalBonus,0);
});

test('reloading a journal entry reproduces the opening traffic in every assignment',()=>{
  const p=new Progress(),skills=['board'];
  p.data.reputation=1000;p.data.story.fill(3);p.data.career.certified=skills;
  const jobs=[
    ...STORY.map((_,shift)=>({mode:'story',shift})),
    ...[...Object.keys(CONTRACTS),'endless','hardcore','rush'].map(mode=>({mode})),
    ...['repair','crash','freight','river'].map(incident=>({mode:'highway',incident}))
  ];
  const opening=g=>{
    for(let i=0;i<600;i++)g.tick();
    return [g.map,g.highway,g.stats,g.vehicles.filter(v=>v.active).map(v=>[v.direction,v.turn,v.s])];
  };
  for(const job of jobs){
    const game=new Simulation({...job,map:INTERSECTIONS[1],seed:1790000000123,skills});
    p.start();const initial=opening(game);
    game.end('quit');p.finish(game);p.data=parseSave(JSON.stringify(p.data));
    assert.deepEqual(opening(new Simulation({...p.replay(0),skills})),initial);
  }
});

test('fair escort drains the crossing, queues a green and boards three passengers in order',()=>{
  const g=new Simulation({mode:'fairRun',director:false,seed:183});
  const lead=g.spawn(2,'truck',0);
  g.command({type:'toggle',direction:2});
  while(g.running&&!lead.committed)g.tick();
  const request=()=>g.command({type:'pedestrian',direction:0});
  request();g.tick();
  assert.ok(g.escort&&!g.signals.some(Boolean)&&g.waitingPeople[0]===FAIR.group);
  g.command({type:'stopAll'});assert.ok(!g.escort);
  request();request();g.command({type:'toggle',direction:2});
  const o=g.orders[0];
  let last=0;
  while(g.running&&g.elapsed<29&&o.status!=='delivered'){
    g.tick();
    if(g.stats.pedestrians<FAIR.group)assert.ok(!g.signals.some(Boolean));
    if(g.stats.pedestrians&&g.crossingOccupied(0))assert.equal(g.pendingGreen,2);
    if(g.stats.boarded!==last){
      assert.equal(g.stats.boarded,++last);
      const bus=g.vehicles.find(v=>v.active&&v.order===o);
      assert.ok(bus&&bus.speed===0&&Math.abs(bus.z+FAIR.stop)<.02);
      assert.equal(g.stats.onSchedule,0);
      assert.ok(g.people.filter(p=>p.active).every(p=>p.slot>=last));
    }
  }
  assert.ok(g.signals[2]&&!g.escort);
  assert.equal(last,FAIR.group);assert.equal(g.stats.onSchedule,1);
  assert.equal(o.status,'delivered');
});

test('a late coach finishes boarding, leaves without credit and does not lose the next group',()=>{
  const g=new Simulation({mode:'fairRun',director:false,seed:184});
  g.command({type:'toggle',direction:2});
  while(g.elapsed<20.2)g.tick();
  assert.ok(g.orders[0].atStop);
  g.command({type:'pedestrian',direction:0});
  const bus=g.vehicles.find(v=>v.order===g.orders[0]);
  while(g.elapsed<39&&bus.active){
    g.tick();
    if(!bus.order.closeAt||g.time<bus.order.closeAt+FAIR.doorTime)assert.equal(bus.speed,0);
  }
  assert.equal(g.orders[0].status,'missed');assert.equal(g.stats.onSchedule,0);
  assert.ok(!bus.active);assert.equal(g.stats.boarded,3);assert.equal(g.waitingPeople[0],3);
  assert.equal(g.pedestrianHead[0],3);
});

test('the inspector earns the tight fair premium only after the fourth full coach exits',()=>{
  const g=new Simulation({mode:'fairRun',seed:184,skills:['volume'],tightPlan:true});
  playBot(g);assert.equal(g.stats.onSchedule,4);assert.equal(g.stats.boarded,12);
  assert.ok(g.orders.every(o=>o.boarded===FAIR.group&&o.status==='delivered'));
  const p=new Progress();p.start();
  const r=p.finish(g);assert.equal(r.fee,36);assert.equal(r.plan,SERVICE.planBonus);
  assert.equal(p.finish(g),r);assert.equal(p.data.coins,r.coins);
  assert.equal(parseSave(p.data).totals.boarded,12);
});

test('the tram waits for a turning truck, protects both tracks and releases a single queued road',()=>{
  const g=new Simulation({mode:'tramRun',director:false,seed:714});
  const truck=g.spawn(1,'truck',1);
  g.signal(1,true);
  for(let i=0;i<420&&g.tram.phase!=='calling';i++)g.tick();
  assert.ok(truck.committed);
  g.command({type:'tram'});g.tick();
  assert.equal(g.tram.phase,'clearing');
  assert.equal(g.tram.z,-TRAM.stop);
  assert.ok(g.greenQueued(0)&&g.greenQueued(2));
  g.command({type:'toggle',direction:1});
  g.command({type:'direct',direction:3});
  assert.equal(g.pendingGreen,3);
  assert.ok(g.queueHeld(1)&&g.queueHeld(3));
  assert.equal(g.spawn(0,'bus',2).turn,0);
  assert.equal(g.spawn(2,'truck',1).turn,0);
  for(let i=0;i<900&&!g.signals[3];i++){
    g.tick();
    if(g.tram.release)assert.ok(!g.signals[1]&&!g.signals[3]);
  }
  assert.deepEqual(g.signals,[false,false,false,true]);
  assert.ok(g.tram.z-TRAM.length/2>=g.map.entry+1.6);
  assert.equal(g.stats.onSchedule,1);
  assert.equal(g.stats.alongside,2);
  assert.equal(g.stats.collisions,0);
});

test('all stop clears a pending road, a late tram cannot reopen traffic or earn a fee',()=>{
  const g=new Simulation({mode:'tramRun',director:false,seed:714});
  for(let i=0;i<420;i++)g.tick();
  g.command({type:'tram'});g.tick();
  g.command({type:'toggle',direction:3});g.command({type:'stopAll'});
  assert.equal(g.pendingGreen,null);
  while(g.running){g.tick();assert.ok(!g.signals.some(Boolean));}
  assert.deepEqual(g.orders.map(o=>o.status),['delivered','missed','missed','missed']);
  assert.equal(g.stats.onSchedule,1);
  assert.equal(g.reason,'goal');
  assert.equal(new Progress().finish(g).coins,0);
});

test('both cabs stay on the tile, clear the widest vehicles and pay the tight plan only once',()=>{
  for(const seed of [714,717,728]){
    const p=new Progress(),skills=['ledger','cleanPay','dividend','volume'];
    p.data.career.learned=skills;p.start();
    const g=new Simulation({mode:'tramRun',seed,skills,tightPlan:true});
    const body={x:0,dx:0,dz:1,width:1.86,length:7.8};
    playBot(g,()=>{
      body.z=g.tram.z;
      assert.ok(Math.abs(body.z)+body.length/2<=g.map.extent);
      for(const v of g.vehicles)if(v.active)assert.ok(!overlaps(body,v),'vehicle cuts through tram');
      return false;
    });
    assert.equal(g.reason,'complete');
    assert.equal(g.stats.onSchedule,4);
    assert.ok(g.stats.alongside>=6);
    const r=p.finish(g);
    assert.equal(r.plan,SERVICE.planBonus);
    assert.equal(p.finish(g).coins,p.data.coins);
    assert.equal(parseSave(p.data).totals.alongside,g.stats.alongside);
    assert.equal(p.replay(0).tightPlan,true);
  }
});
