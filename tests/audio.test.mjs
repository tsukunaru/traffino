import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { AudioSystem } from '../src/audio.js';
import { MUSIC, MOTORS, AMBIENCE, EFFECTS } from '../src/sound.js';
import { parseSave, freshSave } from '../src/progress.js';

test('every shipped recording has a local Opus file, author and source',()=>{
  const dir='public/assets/audio/',credits=readFileSync(dir+'CREDITS.txt','utf8');
  const files=[...Object.keys(MUSIC),...EFFECTS,...MOTORS,...AMBIENCE].map(name=>name+'.ogg');
  assert.deepEqual(files.sort(),readdirSync(dir).filter(f=>f.endsWith('.ogg')).sort());
  for(const file of files){
    assert.ok(readFileSync(dir+file).subarray(0,128).includes('OpusHead'),file);
    assert.ok(credits.includes(file+' — '),file);
    assert.ok(credits.split(file+' — ')[1].split('\n')[1].startsWith('https://'),file);
  }
  for(const title of Object.values(MUSIC))assert.ok(credits.includes(title));
});

test('legacy mute transfers to both new sliders, independent settings survive reload',()=>{
  const save=freshSave();save.settings={sfx:0};
  const old=parseSave(save);
  assert.equal(old.settings.traffic,0);assert.equal(old.settings.dispatchVolume,0);
  old.settings.traffic=.42;old.settings.dispatchVolume=2;
  const updated=parseSave(JSON.stringify(old));
  assert.equal(updated.settings.traffic,.42);assert.equal(updated.settings.dispatchVolume,1);
});

test('mix protects alerts from traffic, limits concurrent voices and pauses streaming music',t=>{
  const param=()=>({value:0,setTargetAtTime(v){this.value=v;}});
  const node=()=>({gain:param(),pan:param(),threshold:param(),knee:param(),ratio:param(),connect(){},disconnect(){},start(){},stop(){}});
  globalThis.Audio=class{paused=true;async play(){this.paused=false;}pause(){this.paused=true;}};
  globalThis.AudioContext=class{
    currentTime=0;destination={};createGain=node;createStereoPanner=node;createMediaElementSource=node;createDynamicsCompressor=node;createBufferSource=node;
    async resume(){this.state='running';}async suspend(){this.state='suspended';}
  };
  t.after(()=>{delete globalThis.Audio;delete globalThis.AudioContext;});
  const a=new AudioSystem();
  a.unlock();a.pause(false);a.apply({...a.settings,traffic:0});
  assert.equal(a.channels.Traffic.gain.value,0);assert.equal(a.channels.Ambience.gain.value,0);
  assert.equal(a.channels.Dispatch.gain.value,.7);
  a.update({queues:[],timeOfDay:.4,mode:'rush',flow:2,vehicles:[],map:{id:'garden'}});
  assert.equal(a.activeMusic,'rush');assert.equal(a.currentTrack.media.paused,false);
  const street={queues:[],timeOfDay:.4,mode:'rush',flow:1,vehicles:[],map:{id:'garden'}};
  const signals=[];
  a.ctx.createBufferSource=()=>({...node(),start(){signals.push(this);},stop(){this.stopped=true;this.onended();}});
  for(const name of ['ambulance','firetruck','pass'])a.cache.set(name,{duration:2});
  street.urgentVehicle={kind:'ambulance',serial:7,active:true};
  a.update(street);
  a.ctx.currentTime=.1;
  street.urgentVehicle={kind:'firetruck',serial:8,active:true};
  a.update(street);
  assert.equal(signals[0].stopped,true);
  assert.equal(signals.length,1,'wait for the old siren to fade');
  a.ctx.currentTime=.15;a.update(street);
  assert.equal(a.sirenCar,street.urgentVehicle,'a new dispatch replaces a still audible siren');
  a.event('vehicleEntered',{kind:'car',serial:9,active:true});
  a.pause(true,false);
  assert.equal(a.voices,0,'a quick resume must not replay old traffic or sirens');
  a.pause(false);a.update(street);
  assert.equal(a.voices,1);
  street.urgentVehicle=null;a.update(street);
  assert.equal(a.voices,0);
  a.ctx.createBufferSource=node;
  assert.equal(a.play('missing'),undefined);
  a.cache.set('horn',{duration:1});
  for(let i=0;i<40;i++)a.play('horn',.2,'Traffic',0);
  assert.equal(a.voices,10);a.play('horn',.2,'Dispatch',0,0,12);assert.equal(a.voices,11);
  for(let i=0;i<40;i++)a.play('horn',.2,'UI',0);
  assert.equal(a.voices,14);
  a.pause(true);assert.equal(a.ctx.state,'suspended');assert.ok(a.currentTrack.media.paused);
  a.voices=0;a.play('horn',.2,'UI');assert.equal(a.voices,0);
  a.pause(true,false);a.play('horn',.2,'UI');assert.equal(a.voices,1);
});
