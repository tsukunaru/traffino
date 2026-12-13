import { STORY, VEHICLES, MISSIONS, COSMETICS, BALANCE as B, RANKS, INTERSECTIONS, AD_COINS, TRAINING, SERVICE, CONTRACTS, DUTY, STREAK, timetableQuota } from './config.js';
import { clamp, medalFor, storyGoalMet } from './systems.js';
export const SAVE_KEY='traffino.save.v2';
const SAVE_VERSION = 6;
export function futureSave(raw) {try{return (typeof raw==='string'?JSON.parse(raw):raw)?.version>SAVE_VERSION;}catch{return false;}}
const integer=(v, max=1e12)=>Number.isFinite(v)?clamp(Math.floor(v),0,max):0;
const statistic=v=>Number.isFinite(v)?clamp(v,0,1e12):0;
const bridgeJobs={repair:'roadRepair',crash:'roadCrash',freight:'bridgeFreight',river:'riverDuty'};
const jobs=[...STORY.map((_,i)=>'shift'+i),...Object.values(bridgeJobs),'endless','rush','hardcore',...Object.keys(CONTRACTS)];
const journalLimit=12;
function readJournal(rows) {
  if(!Array.isArray(rows))return [];
  const valid=rows.slice(0,journalLimit).filter(r=>jobs.includes(r?.job)&&Number.isSafeInteger(r.seed)&&integer(r.number)>0&&['complete','goal','jam','collision','pedestrian','quit','relieved'].includes(r.reason));
  return valid.map(r=>{
    const row={job:r.job,reason:r.reason,medal:integer(r.medal,3),seed:r.seed,tightPlan:r.tightPlan===true,
      district:INTERSECTIONS.find(m=>m.id===r.district)?.id};
    for(const k of ['averageWait','maxFlow'])row[k]=statistic(r[k]);
    for(const k of ['collisions','jams','number','score','passed','time','previousBest','rate','paidCars','periods','coins','premium','clean','plan','perfect','fee','completion','medalBonus','streakBonus','bestStreak','signedBefore'])row[k]=integer(r[k]);
    return row;
  });
}
export function freshSave() {
  const contracts=Object.fromEntries(Object.keys(CONTRACTS).map(id=>[id,0]));
  return {version:SAVE_VERSION,contracts,career:{ served:0, learned:[], certified:[] },updatedAt:0,revision:0,reputation:0,coins:0,story:Array(8).fill(0),collection:{},journal:[],best:{highway:0,story:0,...Object.fromEntries(jobs.map(id=>[id,0]))},totals:{},missions:{},daily:{date:'',progress:{},claimed:[]},session:{progress:{},claimed:[]},cosmetics:['classic'],selectedCosmetic:'classic',map:'garden',settings:{master:.65,music:.35,sfx:.7,traffic:.7,dispatchVolume:.7,language:'',shake:true,haptics:false,quality:'medium',pedKey:'Shift'},runs:0,adRewardRun:0};
}
export function parseSave(raw) {
  try {
    const x=typeof raw==='string'?JSON.parse(raw):raw;
    if(!x||typeof x!=='object'||Array.isArray(x))return null;
    if(![1, 2, 3, 4, 5, SAVE_VERSION].includes(x.version))return null;
    const s=freshSave();
    s.updatedAt=integer(x.updatedAt,Number.MAX_SAFE_INTEGER);
    for(const k of ['revision','reputation','coins','runs','adRewardRun'])s[k]=integer(x[k]);
    s.story=s.story.map((_,i)=>clamp(integer(x.story?.[i]),0,3));
    s.journal=readJournal(x.journal);
    for(const k of Object.keys(s.best))s.best[k]=integer(x.best?.[k]);
    for(const k of ['score','playTime','day','passed','cars','buses','emergencyPassed','emergencyFailed','pedestrians','collisions','jams','maxFlow','longestWait','longestQueue','rushHours','eventsCompleted','nights','cleanShifts','circuits','promptPasses','northConvoy','southConvoy','onSchedule','pupils','gullCargo','waveCargo','sailings','alongside','boarded','bestStreak','requiredRuns'])s.totals[k]=statistic(x.totals?.[k]);
    for(const id of Object.keys(CONTRACTS))s.contracts[id]=integer(x.contracts?.[id]);
    const career = s.career;
    career.served = integer(x.version < 3 ? s.totals.passed : x.career?.served);
    if (x.version >= 3) {
      const learned = Array.isArray(x.career?.learned) ? x.career.learned : [];
      const certified = Array.isArray(x.career?.certified) ? x.career.certified : [];
      for (const skill of TRAINING) {
        if (!skill.requires.length && certified.includes(skill.id)) career.certified.push(skill.id);
        else if (learned.includes(skill.id) && skill.requires.every(id=>career.learned.includes(id)||career.certified.includes(id))) {
          career.learned.push(skill.id);
        }
      }
    }
    const goal=x.career?.goal;
    if(TRAINING.some(skill=>skill.id===goal)&&!career.learned.includes(goal)&&!career.certified.includes(goal))career.goal=goal;
    for(const id of Object.keys(VEHICLES))if(x.collection?.[id])s.collection[id]={seen:integer(x.collection[id].seen),passed:integer(x.collection[id].passed)};
    for(const m of MISSIONS)s.missions[m.id]=x.missions?.[m.id]===true;
    s.cosmetics=COSMETICS.filter(c=>c.id==='parade'?s.totals.bestStreak>=STREAK.length:c.id==='classic'||x.cosmetics?.includes?.(c.id)).map(c=>c.id);
    if(s.cosmetics.includes(x.selectedCosmetic))s.selectedCosmetic=x.selectedCosmetic;
    if(INTERSECTIONS.some(m=>m.id===x.map&&m.unlock<=s.reputation))s.map=x.map;
    for(const k of ['master','music','sfx','traffic','dispatchVolume']){
      const value=x.settings?.[k]??(['traffic','dispatchVolume'].includes(k)?s.settings.sfx:undefined);
      if(Number.isFinite(value))s.settings[k]=clamp(value,0,1);
    }
    for(const k of ['shake','haptics'])if(typeof x.settings?.[k]==='boolean')s.settings[k]=x.settings[k];
    if(['ru','en'].includes(x.settings?.language))s.settings.language=x.settings.language;
    if(x.settings?.pedKey==='Control')s.settings.pedKey='Control';
    if(['low','medium','high'].includes(x.settings?.quality))s.settings.quality=x.settings.quality;
    if(/^\d{4}-\d{2}-\d{2}$/.test(x.daily?.date)) {
      s.daily.date=x.daily.date;
      for(const m of MISSIONS)s.daily.progress[m.stat]=statistic(x.daily.progress?.[m.stat]);
      s.daily.claimed=MISSIONS.filter(m=>x.daily.claimed?.includes?.(m.id)).map(m=>m.id);
    }
    for(const m of MISSIONS)s.session.progress[m.stat]=statistic(x.session?.progress?.[m.stat]);
    s.session.claimed=MISSIONS.filter(m=>x.session?.claimed?.includes?.(m.id)).map(m=>m.id);
    return s;
  }catch{return null;}
}
export function selectSave(a,b) {
  if(!a)return b??freshSave(); if(!b)return a;
  // ponytail: whole-document last-write wins; use server transactions if multi-device simultaneous play is required.
  return b.updatedAt>a.updatedAt||(b.updatedAt===a.updatedAt&&b.revision>a.revision)?b:a;
}

