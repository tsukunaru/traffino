import { BALANCE as B } from '../src/config.js';
export function playBot(game,stopWhen=()=>false) {
  let pedUntil=0,pedRequested=false;
  for(let frame=0;frame<60*(Number.isFinite(game.duration)?game.duration+40:720)&&game.running&&!stopWhen(game);frame++) {
    if(game.tutorial===0)game.command({type:'toggle',direction:0});
    if(game.tutorial===1&&game.stats.passed>0)game.command({type:'toggle',direction:0});
    if(game.tutorial===2)game.command({type:'toggle',direction:1});
    if(game.tutorial>=4&&frame%12===0) {
      if(game.mode==='fairRun'&&game.waitingPeople[0])game.command({type:'pedestrian',direction:0});
      if(game.escort){game.tick();continue;}
      if(game.tram?.phase==='calling')game.command({type:'tram'});
      if(game.tram?.release){game.tick();continue;}
      const detour=game.detourOption();
      if(detour)game.command({type:'detour',direction:detour.car.serial});
      if(game.vehicles.some(v=>v.active&&!v.committed&&v.runnerAt!==null))game.command({type:'stopAll'});
      const wanted=[false,false,false,false];
      const crossing=game.vehicles.filter(v=>v.active&&v.committed&&v.s<v.route.exitS+v.length/2+1);
      const candidates=game.vehicles.filter(v=>v.active&&!v.committed);
      if(game.time>=pedUntil) {
        const school=game.mode==='schoolRun'&&game.pedestrianHead[0]<3;
        if((school||game.level?.objectives?.some(o=>o.stat==='pedestrians')&&game.stats.pedestrians<3)&&Math.max(...game.waitingPeople)>=3&&game.queues.every(q=>q.count<2))pedRequested=true;
        if(pedRequested) {
          if(!game.vehicles.some(v=>v.active&&v.committed)){for(let d=0;d<4;d++)game.command({type:'pedestrian',direction:d});pedUntil=game.time+8;pedRequested=false;}
        } else {
          const priority=game.queues.map((q,i)=>({i,weight:q.jam*32+(game.mode==='fairRun'&&game.lanes[i].some(v=>v.active&&!v.committed&&v.order?.status==='enroute')?12:0)+q.length*2+q.longest+(['surge','delivery'].includes(game.event?.kind)&&game.event.phase==='active'&&game.event.direction===i?10:0)})).sort((a,b)=>b.weight-a.weight);
          const reserved=[...crossing];
          for(const {i} of priority) {
            const incoming=candidates.filter(v=>v.direction===i&&v.s>v.route.entry-7);
            if(incoming.length&&!incoming.some(v=>reserved.some(other=>other.direction!==i&&game.conflicts[v.route.id][other.route.id]))){
              wanted[i]=true;reserved.push(...incoming);
            }
          }
        }
      }
      for(let d=0;d<4;d++)if(wanted[d]!==game.signals[d])game.command({type:'toggle',direction:d});
    }
    game.tick();
  }
  return game.stats;
}

