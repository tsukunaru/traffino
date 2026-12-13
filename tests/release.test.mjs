import test from 'node:test';
import assert from 'node:assert/strict';
import { Progress,parseSave,freshSave,SAVE_KEY } from '../src/progress.js';
import { Platform } from '../src/platform.js';
import { Simulation } from '../src/simulation.js';
import { VERSION,AD_COINS } from '../src/config.js';
import manifest from '../package.json' with {type:'json'};
test('release version and old save migration retain progress and guard repeat ad rewards',()=>{
  assert.equal(VERSION,manifest.version);assert.equal(VERSION,'1.0.0');const p=new Progress();p.data=parseSave({...freshSave(),version:1,runs:2,coins:90});
  assert.equal(p.rewardAd(2),false);const game=new Simulation({mode:'rush'});game.stats.passed=30;game.end('complete');p.finish(game);const paid=p.data.coins;
  assert.equal(p.rewardAd(2),false);assert.equal(p.rewardAd(3),true);assert.equal(p.data.coins,paid+AD_COINS);assert.equal(p.rewardAd(3),false);p.data=parseSave(JSON.stringify(p.data));assert.equal(p.rewardAd(3),false);p.readOnly=true;p.data.runs++;assert.equal(p.rewardAd(4),false);
});
test('jam cleared hook fires once and does not alter traffic outcomes',()=>{
  const events=[],g=new Simulation({director:false,emit:(n,d)=>events.push([n,d])});g.clearTraffic();g.queues[2].jam=2;g.updateQueues(1/60);g.updateQueues(1/60);assert.deepEqual(events.filter(e=>e[0]==='jamResolved'),[['jamResolved',{direction:2}]]);assert.equal(g.running,true);
});
test('backup quota failure does not block the primary save or cloud queue',()=>{
  let primary=JSON.stringify(freshSave()),cloud=null;const p=new Progress({storage:{getItem:k=>k===SAVE_KEY?primary:null,setItem:(k,v)=>{if(k!==SAVE_KEY)throw Error('quota');primary=v;}},cloud:v=>cloud=v});p.data.coins=77;p.save();assert.equal(parseSave(primary).coins,77);assert.equal(primary,cloud);
});
test('a failed write cannot replace a newer backup, even on a confirmed reset',()=>{
  const encode=(coins,updatedAt)=>JSON.stringify({...freshSave(),coins,updatedAt});
  const backup=SAVE_KEY+'.backup',files=new Map([[SAVE_KEY,encode(10,20)],[backup,encode(500,100)]]);
  const storage={getItem:k=>files.get(k),setItem(k,v){if(k===SAVE_KEY)throw Error('disk full');files.set(k,v);},removeItem:k=>files.delete(k)};
  const p=new Progress({storage,now:()=>30});
  assert.equal(p.data.coins,500);
  assert.equal(p.save(),false);
  assert.equal(new Progress({storage}).data.coins,500);
  assert.equal(p.reset(),false);
  assert.equal(p.data.coins,500);
  assert.equal(new Progress({storage}).data.coins,500);
  storage.setItem=(k,v)=>files.set(k,v);
  assert.equal(p.reset(),'resetDone');
  assert.equal(new Progress({storage}).data.coins,0);
  assert.ok(!files.has(backup));
  assert.ok(parseSave(files.get(SAVE_KEY)).updatedAt>=100);
});

test('both slots survive a version mismatch and either slot can recover a read failure',()=>{
  for(const first of [true,false]){
    let writes=0,broken=false;
    const valid=JSON.stringify({...freshSave(),coins:99});
    const storage={
      getItem(k){
        if((k===SAVE_KEY)!==first)return valid;
        if(broken)throw Error('unreadable');
        return JSON.stringify({version:freshSave().version+1});
      },
      setItem(){writes++;},removeItem(){writes++;}
    };
    for(broken of [false,true]){
      const p=new Progress({storage});
      assert.equal(p.data.coins,99);assert.equal(p.readOnly,true);
      assert.equal(p.save(),false);assert.equal(p.reset(),false);
      assert.equal(writes,0);
    }
  }
});

test('reset reports a stale backup when it can neither remove nor replace it',()=>{
  const old=JSON.stringify({...freshSave(),coins:45,updatedAt:500});
  let primary=old;
  const storage={
    getItem:k=>k===SAVE_KEY?primary:old,
    setItem(k,v){if(k!==SAVE_KEY)throw Error('locked');primary=v;},
    removeItem(){throw Error('locked');}
  };
  const p=new Progress({storage,now:()=>400});
  assert.equal(p.reset(),'backupNotCleared');
  assert.equal(new Progress({storage}).data.coins,0);
});

test('score penalties and records are independent of autosave timing',()=>{
  const p=new Progress(),g=new Simulation({mode:'rush'});
  for(const score of [500,350,490]){g.stats.score=score;p.sync(g.stats,g.mode);}
  g.end('quit');p.finish(g);
  assert.equal(p.data.totals.score,490);
  assert.equal(p.data.session.progress.score,490);
  assert.equal(p.data.best.rush,490);
  assert.equal(p.data.journal[0].score,490);
});

test('fullscreen rejection and missing SDK do not escape; available score submission is rounded',async()=>{
  const p=new Platform();assert.equal(p.rewardedAvailable,false);p.sdk={screen:{fullscreen:{request:async()=>{throw Error('denied');}}},isAvailableMethod:async()=>true,leaderboards:{setScore:async(name,score)=>{assert.equal(name,'traffino_rush');assert.equal(score,301);}}};assert.equal(await p.fullscreen(),false);assert.equal(await p.submit('rush',300.6),true);assert.equal(await p.submit('story',10),false);
});
