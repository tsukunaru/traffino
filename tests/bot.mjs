export function playBot(game,stopWhen=()=>false,{pedestrianGoal,decisionTicks=12}={}) {
  // The browser may have advanced several ticks before the driver takes over.
  const firstTick=Math.round(game.time*60);
  let pedUntil=0,pedRequested=false;
  const people=game.assignment.objectives?.find(o=>o.stat==='pedestrians')?.target??0;
  for(let frame=0;frame<60*(Number.isFinite(game.duration)?game.duration+40:720)&&game.running&&!stopWhen(game);frame++) {
    if(game.tutorial===0)game.command({type:'toggle',direction:0});
    if(game.tutorial===1&&game.stats.passed>0)game.command({type:'toggle',direction:0});
    if(game.tutorial===2)game.command({type:'toggle',direction:1});
    if(game.tutorial>=4&&(frame+firstTick)%decisionTicks===0) {
      if(game.mode==='fairRun'&&game.waitingPeople[0])game.command({type:'pedestrian',direction:0});
      if(game.escort){game.tick();continue;}
      if(game.tram?.phase==='calling')game.command({type:'tram'});
      if(game.tram?.release){game.tick();continue;}
      const detour=game.detourOption();
      if(detour)game.command({type:'detour',direction:detour.car.serial});
      if(game.vehicles.some(v=>v.active&&!v.committed&&v.runnerAt!==null))game.command({type:'stopAll'});
      // The freight bonus needs a third container on one ship. Give the indicated truck a clear approach.
      const cargo=game.tightPlan&&game.mode==='dockRun'&&game.waitingFreight;
      if(cargo){game.command({type:'direct',direction:cargo.order.direction});game.tick();continue;}
      const wanted=[false,false,false,false];
      const crossing=game.vehicles.filter(v=>v.active&&v.committed&&v.s<v.route.exitS+v.length/2+1);
      const candidates=game.vehicles.filter(v=>v.active&&!v.committed);
      if(game.time>=pedUntil) {
        const school=game.mode==='schoolRun'&&game.pedestrianHead[0]<3;
        const needed=(pedestrianGoal?.(game.duty.number)??people)-game.dutyRecord().pedestrians;
        if(!game.platoon&&(school||needed>0&&game.waitingPeople.reduce((sum,n)=>sum+n,0)>=needed)&&game.queues.every(q=>q.count<2))pedRequested=true;
        // A queue can turn critical while the last vehicles are clearing for a pedestrian phase.
        if(pedRequested&&game.queues.some(q=>q.jam>0))pedRequested=false;
        if(pedRequested) {
          if(!game.vehicles.some(v=>v.active&&v.committed)){for(let d=0;d<4;d++)game.command({type:'pedestrian',direction:d});pedUntil=game.time+8;pedRequested=false;}
        } else {
          const priority=game.queues.map((q,i)=>({i,weight:q.jam*32+(game.platoon?.direction===i?6:0)+(game.mode==='fairRun'&&game.lanes[i].some(v=>v.active&&!v.committed&&v.order?.status==='enroute')?12:0)+q.length*2+q.longest+(['surge','delivery'].includes(game.event?.kind)&&game.event.phase==='active'&&game.event.direction===i?10:0)})).sort((a,b)=>b.weight-a.weight);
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

