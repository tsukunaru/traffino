import { MUSIC, MOTORS, AMBIENCE, EFFECTS, soundFile } from './sound.js';
import { indicator } from './routes.js';

const busLevel={Music:'music',SFX:'sfx',UI:'sfx',Traffic:'traffic',Ambience:'traffic',Dispatch:'dispatchVolume'};
const motor=kind=>['bus','schoolbus','tourist'].includes(kind)?'bus':['truck','garbage','firetruck'].includes(kind)?'truck':['van','ambulance','pizza'].includes(kind)?'van':'car';
const smooth=(param,value,time,fade=.045)=>param.setTargetAtTime(value,time,fade);

export class AudioSystem {
  constructor(panAt) {
    this.panAt=panAt;
    this.settings={master:.65,music:.35,sfx:.7,traffic:.7,dispatchVolume:.7};
    this.paused=true;this.suspended=false;this.inMenu=false;
    this.cache=new Map();this.loops={};this.tracks={};this.streetVoices=new Set();
    this.voices=0;this.cooldowns={};this.nextAmbience=0;this.nextSiren=0;this.sirenEnds=0;
    this.lastFlow=1;this.nextMix=0;this.passes=0;this.calls=0;
  }
  async prepare(){
    const Offline=globalThis.OfflineAudioContext||globalThis.webkitOfflineAudioContext;
    if(!Offline)return;
    const decoder=new Offline(2,1,48000);
    await Promise.all([...EFFECTS,...MOTORS,...AMBIENCE].map(async name=>{
      try{
        const r=await fetch(soundFile(name));
        if(!r.ok)throw Error('HTTP '+r.status);
        const buffer=await decoder.decodeAudioData(await r.arrayBuffer());
        this.cache.set(name,buffer);
        if(this.ctx&&!EFFECTS.includes(name))this.loop(name);
      }catch(error){console.warn('Audio unavailable',name,error);}
    }));
  }
  loop(name){
    const buffer=this.cache.get(name);
    if(!buffer||this.loops[name])return;
    const source=this.ctx.createBufferSource(),gain=this.ctx.createGain();
    source.buffer=buffer;source.loop=true;gain.gain.value=0;
    const panner=MOTORS.includes(name)||name==='works'?this.ctx.createStereoPanner():null;
    source.connect(gain);if(panner)gain.connect(panner);
    (panner??gain).connect(this.channels[MOTORS.includes(name)?'Traffic':'Ambience']);
    this.loops[name]={source,gain:gain.gain,pan:panner?.pan,level:0,speed:0,balance:0};
    source.start();
  }
  unlock(){
    if(!this.ctx){
      const AC=globalThis.AudioContext||globalThis.webkitAudioContext;
      if(!AC)return;
      try{this.ctx=new AC();}catch{return;}
      this.master=this.ctx.createGain();this.master.gain.value=0;
      const limiter=this.output=this.ctx.createDynamicsCompressor();
      limiter.threshold.value=-6;limiter.knee.value=5;limiter.ratio.value=12;
      this.master.connect(limiter);limiter.connect(this.ctx.destination);
      this.channels={};
      for(const name of Object.keys(busLevel)){
        const gain=this.ctx.createGain();gain.gain.value=0;
        gain.connect(this.master);this.channels[name]=gain;
      }
      for(const key of [...MOTORS,...AMBIENCE])this.loop(key);
      this.apply(this.settings);
      if(this.inMenu)this.music('menu',.53);
    }
    if(!this.suspended&&this.ctx.state!=='running')void this.ctx.resume().catch(()=>{});
  }
  // Keep the full songs compressed. Only the current track and its fading predecessor play.
  music(name,volume){
    if(!this.ctx||this.suspended||!MUSIC[name])return;
    const t=this.ctx.currentTime;
    let track=this.tracks[name];
    if(!track){
      const media=new Audio(soundFile(name)),gain=this.ctx.createGain();
      media.loop=true;gain.gain.value=0;
      this.ctx.createMediaElementSource(media).connect(gain);gain.connect(this.channels.Music);
      track=this.tracks[name]={media,gain:gain.gain};
    }
    if(this.currentTrack!==track){
      const old=this.currentTrack;
      if(old){
        smooth(old.gain,0,t,.22);old.volume=0;
        old.timer=setTimeout(()=>old.media.pause(),1300);
      }
      clearTimeout(track.timer);
      this.currentTrack=track;
      this.activeMusic=name;
    }
    if(track.media.paused&&!track.failed)void track.media.play().catch(error=>{
      if(error.name!=='AbortError'){track.failed=true;console.warn('Music unavailable',name,error);}
    });
    if(track.volume!==volume){smooth(track.gain,volume,t,.28);track.volume=volume;}
  }
  apply(settings){
    this.settings=settings;if(!this.ctx)return;
    const t=this.ctx.currentTime;
    // About 4.5 dB of make-up gain before the limiter at the default mix.
    smooth(this.master.gain,settings.master*1.68,t);
    if(this.preview)this.preview.stop();
    for(const [name,node] of Object.entries(this.channels)){
      const audible=!this.paused||name==='UI'||name==='Music'&&this.inMenu;
      smooth(node.gain,audible?settings[busLevel[name]]:0,t);
    }
  }
  pause(value,suspend=value,inMenu=false){
    if(value&&!this.paused){
      for(const voice of this.streetVoices)voice.fade();
      this.sirenCar=null;this.sirenEnds=this.nextPass=0;
    }
    this.paused=value;this.suspended=suspend;this.inMenu=inMenu;
    if(!this.ctx)return;
    this.apply(this.settings);
    if(suspend||value&&!inMenu)for(const track of Object.values(this.tracks))track.media.pause();
    if(suspend)void this.ctx.suspend().catch(()=>{});
    else{
      void this.ctx.resume().catch(()=>{});
      if(inMenu)this.music('menu',.53);
      if(!value)this.nextMix=0;
    }
  }
  audition(name,button){
    if(!this.ctx||this.suspended||!this.cache.has(name))return;
    const source=this.ctx.createBufferSource(),gain=this.ctx.createGain();
    this.preview?.stop();this.preview=source;
    source.buffer=this.cache.get(name);
    gain.gain.value=name==='pass'?.28*this.settings.traffic:name==='go'?.23*this.settings.sfx:.30*this.settings.dispatchVolume;
    source.connect(gain);gain.connect(this.master);
    this.previewButton?.classList.remove('playing');
    this.previewButton=button;button.classList.add('playing');
    source.onended=()=>{
      source.disconnect();gain.disconnect();
      if(this.preview===source){button.classList.remove('playing');this.previewButton=this.preview=null;}
    };
    source.start();
  }
  play(name,volume=.25,channel='SFX',cooldown=.07,pan=0,limit=channel==='UI'?14:10,car=null){
    if(!this.ctx||this.suspended||(this.paused&&channel!=='UI')||this.voices>=limit)return;
    const buffer=this.cache.get(name),t=this.ctx.currentTime;
    if(!buffer||t<(this.cooldowns[name]??-1))return;
    this.cooldowns[name]=t+cooldown;
    const source=this.ctx.createBufferSource(),gain=this.ctx.createGain(),panner=this.ctx.createStereoPanner();
    source.buffer=buffer;gain.gain.value=volume;panner.pan.value=Math.max(-.72,Math.min(.72,pan));
    source.connect(gain);gain.connect(panner);panner.connect(this.channels[channel]);
    const voice=channel!=='UI'&&{car,serial:car?.serial,pan:panner.pan,fade:()=>{
      const now=this.ctx.currentTime;
      smooth(gain.gain,0,now,.008);
      source.stop(now+.04);
    }};
    if(voice)this.streetVoices.add(voice);
    if(car&&channel==='Dispatch')this.sirenVoice=voice;
    this.voices++;
    source.onended=()=>{
      this.voices--;if(voice)this.streetVoices.delete(voice);
      if(this.sirenVoice===voice)this.sirenVoice=null;
      source.disconnect();gain.disconnect();panner.disconnect();
    };
    source.start();return buffer.duration;
  }
  pan(data){
    if(this.panAt&&Number.isFinite(data.x)&&Number.isFinite(data.z))return this.panAt(data);
    return data.direction===1?.4:data.direction===3?-.4:0;
  }
  event(name,data={}){
    const side=()=>this.pan(data);
    if(name==='directionOpened')this.play('go',.23,'UI',.035,side());
    if(name==='directionClosed')this.play('stop',.42,'UI',.035,side());
    if(name==='collision')this.play('crash',.65,'UI',.2,side());
    if(name==='reckless')this.play('whistle',.32,'Dispatch',.65,side(),12);
    if(name==='vehicleEntered'&&this.ctx&&this.ctx.currentTime>=(this.nextPass??0)){
      const heavy=['truck','bus'].includes(motor(data.kind));
      const cue=heavy?'heavy':this.passes++%2?'pass2':'pass';
      if(this.play(cue,heavy?.36:.28,'Traffic',0,side(),10,data))this.nextPass=this.ctx.currentTime+1.85;
    }
    if(name==='bell'||name==='cargo')this.play(name,name==='bell'?.26:.48,'SFX',.5,side());
    if(name==='crewClear'||name==='eventWarning')this.play('radio',.28,'Dispatch',.6,side(),12);
    if(name==='jam'||name==='emergencyFailed')this.play('warning',.32,'Dispatch',1.8,side(),12);
    if(name==='danger'&&data.active)this.play('warning',.18,'Dispatch',2.5,side());
    if(name==='pedestriansStarted')this.play('steps',.52,'Traffic',1.7,side());
    if(name==='eventEnded')this.play('mission',.31,'SFX',1);
    if(name==='jamResolved'||name==='detourSet')this.play('confirm',.32,'SFX',1);
    // A scheduled handover already played the reward when the duty closed.
    if(name==='ended'&&data.reason!=='relieved')this.play(data.reason==='complete'?'reward':'pause',.55,'UI',.3);
    if(name==='reward'||name==='unlock'||name==='mission')this.play(name,.48,'UI',.25);
  }
  ui(name){this.play(name==='pause'?'pause':name.startsWith('confirm')?'confirm':'tap',.43,'UI',.055);}
  update(game){
    if(!this.ctx||this.paused)return;
    const t=this.ctx.currentTime,emergency=game.urgentVehicle;
    if(this.game!==game){
      this.game=game;this.nextAmbience=t+3;this.lastFlow=1;this.blink=0;
      this.nextPass=this.nextMix=0;
    }
    if(this.sirenCar&&(emergency!==this.sirenCar||emergency?.serial!==this.sirenSerial)){
      this.sirenVoice?.fade();this.sirenVoice=null;
      this.sirenCar=null;this.sirenEnds=Math.min(this.sirenEnds,t+.04);
    }
    if(emergency&&t>=this.sirenEnds&&(!this.sirenCar||t>=this.nextSiren)){
      const repeat=emergency===this.sirenCar&&emergency.serial===this.sirenSerial;
      const cue=emergency.kind+(repeat&&this.calls%2?'2':'');
      const duration=this.play(cue,.30,'Dispatch',0,this.pan(emergency),12,emergency);
      if(duration){
        this.sirenCar=emergency;this.sirenSerial=emergency.serial;this.sirenEnds=t+duration;
        this.calls=repeat?this.calls+1:1;this.nextSiren=t+3.9;
      }
    }
    if(t<this.nextMix)return;
    this.nextMix=t+.05;
    const danger=game.queues.some(q=>q.jam>0),night=game.timeOfDay>.8||game.timeOfDay<.18;
    const urgent=emergency||danger||t<(this.cooldowns.whistle??0);
    this.music(night?'evening':game.mode==='rush'?'rush':'day',urgent?.25:game.flow>2?.58:.49);
    if(Math.floor(game.flow)>this.lastFlow)this.play('flow',.16,'SFX',3);
    this.lastFlow=Math.floor(game.flow);
    for(const voice of this.streetVoices){
      if(voice.car?.active&&voice.car.serial===voice.serial)smooth(voice.pan,Math.max(-.8,Math.min(.8,this.pan(voice.car))),t,.07);
    }
    for(const key of MOTORS){
      const layer=this.loops[key];
      if(layer)layer.level=layer.speed=layer.balance=0;
    }
    let impatient=null,turning=null;
    for(const car of game.vehicles){
      if(!car.active||car.crashLeft>0||car.broken>0)continue;
      const key=motor(car.kind),layer=this.loops[key];
      if(layer){
        const speed=Math.min(1,car.speed/9),weight=.35+.65*speed;
        layer.level+=weight;layer.speed+=speed*weight;layer.balance+=this.pan(car)*weight;
      }
      if(car.speed<.15&&car.held){
        if(!impatient||car.wait>impatient.wait)impatient=car;
        if(car.wait>0&&car.wait<.14&&(key==='truck'||key==='bus'))this.play('brake',.20,'Traffic',2.4,this.pan(car));
        if(car.turn&&(!turning||car.wait>turning.wait))turning=car;
      }
    }
    const blink=turning&&indicator(turning,game.time);
    if(blink&&!this.blink)this.play('tick',.13,'Traffic',.54,this.pan(turning));
    this.blink=blink;
    for(const key of MOTORS){
      const layer=this.loops[key];
      if(!layer)continue;
      smooth(layer.gain,Math.min(.19,layer.level*.13)*(urgent?.55:1),t,.24);
      if(layer.level){
        smooth(layer.source.playbackRate,.94+.31*layer.speed/layer.level,t,.18);
        smooth(layer.pan,layer.balance/layer.level,t,.16);
      }
    }
    const district=game.map.id==='harbor'?'harbor':game.highway?'highway':'city';
    const works=game.event?.kind==='works'&&game.event.phase==='active';
    for(const key of AMBIENCE){
      const layer=this.loops[key];if(!layer)continue;
      const level=key==='works'?(works?.18:0):key==='night'?(night?.18:0):key===district?(night?.09:.27):0;
      const target=level*(urgent?.46:1);
      if(target!==layer.target){
        layer.target=target;smooth(layer.gain,target,t,key==='works'||urgent?.15:.85);
      }
      if(key==='works'&&works)smooth(layer.pan,this.pan(game.event),t,.14);
    }
    if(!emergency&&t>=this.nextAmbience){
      if(danger&&impatient){
        const kind=motor(impatient.kind);
        const horn=kind==='truck'||kind==='bus'?'hornLow':impatient.kind==='taxi'?'hornToy':impatient.wait>14?'hornDouble':'horn';
        this.play(horn,.26,'Traffic',5,this.pan(impatient));
      }else if(!night&&district!=='highway')this.play(district==='harbor'?'gulls':'bird',.20,'Ambience',8,game.time%2>.9?.4:-.4);
      this.nextAmbience=t+(danger?6:13)+game.time%4;
    }
  }
}
