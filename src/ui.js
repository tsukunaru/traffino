import { DIRS, STORY, VEHICLES, MISSIONS, COSMETICS, INTERSECTIONS, RANKS, VERSION, AD_COINS, TRAINING, SERVICE, STREAK, CONTRACTS, BALANCE as B, SAILINGS, FAIR, districtJob, timetableQuota, timetable } from './config.js';
import { ROAD_DUTY, BRIDGE_FREIGHT, RIVER_DUTY, insideWorkZone } from './highway.js';
import { MUSIC } from './sound.js';
import { medalGaps, storyGoalMet } from './systems.js';
import { translator, assignmentCars } from './i18n.js';
// Row-major positions in the two painted 4 × 4 sheets.
const art={
  gear:0,story:1,dispatch:2,collection:3,challenges:4,progress:5,coin:6,lock:7,
  car:8,clock:9,trophy:10,survey:11,signal:12,radio:13,camera:14,star:15,
  play:16,pause:17,back:18,check:19,sound:20,music:21,beacon:22,pad:23,
  bus:24,ambulance:25,truck:26,night:27,crew:28,shield:29,tow:30,timer:31,
  board:4,ledger:1,dividend:6,rhythm:31,priority:22,cleanPay:29,volume:26,reserve:9
};
const lineIcons={play:'M8 5l11 7-11 7z',back:'M14 5l-7 7 7 7',person:'M12 3v1M9 8h6M12 6v9M7 12l5-5 5 5M12 15l-4 6M12 15l4 6'};
const clock=seconds=>Math.floor(seconds/60)+':'+String(seconds%60).padStart(2,'0');
export function icon(name,dialogue=false) {
  if(dialogue||name==='person')return `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="${lineIcons[name]}"/></svg>`;
  const i=art[name];
  return `<i aria-hidden="true" class="art-icon${i>=16?' art-controls':''}" style="background-position:${i%4*100/3}% ${Math.floor(i%16/4)*100/3}%"></i>`;
}
export const PHOTO_SUBJECTS=['district','officer','street','incident','quay','crewFocus','tram','wheel','platform','square','lighthouse'];
export class UI {
  constructor(app) {this.app=app;this.root=document.querySelector('#ui');this.toastElement=document.querySelector('#toast');this.selectedSkills={};this.hudRefs=null;this.lastAnnouncement='';this.root.addEventListener('click',e=>{const b=e.target.closest('[data-action]');if(b&&!b.disabled)app.action(b.dataset.action,b.dataset.value,b);});this.root.addEventListener('input',e=>{if(e.target.matches('.mixer input[type=range]')){const percent=Math.round(e.target.value*100)+'%';e.target.nextElementSibling.value=percent;e.target.style.setProperty('--level',percent);}if(e.target.dataset.setting)app.setting(e.target.dataset.setting,e.target.type==='checkbox'?e.target.checked:e.target.type==='range'?Number(e.target.value):e.target.value);if(e.target.dataset.photo)app.photoSetting(e.target.dataset.photo,Number(e.target.value));});}
  get t() {return translator(this.app.language);}
  objectives(level,stats) {
    return (level?.objectives??[]).map(({stat,target})=>{
      const crews=stat==='onSchedule'&&level.vehicle==='ambulance';
      const label=this.t(crews?'crewSchedule':stat==='onSchedule'&&level.vehicle==='tram'?'trams':stat);
      if(!stats)return label+': '+target;
      const actual=stat==='northConvoy'||stat==='southConvoy'?stats[stat]:Math.min(stats[stat],target);
      if(level.perfect&&stats[stat]>target)return label+' '+stats[stat]+'/'+level.runs.length+' ✓';
      if((crews||['tram','tourist'].includes(level.vehicle)&&stat==='onSchedule')&&stats[stat]>target)return label+': '+stats[stat]+'/'+level.runs.length;
      return label+': '+actual+'/'+target;
    }).join(' · ');
  }
  button(text,action,value='',cls='',disabled=false,ic='') {return `<button class="${cls}" data-action="${action}" data-value="${value}" ${disabled?'disabled':''}>${ic?icon(ic,['brief','dispatch','riverBrief'].includes(this.app.screen)):''}<span>${text}</span></button>`;}
  render() {
    this.filmRefs=null;
    const a=this.app,t=this.t;document.documentElement.lang=a.language;document.title=a.language==='ru'?'Траффинини — Traffino':'Traffino';
    document.querySelector('#app').className=a.tour?'in-photo in-tour':a.screen==='menu'?'at-menu':a.screen==='gameplay'?'in-game':['photo','postView','incident'].includes(a.screen)?'in-photo':'in-panel';
    this.hudRefs=null;
    if(a.screen==='menu')this.root.innerHTML=this.menu();
    else if(a.screen==='gameplay')this.root.innerHTML=this.hud();
    else if(a.screen==='paused')this.root.innerHTML=`<div class="scrim"><section class="pause-card">${icon('pause')}<h1>${t('paused')}</h1>${this.dutyPanel()}${this.button(t('resume'),'resume','','primary wide',a.pause.externallyPaused,'play')}<div class="button-row">${this.button(t('photo'),'photo','','',false,'camera')}${this.button(t('settings'),'settings','','',false,'gear')}</div>${a.game.practice?this.button(t('report'),'confirmFinish','','text-button'):this.button(t('finish'),'finish','','text-button')}</section></div>`;
    else if(a.screen==='photo'){this.root.innerHTML=this.photo();if(a.tour)this.updateTourMotion();}
    else if(a.screen==='postView')this.root.innerHTML=`<div class="post-label"><div><small>${t('tourHint')}</small><strong>${t(a.progress.data.map)}</strong></div>${this.button(t('returnDesk'),'back','','',false,'back')}</div>`;
    else if(a.screen==='brief')this.root.innerHTML=this.brief();
    else if(a.screen==='dispatch'||a.screen==='riverBrief')this.root.innerHTML=this.dispatch(a.screen==='riverBrief');
    else if(a.screen==='incident')this.incident();
    else if(a.screen==='results')this.root.innerHTML=this.results();
    else {
      const content={story:()=>this.story(),collection:()=>this.collection(),challenges:()=>this.challenges(),progress:()=>this.progress(),settings:()=>this.settings()}[a.screen]?.()??'';
      this.root.innerHTML=`<div class="panel-wrap"><section class="panel panel-${a.screen}"><header class="panel-top">${this.button(t('back'),'back','','icon-text',false,'back')}<h1>${icon(a.screen==='settings'?'gear':a.screen)}${t(a.screen==='story'?'shifts':a.screen)}</h1>${this.wallet()}</header>${content}</section></div>`;
    }
    if(a.screen==='gameplay')this.cacheHUD();
    if(a.progress.dirty&&a.screen!=='results'&&this.root.querySelector('.panel'))this.root.querySelector('.panel').insertAdjacentHTML('beforeend',this.button(t('retrySave'),'retrySave'));
    this.root.querySelector('h1')?.setAttribute('tabindex','-1');
    if(!['gameplay','photo','menu'].includes(a.screen))this.root.querySelector('h1')?.focus({preventScroll:true});
  }
  dutyPanel(){
    const a=this.app,g=a.game,p=a.progress,t=this.t;
    if(g.practice)return `<p>${t('practice')} · ${t('practiceFree')}<br>${t(g.practice.vehicle??g.contract.vehicle)} · ${t(DIRS[g.practice.direction])}</p>`;
    if(Number.isFinite(g.duration))return `<p>${t('pauseHint')}</p>`;
    const duty=g.dutyRecord(),target=p.streakGoal,left=Math.max(0,Math.ceil(duty.number*SERVICE.dutySeconds-g.elapsed));
    const title=duty.collisions?t('brokenStreak'):p.streakPay(duty)?t('streakReady'):t('noCrashes');
    return `<section class="duty-panel">
      <header>${icon('ledger')}${t('shift')} ${duty.number}<b>${clock(left)}</b></header>
      <div>${t('baseQuota')}<b>${duty.passed}/${g.assignment.goal} · ${this.objectives(g.assignment,duty)}</b></div>
      <div>${t('streak')} ×${p.streak+1}<b>${duty.passed}/${target.cars} · ${t('pedestrians')} ${duty.pedestrians}/${target.people}</b></div>
      <div class="streak-award">${title}<b>+${duty.collisions?0:target.bonus} ◈</b></div>
      <small>${t('banked')} ${p.payroll.coins} ◈${p.data.cosmetics.includes('parade')?'':' · '+t('parade')+' '+p.streak+'/'+STREAK.length}</small>
    </section>
    <button class="handover" data-action="handover" aria-keyshortcuts="F" aria-pressed="${g.finishAfterDuty}">
      ${icon(g.finishAfterDuty?'check':'clock')}<span>${t(g.finishAfterDuty?'cancelHandover':'handOverAtBell')}</span><kbd>F</kbd>
    </button>`;
  }
  updateTourMotion(){
    const playing=this.app.tour.liveTour,button=this.root.querySelector('[data-action=tourMotion]');
    button.title=this.t(playing?'freezeTown':'animateTown');
    button.setAttribute('aria-label',button.title);
    button.innerHTML=icon(playing?'pause':'play');
  }
  photo(){
    const a=this.app,g=a.visibleGame(),t=this.t;
    const subjects=['district','officer','street'];
    if(a.view.incidentPoint)subjects.push('incident');
    if(g.map.landmark)subjects.push(g.map.landmark);
    if(g.map.lift)subjects.push('quay');
    if(g.map.id==='harbor')subjects.push('lighthouse');
    if(g.urgentVehicle)subjects.push('crewFocus');
    if(g.tram)subjects.push('tram');
    if(g.mode==='fairRun')subjects.push('platform');
    const label=k=>t(k==='quay'&&g.map.lift?'ferry':k==='street'&&g.highway?'bridgePost':k==='street'&&g.mode==='schoolRun'?'schoolRoute':k);
    const hour=Math.round(g.timeOfDay*24),stamp=String(hour).padStart(2,'0')+':00';
    return `<div class="photo-controls"><span>${icon('camera')}${t(a.tour?g.map.id:'photo')}</span>
      <label>${t('photoSubject')}<select data-photo="subject">${subjects.map(k=>`<option value="${PHOTO_SUBJECTS.indexOf(k)}" ${k===(a.view.photoSubject??'district')?'selected':''}>${label(k)}</option>`).join('')}</select></label>
      <label>${t('rotate')}<input type="range" min="-3.14" max="3.14" step=".01" value="${a.view.baseAngle}" data-photo="angle"></label>
      <label>${t('zoom')}<input type="range" min=".7" max="10" step=".01" value="${a.view.zoom}" data-photo="zoom"></label>
      ${a.tour?`<label class="tour-time">${icon('clock')}<input type="range" min="0" max="23" value="${hour}" data-photo="hour" aria-label="${t('tourTime')}" aria-valuetext="${stamp}"><output>${stamp}</output></label>`
        :`<label>${t('filter')}<select data-photo="filter">${['natural','warm','cool'].map((k,i)=>`<option value="${i}" ${i===(a.photoFilter??0)?'selected':''}>${t(k)}</option>`).join('')}</select></label>`}
      ${a.tour?`<button class="tour-motion" data-action="tourMotion"></button>`:''}
      ${this.button(t('hideUI'),'hidePhoto')}${this.button(t(a.tour?'back':'photoExit'),'exitPhoto')}</div>
      <button class="photo-reveal" data-action="hidePhoto" aria-label="${t('showUI')}">◉</button>`;
  }
  menu() {
    const t=this.t,s=this.app.progress.data,p=this.app.progress;
    const modes=[['endless',p.endlessUnlocked,'car',1],['rush',s.story[3],'clock',4],['hardcore',s.story[7],'trophy',8]];
    const next=s.story.findIndex(stars=>!stars);
    const invitation=next<=0?t(next<0?'menuJob':'menuInvite'):t('shift')+' '+(next+1)+' · '+t('shift'+next);
    return `<section class="hero">
      <h1 class="street-sign">Traffino</h1>
      <p class="invitation">${invitation}</p>
      ${this.button(t(next<0?'repeatFinal':next?'continue':'start'),'continue','','primary start',false,'play')}
      <div class="mode-grid">${modes.map(([id,open,image,shift])=>`<button class="mode-tile" data-action="play" data-value="${id}" ${open?`title="${t(id+'Desc')}"`:`disabled title="${t('unlock'+id[0].toUpperCase()+id.slice(1))}"`}>
        ${icon(image)}<span>${t(id)}</span>${open?'':`<small>${icon('lock')}<span>${t('afterShift')} ${shift}</span></small>`}</button>`).join('')}</div>
    </section>
    <nav class="menu-bottom">${['story','dispatch','collection','challenges','progress'].map(key=>this.button(t(key==='story'?'shifts':key==='dispatch'?'highway':key),key,'','',false,key)).join('')}</nav>
    <header class="desk-tools">${this.wallet()}${this.button(t('settings'),'settings','','round',false,'gear')}</header>
    <div class="city-caption">${icon('survey')}${t(s.map)}<span>06:00</span></div>`;
  }
  wallet() {
    return `<div class="coin-purse">${icon('coin')}<span>${this.t('coins')}</span> ${Math.floor(this.app.progress.data.coins)}</div>`;
  }
  markedNotice(job,tight=false){
    const t=this.t,runs=timetable(job,this.app.progress.hasSkill('radio'),tight).filter(r=>r.required);
    if(!runs.length)return '';
    const times=runs.map(r=>(r.sailing?SAILINGS[r.sailing].mark+' · ':'')+t(DIRS[r.direction])+' '+clock(job.duration-r.at)+' → '+clock(job.duration-r.due));
    const side=job.crossTraffic;
    const warning=side?`<small>» ${t('sideTraffic')} · ${t(DIRS[side.direction])} ${clock(job.duration-side.at)}</small>`:'';
    return `<aside class="marked-notice">${icon('star')}<b>${times.join('<br>')}${warning}</b></aside>`;
  }
  story() {
    const t=this.t,p=this.app.progress,s=p.data,tab=this.app.shiftTab??'story';
    const tabs=`<div class="tabs shift-tabs">${['story','contracts'].map(key=>`<button data-action="shiftTab" data-value="${key}" class="${key===tab?'active':''}" aria-pressed="${key===tab}">${t(key)}</button>`).join('')}</div>`;
    if(tab==='contracts'){
      const images=this.app.view.vehiclePreviews(Object.values(CONTRACTS).map(job=>job.vehicle),true);
      const legend=Object.values(s.contracts).some(Boolean)?`<div class="marked-legend">${icon('star')}${t('markedRule')}</div>`:'';
      return tabs+legend+`<div class="contract-list">${Object.keys(CONTRACTS).map(id=>{
        const job=districtJob(id,s.contracts[id]),repeat=s.contracts[id]>0;
        const brief=`<p>${t(id+'Brief')}</p>`;
        const district=INTERSECTIONS.find(m=>m.id===job.district),open=p.canTakeContract(id);
        const lock=id==='fairRun'&&p.grade<3?t('fairLock'):id==='tramRun'&&p.grade<2?t('tramLock'):id==='nightRun'?t('nightLock'):!p.endlessUnlocked?t('unlockEndless'):t('locked')+' · '+district.unlock+' XP';
        return `<article class="contract-card"><header><span>${t(district.id)}</span><b>${job.duration} ${t('seconds')}</b></header>
          <div class="contract-art"><img src="${images[job.vehicle]}" width="160" height="110" alt=""></div><h2>${t(id)}</h2>${repeat?'':brief}
          <p class="contract-quota">${assignmentCars(this.app.language,job.goal)} ${this.objectives(job)}</p>${this.markedNotice(job)}
          <details><summary>${t(repeat?'jobHelp':'timetable')}</summary>${repeat?brief:''}<table><thead><tr><th>${t('fromRoad')}</th><th>${t('arrivesAt')}</th><th>${t('dueAt')}</th></tr></thead><tbody>${timetable(job,p.hasSkill('radio')).map(run=>`<tr${run.required?' class="required"':''}><td>${run.required?'★ ':''}${run.sailing?SAILINGS[run.sailing].mark+' · ':''}${t(DIRS[run.direction])}${run.vehicle?'<br>'+t(run.vehicle):''}</td><td>${clock(job.duration-run.at)}</td><td>${clock(job.duration-run.due)}</td></tr>`).join('')}</tbody></table></details>
          <footer><b>${t('contractFee')} +${job.fee} ◈</b>${s.contracts[id]?`<small>${t('signedJobs')} · ${s.contracts[id]}</small>`:''}</footer>
          ${this.button(open?t('takeJob'):lock,'contract',id,'primary',!open,open?'play':'lock')}${open&&p.hasSkill('volume')?this.button(t('planOffer').replace('{n}',timetableQuota(job)+1).replace('{s}',SERVICE.planAdvance)+' · +'+SERVICE.planBonus+' ◈','tightContract',id):''}</article>`;
      }).join('')}</div>`;
    }
    return tabs+`<p class="panel-intro">${t('storyDesc')}</p><div class="shift-grid">${STORY.map((l,i)=>`<button class="shift-card ${s.story[i]?'completed':''}" data-action="brief" data-value="${i}" ${i>0&&!s.story[i-1]?'disabled':''}>${icon(['signal','car','timer','bus','ambulance','survey','clock','trophy'][i])}<span><small>${t('shift')} ${i+1} · ${l.duration}${t('seconds')}</small><strong>${t('shift'+i)}</strong><span class="medal-stars">${i>0&&!s.story[i-1]?icon('lock'):''}${s.story[i]?'★'.repeat(s.story[i])+'☆'.repeat(3-s.story[i]):i>0&&!s.story[i-1]?t('locked'):'○ ○ ○'}</span></span></button>`).join('')}</div><p class="muted">${t('medalHint')}</p>`;}
  brief() {
    const a=this.app,t=this.t,i=a.shift,level=STORY[i],topic=a.dialogueTopic;
    const first=i===0, question=key=>t(key==='traffic'?(first?'askNorth':'askHazard'):'askDuty');
    const quota=[assignmentCars(a.language,level.goal),t('assignmentTime').replace('{n}',level.duration),this.objectives(level)].filter(Boolean).join(' ');
    const speech=topic==='traffic'?(first?t('northAnswer'):t('brief'+i)):topic==='duty'?quota+' '+t('wageAnswer').replace('{n}',a.progress.payRate):first?t('firstWelcome'):t('greet'+i);
    return `<div class="brief-stage"><div class="dialogue-bar">${this.button(t('back'),'back','','',false,'back')}<span>${t('shift')} ${i+1} / ${STORY.length}</span></div>
      <article class="brief conversation panel" aria-labelledby="dialogue-title">
      <div class="conversation-scene"><figure class="mentor-print"><img src="./assets/miro-portrait.jpg" height="640" width="640" alt=""><figcaption><strong>${t('miroName')}</strong><span>${t('miroRole')}</span></figcaption></figure>
      <div class="dialogue-lines"><h1 id="dialogue-title">${t('shift'+i)}</h1>${topic?`<p class="your-line"><b>${t('you')}</b> ${question(topic)}</p>`:''}
      <p class="speech-balloon" tabindex="-1">${speech}</p></div></div>
      <div class="reply-strip"><small>${t('yourReply')}</small><div>${['traffic','duty'].filter(k=>k!==topic).map(k=>this.button(question(k),'reply',k,'reply-choice')).join('')}${topic||a.progress.data.story[i]?this.button(t(first?'readyNorth':'readyDuty'),'startStory',String(i),'reply-choice ready',false,'play'):''}</div></div>
      </article></div>`;
  }
  dispatch(river){
    const t=this.t, discount=(this.app.progress.hasSkill('crew')?SERVICE.crewSeconds:0)+(this.app.progress.hasSkill('tow')?SERVICE.towSeconds:0);
    const range=kind=>ROAD_DUTY[kind].map(seconds=>seconds-discount).join('–')+t('seconds');
    return `<div class="brief-stage"><div class="dialogue-bar">${this.button(t('back'),'back','','',false,'back')}<span>M 17</span></div>
      <article class="brief conversation panel"><div class="conversation-scene"><figure class="mentor-print"><img src="./assets/miro-portrait.jpg" width="640" height="640" alt=""><figcaption><strong>${t('miroName')}</strong><span>${t('miroRole')}</span></figcaption></figure>
      <div class="dialogue-lines"><h1>${t(river?'riverDuty':'bridgeDuty')}</h1><p class="speech-balloon">${t(river?'riverBrief':'bridgeBrief')}</p><p>${river?t('riverQuota').replace('{goal}',RIVER_DUTY.goal).replace('{time}',RIVER_DUTY.duration).replace('{bonus}',RIVER_DUTY.perfect):t('bridgeQuota')}</p></div></div>
      <div class="reply-strip"><small>${t(river?'contractFee':'chooseDispatch')}</small><div>${river?this.button(t('takeJob')+' · +'+RIVER_DUTY.fee+' ◈','riverStart','','reply-choice ready'):`${this.button(t('roadRepair')+' · '+range('repair'),'takeDispatch','repair','reply-choice ready')}${this.button(t('roadCrash')+' · '+range('crash'),'takeDispatch','crash','reply-choice')}${this.app.progress.grade?this.button(t('bridgeFreight')+' · +'+BRIDGE_FREIGHT.fee+' ◈','takeDispatch','freight','reply-choice'):''}${this.button(t('riverDuty')+' · +'+RIVER_DUTY.fee+' ◈','riverBrief','','reply-choice')}`}</div></div></article></div>`;
  }
  hud() {
    const t=this.t,g=this.app.game;
    return `<header class="hud"><div class="duty-readout">
      <div class="hud-brand">${icon('progress')}${g.mode==='hardcore'?`<small class="hardcore-label">${t('hardcore')}</small>`:''}<span>${t(g.mode==='story'?'shift':'day')} <b id="hud-day">1</b></span></div>
      <div class="score-box"><span>${t('score')}</span><strong id="hud-score">0</strong><small id="hud-pay" title="${t(g.practice?'practiceStart':'wageTerms')}">◈ 0</small></div>
      <div class="flow-box" role="switch" tabindex="0" data-action="routes" aria-checked="${this.app.view.showRoutes}" aria-keyshortcuts="V" title="${t('routes')} · V"><span>${t('flow')}</span><strong id="hud-flow">×1.0</strong><div class="flow-track"><i id="flow-fill"></i></div></div>
      <div class="time-box" role="button" tabindex="0" data-action="pause" aria-keyshortcuts="Escape" title="${t('pause')} · Esc"><span id="hud-phase">${t('morning')}</span><strong id="hud-time">06:00</strong></div>
    </div></header>
    <div id="event-banner" role="status"${g.map.lift||g.tram||g.mode==='fairRun'?' class="river-board"':''}></div><aside id="emergency-banner" hidden><div class="crew-call" role="status"><strong></strong><span></span></div><b role="timer"></b></aside>
    <div class="road-controls">${g.requiredOrders?`<span id="marked-vehicle" aria-hidden="true" hidden>${icon('star')}</span>`:''}${DIRS.map((d,i)=>`
      <div class="road-control" id="road-${i}" role="switch" tabindex="0" data-action="toggle" data-value="${i}" aria-keyshortcuts="${['W ArrowUp','D ArrowRight','S ArrowDown','A ArrowLeft'][i]}">
        <span class="lane-key" aria-hidden="true"><kbd>${['W','D','S','A'][i]}</kbd><b class="compass">${t(d).slice(0,1)}</b></span>
        <span class="lane-readout" aria-hidden="true"><i class="order-tag" hidden>◆</i><b class="turn-arrow"></b><span class="queue-count"></span><strong class="jam-count"></strong></span>
      </div>
      <div id="ped-${i}" class="ped-control" role="button" tabindex="0" data-action="pedestrian" data-value="${i}" hidden>${icon('person')}<span>0</span></div>`).join('')}
      <div id="detour" role="button" tabindex="0" data-action="detour" aria-keyshortcuts="R" hidden><span>↷ R</span></div>
    </div>
    <footer class="game-footer"><div class="game-help"><span id="hud-goal"></span><span id="hud-objectives"></span><strong id="hud-required" hidden></strong><span id="hud-wave" hidden></span></div>
      <div class="gesture-hint"><strong id="gesture-title"></strong><span id="gesture-tip"></span></div>
    </footer><aside id="mentor" class="mentor-note"><img class="mentor-thumb" src="./assets/miro-portrait.jpg" width="56" height="62" alt=""><div class="radio-copy"><small>${t('miroName')} <b></b></small><div role="status" aria-live="polite" aria-atomic="true"><strong></strong><p></p></div></div></aside><div class="orientation-note">${t('orientation')}</div>`;}
  cacheHUD() {
    this.hudRefs={};for(const id of ['hud-day','hud-score','hud-pay','hud-flow','flow-fill','hud-time','hud-phase','event-banner','emergency-banner','hud-goal','hud-objectives','hud-required','hud-wave','mentor','detour','gesture-title','gesture-tip'])this.hudRefs[id]=this.root.querySelector('#'+id);
    this.hudRefs.marker=this.root.querySelector('#marked-vehicle');
    const call=this.hudRefs['emergency-banner'];
    this.crewCall={name:call.querySelector('strong'),route:call.querySelector('span'),clock:call.querySelector('[role=timer]')};
    this.roadRefs=DIRS.map((_,i)=>{const button=this.root.querySelector('#road-'+i);return {button,order:button.querySelector('.order-tag'),queue:button.querySelector('.queue-count'),turn:button.querySelector('.turn-arrow'),jam:button.querySelector('.jam-count'),ped:this.root.querySelector('#ped-'+i)};});
  }
  updateHUD() {
    if(!this.hudRefs)return;const t=this.t,g=this.app.game,r=this.hudRefs,v=this.app.view;
    r['hud-day'].textContent=g.mode==='story'?g.shift+1:g.day;const score=Math.floor(g.stats.score),old=Number(r['hud-score'].dataset.score??0);if(score!==old){r['hud-score'].dataset.score=score;r['hud-score'].classList.remove('hud-pop');void r['hud-score'].offsetWidth;r['hud-score'].classList.add('hud-pop');}r['hud-score'].textContent=score.toLocaleString(this.app.language);r['hud-flow'].textContent='×'+g.flow.toFixed(1);r['flow-fill'].style.width=((g.flow-1)/4*100)+'%';
    const duty=g.dutyRecord(), finite=Number.isFinite(g.duration);
    r['hud-pay'].textContent=g.practice?t('practiceFree'):t('estimate')+' ◈ '+this.app.progress.wages(duty);
    const remaining=Math.max(0,Math.ceil((g.practice?.due??(finite?g.duration:g.duty.number*SERVICE.dutySeconds))-g.elapsed));
    r['hud-time'].textContent=clock(remaining);
    r['hud-phase'].textContent=g.practice?t('jobDeadline'):!finite?(g.finishAfterDuty?t('untilHandover'):t('shift')+' '+duty.number):t(g.timeOfDay<.2||g.timeOfDay>.86?'night':g.timeOfDay<.48?'morning':g.timeOfDay<.72?'afternoon':'evening');
    const stats=finite?g.stats:duty,met=!g.practice&&storyGoalMet(stats,g.assignment),due=!met&&remaining<=(g.practice?8:20);
    const goal=r['hud-goal'];
    goal.parentNode.classList.toggle('met',met);
    goal.parentNode.classList.toggle('due',due);
    goal.textContent=g.practice?t('practice')+' · '+t(g.practice.vehicle??g.contract.vehicle):`${met?'✓ ':due?'! ':''}${t('goalLabel')}: ${duty.passed}/${g.assignment.goal} · ${t('lives')}: ${g.stats.collisions}/${g.mode==='hardcore'?1:3}`;
    let objectives=g.practice?'':this.objectives(g.assignment,stats);
    if(g.circuit){
      const missing=g.directions.filter(d=>!g.circuit.has(d)).map(d=>t(DIRS[d]).slice(0,1));
      objectives+=' · '+(g.circuit.size?t('circuitNext')+' '+missing.join(' '):t('circuitHint'));
    }else if(!finite&&met&&!duty.collisions){
      const p=this.app.progress,target=p.streakGoal;
      const counts=duty.passed+'/'+target.cars+' '+t('carShort')+' · '+duty.pedestrians+'/'+target.people+' '+t('personShort');
      objectives=(p.streakPay(duty)?t('streakReady'):t('streak')+' · '+counts)+' +'+target.bonus+' ◈';
    }
    const priority=g.requiredOrders?.find(o=>o.status!=='delivered');
    const vehicle=priority?.status==='enroute'&&(g.tram??g.vehicles.find(car=>car.active&&car.order===priority));
    const markedLane=priority&&priority.at-g.elapsed<=5&&!vehicle?.committed&&g.tram?.phase!=='passing'?priority.direction:null;
    if(r.marker){
      r.marker.hidden=!vehicle;
      if(vehicle){
        const point=v.project(vehicle.x,vehicle.z,g.tram?4.5:2.9);
        r.marker.style.left=point.x+'px';r.marker.style.top=point.y+'px';
      }
    }
    const required=r['hud-required'];
    required.hidden=!priority;
    if(priority){
      const eta=Math.max(0,Math.ceil(priority.at-g.elapsed)),left=Math.max(0,Math.ceil(priority.due-g.elapsed));
      let status=t(eta?'jobArrival':'jobDeadline')+' '+(eta||left)+' '+t('seconds');
      const d=priority.direction,where=(priority.sailing?t(priority.sailing)+' · ':'')+t(DIRS[d]);
      if(g.practice&&vehicle&&!g.tram){
        const ahead=g.lanes[d].filter(c=>c.active&&!c.committed&&c.s>vehicle.s).length;
        if(priority.atStop&&!priority.closeAt)status=t(priority.openAt?'fairBoard':'fairWait');
        else if(vehicle.committed)status=t(priority.sailing?'toBerth':'practiceExit');
        else if(ahead)status=t('aheadOfLoad')+' '+ahead;
        else status=t(g.signals[d]?'practiceGreen':g.greenQueued(d)?'queuedGreen':'practiceRed');
      }else if(!eta&&priority.status==='scheduled')status=t('entryQueued');
      required.textContent='★ '+where+' · '+status;
      required.classList.toggle('urgent',left<=8);
    }
    r['hud-objectives'].textContent=objectives;
    const event=g.event?.phase==='scheduled'?null:g.event, runner=g.vehicles.find(car=>car.active&&car.runnerAt!==null&&car.s<car.route.exitS),
      wreck=g.vehicles.find(car=>car.active&&car.crashLeft>0);
    const banner=r['event-banner'],emergency=g.urgentVehicle;
    let message='',waveNotice='';
    if(g.platoon){
      const wave=g.platoon,seconds=Math.max(0,Math.ceil(wave.at-g.elapsed));
      waveNotice=t(DIRS[wave.direction])+' · '+t(g.contract?'sideTraffic':'inboundGroup')+' · '+(seconds?seconds+' '+t('seconds'):'×'+wave.left);
    }
    const side=r['hud-wave'];
    side.hidden=!g.contract||!waveNotice;
    if(!side.hidden)side.textContent='» '+waveNotice;
    const fair=g.mode==='fairRun',call=fair&&g.waitingPeople[0]&&!g.escort;
    if(fair)banner.classList.toggle('calling',Boolean(call&&!wreck));
    if(g.tram)banner.classList.toggle('calling',g.tram.phase==='calling'&&!runner&&!wreck);
    if(runner) message=t(DIRS[runner.direction])+' · '+(runner.committed?t('runnerCrossing'):t('runnerStop')+' · '+Math.max(0,Math.ceil(runner.runnerAt-g.time))+t('seconds'));
    else if(wreck) message=t('wreckClearing')+' · '+t(DIRS[wreck.direction])+' · '+Math.ceil(wreck.crashLeft)+t('seconds');
    else if(event) message=t(event.phase==='warning'?'eventSoon':'eventActive')+' · '+t(event.kind)+' · '+t(DIRS[event.direction])+' · '+(event.phase==='clearing'?t('siteClearing'):Math.ceil(event.remaining)+t('seconds'));
    else if(waveNotice&&!g.contract)message=waveNotice;
    else if(g.tram){
      const car=g.tram,order=g.orders[car.trip+Number(car.phase==='leaving')];
      const key=this.app.padButtons?'X':'R';
      if(car.phase==='calling'){
        const left=Math.ceil(order.due-g.elapsed);
        message=t('tramCall')+' · '+key+'\n'+(left>6?t('tramDeadline')+' '+left+' '+t('seconds'):t('tramLate'));
      }else if(car.release){
        message=t(car.phase==='clearing'?'tramDrain':'tramPassing')+' · '+Math.max(0,Math.ceil(order.due-g.elapsed))+' '+t('seconds')+'\n'+(g.handoff===null?t('tramChoose'):t('queuedGreen')+' · '+t(DIRS[g.handoff]));
      }else message=order?t('tram')+' · '+t(DIRS[order.direction])+' · '+Math.max(0,Math.ceil(order.at-g.elapsed))+' '+t('seconds'):t('scheduleClosed');
    }
    else if(fair){
      const o=g.orders.find(o=>o.status==='enroute'||o.status==='scheduled');
      if(!o)message=t('scheduleClosed')+' · '+g.stats.onSchedule+'/'+g.orders.length;
      else {
        const d=t(DIRS[o.direction]),key=this.app.padButtons?'X':'R';
        const eta=Math.max(0,Math.ceil(o.at-g.elapsed)),left=Math.ceil(o.due-g.elapsed);
        const queue=g.handoff===null?'': ' → '+t(DIRS[g.handoff]);
        const group=call?t('fairStart')+' · '+key:g.escort?t(g.waitingPeople[0]?'fairDrain':'fairWalk')+queue
          :o.closeAt?t('fairFull'):o.openAt?t('fairBoard')+' '+o.boarded+'/'+FAIR.group:o.atStop?t('fairWait')
          :o.called?t(g.people.some(p=>p.active&&!p.waiting)?'fairPath':'fairReady'):t('fairNext')+' '+Math.max(0,Math.ceil(o.at-FAIR.lead-g.elapsed))+' '+t('seconds');
        message=group+'\n'+(o.required?'★ ':'◆ ')+d+' · '+t(eta?'jobArrival':'jobDeadline')+' '+(eta||left)+' '+t('seconds');
      }
    }
    else if(g.mode==='nightRun'){
      const next=g.orders.find(o=>o.status==='enroute'&&o!==emergency?.order)??g.orders.find(o=>o.status==='scheduled');
      if(next){
        const eta=Math.ceil(next.at-g.elapsed);
        const arrival=next.status==='enroute'?t('jobDeadline')+' '+Math.ceil(next.due-g.elapsed)+t('seconds'):eta<=0?t('entryQueued'):t('jobArrival')+' '+eta+t('seconds');
        message=[(next.required?'★ ':'')+t('nextCrew'),t(next.vehicle),t(DIRS[next.direction]),arrival].join(' · ');
      }else if(!emergency)message=t('crewSchedule')+' · '+g.stats.onSchedule+'/'+g.orders.length;
    }
    else if(g.orders&&!g.highway){
      const active=g.orders.reduce((best,o)=>o.status==='enroute'&&(!best||o.due<best.due)?o:best,null),next=g.orders.find(o=>o.status==='scheduled');
      const freight=g.mode==='dockRun'?g.waitingFreight:null;
      const order=freight?.order??active??next;
      const status=active?t('jobDeadline'):t('jobArrival');
      const clockText=order&&!active&&order.at<=g.elapsed?t('entryQueued'):order?status+' '+Math.max(0,Math.ceil((active?order.due:order.at)-g.elapsed))+t('seconds'):'';
      message=order?(order.required?'★ ':'◆ ')+t(g.contract.vehicle)+' · '+t(DIRS[order.direction])+' · '+clockText:t('scheduleClosed')+' · '+g.stats.onSchedule+'/'+g.orders.length;
      if(order?.sailing){
        const lane=active&&!freight?t('toBerth'):t(DIRS[order.direction]);
        message=[(order.required?'★ ':'')+t(order.sailing),lane,freight?.ahead?t('aheadOfLoad')+' '+freight.ahead:'',clockText].filter(Boolean).join(' · ');
      }
    }
    else if(g.map.lift){
      const h=g.highway,at=g.level.calls[h.trip],key=this.app.padButtons?'X':'R';
      if(h.resume){
        const cleared=g.directions.filter(d=>h.resume[d]).map(d=>t(DIRS[d]));
        message=t(!h.liftTime?'clearDeck':h.angle===1?'shipCrossing':h.x===h.bank?'raising':'lowering')
          +(h.liftTime?' · '+Math.ceil(h.remaining)+' '+t('seconds'):'')
          +'\n'+t('afterLift')+' '+(cleared.join(' + ')||t('allStop'));
      }else if(h.calling)message=t('callLift')+' · '+key+' · '+Math.ceil(at+g.level.window-g.elapsed)+' '+t('seconds');
      else message=at===undefined?t('sailingsClosed'):t('nextBoat')+' '+Math.ceil(at-g.elapsed)+' '+t('seconds');
      banner.classList.toggle('calling',h.calling);
      const truck=g.orders.find(o=>o.status==='enroute'||o.status==='scheduled');
      if(truck){
        const upcoming=truck.status==='scheduled',seconds=Math.max(0,Math.ceil((upcoming?truck.at:truck.due)-g.elapsed));
        message+='\n◆ '+t(DIRS[truck.direction])+' · '+t(upcoming?'jobArrival':'jobDeadline')+' '+seconds+' '+t('seconds');
      }
    }
    else if(g.highway){
      const h=g.highway,green=g.directions.find(d=>g.signals[d]);
      const status=h.phase==='open'?t('twoWay'):h.phase==='draining'?t(h.clearance>0?'towAway':'bridgeDrain'):h.requested!==null&&green===undefined?t('nextConvoy')+' · '+t(DIRS[h.requested]):green===undefined?t('pickConvoy'):t('convoyFrom')+' · '+t(DIRS[green]);
      message=(h.phase==='closed'?t(h.kind==='crash'?'roadCrash':'roadRepair')+' · '+Math.ceil(h.remaining)+t('seconds')+' · ':'')+status;
      if(h.phase!=='open'&&green===undefined&&(h.requested!==null||h.phase==='draining')&&h.clearance===0){
        const crossing=g.vehicles.reduce((n,car)=>n+Number(insideWorkZone(car)),0);
        if(crossing)message+=' · '+t('onBridge')+' '+crossing;
      }
      if(g.orders){
        const next=g.orders.find(o=>o.status==='enroute')??g.orders.find(o=>o.status==='scheduled');
        if(next)message+=' · ◆ '+t(DIRS[next.direction])+' '+Math.max(0,Math.ceil(next.due-g.elapsed))+t('seconds');
      }
    }
    if(g.tram&&g.orders[g.tram.trip+Number(g.tram.phase==='leaving')]?.required)message='★ '+message;
    if(banner.textContent!==message)banner.textContent=message;
    banner.hidden=!message;
    const detour=g.detourOption(),flag=r.detour;
    flag.hidden=!detour;
    if(detour){
      const car=detour.car,p=v.project(car.x,car.z,1.1);
      flag.dataset.value=String(car.serial);
      flag.style.left=p.x+'px';flag.style.top=p.y+'px';
      flag.setAttribute('aria-label',t('detour')+' · '+t(DIRS[car.direction])+' → '+t(DIRS[detour.route.exit]));
    }
    const aim=v.aim,d=aim?.direction;
    let title=t('gestureIdle'),tip=t('gestureHelp');
    if(g.platoon){title=t('inboundGroup');tip=t('waveHint');}
    else if(!finite&&duty.pedestrians<g.assignment.objectives[0].target&&g.waitingPeople.some(Boolean)){
      title=t('pedButton');tip=t('crossHint');
    }
    if(g.map.lift){
      title=t(g.highway.resume?'prepareRoad':g.highway.calling?'callLift':'twoGreens');
      tip=t(g.highway.resume?'prepareHint':g.highway.calling?'liftHint':'twoGreensHint').replace('{key}',this.app.padButtons?'X':'R');
    }
    if(call){title=t('fairStart');tip=t('fairHint').replace('{key}',this.app.padButtons?'X':'R');}
    if(g.escort){title=t('fairWalk');tip=t('fairQueue');}
    if(g.tram?.phase==='calling'){
      title=t('tramCall');tip=t('tramHint').replace('{key}',this.app.padButtons?'X':'R');
    }
    if(aim?.type==='stopAll'){title=t('allStop');tip=t('stopHint');}
    else if(aim?.type==='pedestrian'){title=t('pedButton')+' · '+t(DIRS[d]);tip=t('zebraHint');}
    else if(detour&&(!aim||aim.type==='detour')){title=flag.getAttribute('aria-label');tip=t('detourHint');}
    else if(g.escort&&aim){title=t(DIRS[d])+' · '+t('queuedGreen');tip=t('fairQueue');}
    else if(g.tram?.release&&d%2){title=t(DIRS[d])+' · '+t('queuedGreen');tip=t('tramWait');}
    else if(aim&&aim.type!=='detour'&&aim.type!=='lift'&&aim.type!=='tram'){
      const closing=aim.type==='close'||aim.type==='toggle'&&(g.signals[d]||g.greenQueued(d));
      title=t(DIRS[d])+' · '+t(aim.type==='direct'?'soloLane':closing?'closeLane':'openLane');
      tip=t(this.app.stickChoice?'stickRelease':aim.type==='toggle'?'sweepHint':'releaseHint');
    }else if(g.pendingGreen!=null&&!g.signals[g.pendingGreen]){
      title=t(DIRS[g.pendingGreen])+' · '+t('queuedGreen');tip=t('waitingClear');
    }
    if(r['gesture-title'].textContent!==title)r['gesture-title'].textContent=title;
    if(r['gesture-tip'].textContent!==tip)r['gesture-tip'].textContent=tip;
    r['emergency-banner'].hidden=!emergency;
    if(emergency){
      const {name,route,clock}=this.crewCall;
      let ahead=0;
      for(const car of g.lanes[emergency.direction])if(car.active&&!car.committed&&car.s>emergency.s)ahead++;
      const road=emergency.committed?emergency.route.exit:emergency.direction;
      const stage=emergency.committed?t(emergency.s>emergency.route.exitS?'crewLeaving':'crewCrossing'):
        ahead?t('aheadOfLoad')+' '+ahead:t('firstCrew');
      const detail=t(emergency.committed?'crewExit':'crewEntry')+' · '+t(DIRS[road])+' · '+stage;
      const crewName=(emergency.order?.required?'★ ':'')+t(emergency.kind);
      if(name.textContent!==crewName)name.textContent=crewName;
      if(route.textContent!==detail)route.textContent=detail;
      clock.textContent=Math.ceil(emergency.emergencyLeft)+t('seconds');
    }
    v.lesson=g.tutorial===0||g.tutorial===1&&g.stats.passed>0?0:g.tutorial===2?1:null;
    for(let d=0;d<4;d++) {
      const el=this.roadRefs[d],point=v.roadPoint(d),q=g.queues[d],danger=g.dangerStates[d];
      el.button.hidden=!g.directions.includes(d);
      el.button.classList.toggle('circuit-served', g.circuit?.has(d) ?? false);
      el.button.style.left=point.x+'px';el.button.style.top=point.y+'px';el.button.classList.toggle('is-go',g.signals[d]);el.button.classList.toggle('is-danger',danger);el.button.classList.toggle('tutorial-pulse',v.lesson===d);
      el.button.classList.toggle('targeted',aim?.direction===d&&['toggle','direct','close'].includes(aim.type));
      const priority=emergency&&!emergency.committed&&emergency.direction===d;
      el.button.classList.toggle('is-priority',Boolean(priority));
      const pending=g.greenQueued(d);
      el.button.classList.toggle('is-pending',pending);
      el.button.setAttribute('aria-checked',String(g.signals[d]));
      const state=t(pending?'queuedGreen':g.signals[d]?'go':'stopped');
      const waitTime=(g.highway||g.tram?.release&&d%2)&&q.count?Math.floor(q.longest):0;
      el.queue.textContent=q.count>0?String(q.count)+(waitTime?' · ◷ '+waitTime+t('seconds'):''):'';
      const lane=g.lanes[d], first=lane.findIndex(car=>car.active&&!car.committed);
      const marked=g.orders&&g.mode!=='nightRun'&&lane.find(car=>car.active&&!car.committed&&car.order?.status==='enroute')?.order;
      const wave=g.platoon?.direction===d;
      const starred=markedLane===d;
      el.order.hidden=!marked&&!wave&&!starred;
      el.order.textContent=starred?'★':wave?'»':marked?.sailing?SAILINGS[marked.sailing].mark:'◆';
      const lead=lane[first], next=first>=0 && this.app.progress.hasSkill('board') && lane.find((car,index)=>index>first&&car.active&&!car.committed);
      const arrows=['↑','↰','↱'];
      el.turn.textContent=g.highway?'':(lead?arrows[lead.turn]:'')+(next?' › '+arrows[next.turn]:'');
      const held=q.held;
      el.jam.textContent=q.jam>0||held?(held?'Ⅱ ':'! ')+Math.max(0,Math.ceil(g.jamLimit-q.jam)):danger?'!':'';
      const turns=['turnStraight','turnLeft','turnRight'];
      const label=[t(DIRS[d]),state,priority&&t(emergency.kind),!el.order.hidden&&t(starred?'mustArrive':wave?'inboundGroup':'scheduledVehicle'),t('queue')+' '+q.count,waitTime&&t('longestWait')+' '+waitTime+t('seconds'),lead&&t(turns[lead.turn]),next&&t('secondTurn')+' '+t(turns[next.turn]),el.jam.textContent&&(t(held?'jamOnHold':q.jam>0?'jamWarning':'danger')+' '+el.jam.textContent)].filter(Boolean).join(' · ');
      const action=t(pending?'cancelGreen':g.signals[d]?'closeLane':'openLane');
      const manifest=marked?.sailing?' · '+t(marked.sailing):'';
      el.button.setAttribute('aria-label',label+manifest+' · '+action);el.button.title=label+manifest+' · '+action;
      const crossing=v.crossingPoint(d),active=g.crossingOccupied(d);el.ped.hidden=!g.waitingPeople[d]&&!active;el.ped.style.left=crossing.x+'px';el.ped.style.top=crossing.y+'px';el.ped.querySelector('span').textContent=active?'•••':g.waitingPeople[d];el.ped.setAttribute('aria-disabled',String(active));el.ped.title=this.app.progress.data.settings.pedKey+' + '+['W','D','S','A'][d];el.ped.setAttribute('aria-keyshortcuts',el.ped.title.replaceAll(' ',''));el.ped.classList.toggle('walking',active);el.ped.setAttribute('aria-label',t('pedButton')+' · '+t(DIRS[d])+' · '+g.waitingPeople[d]);
    }
    const teaching=g.mode==='story'&&(g.tutorial<4||g.elapsed<9);
    const school=g.mode==='schoolRun' && g.stats.pupils<3;
    r.mentor.hidden=!teaching&&!school;
    if(school){
      const cue=g.people.some(p=>p.active&&!p.schoolStep&&g.isPupil(p.appearance))?'schoolWalk'
        :g.pedestrianHead[0]<3?(g.northCrossingBusy?'schoolWait':'schoolReady'):'schoolPath';
      const line=r.mentor.querySelector('strong');
      if(line.textContent!==t(cue)){
        line.textContent=t(cue);
        const shortcut=this.app.padButtons?'LB + ↑':this.app.progress.data.settings.pedKey+' + W';
        r.mentor.querySelector('p').textContent=t(cue+'Hint').replace('{key}',shortcut);
      }
    }
    if (teaching) {
      const step=Math.min(3,g.tutorial), paid=step===1 && g.stats.passed>0;
      const title=g.shift>0?t('shift'+g.shift):t(paid?'instructionPaid':'instruction'+step);
      if (r.mentor.querySelector('strong').textContent!==title) {
        r.mentor.querySelector('small b').textContent=g.shift===0?` · ${t('lessonStep')} ${step+1}/4`:'';
        r.mentor.querySelector('strong').textContent=title;
        r.mentor.querySelector('p').textContent=g.shift>0?t('brief'+g.shift):t(paid?'earnedFirst':['keyNorth','waitExit','keyEast','teachFlow'][step]);
      }
    }
  }
  incident(){
    const {game:g,replay}=this.app,t=this.t;
    const marks=(g.impact?.vehicles??[]).map((car,i)=>{
      const index=replay?.frames.findIndex(f=>f.vehicles.some(v=>v.active&&v.serial===car.serial&&v.committed));
      return index>0?`<i class="entry-mark path-${i}" style="left:calc(11px + (100% - 22px) * ${index/replay.last})" title="${t(DIRS[car.direction])} · ${t(g.impact.runner===car?'ranRed':'entered')}"></i>`:'';
    }).join('');
    this.root.innerHTML=`<section class="post-label incident-report">
      <div class="incident-summary"><div><small>${t('incident')}</small><strong>${t('scene_'+g.reason)}</strong></div>
        ${g.reason==='jam'?'<p></p>':this.impactLegend(true)}
        ${this.button(t('report'),'report','','primary',false,'ledger')}</div>
      ${replay?`<div class="record-bar">${this.button(t('watchIncident'),'watch','','',false,'play')}
        <div class="film-track"><input type="range" min="0" max="${replay.last}" value="${replay.last}" step="1" aria-label="${t('incidentTime')}">${marks}</div>
        <output></output></div>`:''}</section>`;
    const panel=this.root.querySelector('.incident-report');
    this.filmRefs={seek:panel.querySelector('input'),time:panel.querySelector('output'),play:panel.querySelector('[data-action="watch"]'),
      queue:panel.querySelector('p'),signals:[...panel.querySelectorAll('.film-state')]};
    if(replay)this.filmRefs.seek.oninput=e=>{replay.seek(e.target.valueAsNumber);this.updateReplay();};
    this.updateReplay();
  }
  updateReplay(){
    const {game:g,replay}=this.app,t=this.t,r=this.filmRefs;
    const frame=replay?.frame??g;
    if(r.frame===frame&&r.playing===replay?.playing)return;
    r.frame=frame;r.playing=replay?.playing;
    if(r.queue){
      const q=frame.queues[g.jamDirection];
      r.queue.textContent=t(DIRS[g.jamDirection])+' · '+t('queue')+' '+q.count+' · '+t('longestWait')+' '+Math.ceil(q.longest)+' '+t('seconds');
    }
    r.signals.forEach((node,i)=>{
      const car=g.impact.vehicles[i],open=frame.signals[car.direction];
      const pose=frame.vehicles.find(v=>v.active&&v.serial===car.serial);
      const state=pose?.committed?(g.impact.runner===car?'ranRed':'entered'):open?'go':'stopped';
      if(node.dataset.state!==state){node.dataset.state=state;node.textContent=t(state);}
    });
    if(!replay)return;
    r.seek.value=Math.floor(replay.cursor);
    r.seek.style.setProperty('--level',r.seek.value/replay.last*100+'%');
    const stamp=Math.max(0,g.time-frame.time).toFixed(2);
    r.time.textContent=(frame===g?'':'−')+(this.app.language==='ru'?stamp.replace('.',','):stamp)+' '+t('seconds');
    r.seek.setAttribute('aria-valuetext',r.time.textContent);
    const key=replay.playing?'pause':frame===g?'watchIncident':'resume';
    if(r.play.dataset.label!==key){
      r.play.dataset.label=key;
      r.play.innerHTML=icon(replay.playing?'pause':'play')+'<span>'+t(key)+'</span>';
    }
  }
  impactLegend(live=false){
    const g=this.app.game,t=this.t,impact=g.impact;
    if(!impact)return '';
    const paths=impact.vehicles.map((car,i)=>`<li><i class="path-key path-${i}" aria-hidden="true"></i>${t(car.kind)} · ${t(DIRS[car.direction])} → ${t(DIRS[car.route.exit])}${live?'<b class="film-state"></b>':''}</li>`);
    if(impact.pedestrian)paths.push(`<li>${icon('person')}${t('crosswalkAt')} · ${t(DIRS[impact.pedestrian.direction])}</li>`);
    return '<ul class="impact-legend">'+paths.join('')+'</ul>';
  }
  shiftReview(){
    const g=this.app.game,t=this.t;
    let rows='',line='';
    if(g.reason==='goal'){
      const goals=[{stat:'passed',target:g.assignment.goal},...(g.assignment.objectives??[])];
      const stats=Number.isFinite(g.duration)?g.stats:g.dutyRecord();
      const required=g.missedRun;
      const missed=required?'requiredRuns':goals.find(o=>o.stat!=='passed'&&stats[o.stat]<o.target)?.stat??'passed';
      rows='<ul class="review-quotas">'+goals.map(({stat,target})=>{
        const n=stats[stat]??0,met=n>=target;
        return `<li class="${met?'met':'short'}"><span aria-hidden="true">${met?'✓':'−'}</span><span>${t(stat==='passed'?'vehicles':stat)}</span><b>${n} / ${target}</b></li>`;
      }).join('')+'</ul>';
      line=t('coach_'+(g.mode==='fairRun'&&missed==='onSchedule'?'fair':g.tram&&missed==='onSchedule'?'tram':SAILINGS[missed]?'cargo':['northConvoy','southConvoy'].includes(missed)?'convoy':missed));
      const order=required??g.orders?.find(o=>o.status==='missed'&&(missed==='onSchedule'||o.sailing===missed));
      if(order)line+=' '+t('reviewMissedRun').replace('{road}',t(DIRS[order.direction])).replace('{clock}',clock(g.duration-order.due));
    }else if(g.reason==='jam'){
      const q=g.queues[g.jamDirection];
      rows=`<p class="review-fact">${t(DIRS[g.jamDirection])} · ${t('queue')} ${q.count} · ${t('longestWait')} ${Math.ceil(q.longest)} ${t('seconds')}</p>`;
      line=t(g.highway?.phase==='closed'?'coach_bridgeJam':'coach_jam');
    }else if(g.reason==='collision'||g.reason==='pedestrian'){
      rows=this.impactLegend();
      line=t(g.reason==='pedestrian'?'coach_pedestrians':g.impact?.runner?'coach_runner':'coach_collision');
      if(g.impact?.runner)line=t('redEntry').replace('{road}',t(DIRS[g.impact.runner.direction]))+' '+line;
    }else if(g.reason==='quit'){
      const finite=Number.isFinite(g.duration);
      const left=Math.max(0,Math.ceil((finite?g.duration:g.duty.number*SERVICE.dutySeconds)-g.elapsed));
      rows=`<p class="review-fact">${t('reviewTimeLeft')} <b>${clock(left)}</b></p>`;
      line=t('coach_quit');
    }else return '';
    return `<section class="shift-review" aria-label="${t('miroReview')}">${rows}<div class="review-speech"><img src="./assets/miro-portrait.jpg" width="48" height="54" alt=""><div><strong>${t('miroName')}</strong><p>${line}</p></div></div></section>`;
  }
  measure(key,value) {
    const n=Math.round(value*1e9)/1e9;
    const flow=key==='maxFlow';
    const shown=n.toLocaleString(this.app.language,{maximumFractionDigits:2,roundingMode:flow?'floor':'ceil'});
    return flow?'×'+shown:shown+' '+this.t('seconds');
  }
  medalAdvice(r) {
    if(!r.medal||r.medal>=3||!r.job.startsWith('shift'))return '';
    const t=this.t,gaps=medalGaps(r,Number(r.job.slice(5)),r.medal+1);
    return `<section class="medal-advice"><strong>${icon('star')}${t(r.medal===1?'forSilver':'forGold')}</strong>
      <ul>${gaps.map(({key,min,max})=>{
        const format=n=>key==='maxFlow'||key==='averageWait'?this.measure(key,n):n;
        return `<li>${t(key)} <b>${format(r[key])}</b> → ${min===undefined?'≤':'≥'} ${format(min??max)}</li>`;
      }).join('')}</ul></section>`;
  }
  paySlip(r) {
    const t=this.t;
    if(!r.periods)return `<p class="settlement-note">${t('unpaid')}</p>`;
    const rows=[
      [t('earnedPay')+' · '+r.paidCars+' × '+r.rate,r.paidCars*r.rate],
      [t('skill_dividend'),r.premium],[t('shiftBonus')+(r.periods>1?' × '+r.periods:''),r.completion],
      [t('medalPay'),r.medalBonus],[t('contractFee'),r.fee],[t('skill_cleanPay'),r.clean],
      [t('skill_volume'),r.plan],[t('perfectRiver'),r.perfect],[t('streak')+' · '+t('best')+' ×'+r.bestStreak,r.streakBonus]
    ];
    return `<section class="pay-slip"><h3>${icon('coin')}${t('payTitle')} <small>№ ${r.number}</small></h3>
      <dl>${rows.filter(([,value])=>value).map(([label,value])=>`<div><dt>${label}</dt><dd>◈ ${value}</dd></div>`).join('')}
      <div><dt>${t('payTotal')}</dt><dd>◈ ${r.coins}</dd></div></dl></section>`;
  }
  journal() {
    const t=this.t,{journal}=this.app.progress.data;
    return `<section class="journal" id="career-journal" tabindex="-1"><h2>${icon('ledger')}${t('journal')}</h2>
      <p class="muted">${t(journal.length?'journalHint':'emptyJournal')}</p>
      ${journal.map((r,i)=>`<details><summary><span>№ ${r.number}</span><strong>${t(r.job)}</strong>
        <span>${r.medal?'★'.repeat(r.medal):t(r.reason)}</span><b>+${r.coins} ◈</b></summary>
        <div class="journal-page"><div><dl>${[['time',clock(r.time)],['vehicles',r.passed],['score',r.score],['previousScore',r.previousBest||'—']].map(([key,v])=>`<div><dt>${t(key)}</dt><dd>${v}</dd></div>`).join('')}</dl>
          ${this.button(t('replayJob'),'replay',String(i),'',false,'play')}<small>${t('replayKit')}</small></div>
        ${this.paySlip(r)}${this.medalAdvice(r)}</div></details>`).join('')}</section>`;
  }
  goalCard() {
    const p=this.app.progress,t=this.t,plan=p.trainingPlan();
    if(!plan)return '';
    const {total,remaining,shortfall,next}=plan,goal=p.data.career.goal,coins=p.data.coins;
    const hint=coins>=next.cost?t('availableNow'):t('shortForNext')+' '+(next.cost-coins)+' ◈';
    return `<section class="goal-card" id="career-goal" tabindex="-1">${icon(goal)}
      <div><small>${t('goalName')}</small><strong>${t('skill_'+goal)}</strong></div>
      <div class="goal-track"><b>${shortfall?t('goalShort')+' '+shortfall+' ◈':t('goalReady')}</b>
        <progress aria-label="${t('goalName')}" value="${total-shortfall}" max="${total}"></progress>
        <small>${t('wallet')} · ${coins} ◈</small><small>${t('goalCost')} · ${remaining} ◈</small></div>
      ${this.button(`<small>${t('nextTalent')} · ${next.cost} ◈</small>${t('skill_'+next.id)}<small>${hint}</small>`,this.app.screen==='results'?'shopSkill':'inspectSkill',next.id,'next-skill',false,next.id)}</section>`;
  }
  practiceCard(){
    const g=this.app.game,t=this.t,order=g.missedRun;
    if(!order||g.checkpoint?.at!==order.at)return '';
    const result=g.practiceResult,cleared=result?.reason==='complete';
    const wait=g.runWait;
    const time=n=>n.toLocaleString(this.app.language,{maximumFractionDigits:1})+' '+t('seconds');
    let feedback=t(order.vehicle??g.contract.vehicle)+' · '+t(DIRS[order.direction]);
    if(cleared)feedback=t('practiceClear')+' '+time(result.margin);
    else if(result)feedback=t(result.reason==='goal'?'practiceLate':result.reason);
    let note=t('practiceStart');
    if(wait>=.1){
      const delay=t('practiceWait')+' '+time(wait);
      if(result?.wait!=null)note=delay+' → '+time(result.wait);
      else if(!result)feedback+=' · '+delay;
    }
    return `<aside class="run-practice${cleared?' cleared':''}">
      <div role="status"><strong>${feedback}</strong><small>${note}</small></div>
      ${this.button(t(result?'practiceAgain':'practiceRun'),'practice','','',false,cleared?'check':'timer')}
    </aside>`;
  }
  results() {
    const a=this.app,g=a.game,t=this.t,s=g.stats,r=a.reward,ready=MISSIONS.filter(m=>!a.progress.data.session.claimed.includes(m.id)&&(a.progress.data.session.progress[m.stat]??0)>=a.progress.challengeTarget(m,'session')).length;
    const review=this.shiftReview();
    const next=g.reason==='complete'&&Object.hasOwn(CONTRACTS,g.mode)?districtJob(g.mode,a.progress.data.contracts[g.mode]):null;
    const offer=next?`<div class="marked-preview"><b>${t('nextJob')} · ${assignmentCars(a.language,next.goal)} +${next.fee} ◈</b>${this.markedNotice(next,g.tightPlan)}${t('markedRule')}</div>`:'';
    const actions=`<div class="button-row">${g.mode==='story'&&r.medal&&g.shift<7?this.button(t('nextShift'),'brief',String(g.shift+1),'primary',false,'play'):this.button(t(review?'retryShift':next?'nextJob':'retry'),'retry','','primary',false,'play')}${this.button(t('menu'),'menu')}</div>`;
    const firstChoices=r.periods&&!a.progress.data.career.goal&&!a.progress.grade&&!a.progress.data.career.learned.length?TRAINING.filter(s=>!s.requires.length&&a.progress.canLearn(s)):[];
    const score=`<div class="result-best">${r.previousBest?t('previousScore')+' · '+r.previousBest:t('firstScore')}</div><div class="result-score">${Math.floor(s.score).toLocaleString(a.language)}<span>${t(a.isBest?'newBest':'score')}</span></div><div class="result-grid">${[['vehicles',s.passed],['maxFlow',this.measure('maxFlow',s.maxFlow)],['averageWait',this.measure('averageWait',s.averageWait)],['time',Math.floor(s.playTime)+t('seconds')],['reputation','+'+r.reputation],['coins','+'+r.coins]].map(([label,val])=>`<div><span>${t(label)}</span><strong>${val}</strong></div>`).join('')}</div>`;
    const heading=`${icon(['complete','relieved'].includes(g.reason)?'trophy':g.reason==='quit'?'board':'beacon')}<div><span class="eyebrow">${t('results')} · ${t(r.job)}</span><h1>${t(g.missedRun?'mustMissed':g.reason)}</h1></div>
      ${r.medal?`<div class="result-medal medal-${r.medal}">${'★'.repeat(r.medal)} <span>${t(['','bronze','silver','gold'][r.medal])}</span></div>`:''}`;
    const pay=`<div class="payout">${this.paySlip(r)}
      ${this.button(t('readyToEquip')+' · '+a.progress.data.coins+' ◈','progress','','',false,'ledger')}</div>`;
    return `<div class="panel-wrap"><section class="panel results ${review?'':'paid-results'}">
    ${review?heading+review+this.practiceCard()+actions+pay+(r.periods?this.goalCard():''):`<div class="result-heading">${heading}</div><div class="result-body"><div>${score}</div>${pay}</div>${actions}${offer}${this.medalAdvice(r)}${this.goalCard()}`}
    ${a.progress.promotionReady?this.button(t('promotionReady')+' · '+t('grade'+(a.progress.grade+1)),'careerSection','gradeReview','promotion-ready',false,'star'):''}
    ${g.contract&&g.reason!=='goal'?`<p class="settlement-note">${this.objectives(g.contract,s)}</p>`:''}
    <div class="unlock-list">${a.progress.dirty?this.button(t('retrySave'),'retrySave'):''}${(a.unlocks??[]).map(text=>`<p>★ ${text}</p>`).join('')}</div>${ready?this.button(t('readyChallenges')+': '+ready,'challenges','','ready-reward',false,'star'):''}
    <details><summary>${t('shiftFigures')}</summary>${review?score:''}<div class="stats-list">${['buses','emergencyPassed','emergencyFailed','pedestrians','collisions','jams','longestWait','longestQueue','rushHours','eventsCompleted',...(g.circuit?['circuits']:[]),...(g.map.lift?['sailings','onSchedule']:g.highway?['northConvoy','southConvoy']:[])].map(k=>`<span>${t(k==='emergencyFailed'?'emergencyFailedStat':k)}<b>${Math.round(s[k])}</b></span>`).join('')}</div></details>
    ${firstChoices.length?`<div class="first-purchase"><img src="./assets/miro-portrait.jpg" width="40" height="40" alt=""><div><b>${t('miroName')}</b> ${t('firstKit')}<div class="button-row">${firstChoices.map(s=>this.button(t('skill_'+s.id)+' · '+s.cost+' ◈','shopSkill',s.id)).join('')}</div></div></div>`:a.progress.data.runs===1&&r.periods&&!a.progress.data.career.goal?`<p class="first-purchase"><img src="./assets/miro-portrait.jpg" width="40" height="40" alt=""><span><b>${t('miroName')}</b> ${t('firstPurchase')}</span></p>`:''}${r.periods&&a.platform.rewardedAvailable?this.button(t(a.progress.data.adRewardRun===a.progress.data.runs?'claimed':'watchAd')+(a.progress.data.adRewardRun===a.progress.data.runs?'':' · +'+AD_COINS+' ◈'),'rewarded','','reward-ad',a.transitioning||a.progress.data.adRewardRun===a.progress.data.runs):''}${r.periods&&a.platform.rewardedAvailable?`<small class="ad-explanation">${t('adCosmetic')}</small>`:''}</section></div>`;
  }
  collection() {
    const t=this.t,s=this.app.progress.data,previews=this.app.view.vehiclePreviews();return `<span class="eyebrow">${t('discovered')} ${Object.keys(s.collection).length}/${Object.keys(VEHICLES).length}</span><div class="collection-grid">${Object.entries(VEHICLES).map(([id,v])=>{const c=s.collection[id];return `<article class="collection-card ${!c?'undiscovered':''}"><div class="garage-bay"><img class="vehicle-preview" src="${previews[id]}" alt="${t(id)}" width="240" height="180">${c?'':icon('lock')}</div><small>${t(v.rarity)}</small><h3>${t(id)}</h3><p>${c?`${t('seen')}: ${c.seen} · ${t('passed')}: ${c.passed}`:t('unknown')}</p></article>`;}).join('')}</div>`;
  }
  challenges() {
    const a=this.app,t=this.t,s=a.progress.data,scope=a.challengeTab??'all';a.progress.rollDaily();
    const source=scope==='all'?s.totals:s[scope].progress;
    return `${scope==='daily'?`<span class="eyebrow">${s.daily.date}</span>`:''}<div class="tabs">${['all','daily','session'].map(k=>this.button(t(k==='all'?'lifetime':k),'challengeTab',k,scope===k?'active':'')).join('')}</div>${scope==='session'?`<p class="muted">${t('sessionHint')}</p>`:''}<div class="mission-list">${MISSIONS.map(m=>{const target=a.progress.challengeTarget(m,scope),reward=a.progress.challengeReward(m,scope),value=Math.min(target,source[m.stat]??0),claimed=scope==='all'?s.missions[m.id]:s[scope].claimed.includes(m.id);return `<article><div class="mission-icon">${icon(claimed?'check':{cars:'car',flow:'signal',rescue:'ambulance',night:'night',rush:'clock',buses:'bus',clean:'shield'}[m.id])}</div><div class="mission-main"><h3>${t('mission_'+m.id)}</h3><div class="mission-track"><i style="width:${value/target*100}%"></i></div><small>${Math.floor(value*10)/10} / ${target} · ${reward.rep} XP</small></div>${this.button(t(claimed?'claimed':'claim'),'claim',`${m.id}:${scope}`,'',claimed||value<target)}</article>`;}).join('')}</div>`;
  }
  station() {
    const p=this.app.progress, t=this.t, term=p.data.career, target=SERVICE.promotionTargets[p.grade];
    const branches=TRAINING.filter(skill=>!skill.requires.length).map(root=>{
      const skills=TRAINING.filter(skill=>skill.branch===root.id);
      const selected=skills.find(skill=>skill.id===this.selectedSkills[root.id])??root;
      const node=skill=>{
        const owned=p.hasSkill(skill.id),locked=skill.requires.some(id=>!p.hasSkill(id));
        return `<button id="skill-${skill.id}" class="talent-node ${owned?'owned':locked?'locked':''} ${term.goal===skill.id?'tracked':''}" data-action="inspectSkill" data-value="${skill.id}" aria-pressed="${skill===selected}" aria-controls="detail-${root.id}">
          ${icon(skill.id)}<span>${t('skill_'+skill.id)}</span><small>${owned?'✓ '+t('installed'):'◈ '+skill.cost}</small></button>`;
      };
      const plan=p.trainingPlan(selected.id);
      const missing=selected.requires.filter(id=>!p.hasSkill(id)),owned=p.hasSkill(selected.id);
      const hint=missing.length?t('needSkill')+' · '+missing.map(id=>t('skill_'+id)).join(' + '):!owned&&p.data.coins<selected.cost?t('needCoins')+' ◈ '+(selected.cost-p.data.coins):'';
      const values={seconds:SERVICE.radioSeconds,coins:SERVICE.premium,wait:B.timelyWait,flow:SERVICE.premiumFlow,lead:SERVICE.warningLead,cut:SERVICE.crewSeconds,decay:SERVICE.flowRetention*100,accel:SERVICE.priorityAcceleration*100,bonus:SERVICE.cleanBonus,jam:SERVICE.jamSeconds,tow:SERVICE.towSeconds};
      const effect=t('effect_'+selected.id).replace(/\{(\w+)\}/g,(_,key)=>values[key]);
      const buy=term.certified.includes(selected.id)?t('permanent'):owned?t('installed'):t('equip')+' · ◈ '+selected.cost;
      return `<article class="skill-branch branch-${root.id}"><h2>${icon({board:'signal',ledger:'coin',survey:'crew'}[root.id])}${t({board:'branchBoard',ledger:'branchLedger',survey:'branchSurvey'}[root.id])}</h2>
        <div class="talent-map">${node(root)}<div class="talent-split">${skills.filter(skill=>skill.requires.length===1).map(node).join('')}</div>${node(skills.find(skill=>skill.requires.length===2))}</div>
        <div class="talent-detail" id="detail-${root.id}"><h3>${t('skill_'+selected.id)}</h3><p>${effect}</p>${hint?`<small>${hint}</small>`:''}
        ${missing.length?`<small>${t('goalCost')} · ${plan.remaining} ◈</small>`:''}
        ${this.button(buy,'learn',selected.id,'skill-buy',!p.canLearn(selected))}
        ${owned?'':this.button(t(term.goal===selected.id?'clearGoal':'pinGoal'),'pinTalent',selected.id,'pin-goal',p.readOnly,'star')}</div></article>`;
    }).join('');
    return `<div class="service-banner"><div><span class="dispatch-kicker">${t('serviceDesk')}</span><h2>${t('grade'+p.grade)}</h2>
      <div class="service-facts"><div><b>◈ ${p.payRate}</b><small>${t('payEach')}</small></div><div><b>${term.served}${target?` <em>/ ${target}</em>`:''}</b><small>${t('serviceCount')}</small></div></div></div>
      ${this.button(t('postTour'),'postView','','post-tour',false,'camera')}</div>
      ${this.goalCard()}<div class="talent-title"><h2>${t('readyToEquip')}</h2><nav>${['journal','gradeReview','district','shop'].map((key,i)=>this.button(t(key),'careerSection',key,key==='gradeReview'&&p.promotionReady?'promotion-ready':'',false,['ledger','star','survey','progress'][i])).join('')}</nav></div><div class="skill-tree">${branches}</div><section class="review-card" id="career-gradeReview" tabindex="-1"><span class="dispatch-kicker">${t('gradeReview')}</span><h2>${t('grade'+(target?p.grade+1:p.grade))}</h2>
      <p>${t(target?'gradeInstruction':'finalGrade')}</p>${target?`<strong>${t('gradeReward')} · ${t(SERVICE.promotionJobs[p.grade])}</strong><progress value="${term.served}" max="${target}" aria-label="${t('serviceCount')}"></progress>
      <div class="cert-options">${TRAINING.filter(skill=>!skill.requires.length&&!term.certified.includes(skill.id)).map(skill=>this.button(t('certify')+' · '+t('skill_'+skill.id),'review',skill.id,'',!p.canPromote(skill.id))).join('')}</div>`:''}</section>`;
  }
  inspectSkill(id) {
    const skill=TRAINING.find(item=>item.id===id);
    if(skill){this.selectedSkills[skill.branch]=id;this.refreshPanel('#skill-'+id);
      this.root.querySelector('#detail-'+skill.branch).scrollIntoView({block:'nearest'});}
  }
  refreshPanel(focusSelector) {
    const top=this.root.querySelector('.panel').scrollTop;
    this.render();
    this.root.querySelector('.panel').scrollTop=top;
    if(focusSelector)this.root.querySelector(focusSelector)?.focus({preventScroll:true});
  }
  review(root) {
    const t=this.t, p=this.app.progress;
    const lines=[[t('keptSkill'),t('skill_'+root)],[t('gradeReward'),t(SERVICE.promotionJobs[p.grade])],[t('newPay'),'◈ '+p.rateAfterPromotion(root)],[t('resetBalance'),'◈ '+p.data.coins+' → 0']];
    const detail=`<dl class="promotion-terms">${lines.map(([title,value])=>`<div><dt>${title}</dt><dd>${value}</dd></div>`).join('')}</dl><p>${t('termReset')}</p>`;
    this.confirm(t('grade'+(p.grade+1)),'confirmPromotion',t('signReview'),root,detail);
  }
  progress() {
    const a=this.app,s=a.progress.data,t=this.t,rank=a.progress.rank;
    const earned=s.cosmetics.includes('parade'),worn=s.selectedCosmetic==='parade';
    const award=`<article class="uniform-award"><img src="./assets/parade.webp" width="100" height="100" alt="">
      <div><h3>${t('parade')}</h3><span>${t(earned?'earnedUniform':'earnUniform')}</span>
      <small>${t('bestStreak')} · ${s.totals.bestStreak??0}</small></div>
      ${earned?this.button(t(worn?'selected':'select'),'buy','parade','',worn):icon('lock')}</article>`;
    return `${this.station()}${this.journal()}<span class="dispatch-kicker">${t('careerArchive')}</span><h2>${t('rank'+rank)}</h2><p class="panel-intro">${s.reputation} XP ${rank<5?'/ '+RANKS[rank+1]+' XP':''} · ${t('best')}: ${Math.max(...Object.values(s.best))}</p><h2 id="career-district" tabindex="-1">${t('district')}</h2><div class="choice-grid districts">${INTERSECTIONS.map(m=>`<article><button class="postcard" data-action="visit" data-value="${m.id}" aria-label="${t('visit')} · ${t(m.id)}"><img class="district-preview" src="./assets/district-${m.id}.webp" width="420" height="252" alt=""><span>${icon('camera')}${t('visit')}</span></button><h3>${t(m.id)}</h3>${this.button(t(s.map===m.id?'selected':s.reputation<m.unlock?'locked':'select')+(s.reputation<m.unlock?' · '+m.unlock+' XP':''),'map',m.id,'',s.map===m.id||s.reputation<m.unlock)}</article>`).join('')}</div><h2 id="career-shop" tabindex="-1">${t('shop')}</h2><p class="muted">${t('cosmeticHint')}</p>${award}<div class="choice-grid cosmetics">${COSMETICS.filter(c=>c.cost!==undefined).map(c=>`<article><div class="swatch" style="background:#${c.color.toString(16)}"></div><h3>${t(c.id)}</h3>${this.button(t(s.selectedCosmetic===c.id?'selected':s.cosmetics.includes(c.id)?'select':'buy')+(!s.cosmetics.includes(c.id)?' · ◈ '+c.cost:''),'buy',c.id,'',s.selectedCosmetic===c.id||(!s.cosmetics.includes(c.id)&&s.coins<c.cost))}</article>`).join('')}</div><h2>${t('lifetime')}</h2><div class="stats-list">${['passed','buses','pedestrians','collisions','jams','nights','sailings','alongside','boarded'].map(k=>`<span>${t(k)}<b>${Math.floor(s.totals[k]??0)}</b></span>`).join('')}</div>`;
  }
  settings() {
    const t=this.t,s=this.app.progress.data.settings;return `<div class="settings-list">
      <section class="mixer"><h2>${icon('radio')}${t('mixTitle')}</h2>
        ${['master','music','sfx','traffic','dispatchVolume'].map((k,i)=>`<label>${icon(['sound','music','coin','car','beacon'][i])}<span>${t(k)}</span><input type="range" style="--level:${s[k]*100}%" min="0" max="1" step=".05" value="${s[k]}" data-setting="${k}"><output>${Math.round(s[k]*100)}%</output></label>`).join('')}
        <strong>${t('audition')}</strong>
        <div class="sound-check">${['go','pass','ambulance','firetruck','police'].map(name=>this.button(t(name==='go'?'listenGreen':name==='pass'?'listenCar':name),'audition',name,'',false,{go:'signal',pass:'car',ambulance:'ambulance',firetruck:'beacon',police:'progress'}[name])).join('')}</div>
        <details><summary>${t('audioCredits')}</summary>Kevin MacLeod · incompetech.com · CC BY 4.0<br>${Object.values(MUSIC).join(' · ')}<br>Freesound · CC0 · assets/audio/CREDITS.txt</details>
      </section>
      <section class="preferences"><h2>${icon('pad')}${t('playOptions')}</h2>
      <label><span>${t('pedModifier')}</span><select data-setting="pedKey">${['Shift','Control'].map(key=>`<option ${s.pedKey===key?'selected':''}>${key}</option>`).join('')}</select></label><label><span>${t('language')}</span><select data-setting="language"><option value="ru" ${this.app.language==='ru'?'selected':''}>Русский</option><option value="en" ${this.app.language==='en'?'selected':''}>English</option></select></label><label><span>${t('quality')}</span><select data-setting="quality">${['low','medium','high'].map(q=>`<option value="${q}" ${s.quality===q?'selected':''}>${t(q)}</option>`).join('')}</select></label>${['shake','haptics'].map(k=>`<label><span>${t(k)}</span><input type="checkbox" data-setting="${k}" ${s[k]?'checked':''}></label>`).join('')}
      <small>${t('padHint')}</small><details class="gesture-guide"><summary>${t('gestureGuide')}</summary>${['sweepGuide','stopGuide','crossGuide','stickGuide'].map(key=>`<p>${t(key)}</p>`).join('')}</details></section></div>
      <footer class="options-footer"><small>Traffino · ${VERSION}</small>${this.app.platform.fullscreenAvailable?this.button(t('fullscreen'),'fullscreen'):''} ${this.button(t('reset'),'reset','','danger-button',this.app.progress.readOnly)}</footer>`;
  }
  confirm(text,action,label,value='',detail='') {const t=this.t;this.confirmTrigger=document.activeElement;const overlay=document.createElement('div');overlay.className='confirm-overlay';overlay.innerHTML=`<section role="dialog" aria-modal="true" aria-label="${text}">${icon(action==='confirmPromotion'?'star':'beacon')}<h2>${text}</h2>${detail}<div class="button-row">${this.button(label,action,value,action==='confirmPromotion'?'primary':'danger-button')}${this.button(t('cancel'),'cancelConfirm')}</div></section>`;this.root.append(overlay);overlay.querySelector('[data-action="cancelConfirm"]').focus();}
  dismissConfirm() {
    this.root.querySelector('.confirm-overlay')?.remove();
    if(this.confirmTrigger?.isConnected)this.confirmTrigger.focus({preventScroll:true});
    this.confirmTrigger=null;
  }
  toast(key) {this.toastText(this.t(key));}
  toastText(text) {this.toastElement.textContent=text;this.toastElement.classList.add('show');clearTimeout(this.toastTimer);this.toastTimer=setTimeout(()=>this.toastElement.classList.remove('show'),4200);}
}





