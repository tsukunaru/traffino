import { BALANCE as B } from './config.js';

const capacity=Math.round(5/B.step);

// Actors are pooled by the simulation. Keep their pose, not their live object.
// Route geometry is immutable and shared across the five-second window.
function captureActive(source,target) {
  let n=0;
  for(const actor of source)if(actor.active){
    const pose=target[n++]??={};
    Object.assign(pose,actor);
    if(actor.order)pose.order={...actor.order};
  }
  target.length=n;
}

export class IncidentReplay {
  frames=[];
  cursor=0;
  playing=false;

  capture(game){
    // Share static map data and read-only simulation queries with the renderer.
    const f=this.frames[this.cursor]??=Object.assign(Object.create(game),{
      recorded:true,vehicles:[],people:[],queues:[{},{},{},{}],
      signals:[],waitingPeople:[],pedestrianHead:[],highway:null,tram:null,orders:[],event:null
    });
    this.cursor=(this.cursor+1)%capacity;
    f.time=game.time;f.elapsed=game.elapsed;f.timeOfDay=game.timeOfDay;
    for(let d=0;d<4;d++){
      f.signals[d]=game.signals[d];
      f.waitingPeople[d]=game.waitingPeople[d];
      f.pedestrianHead[d]=game.pedestrianHead[d];
      Object.assign(f.queues[d],game.queues[d]);
    }
    captureActive(game.vehicles,f.vehicles);
    captureActive(game.people,f.people);
    f.renderVehicles=f.vehicles;
    if(game.highway){
      f.highway={...game.highway,vehicles:game.highway.vehicles.map(v=>({...v}))};
      f.renderVehicles=f.vehicles.concat(f.highway.vehicles);
    }
    if(game.tram)f.tram={...game.tram};
    if(game.orders)for(const [i,order] of game.orders.entries())f.orders[i]={...order};
    f.event=game.event?{...game.event}:null;
  }

  finish(game){
    this.frames=this.frames.slice(this.cursor).concat(this.frames.slice(0,this.cursor),game);
    this.last=this.frames.length-1;
    this.seek(this.last);
    return this;
  }

  get frame(){return this.frames[Math.floor(this.cursor)];}
  seek(index){
    if(!Number.isFinite(index))return;
    this.playing=false;
    this.cursor=Math.max(0,Math.min(index,this.last));
  }
  toggle(){
    if(this.cursor===this.last)this.seek(0);
    this.playing=!this.playing;
  }
  advance(seconds){
    if(!this.playing)return;
    this.cursor+=seconds*.65/B.step;
    if(this.cursor>=this.last)this.seek(this.last);
  }
}
