import test from 'node:test';
import assert from 'node:assert/strict';
import { BALANCE as B } from '../src/config.js';
import { Simulation } from '../src/simulation.js';
import { IncidentReplay } from '../src/replay.js';
import { playBot } from './bot.mjs';

test('the last five seconds retain distinct cars across pool reuse and a wrapped recording',()=>{
  const game=new Simulation({mode:'hardcore',director:false,seed:27});
  const film=game.recording=new IncidentReplay();
  for(let i=0;i<700;i++)game.tick();
  const car=game.spawn(0,'bus',0);
  game.signal(0,true);
  game.tick();
  car.active=false;
  game.signal(0,false);
  const next=game.spawn(2,'taxi',0);
  assert.equal(next,car);
  game.tick();
  game.end('quit');game.recording=null;
  film.finish(game);
  assert.equal(film.last,5/B.step);
  assert.equal(film.frame,game);
  film.toggle();
  assert.ok(Math.abs(film.frame.time-(game.time-5))<1e-8);
  film.advance(1);
  assert.ok(film.playing&&film.cursor>0);
  film.seek(film.last-2);
  assert.ok(!film.playing);
  assert.equal(film.frame.vehicles[0].kind,'bus');
  assert.equal(film.frame.signals[0],true);
  film.seek(film.last-1);
  assert.equal(film.frame.vehicles[0].kind,'taxi');
  assert.equal(film.frame.signals[0],false);
  film.seek(-100);film.toggle();film.advance(100);
  assert.equal(film.frame,game);
  assert.ok(!film.playing);
});

test('recorded orders, trams and pedestrians do not advance with the live shift',()=>{
  const g=new Simulation({mode:'tramRun',director:false});
  const film=g.recording=new IncidentReplay();
  while(g.tram.phase!=='calling')g.tick();
  g.waitingPeople[0]=1;g.cross(0);g.tick();
  const z=g.tram.z,x=g.people[0].x;
  g.command({type:'tram'});
  for(let i=0;i<90;i++)g.tick();
  const f=film.finish(g).frames.at(-92);
  assert.equal(f.tram.z,z);assert.equal(f.tram.phase,'calling');
  assert.notEqual(f.tram.z,g.tram.z);
  assert.notEqual(f.people[0].x,x);
  assert.notEqual(f.people[0].x,g.people[0].x);
  g.orders[0].status='missed';
  assert.equal(f.orders[0].status,'enroute');
});

test('recording does not change traffic, pay inputs or assignment outcomes',()=>{
  for(const mode of ['schoolRun','dockRun','tramRun','fairRun','rush']){
    const g=new Simulation({mode,seed:714}),control=new Simulation({mode,seed:714});
    g.recording=new IncidentReplay();
    playBot(g);playBot(control);
    assert.deepEqual(g.stats,control.stats);
    assert.equal(g.reason,control.reason);
    assert.deepEqual(g.dutyRecord(),control.dutyRecord());
  }
});
