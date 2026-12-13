import 'core-js/stable';
import { IncidentReplay } from './replay.js';
import { Simulation } from './simulation.js';
import { updateConvoy } from './highway.js';
import { BALANCE as B, INTERSECTIONS, CONTRACTS, SERVICE } from './config.js';
import { PauseState, InputCommands } from './systems.js';
import { Progress, parseSave, selectSave, futureSave } from './progress.js';
import {desktopStorage} from './desktop-storage.js';
import { Platform } from './platform.js';
import { CityView } from './view.js';
import { AudioSystem } from './audio.js';
import { UI, PHOTO_SUBJECTS } from './ui.js';
import { translator } from './i18n.js';
import './styles.css';
import './station.css';
import './town.css';

class App {
  constructor() {
    this.screen='loading';this.language='ru';this.game=null;this.shift=0;this.challengeTab='all';this.accumulator=0;this.autoResume=false;this.transitioning=false;
    this.input=new InputCommands();
    this.audio=new AudioSystem(car=>2*this.view.project(car.x,car.z).x/this.view.width-1);
    this.pause=new PauseState(()=>this.syncActivity());this.pause.set('screen',true);
    this.platform=new Platform((reason,value)=>this.externalPause(reason,value));
    addEventListener('blur',()=>this.externalPause('focus',true));
    addEventListener('focus',()=>this.externalPause('focus',false));
    document.addEventListener('visibilitychange',()=>{this.externalPause('hidden',document.hidden);if(document.hidden){this.saveSession();void this.platform.flush();}});
    addEventListener('pagehide',()=>{this.saveSession();void this.platform.flush();});
    addEventListener('keydown',e=>this.key(e));
    for(const name of ['contextmenu','dragstart','selectstart'])document.addEventListener(name,e=>{if(!e.target.matches('input,select'))e.preventDefault();});
  }
  async init() {
    const loading=async value=>{document.querySelector('#boot-progress').value=value;document.querySelector('#boot-label').textContent=value+'%';await new Promise(requestAnimationFrame);};
    await loading(12);
    this.audio.ready=this.audio.prepare();
    await this.platform.init();let storage=null;try{storage=localStorage;}catch{}
    await loading(30);
    if(location.protocol==='traffino:'&&window.traffinoProfile)storage=desktopStorage(window.traffinoProfile,storage);
    const notices=[];
    this.progress=new Progress({storage,cloud:value=>this.platform.queueSave(value),now:()=>this.platform.now(),warn:key=>this.ui?this.ui.toast(key):notices.push(key)});
    const cloudRaw=await this.platform.load();
    if(futureSave(cloudRaw)){this.progress.readOnly=true;notices.push('saveFuture');}
    this.progress.data=selectSave(this.progress.data,parseSave(cloudRaw));this.progress.rollDaily();
    this.language=this.progress.data.settings.language||this.platform.language();
    await loading(45);
    try {this.view=new CityView(document.querySelector('#world'),this.map(),this.progress.data.career);}
    catch (error) {if(__DEV__)console.error(error);const t=translator(this.language);document.querySelector('#ui').innerHTML=`<section class="fatal"><h1>Traffino</h1><p>${t('webglError')}</p><button id="reload">${t('reload')}</button></section>`;document.querySelector('#reload').onclick=()=>location.reload();return;}
    this.view.onContextLost=()=>this.externalPause('context',true);
    await loading(65);
    this.ui=new UI(this);this.audio.apply(this.progress.data.settings);this.view.quality(this.progress.data.settings.quality);
    this.demo=this.makeDemo();
    this.view.bind(this.demo);this.view.render(this.demo,0,this.viewSettings());
    await loading(85);
    await Promise.all([...['miro-portrait.jpg'].map(name=>new Promise(resolve=>{const image=new Image();image.onload=image.onerror=resolve;image.src='./assets/'+name;})),document.fonts?.load('900 24px Nunito').catch(()=>{})]);
    await loading(100);
    this.show('menu');this.platform.ready();for(const key of notices)this.ui.toast(key);
    const canvas=this.view.canvas;
    for(const type of ['pointerdown','pointermove','pointerup','pointercancel','lostpointercapture','pointerleave']){
      canvas.addEventListener(type,e=>this.streetInput(e));
    }
    canvas.addEventListener('wheel',e=>{
      if(this.screen!=='photo'||e.altKey||e.metaKey)return;
      e.preventDefault();
      const pixels=e.deltaY*(e.deltaMode===1?16:e.deltaMode===2?this.view.height:1);
      this.photoSetting('zoom',this.view.zoom*Math.exp(-pixels*.0015));
    },{passive:false});
    addEventListener('resize',()=>this.cancelGesture());
    this.lastFrame=performance.now();this.lastHUD=0;this.animate=this.frame.bind(this);requestAnimationFrame(this.animate);
    if(__DEV__) {const {installDebug}=await import('./debug.js');installDebug(this);}
  }
  makeDemo(map=this.map()) {
    const demo=new Simulation({map,director:false,seed:731});
    demo.elapsed=demo.map.id==='fair'?94:36;demo.signals[0]=demo.signals[2]=true;demo.lastSpawn=-1;
    ['taxi','van','bus','pizza'].forEach((kind,d)=>{demo.spawn(d,kind,0).s=5+d*3;});
    demo.tick(B.step);
    return demo;
  }
  map() {return INTERSECTIONS.find(m=>m.id===this.progress.data.map)??INTERSECTIONS[0];}
  viewSettings() {this.presentation??={};Object.assign(this.presentation,this.progress.data.settings);this.presentation.selectedCosmetic=this.progress.data.selectedCosmetic;return this.presentation;}
  syncActivity() {
    const active=this.screen==='gameplay'&&!this.pause.paused&&this.game?.running;
    this.platform?.gameplay(Boolean(active));
    const menu=Boolean(this.tour)||['menu','settings','brief','story','collection','challenges','progress','dispatch','riverBrief','postView'].includes(this.screen);
    this.audio.pause(!active,this.pause.externallyPaused,menu);
    if(!active){this.input.clear();this.cancelGesture();}
    this.accumulator=0;
  }
  visibleGame(screen=this.screen) {
    return this.tour??this.riverPreview??(this.game&&['gameplay','paused','results','photo','incident'].includes(screen)?this.game:this.demo);
  }
  show(screen) {
    if(screen==='brief')this.dialogueTopic=null;
    this.riverPreview=null;
    if(screen==='riverBrief'){
      // An isolated crossing behind the briefing. No game clock, orders or profile events.
      const preview=this.riverPreview=new Simulation({mode:'highway',incident:'river',director:false,seed:17});
      preview.timeOfDay=.47;preview.highway.calling=true;
      preview.command({type:'lift'});updateConvoy(preview,5.8);
    }
    this.view.previewBridge=Boolean(this.riverPreview);
    const visible=this.visibleGame(screen);
    if(visible&&this.view.boundGame!==visible){this.view.setMap(visible.map);this.view.bind(visible);}
    if(['brief','progress','postView','results','incident','photo','paused'].includes(screen))this.ui?.toastElement.classList.remove('show');
    this.screen=screen;this.pause.set('screen',screen!=='gameplay');this.syncActivity();this.ui?.render();
    this.view.controlling=screen==='gameplay';
    if(screen==='gameplay'){
      // The first click after a close-up must use the same camera as the first playable frame.
      this.view.currentZoom=this.view.zoom;
      this.view.cameraAngle=this.view.baseAngle+.42;
      this.view.resize();
      this.view.render(this.game,0,this.viewSettings());
      this.ui.updateHUD();
    }else this.view?.resize();
  }
  externalPause(reason,active) {
    this.pause.set(reason,active);
    this.syncActivity();
    if(active&&this.screen==='gameplay') {this.autoResume=reason==='platform'||reason==='ad';this.show('paused');this.saveSession();}
    if(!active&&this.autoResume&&this.screen==='paused'&&!this.pause.externallyPaused) {this.autoResume=false;this.show('gameplay');}
    else if(this.screen==='paused')this.ui.root.querySelector('[data-action=resume]').disabled=this.pause.externallyPaused;
  }
  saveSession() {
    if(!this.progress)return;
    if(!this.game?.running||this.game.practice){if(this.progress.dirty)this.progress.save();return;}
    const oldRank=this.progress.rank;
    this.progress.sync(this.game.stats,this.game.mode);
    if(this.screen==='gameplay'&&this.progress.rank>oldRank){this.ui.toastText(this.ui.t('rankUp')+' · '+this.ui.t('rank'+this.progress.rank));this.audio.event('unlock');this.view.event('unlock');}
  }
  start(mode,shift=0,tightPlan=false,retryFrom) {
    if(this.transitioning)return;
    const job=Object.hasOwn(CONTRACTS,mode)?CONTRACTS[mode]:null;
    if(job&&!this.progress.canTakeContract(mode))return;
    if(mode==='endless'&&!this.progress.endlessUnlocked)return;
    if(mode==='rush'&&!this.progress.data.story[3])return;
    if(mode==='hardcore'&&!this.progress.data.story[7])return;
    if(mode==='story'&&(shift<0||shift>7||(shift>0&&!this.progress.data.story[shift-1])))return;
    this.runStart={rank:this.progress.rank,story:[...this.progress.data.story],collection:Object.keys(this.progress.data.collection),reputation:this.progress.data.reputation};this.unlocks=[];
    this.progress.start();this.nextAutosave=5;this.shift=shift;this.autoResume=false;
    const signedBefore=job?(retryFrom?.signedBefore??this.progress.data.contracts[mode]):0;
    this.game=new Simulation({mode,shift,map:retryFrom?.map??this.map(),signedBefore,seed:retryFrom?.seed??(job?job.seed+signedBefore:undefined),skills:[...this.progress.data.career.certified,...this.progress.data.career.learned],incident:this.dispatchKind,tightPlan,emit:(name,data)=>this.event(name,data)});
    this.game.recording=new IncidentReplay();
    this.enterGame();
  }
  enterGame(){
    this.view.baseAngle=0;this.view.zoom=1;this.input.clear();this.show('gameplay');
    if(this.pause.externallyPaused)this.show('paused');
    this.audio.unlock();
  }
  event(name,data) {
    this.audio.event(name,data);this.view?.event(name,data);
    if(name==='vehicleSpawned'&&!this.game?.practice){const fresh=!this.progress.data.collection[data.kind];this.progress.seen(data);if(fresh&&this.screen==='gameplay'){this.audio.event('unlock');this.ui.toastText(this.ui.t('newVehicle')+': '+this.ui.t(data.kind));}}
    if(name==='orderDelivered')this.audio.event(this.game.mode==='nightRun'?'crewClear':['schoolRun','fairRun'].includes(this.game.mode)?'bell':'cargo',data);
    if(name==='classArrived'){this.audio.event('bell',data);this.ui.toast('classArrived');}
    if(name==='vehiclePassed'&&!this.game.practice)this.progress.passed(data);
    if(name==='dutyClosed') {
      this.progress.sync(this.game.stats,this.game.mode,false);
      const before=this.progress.data.cosmetics.includes('parade'),coins=this.progress.closeDuty(data),t=this.ui.t;
      if(!before&&this.progress.data.cosmetics.includes('parade'))this.game.earnedParade=true;
      const title=this.progress.streak?t('streak')+' ×'+this.progress.streak:t('periodBanked');
      if(this.progress.dirty)this.ui.toast('saveUnavailable');else this.ui.toastText(coins?title+' · +'+coins+' ◈':t('dutyMissed'));
      if(coins)this.audio.event('reward');
    }
    if(name==='emergencyFailed')this.ui?.toast('emergencyFailed');
    if(name==='fairCall'||name==='tramCall')this.audio.event('bell',data);
    if(name==='tramPassed'||name==='tramMissed')this.ui.toast(name);
    if(name==='ferryCall')this.audio.event('eventWarning',this.game.highway);
    if(name==='liftRequested')this.audio.event('bell',this.game.highway);
    if(name==='ferryPassed'){this.audio.event('cargo',this.game.highway);this.ui.toast('ferryPassed');}
    if(name==='ferryMissed')this.ui.toast('ferryMissed');
    if(name==='highwayClear'){this.ui.toast('twoWay');this.audio.event('mission');}
    if(name==='eventEnded')this.ui?.toast('eventEnd');
    if(name==='collision') {this.impactDirection=data.direction;this.view.shakeLeft=.6;if(this.progress.data.settings.haptics)try{navigator.vibrate?.(80);}catch{}}
    if(name==='circuitComplete'){this.audio.event('reward');this.ui.toastText(this.ui.t('circuitComplete')+' +'+B.circuitBonus);}
    if(name==='jamResolved'){this.ui?.toastText(this.ui.t('jamSaved')+' · '+this.ui.t(['north','east','south','west'][data.direction]));}
    if(name==='directionOpened'||name==='directionClosed')this.ui?.updateHUD();
    if(name==='ended') {
      if(this.game.practice){
        const {practice,elapsed,source,reason,runWait}=this.game;
        this.game=source;
        if(reason!=='quit')source.practiceResult={reason,margin:practice.due-elapsed,wait:runWait};
        this.show('results');
        this.ui.root.querySelector('[data-action=practice]').focus();
        return;
      }
      this.reward=this.progress.finish(this.game);this.isBest=this.reward.score>this.reward.previousBest;
      const s=this.progress.data,t=this.ui.t,start=this.runStart;
      this.unlocks=this.game.earnedParade?[t('unlocked')+' · '+t('parade')]:[];if(this.progress.rank>start.rank)this.unlocks.push(t('rankUp')+': '+t('rank'+this.progress.rank));
      for(const [i,key] of [[0,'endless'],[3,'rush'],[4,'nightRun'],[7,'hardcore']])if(!start.story[i]&&s.story[i])this.unlocks.push(t('unlocked')+': '+t(key));
      for(const map of INTERSECTIONS)if(start.reputation<map.unlock&&s.reputation>=map.unlock)this.unlocks.push(t('unlocked')+': '+t(map.id));
      if(!start.story[0]&&s.story[0])this.unlocks.push(t('unlocked')+': '+t('contracts'));
      const found=Object.keys(s.collection).filter(id=>!start.collection.includes(id));if(found.length)this.unlocks.push(t('newVehicle')+': '+found.map(t).join(', '));
      if(this.unlocks.length)this.audio.event('unlock');
      const recording=this.game.recording;
      this.game.recording=null;
      if(['collision','pedestrian','jam'].includes(this.game.reason)){
        this.replay=recording?.frames.length?recording.finish(this.game):null;
        if(this.game.reason==='jam')this.impactDirection=this.game.jamDirection;
        this.view.photoSubject='incident';this.view.zoom=4;this.view.baseAngle=.15-this.impactDirection*Math.PI/2;
        this.show('incident');this.ui.root.querySelector('[data-action="report"]').focus({preventScroll:true});
      }else this.show('results');
      void this.platform.flush();void this.platform.submit(this.game.mode,this.progress.data.best[this.game.mode]);
    }
  }
  async afterAd(action) {
    if(this.transitioning)return;this.transitioning=true;
    try {if(this.progress.data.runs>0&&this.progress.data.runs%3===0)await this.platform.ad();}
    finally{this.transitioning=false;action();}
  }
  async rewardedCoins() {
    if(this.screen!=='results'||this.transitioning||!this.platform.rewardedAvailable||this.progress.data.adRewardRun===this.progress.data.runs)return;
    const run=this.progress.data.runs;this.transitioning=true;this.ui.render();
    try {const earned=await this.platform.ad(true);if(earned&&this.progress.rewardAd(run)){this.audio.event('reward');this.ui.toast('adThanks');}else this.ui.toast('adUnavailable');}
    finally{this.transitioning=false;this.ui.render();}
  }
  action(name,value='',button) {
    if(this.transitioning)return;this.audio.unlock();
    if(name==='audition'&&this.screen==='settings'){this.audio.audition(value,button);return;}
    if(name!=='toggle'&&name!=='pedestrian')this.audio.ui(name);
    const t=this.ui.t;
    if(name==='retrySave'){if(this.progress.save())this.ui.render();return;}
    if(['toggle','pedestrian','detour','stopAll'].includes(name)){
      this.cancelGesture();
      if(this.screen==='gameplay'&&!this.pause.paused)this.input.push(name,Number(value));
      return;
    }
    if(name==='routes') {this.view.showRoutes=!this.view.showRoutes;this.ui.root.querySelector('[data-action="routes"]')?.setAttribute('aria-checked',String(this.view.showRoutes));return;}
    if(name==='dispatch'&&this.screen==='menu')this.show('dispatch');
    else if(name==='riverBrief'&&this.screen==='dispatch')this.show('riverBrief');
    else if(name==='riverStart'&&this.screen==='riverBrief'){this.dispatchKind='river';this.start('highway');}
    else if(name==='takeDispatch'&&this.screen==='dispatch'&&(['repair','crash'].includes(value)||value==='freight'&&this.progress.grade>0)){this.dispatchKind=value;this.start('highway');}
    else if(['contract','tightContract'].includes(name)&&this.screen==='story'&&this.progress.canTakeContract(value))this.start(value,0,name==='tightContract');
    else if(name==='shiftTab'&&this.screen==='story'&&['story','contracts'].includes(value)){
      this.shiftTab=value;this.ui.render();
      this.ui.root.querySelector('[data-action="shiftTab"][data-value="'+value+'"]').focus({preventScroll:true});
    }
    else if(name==='play')this.start(value);
    else if(name==='watch'&&this.screen==='incident'&&this.replay){
      this.replay.toggle();this.ui.updateReplay();
    }
    else if(name==='report' && this.screen==='incident'){
      this.replay=null;
      this.view.photoSubject=null;this.view.zoom=1;this.view.baseAngle=0;this.show('results');
    }
    else if(name==='rewarded')void this.rewardedCoins();
    else if(name==='fullscreen')void this.platform.fullscreen();
    else if(name==='continue'){this.shift=this.progress.data.story.findIndex(m=>!m);if(this.shift<0)this.shift=7;this.show('brief');}
    else if(name==='progress' && ['menu','results'].includes(this.screen)){this.progressBack=this.screen;this.show('progress');}
    else if(name==='challenges'){
      this.missionBack=this.screen;
      if(this.screen==='results')this.challengeTab='session';
      this.show(name);
    }
    else if(name==='story'||name==='collection')this.show(name);
    else if(name==='shopSkill'&&this.screen==='results'){this.progressBack='results';this.show('progress');this.ui.inspectSkill(value);this.ui.root.querySelector('#skill-'+value)?.focus();}
    else if(name==='replay'&&this.screen==='progress'){
      const run=this.progress.replay(Number(value));
      if(run){
        this.dispatchKind=run.incident;
        void this.afterAd(()=>this.start(run.mode,run.shift,run.tightPlan,run));
      }
    }
    else if(name==='inspectSkill' && this.screen==='progress')this.ui.inspectSkill(value);
    else if(name==='pinTalent'&&this.screen==='progress'&&this.progress.pinTalent(value)){
      this.ui.refreshPanel('#skill-'+value);
      const target=this.progress.data.career.goal?'#career-goal':'#skill-'+value;
      this.ui.root.querySelector(target)?.focus();
    }
    else if(name==='learn' && this.screen==='progress' && this.progress.learn(value)){
      this.view.setMap(this.map(),this.progress.data.career);
      this.audio.event('unlock');this.ui.refreshPanel('#skill-'+value);this.ui.toastText(t('installed')+' · '+t('skill_'+value));
    }
    else if(name==='careerSection' && (this.screen==='progress'||(this.screen==='results'&&value==='gradeReview'))){
      if(this.screen==='results'){this.progressBack='results';this.show('progress');}
      const section=document.getElementById('career-'+value);
      section?.focus({preventScroll:true});section?.scrollIntoView({block:'start'});
    }
    else if(name==='review' && this.screen==='progress' && this.progress.canPromote(value)){this.ui.review(value);}
    else if(name==='confirmPromotion' && this.screen==='progress' && this.ui.root.querySelector('.confirm-overlay [data-action="confirmPromotion"]')?.dataset.value===value && this.progress.promote(value)){
      this.ui.dismissConfirm();this.view.setMap(this.map(),this.progress.data.career);
      this.audio.event('reward');this.ui.render();this.ui.toastText(t('certifiedNote')+' · '+t('grade'+this.progress.grade)+' · '+t('unlocked')+' · '+t(SERVICE.promotionJobs[this.progress.grade-1]));
    }
    else if(name==='postView' && this.screen==='progress'){
      this.view.inspectPost=true;this.view.zoom=4.8;this.view.baseAngle=-1.26;this.show('postView');this.ui.root.querySelector('button').focus();
    }
    else if(name==='settings'){this.settingsBack=this.screen==='gameplay'?'paused':this.screen;this.autoResume=false;this.show('settings');}
    else if(name==='back'){
      if(this.screen==='postView'){this.view.inspectPost=false;this.view.zoom=1;this.view.baseAngle=0;this.show('progress');this.ui.root.querySelector('[data-action="postView"]').focus();}
      else {
        const from=this.screen, target=from==='riverBrief'?'dispatch':from==='settings'?this.settingsBack??'menu':from==='brief'?'story':from==='progress'?this.progressBack??'menu':from==='challenges'?this.missionBack??'menu':'menu';
        this.show(target);
        const button=this.ui.root.querySelector(from==='brief'?'[data-action="brief"][data-value="'+this.shift+'"]':'[data-action="'+from+'"]');
        button?.focus({preventScroll:true});
      }
    }
    else if(name==='brief'){const i=Number(value);if(i===0||this.progress.data.story[i-1]){this.shift=i;this.show('brief');}}
    else if(name==='reply' && this.screen==='brief' && ['traffic','duty'].includes(value)){
      this.dialogueTopic=value;this.ui.render();this.ui.root.querySelector('.speech-balloon').focus({preventScroll:true});
    }
    else if(name==='startStory')void this.afterAd(()=>this.start('story',Number(value)));
    else if(name==='practice'&&this.screen==='results'){
      const run=this.game.practiceRun();
      if(run){this.game=run;this.enterGame();}
    }
    else if(name==='retry'&&this.screen==='results'){
      const g=this.game;
      void this.afterAd(()=>this.start(g.mode,g.shift,g.tightPlan,g.reason==='complete'?undefined:g));
    }
    else if(name==='menu'){this.game=null;this.view.setMap(this.demo.map);this.view.bind(this.demo);this.show('menu');}
    else if(name==='pause'){this.autoResume=false;this.show('paused');this.saveSession();}
    else if(name==='resume'){this.autoResume=false;if(!this.pause.externallyPaused)this.show('gameplay');}
    else if(name==='handover'&&['gameplay','paused'].includes(this.screen)&&!Number.isFinite(this.game.duration)){
      this.game.finishAfterDuty=!this.game.finishAfterDuty;
      if(this.screen==='paused'){
        this.ui.render();
        this.ui.root.querySelector('[data-action=handover]').focus({preventScroll:true});
      }else this.ui.toast(this.game.finishAfterDuty?'handoverSet':'stayOnDuty');
    }
    else if(name==='finish'){this.autoResume=false;this.ui.confirm(t('finishConfirm'),'confirmFinish',t('confirm'));}
    else if(name==='confirmFinish')this.game.end('quit');
    else if(name==='cancelConfirm')this.ui.dismissConfirm();
    else if(name==='visit'&&this.screen==='progress'){
      const map=INTERSECTIONS.find(m=>m.id===value);
      if(!map)return;
      this.tour=this.makeDemo(map);
      this.tour.liveTour=!this.view.reducedMotion;
      this.tour.timeOfDay=map.id==='fair'?20/24:10/24;
      this.show('photo');
      this.photoSetting('subject',PHOTO_SUBJECTS.indexOf(map.landmark));
    }
    else if(name==='tourMotion'&&this.tour){
      this.tour.liveTour=!this.tour.liveTour;
      this.ui.updateTourMotion();
    }
    else if(name==='photo'){this.show('photo');}
    else if(name==='hidePhoto')document.querySelector('#app').classList.toggle('photo-hidden');
    else if(name==='exitPhoto'){
      this.view.photoSubject=null;this.view.baseAngle=0;this.view.zoom=1;this.view.host.style.filter='';this.photoFilter=0;
      const map=this.tour?.map;
      this.tour=null;
      this.show(map?'progress':'paused');
      if(map)this.ui.root.querySelector('[data-action="visit"][data-value="'+map.id+'"]').focus();
    }
    else if(name==='challengeTab'){this.challengeTab=value;this.ui.render();this.ui.root.querySelector('.tabs .active')?.focus();}
    else if(name==='claim'){const [id,kind]=value.split(':'),rank=this.progress.rank;if(this.progress.claim(id,kind)){this.audio.event('mission');this.view.event('reward');if(this.progress.rank>rank)this.ui.toastText(t('rankUp')+': '+t('rank'+this.progress.rank));}this.ui.refreshPanel();}
    else if(name==='map'){const m=INTERSECTIONS.find(m=>m.id===value);if(m&&this.progress.data.reputation>=m.unlock){this.progress.data.map=value;this.progress.save();this.view.setMap(m);this.demo=this.makeDemo();this.view.bind(this.demo);this.ui.refreshPanel('#career-district');}}
    else if(name==='buy'){if(!this.progress.buy(value))this.ui.toast(this.progress.dirty?'saveUnavailable':'notEnough');else{this.audio.event('unlock');this.view.event('unlock');}this.ui.refreshPanel('#career-shop');}
    else if(name==='reset')this.ui.confirm(t('resetQuestion'),'confirmReset',t('delete'));
    else if(name==='confirmReset'&&this.screen==='settings'&&this.ui.root.querySelector('.confirm-overlay [data-action=confirmReset]')){
      const result=this.progress.reset();
      if(!result){this.ui.dismissConfirm();this.ui.toast('saveUnavailable');return;}
      this.game=null;this.shiftTab='story';this.challengeTab='all';
      this.view.setMap(this.map(),this.progress.data.career);this.demo=this.makeDemo();
      this.show('menu');this.ui.toast(result);void this.platform.flush();
    }
  }
  setting(key,value) {
    this.progress.data.settings[key]=value;this.progress.save();this.audio.apply(this.progress.data.settings);
    if(key==='language'){this.language=value;this.ui.render();this.ui.root.querySelector('[data-setting="language"]')?.focus();}
    if(key==='quality')this.view.quality(value);
  }
  photoSetting(key,value) {
    if(key==='hour'&&this.tour){
      this.tour.timeOfDay=value/24;this.view.dirty=true;
      const slider=this.ui.root.querySelector('[data-photo="hour"]'),stamp=String(value).padStart(2,'0')+':00';
      slider.nextElementSibling.textContent=stamp;
      slider.setAttribute('aria-valuetext',stamp);
      return;
    }
    if(key==='subject'){
      const game=this.visibleGame();
      this.view.photoSubject=value?PHOTO_SUBJECTS[value]:null;
      this.view.zoom=[1,9,6,4,2.7,7,6.1,2.91,7.8,2.52,3.54][value];
      const bridge=game.highway;
      const streetAngle=bridge?((bridge.requested??bridge.blocked)===0?2.16:-.98):game.mode==='schoolRun'?-.72:.62;
      const crew=game.urgentVehicle;
      const crewAngle=crew?Math.atan2(crew.dx,crew.dz)+.45:0;
      this.view.baseAngle=[0,this.view.heroAngle-.15,streetAngle,this.view.incidentAngle,game.map.lift?.74:.68,crewAngle>Math.PI?crewAngle-2*Math.PI:crewAngle,game.tram?.direction===2?1.82:-1.32,.16,2.06,-.26,1.66][value];
      if(this.view.reducedMotion){this.view.currentZoom=this.view.zoom;this.view.cameraAngle=this.view.baseAngle+.42;}
      this.ui.render();this.ui.root.querySelector('[data-photo="subject"]')?.focus();
      this.view.setProjection();
    }else if(key==='filter'){
      this.photoFilter=value;this.view.host.style.filter=['','sepia(.15) saturate(1.12)','hue-rotate(12deg) saturate(.85)'][value]??'';
    }else{
      const v=this.view,slider=this.ui.root.querySelector('[data-photo="'+key+'"]');
      if(key==='angle'){
        v.baseAngle=Math.atan2(Math.sin(value),Math.cos(value));
        v.cameraAngle=v.baseAngle+.42;
        slider.value=v.baseAngle;
      }else{
        v.zoom=Math.max(Number(slider.min),Math.min(Number(slider.max),value));
        slider.value=v.zoom;
        if(v.reducedMotion){v.currentZoom=v.zoom;v.setProjection();}
      }
    }
    this.view.dirty=true;
  }
  photoInput(e){
    const points=this.photoPoints??=new Map(),id=e.pointerId,x=e.clientX,y=e.clientY;
    if(e.type==='pointerdown'){
      if(e.button!==0||points.size>=2)return;
      e.currentTarget.setPointerCapture(id);
      this.photoDrag=points.size>0;
      points.set(id,{x,y});
      return;
    }
    const p=points.get(id);
    if(!p||e.type==='pointerleave')return;
    if(e.type!=='pointermove'){
      if(e.type==='pointerup'&&!this.photoDrag)document.querySelector('#app').classList.remove('photo-hidden');
      points.delete(id);
      return;
    }
    if(!this.photoDrag&&Math.hypot(x-p.x,y-p.y)<5)return;
    this.photoDrag=true;
    const v=this.view;
    if(points.size===1)this.photoSetting('angle',v.baseAngle-(x-p.x)*Math.PI/v.width);
    else{
      const [a,b]=points.values(),other=p===a?b:a;
      const span=(px,py)=>Math.max(12,Math.hypot(px-other.x,py-other.y));
      this.photoSetting('zoom',v.zoom*span(x,y)/span(p.x,p.y));
    }
    p.x=x;p.y=y;
  }
  contextAction(){
    if(this.game.mode==='fairRun'&&this.game.waitingPeople[0])return this.action('pedestrian',0);
    if(this.game.tram?.phase==='calling')return this.sendGesture({type:'tram'});
    if(this.game.highway?.calling)return this.sendGesture({type:'lift'});
    const car=this.game.detourOption()?.car;
    if(car)this.action('detour',car.serial);
  }
  key(e) {
    if(this.screen==='photo'&&e.code==='KeyH'&&!e.repeat&&!e.altKey&&!e.ctrlKey&&!e.metaKey){e.preventDefault();this.action('hidePhoto');return;}
    if((e.ctrlKey&&!(this.screen==='gameplay'&&this.progress.data.settings.pedKey==='Control'))||e.metaKey||e.altKey||e.repeat||(this.screen!=='incident'&&e.code!=='Escape'&&e.target.closest('input,select,textarea')))return;
    const modal=this.ui?.root.querySelector('.confirm-overlay');
    if(modal){if(e.code==='Escape')this.action('cancelConfirm');if(e.code==='Tab'){e.preventDefault();const buttons=[...modal.querySelectorAll('button')],i=buttons.indexOf(document.activeElement);buttons[(i+(e.shiftKey?-1:1)+buttons.length)%buttons.length].focus();}return;}
    if(e.code==='Escape'){e.preventDefault();if(this.screen==='gameplay')this.action('pause');else if(this.screen==='paused')this.action('resume');else if(this.screen==='photo')this.action('exitPhoto');else if(this.screen==='incident')this.action('report');else if(['progress','postView','brief','dispatch','riverBrief','settings','collection','story','challenges'].includes(this.screen))this.action('back');return;}
    if(this.screen==='incident'&&this.replay&&['Space','ArrowLeft','ArrowRight'].includes(e.code)){
      e.preventDefault();
      if(e.code==='Space')this.action('watch');
      else this.replay.seek(this.replay.cursor+(e.code==='ArrowLeft'?-1:1)*.25/B.step);
      return;
    }
    if(e.code==='KeyF'&&!e.ctrlKey&&['gameplay','paused'].includes(this.screen)&&!Number.isFinite(this.game.duration)){
      e.preventDefault();this.action('handover');return;
    }
    if(this.screen!=='gameplay'||this.pause.paused)return;
    if(e.code==='Enter'&&e.target.matches('[tabindex="0"][data-action]')){e.preventDefault();e.target.click();return;}
    if(e.code==='KeyV'){this.action('routes');return;}
    const d={KeyW:0,ArrowUp:0,KeyD:1,ArrowRight:1,KeyS:2,ArrowDown:2,KeyA:3,ArrowLeft:3}[e.code];
    if(d!==undefined){e.preventDefault();this.action((this.progress.data.settings.pedKey==='Control'?e.ctrlKey:e.shiftKey)?'pedestrian':'toggle',d);}
    if(e.code==='KeyR')this.contextAction();
    if(e.code==='Space'){e.preventDefault();this.action('stopAll');}
  }
  pollGamepad(elapsed=0) {
    if(document.hidden||!document.hasFocus()||!navigator.getGamepads)return;
    let pads;try{pads=navigator.getGamepads();}catch{return;}
    const pad=Array.from(pads).find(p=>p?.mapping==='standard');
    if(!pad){if(this.padButtons&&this.screen==='gameplay')this.action('pause');this.padButtons=null;return;}
    const buttons=pad.buttons.map(b=>b.pressed), pressed=i=>buttons[i]&&!this.padButtons?.[i];
    if(this.screen==='photo'&&elapsed){
      const [,,x=0,y=0]=pad.axes??[];
      if(Math.abs(x)>.2)this.photoSetting('angle',this.view.baseAngle+x*elapsed*2);
      if(Math.abs(y)>.2)this.photoSetting('zoom',this.view.zoom*Math.exp(-y*elapsed));
    }
    if(this.screen==='gameplay'){
      if(pressed(9))this.action('pause');
      else{
        for(const [d,index] of [12,15,13,14].entries())if(pressed(index))this.action(buttons[4]?'pedestrian':'toggle',d);
        if(pressed(1))this.action('stopAll');
        if(pressed(2))this.contextAction();
        if(pressed(3))this.action('routes');
        const [x=0,y=0]=pad.axes??[],tilt=Math.hypot(x,y);
        if(tilt<.3){
          if(this.stickChoice){this.sendGesture(this.stickChoice);this.setAim(null);}
          this.stickChoice=null;this.stickReady=true;
        }else if(tilt>.65&&this.stickReady&&!this.stroke){
          const direction=Math.abs(x)>Math.abs(y)?(x>0?1:3):(y>0?2:0);
          this.stickChoice=this.game.directions.includes(direction)?{type:'direct',direction}:null;
          this.setAim(this.stickChoice);
        }
      }
    }else if(this.screen==='photo'&&(pressed(3)||this.tour&&pressed(2))){
      this.action(pressed(3)?'hidePhoto':'tourMotion');
    }else if(this.screen==='incident'&&this.replay&&(pressed(2)||pressed(14)||pressed(15))){
      if(pressed(2))this.action('watch');
      else this.replay.seek(this.replay.cursor+(pressed(14)?-1:1)*.25/B.step);
    }else if(pressed(1)||pressed(9)){
      if(this.screen==='results'&&pressed(1))this.action('menu');
      else this.key({code:'Escape',target:document.body,preventDefault(){}});
    }else{
      const scope=this.ui.root.querySelector('.confirm-overlay')??this.ui.root;
      const options=[...scope.querySelectorAll('button:not(:disabled),summary,input,select')].filter(el=>el.getClientRects().length);
      const active=document.activeElement,i=options.indexOf(active);
      if(pressed(0)){
        const item=options[i]??options[0];item?.focus();
        if(item?.matches('select')){item.selectedIndex=(item.selectedIndex+1)%item.options.length;item.dispatchEvent(new Event('input',{bubbles:true}));}
        else item?.click();
      }else if(pressed(12)||pressed(13)||pressed(14)||pressed(15)){
        const delta=pressed(12)||pressed(14)?-1:1;
        if(active.matches('input[type="range"]')&&(pressed(14)||pressed(15))){if(delta<0)active.stepDown();else active.stepUp();active.dispatchEvent(new Event('input',{bubbles:true}));}
        else options[(i<0?0:(i+delta+options.length)%options.length)]?.focus();
      }
    }
    this.padButtons=buttons;
  }
  setAim(command){
    const v=this.view;
    if(!v||v.aim?.type===command?.type&&v.aim?.direction===command?.direction)return;
    v.aim=command;v.dirty=true;
    v.canvas.style.cursor=command?'pointer':'';
  }
  cancelGesture(){
    this.photoPoints?.clear();
    this.stroke=this.stickChoice=null;this.stickReady=false;this.setAim(null);
  }
  sendGesture(command){
    if(!command||this.screen!=='gameplay'||this.pause.paused)return;
    this.audio.unlock();this.input.push(command.type,command.direction);
  }
  streetInput(e){
    if(this.screen==='photo')return this.photoInput(e);
    if(this.screen!=='gameplay'||this.pause.paused)return;
    const v=this.view,canvas=v.canvas,touch=e.pointerType==='touch',stroke=this.stroke;
    if(e.type==='pointerleave'){if(!stroke&&!this.stickChoice)this.setAim(null);return;}
    if(e.type==='lostpointercapture'||e.type==='pointercancel'){
      if(stroke?.id===e.pointerId)this.cancelGesture();
      return;
    }
    if(e.type==='pointerdown'&&(e.button===2||touch&&!e.isPrimary)||stroke&&e.type==='pointermove'&&(e.buttons&2)){
      this.cancelGesture();this.sendGesture({type:'stopAll'});return;
    }
    if(!e.isPrimary||stroke&&stroke.id!==e.pointerId)return;
    const rect=canvas.getBoundingClientRect(),x=e.clientX-rect.left,y=e.clientY-rect.top;
    if(e.type==='pointerdown'){
      if(e.button!==0)return;
      this.cancelGesture();
      canvas.setPointerCapture(e.pointerId);
      const start=v.streetAt(x,y,this.game,touch);
      this.stroke={id:e.pointerId,x,y,start};this.setAim(start);
    }else if(stroke){
      const dx=x-stroke.x,dy=y-stroke.y,drag=Math.hypot(dx,dy)>=(touch?22:14);
      if(drag)stroke.dragged=true;
      let command=drag?v.sweep(stroke.start,dx,dy,this.game.directions):stroke.dragged?null:stroke.start;
      if(x<0||y<0||x>rect.width||y>rect.height)command=null;
      if(e.type==='pointerup'){
        this.cancelGesture();this.sendGesture(command);
      }else this.setAim(command);
    }else if(e.type==='pointermove'&&!touch&&!this.stickChoice&&!e.buttons)this.setAim(v.streetAt(x,y,this.game));
  }
  frame(now) {
    const cpuStart=performance.now();this.frameMs=(this.frameMs??16.67)*.95+(now-this.lastFrame)*.05;
    const elapsed=Math.min(.1,(now-this.lastFrame)/1000);this.lastFrame=now;
    this.pollGamepad(elapsed);
    if(this.screen==='gameplay'&&!this.pause.paused&&this.game?.running) {
      this.accumulator+=elapsed;this.input.drain(this.game);
      while(this.accumulator>=B.step&&this.game.running&&this.screen==='gameplay'){this.game.tick();this.accumulator-=B.step;}
      if(this.game.running && this.game.time>=this.nextAutosave){this.nextAutosave=this.game.time+5;this.saveSession();}
      this.audio.update(this.game);
    } else if(this.riverPreview&&!document.hidden&&!this.view.reducedMotion){
      const demo=this.riverPreview;
      demo.time+=elapsed;
      if(!demo.highway.resume){demo.highway.calling=true;demo.command({type:'lift'});}
      updateConvoy(demo,elapsed);
      this.view.dirty=true;
    } else if((['menu','brief'].includes(this.screen)||this.tour?.liveTour)&&!document.hidden&&!this.pause.reasons.has('focus')&&!this.pause.reasons.has('platform')) {
      const demo=this.tour??this.demo,hour=demo.timeOfDay,axis=Math.floor(demo.time/9)%2;
      const clearing=demo.vehicles.some(v=>v.active&&v.committed&&v.direction%2!==axis&&v.s<v.route.exitS+v.length*.5+.5);
      for(let d=0;d<4;d++)demo.signals[d]=!clearing&&d%2===axis;
      demo.tick(elapsed);
      if(this.tour){demo.timeOfDay=hour;this.view.dirty=true;}
      const arrival=Math.floor(demo.time/1.75);
      if(arrival!==demo.lastSpawn){demo.lastSpawn=arrival;demo.spawn(arrival%4,['taxi','car','van','bus','pizza','car','truck'][arrival%7],0);}
      const caption=document.querySelector('.city-caption span:last-child');if(caption){const minutes=Math.floor(this.demo.timeOfDay*1440);caption.textContent=String(Math.floor(minutes/60)).padStart(2,'0')+':'+String(minutes%60).padStart(2,'0');}
    }
    if(this.replay&&this.screen==='incident'){
      if(!document.hidden&&document.hasFocus())this.replay.advance(elapsed);
      this.view.zoom=this.replay.frame.recorded?2.1:4;
      this.ui.updateReplay();
    }
    const visible=this.replay?.frame??this.visibleGame();
    const v=this.view, movingCamera=Math.abs(v.zoom-v.currentZoom)>.0001||Math.abs(v.baseAngle+.42-v.cameraAngle)>.0001;
    const refreshHUD=v.dirty||movingCamera||now-this.lastHUD>90;
    if(visible&&!document.hidden&&(v.dirty||movingCamera||(!this.tour&&['gameplay','menu','brief','photo','incident','postView'].includes(this.screen)))){
      v.dirty=false;v.render(visible,elapsed,this.viewSettings());
    }
    if(refreshHUD){this.lastHUD=now;this.ui.updateHUD();}
    this.cpuMs=(this.cpuMs??0)*.95+(performance.now()-cpuStart)*.05;
    requestAnimationFrame(this.animate);
  }
}
const app=new App();void app.init();

