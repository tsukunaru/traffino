import manifest from '../package.json' with { type: 'json' };
export const VERSION=manifest.version;
export const AD_COINS=25;
export const DIRS = ['north', 'east', 'south', 'west'];
export const TURNS = ['straight', 'left', 'right'];
export const BALANCE = {
  step: 1 / 60, capacity: 112, pedestrianCapacity: 48,
  gap: 1.1, stopMargin: 1.7, jamLength: 18, jamGrace: 9, hardJamGrace: 5,
  collisionSpeed: 0.85, collisionInset: 0.10, wreckTime: 7,
  dayDuration: 180, rushDuration: 150, rushDensity: .58, emergencyTimer: 24,
  eventWarning: 4, eventDuration: 16, eventInterval: 38,
  flowGain: 0.12, flowDecay: 0.014, flowMax: 5, timelyWait: 12,
  circuitBonus: 120,
  score: { car: 30, bus: 70, emergency: 160, pedestrian: 15, day: 200, event: 100 },
  reputationPerCar: 2, coinsPerCar: 1, completionCoins: 4,
  emergencyReputation: 10, emergencyPenalty: 80, collisionPenalty: 100,
};
export const INTERSECTIONS = [
  { id: 'garden', landmark: 'square', extent: 25, entry: 6, lane: 1.7, width: 6.8, unlock: 0, ground: 0xaac6ab },
  { id: 'harbor', landmark: 'quay', extent: 27, entry: 6.7, lane: 1.9, width: 7.6, unlock: 420, ground: 0xa7c3c2 },
  { id: 'fair', landmark: 'wheel', extent: 26, entry: 6, lane: 1.7, width: 6.8, unlock: 900, ground: 0xbca7ae },
];
export const VEHICLES = {
  car: { length: 2.8, width: 1.35, speed: 7.2, accel: 3.8, brake: 7, weight: 45, rarity: 'common', color: 0xd97458 },
  taxi: { length: 2.9, width: 1.4, speed: 7.7, accel: 4, brake: 7.5, weight: 15, rarity: 'common', color: 0xf6c452 },
  truck: { length: 4.8, width: 1.6, speed: 5.3, accel: 2.1, brake: 5.5, weight: 9, rarity: 'common', color: 0x8faaa9 },
  bus: { length: 4.7, width: 1.6, speed: 5.8, accel: 2.4, brake: 6, weight: 10, rarity: 'common', color: 0xd6b696, bus: true, passengerImportance: 1.5, scheduleTolerance: 14 },
  van: { length: 3.5, width: 1.5, speed: 6.5, accel: 3, brake: 6.5, weight: 9, rarity: 'common', color: 0xe4dbc7, delivery: true },
  ambulance: { length: 3.4, width: 1.5, speed: 8, accel: 4.5, brake: 8, weight: 3, rarity: 'rare', color: 0xf9f1d9, emergencyPriority: 3 },
  firetruck: { length: 4.6, width: 1.65, speed: 6.7, accel: 2.8, brake: 7, weight: 2, rarity: 'rare', color: 0xcc6554, emergencyPriority: 3 },
  police: { length: 2.9, width: 1.4, speed: 8.5, accel: 5, brake: 8, weight: 3, rarity: 'rare', color: 0x698db8, emergencyPriority: 2 },
  pizza: { length: 2.5, width: 1.2, speed: 8, accel: 4.5, brake: 8, weight: 2, rarity: 'epic', color: 0xbd6c59, delivery: true },
  schoolbus: { length: 4.5, width: 1.6, speed: 5.5, accel: 2.2, brake: 6, weight: 2, rarity: 'epic', color: 0xe9b84a, bus: true, passengerImportance: 2, scheduleTolerance: 16 },
  garbage: { length: 4.6, width: 1.65, speed: 5, accel: 2, brake: 6, weight: 1, rarity: 'epic', color: 0x769573 },
  tourist: { length: 4.8, width: 1.65, speed: 6, accel: 2.3, brake: 6, weight: 1, rarity: 'legendary', color: 0x9384ad, bus: true, passengerImportance: 2, scheduleTolerance: 18 },
  reckless: { length: 2.8, width: 1.35, speed: 10, accel: 6, brake: 10, weight: 2, rarity: 'rare', color: 0xe88437, reckless: true },
};
export const STORY = [
  { duration: 60, density: .34, goal: 5, turns: false, tier: 0, medals: [200, 390], wait: [22, 13], flow: [1.3, 1.8] },
  { duration: 75, density: .45, goal: 23, turns: true, tier: 0, medals: [950, 1550], wait: [13, 7], flow: [1.8, 2.8] },
  { duration: 80, density: .55, goal: 31, turns: true, tier: 0, medals: [1500, 2600], wait: [12, 6], flow: [2.4, 3.6] },
  { duration: 85, density: .49, goal: 28, objectives: [{stat:'buses',target:2}], turns: true, tier: 1, medals: [1900, 3100], wait: [12, 6], flow: [2.4, 3.5] },
  { duration: 90, density: .50, goal: 32, objectives: [{stat:'emergencyPassed',target:2}], turns: true, tier: 2, medals: [2100, 3600], wait: [11, 6], flow: [2.6, 3.8] },
  { duration: 95, density: .47, goal: 30, objectives: [{stat:'pedestrians',target:6}], turns: true, tier: 2, pedestrians: true, medals: [2100, 3650], wait: [11, 6], flow: [2.6, 3.8] },
  { duration: 100, density: .53, goal: 36, objectives: [{stat:'eventsCompleted',target:1},{stat:'pedestrians',target:4}], turns: true, tier: 3, pedestrians: true, events: true, medals: [2600, 4500], wait: [10, 6], flow: [2.8, 4] },
  { seed: 1003, duration: 120, density: .55, goal: 43, objectives: [{stat:'emergencyPassed',target:2},{stat:'pedestrians',target:6},{stat:'eventsCompleted',target:1}], turns: true, tier: 3, pedestrians: true, events: true, medals: [3500, 6000], wait: [10, 6], flow: [3, 4.2] },
];
// From the north zebra along the pavement to the school steps in the garden district.
export const SCHOOL_PATH = [[4.7,-6.8],[5.65,-4.85],[13.45,-4.85],[13.45,-13.6],[15,-14.95],[15,-16.24]];
export const SAILINGS={
  gullCargo:{mark:'I',color:0x328586,z:-11.8},
  waveCargo:{mark:'II',color:0xd68143,z:-22.1}
};
export const HOIST_SECONDS=4.8;
export function timetableQuota(job){
  return job.objectives.reduce((sum,o)=>sum+(o.stat==='onSchedule'||Object.hasOwn(SAILINGS,o.stat)?o.target:0),0);
}
export function timetable(job,radio,tightPlan=false){
  const adjustment=(radio&&VEHICLES[job.vehicle]?.emergencyPriority?SERVICE.radioSeconds:0)-(tightPlan?SERVICE.planAdvance:0);
  return adjustment?job.runs.map(run=>({...run,due:run.due+adjustment})):job.runs;
}
// District timetables use elapsed shift seconds. Freight for each sailing shares its closing time.
export const TRAM={width:1.72,length:7.6,stop:13,approach:3,maxSpeed:5,accel:2.6};
// Northbound coaches stop with their front door opposite the shelter.
export const FAIR={group:3,lead:8,stop:12.35,door:.66,doorTime:.42};
export const CONTRACTS = {
  schoolRun: {
    district:'garden', seed:107, vehicle:'schoolbus', duration:90, goal:21, fee:8, density:.34, tier:0, turns:true, pedestrians:true,
    objectives:[{stat:'onSchedule',target:2},{stat:'pupils',target:3}],
    runs:[{at:3,due:25,direction:0,turn:0},{at:29,due:51,direction:2,turn:0},{at:55,due:77,direction:0,turn:0}]
  },
  dockRun: {
    district:'harbor', seed:28, vehicle:'truck', duration:105, goal:29, fee:12, density:.39, tier:1, turns:true,
    objectives:[{stat:'gullCargo',target:2},{stat:'waveCargo',target:2}],
    runs:[{at:3,due:34,direction:3,turn:0,sailing:'gullCargo',bay:0},{at:9,due:34,direction:0,turn:1,sailing:'gullCargo',bay:1},{at:15,due:34,direction:2,turn:2,sailing:'gullCargo',bay:2},
          {at:48,due:80,direction:2,turn:2,sailing:'waveCargo',bay:0},{at:55,due:80,direction:3,turn:0,sailing:'waveCargo',bay:1},{at:62,due:80,direction:0,turn:1,sailing:'waveCargo',bay:2}]
  },
  nightRun: {
    district:'garden',seed:317,vehicle:'ambulance',duration:105,goal:30,fee:16,density:.39,tier:1,turns:true,
    objectives:[{stat:'onSchedule',target:4}],
    runs:[
      {at:5,due:25,direction:3,turn:2,vehicle:'ambulance'},
      {at:10,due:32,direction:0,turn:0,vehicle:'firetruck'},
      {at:38,due:58,direction:1,turn:1,vehicle:'police'},
      {at:42,due:60,direction:2,turn:0,vehicle:'ambulance'},
      {at:74,due:96,direction:0,turn:2,vehicle:'firetruck'}
    ]
  },
  tramRun:{
    district:'harbor',seed:714,vehicle:'tram',duration:130,goal:40,fee:28,density:.39,tier:1,turns:true,
    objectives:[{stat:'onSchedule',target:3},{stat:'alongside',target:6}],
    runs:[{at:6,due:25,direction:0},{at:36,due:55,direction:2},{at:66,due:85,direction:0},{at:96,due:115,direction:2}]
  },
  fairRun:{
    district:'fair',seed:183,vehicle:'tourist',duration:136,goal:36,fee:36,density:.36,tier:1,turns:true,
    objectives:[{stat:'onSchedule',target:3}],
    runs:[{at:8,due:33,direction:2,turn:0},{at:41,due:66,direction:3,turn:1},
          {at:74,due:99,direction:1,turn:2},{at:107,due:132,direction:2,turn:0}]
  }
};
// A returning client singles out one run, then two on opposite halves of the timetable.
export function districtJob(id,signedBefore=0){
  const job=Object.hasOwn(CONTRACTS,id)?CONTRACTS[id]:null;
  if(!job||!signedBefore)return job;
  const count=signedBefore>=3?2:1,first=signedBefore%job.runs.length;
  const second=(first+Math.ceil(job.runs.length/2))%job.runs.length;
  const runs=job.runs.map((r,i)=>{
    if(i!==first&&(count===1||i!==second))return r;
    // A ship has one shared departure time for all three containers.
    return {...r,required:true,due:r.sailing?r.due:r.due-2};
  });
  // Release the cross traffic ahead of the second star, before the fair starts its pedestrian escort.
  const last=runs[Math.max(first,second)];
  const crossTraffic=signedBefore>=5?{at:last.at-8-(id==='fairRun'?FAIR.lead:0),direction:(last.direction+(signedBefore%2?3:1))%4}:null;
  return {...job,runs,crossTraffic,goal:job.goal+2*count,fee:job.fee+6*count,
    objectives:[...job.objectives,{stat:'requiredRuns',target:count}]};
}
export const EVENTS = ['broken', 'works', 'turn', 'surge', 'wave', 'delivery'];
export const TRAINING = [
  { id:'board', branch:'board', cost:48, requires:[] },
  { id:'radio', branch:'board', cost:96, requires:['board'] },
  { id:'rhythm', branch:'board', cost:80, requires:['board'] },
  { id:'priority', branch:'board', cost:145, requires:['radio','rhythm'] },
  { id:'ledger', branch:'ledger', cost:48, requires:[] },
  { id:'dividend', branch:'ledger', cost:96, requires:['ledger'] },
  { id:'cleanPay', branch:'ledger', cost:84, requires:['ledger'] },
  { id:'volume', branch:'ledger', cost:150, requires:['dividend','cleanPay'] },
  { id:'survey', branch:'survey', cost:42, requires:[] },
  { id:'crew', branch:'survey', cost:88, requires:['survey'] },
  { id:'reserve', branch:'survey', cost:76, requires:['survey'] },
  { id:'tow', branch:'survey', cost:135, requires:['crew','reserve'] },
];
export const DUTY={goal:32,objectives:[{stat:'pedestrians',target:3}]};
export const RUSH={goal:50,objectives:[{stat:'circuits',target:6}]};
export const STREAK=[
  {cars:38,people:5,bonus:6},
  {cars:42,people:6,bonus:12},
  {cars:46,people:7,bonus:18}
];
export const SERVICE = { promotionJobs: ['bridgeFreight','tramRun','fairRun'], promotionTargets: [90, 160, 240], dutySeconds: 120, medalCoins: 2, warningLead: 4, crewSeconds: 3, runnerWarning: 4, radioSeconds: 6, premium: 1, premiumFlow: 2,
  flowRetention: .35, priorityAcceleration: .2, cleanBonus: 8, planBonus: 30, planAdvance: 3, jamSeconds: 3, towSeconds: 3 };
export const RANKS = [0, 150, 420, 900, 1700, 3000];
export const COSMETICS = [{ id: 'classic', cost: 0, color: 0x3a736a }, { id: 'coral', cost: 120, color: 0xce705b }, { id: 'indigo', cost: 240, color: 0x77789c }, { id: 'parade', color: 0x244878 }];
export const MISSIONS = [
  { id: 'cars', stat: 'passed', target: 200, coins: 100, rep: 80 },
  { id: 'flow', stat: 'maxFlow', target: 5, max: true, coins: 120, rep: 100 },
  { id: 'rescue', stat: 'emergencyPassed', target: 5, coins: 90, rep: 80 },
  { id: 'night', stat: 'nights', target: 1, coins: 80, rep: 70 },
  { id: 'rush', stat: 'rushHours', target: 2, coins: 100, rep: 90 },
  { id: 'buses', stat: 'buses', target: 15, coins: 90, rep: 80 },
  { id: 'clean', stat: 'cleanShifts', target: 1, coins: 70, rep: 60 },
];