export class Progress {
  constructor({storage=undefined,cloud=()=>{},now=()=>Date.now(),warn=()=>{}}={}) {
    this.storage=storage;this.cloud=cloud;this.now=now;this.warn=warn;this.last={};this.resetPayroll();this.readOnly=false;
    const read=key=>{
      try{return storage?.getItem(key);}
      catch{this.readOnly=true;}
    };
    const raw=read(SAVE_KEY),copy=read(SAVE_KEY+'.backup');
    const primary=parseSave(raw),backup=parseSave(copy);
    this.data=selectSave(primary,backup);
    this.fromBackup=this.data===backup;
    if(futureSave(raw)||futureSave(copy)){this.readOnly=true;warn('saveFuture');}
    else if(this.readOnly||storage===null)warn('saveUnavailable');
    else if(raw&&!primary)warn(backup?'saveRecovered':'saveDamaged');
    this.rollDaily();
  }
  rollDaily() {
    const date=new Date(this.now()).toISOString().slice(0,10);
    if(this.data.daily.date!==date)this.data.daily={date,progress:{},claimed:[]};
  }
  save(rotate=true) {
    if(this.readOnly)return false;
    const s=this.data;s.revision++;s.updatedAt=Math.max(s.updatedAt,this.now());const text=JSON.stringify(s);
    // Never rotate an older primary over the copy we just recovered from.
    if(rotate&&!this.fromBackup){
      try {const old=this.storage?.getItem(SAVE_KEY);if(parseSave(old))this.storage.setItem(SAVE_KEY+'.backup',old);}
      catch{} // A full backup quota must not prevent replacing the primary save.
    }
    try {if(this.storage===null)throw Error('storage');this.storage?.setItem(SAVE_KEY,text);}
    catch{this.dirty=true;this.warn('saveUnavailable');return false;}
    this.fromBackup=false;this.dirty=false;this.cloud(text);return true;
  }
  purchase(change) {
    if(this.readOnly)return false;
    const previous=this.data;
    this.data=JSON.parse(JSON.stringify(previous));change(this.data);
    if(this.save())return true;
    this.data=previous;return false;
  }
  resetPayroll() {
    this.lastDuty=0;
    this.streak=0;
    this.payroll = { bestStreak:0, streakBonus:0, paidCars:0, completion:0, wages:0, premium:0, clean:0, plan:0, bonus:0, coins:0, periods:0 };
    this.finishedReward = null;
  }
  start() {this.last={};this.resetPayroll();this.data.session={progress:{},claimed:[]};this.rollDaily();this.save();}
  seen(v) {const c=this.data.collection[v.kind]??={seen:0,passed:0};c.seen++;}
  passed(v) {const c=this.data.collection[v.kind]??={seen:1,passed:0};c.passed++;}
  sync(stats,mode,persist=true) {
    const s=this.data;this.rollDaily();
    for(const [key,value] of Object.entries(stats)) {
      if(['totalWait','averageWait'].includes(key))continue;
      const max=['maxFlow','day','longestWait','longestQueue'].includes(key);
      const change=value-(this.last[key]??0);
      const delta=key==='score'?change:Math.max(0,change);
      s.totals[key]=max?Math.max(s.totals[key]??0,value):(s.totals[key]??0)+delta;
      s.daily.progress[key]=max?Math.max(s.daily.progress[key]??0,value):Math.max(0,(s.daily.progress[key]??0)+delta);
      s.session.progress[key]=max?Math.max(s.session.progress[key]??0,value):(s.session.progress[key]??0)+delta;
      if (key === 'passed') {
        s.reputation += delta * B.reputationPerCar;
      }
      if(key==='emergencyPassed')s.reputation+=delta*B.emergencyReputation;
      this.last[key]=value;
    }
    if(persist)this.save();
  }
  // Each numbered duty is settled once. A closed interval of an open-ended run survives quitting.
  settle(record, bonus, qualified) {
    if (this.finishedReward || record.number <= this.lastDuty) return 0;
    this.lastDuty = record.number;
    if(!qualified){this.streak=0;return 0;}
    if (this.hasSkill('cleanPay') && record.collisions===0){bonus+=SERVICE.cleanBonus;this.payroll.clean+=SERVICE.cleanBonus;}
    const wages = this.wages(record), total = wages + bonus;
    this.payroll.paidCars += record.passed;
    this.payroll.completion += B.completionCoins;
    this.payroll.wages += wages;
    this.payroll.premium += wages - record.passed * this.payRate;
    this.payroll.bonus += bonus;
    this.payroll.coins += total;
    this.payroll.periods++;
    this.data.coins += total;
    this.data.career.served += record.passed;
    return total;
  }
  get streakGoal(){return STREAK[Math.min(this.streak,STREAK.length-1)];}
  streakPay(record){
    const target=this.streakGoal;
    return record.collisions===0&&record.passed>=target.cars&&record.pedestrians>=target.people?target.bonus:0;
  }
  closeDuty(record) {
    const extra=this.streakPay(record),qualified=storyGoalMet(record,DUTY);
    const paid=this.settle(record,B.completionCoins+extra,qualified);
    if(!paid)return 0;
    this.streak=extra?this.streak+1:0;
    this.payroll.streakBonus+=extra;
    this.payroll.bestStreak=Math.max(this.streak,this.payroll.bestStreak);
    this.data.totals.bestStreak=Math.max(this.streak,this.data.totals.bestStreak??0);
    if(this.streak===STREAK.length&&!this.data.cosmetics.includes('parade'))this.data.cosmetics.push('parade');
    this.save();
    return paid;
  }
  finish(game) {
    if (this.finishedReward) return this.finishedReward;
    const job=game.mode==='story'?'shift'+game.shift:game.highway?
      bridgeJobs[game.map.lift?'river':game.contract?'freight':game.highway.kind]:game.mode;
    const previousBest=this.data.best[job];
    this.sync(game.stats,game.mode,false);
    this.data.best[game.mode]=Math.max(this.data.best[game.mode],game.stats.score);
    this.data.best[job]=Math.max(previousBest,game.stats.score);
    this.data.runs++;
    let medal=0, bonus=B.completionCoins;
    if(game.reason==='complete') {
      this.data.reputation+=25;
      if(game.mode==='story') {
        medal=medalFor(game.stats,game.shift);
        const previous=this.data.story[game.shift];
        this.payroll.medalBonus=Math.max(0,medal-previous)*SERVICE.medalCoins;
        bonus+=this.payroll.medalBonus;
        this.data.story[game.shift]=Math.max(previous,medal);
      }
      if(game.contract){
        this.payroll.fee=game.contract.fee;
        bonus+=game.contract.fee;if(Object.hasOwn(this.data.contracts,game.mode))this.data.contracts[game.mode]++;
        if(game.contract.perfect&&game.stats.sailings===game.contract.calls.length&&game.stats.onSchedule===game.orders.length){
          this.payroll.perfect=game.contract.perfect;bonus+=game.contract.perfect;
        }
        if(game.tightPlan&&game.stats.onSchedule>timetableQuota(game.contract)){
          this.payroll.plan=SERVICE.planBonus;bonus+=SERVICE.planBonus;
        }
      }
      this.settle(game.dutyRecord(), bonus, true);
    }
    this.finishedReward = { ...this.payroll, medal, job, previousBest, number:this.data.runs, reason:game.reason,
      seed:game.seed, signedBefore:game.signedBefore, district:game.highway?undefined:game.map.id, tightPlan:game.tightPlan,
      collisions:game.stats.collisions, jams:game.stats.jams, averageWait:game.stats.averageWait, maxFlow:game.stats.maxFlow,
      rate:this.payRate, score:game.stats.score, passed:game.stats.passed, time:Math.floor(game.stats.playTime),
      reputation:game.stats.passed*B.reputationPerCar+game.stats.emergencyPassed*B.emergencyReputation+(game.reason==='complete'?25:0) };
    this.data.journal.unshift(...readJournal([this.finishedReward]));
    this.data.journal.splice(journalLimit);
    this.save();
    return this.finishedReward;
  }
  replay(index) {
    const row=this.data.journal[index];
    if(!row||!jobs.includes(row.job))return null;
    const incident=Object.keys(bridgeJobs).find(k=>bridgeJobs[k]===row.job);
    if(incident==='freight'&&!this.grade)return null;
    const mode=incident?'highway':row.job.startsWith('shift')?'story':row.job;
    const shift=mode==='story'?Number(row.job.slice(5)):0;
    const map=INTERSECTIONS.find(m=>m.id===row.district&&m.unlock<=this.data.reputation);
    return {mode,shift,incident,map,seed:row.seed,signedBefore:row.signedBefore,tightPlan:row.tightPlan};
  }
  claim(id,scope='all') {
    this.rollDaily();const m=MISSIONS.find(m=>m.id===id);if(!m)return false;
    if(scope===true)scope='daily';if(scope===false)scope='all';
    if(!['all','daily','session'].includes(scope))return false;
    const source=scope==='all'?this.data.totals:this.data[scope].progress,claimed=scope==='all'?this.data.missions[id]:this.data[scope].claimed.includes(id);
    if(claimed||(source[m.stat]??0)<this.challengeTarget(m,scope))return false;
    if(scope==='all')this.data.missions[id]=true;else this.data[scope].claimed.push(id);
    const reward=this.challengeReward(m,scope);this.data.reputation+=reward.rep;this.save();return true;
  }
  challengeTarget(m,scope) {return scope==='all'?m.target:scope==='daily'?this.dailyTarget(m):m.max?3:Math.max(1,Math.ceil(m.target*.15));}
  challengeReward(m,scope) {return {rep:Math.ceil(m.rep*(scope==='session'?.35:1))};}
  dailyTarget(m) {return m.max?4:Math.max(1,Math.ceil(m.target*.2));}
  buy(id) {
    const item=COSMETICS.find(c=>c.id===id);if(!item)return false;
    const owned=this.data.cosmetics.includes(id);if(!owned&&(item.cost===undefined||this.data.coins<item.cost))return false;
    return this.purchase(data=>{if(!owned){data.coins-=item.cost;data.cosmetics.push(id);}data.selectedCosmetic=id;});
  }
  get grade() { return this.data.career.certified.length; }
  get payRate() { return B.coinsPerCar + this.grade + Number(this.hasSkill('ledger')); }
  rateAfterPromotion(root) {
    return B.coinsPerCar + this.grade + 1 + Number(root === 'ledger' || this.data.career.certified.includes('ledger'));
  }
  hasSkill(id) {
    const { learned, certified } = this.data.career;
    return learned.includes(id) || certified.includes(id);
  }
  wages(stats) {
    const premium = this.hasSkill('dividend') ? (stats.promptPasses ?? 0) * SERVICE.premium : 0;
    return stats.passed * this.payRate + premium;
  }
  canLearn(skill) {
    return Boolean(skill) && !this.readOnly && !this.hasSkill(skill.id) && this.data.coins >= skill.cost
      && skill.requires.every(id=>this.hasSkill(id));
  }
  trainingPlan(id=this.data.career.goal) {
    if(!TRAINING.some(s=>s.id===id)||this.hasSkill(id))return null;
    // TRAINING is ordered prerequisites first, just as in parseSave.
    const needed=new Set([id]);
    for(const skill of [...TRAINING].reverse()){
      if(needed.has(skill.id))for(const key of skill.requires)needed.add(key);
    }
    const steps=TRAINING.filter(s=>needed.has(s.id));
    const missing=steps.filter(s=>!this.hasSkill(s.id));
    const next=missing.filter(s=>s.requires.every(key=>this.hasSkill(key))).sort((a,b)=>a.cost-b.cost)[0];
    const remaining=missing.reduce((sum,s)=>sum+s.cost,0);
    const total=steps.reduce((sum,s)=>sum+s.cost,0);
    return {total,next,remaining,shortfall:Math.max(0,remaining-this.data.coins)};
  }
  pinTalent(id) {
    if(!this.trainingPlan(id))return false;
    return this.purchase(({career})=>{
      if(career.goal===id)delete career.goal;
      else career.goal=id;
    });
  }
  learn(id) {
    const skill = TRAINING.find(item => item.id === id);
    if (!this.canLearn(skill)) return false;
    return this.purchase(data=>{data.coins-=skill.cost;data.career.learned.push(id);if(data.career.goal===id)delete data.career.goal;});
  }
  get promotionReady() {return TRAINING.some(s=>!s.requires.length&&this.canPromote(s.id));}
  canPromote(root) {
    const { served, certified } = this.data.career;
    const qualified=TRAINING.some(skill=>skill.branch===root && skill.requires.includes(root) && this.hasSkill(skill.id));
    return !this.readOnly && qualified && !certified.includes(root) && served >= SERVICE.promotionTargets[this.grade];
  }
  promote(root) {
    if (!this.canPromote(root)) return false;
    return this.purchase(data=>{
      data.career.certified.push(root);data.career.learned=[];data.career.served=0;data.coins=0;
    });
  }
  get rank() {return RANKS.filter(x=>this.data.reputation>=x).length-1;}
  rewardAd(run) {if(!this.finishedReward?.periods||this.readOnly||run!==this.data.runs||run<=0||this.data.adRewardRun===run)return false;this.data.adRewardRun=run;this.data.coins+=AD_COINS;this.save();return true;}
  canTakeContract(id) {
    if(!Object.hasOwn(CONTRACTS,id))return false;
    if(this.grade<SERVICE.promotionJobs.indexOf(id)+1)return false;
    if(id==='nightRun'&&!this.data.story[4])return false;
    const district=INTERSECTIONS.find(map=>map.id===CONTRACTS[id].district);
    return this.endlessUnlocked && this.data.reputation>=district.unlock;
  }
  get endlessUnlocked() {return this.data.story[0]>0;}
  reset() {
    if(this.readOnly)return false;
    const previous=this.data;
    const {settings,revision,updatedAt}=previous;
    this.data={...freshSave(),settings,revision,updatedAt};
    this.rollDaily();
    if(!this.save(false)){this.data=previous;return false;}
    this.last={};this.resetPayroll();
    try{this.storage?.removeItem(SAVE_KEY+'.backup');}
    catch{
      try{this.storage.setItem(SAVE_KEY+'.backup',JSON.stringify(this.data));}
      catch{return 'backupNotCleared';}
    }
    return 'resetDone';
  }
}
