import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { HIGHWAY,updateConvoy } from '../src/highway.js';
import { Simulation } from '../src/simulation.js';
import { buildCity,drawPortCrane,sidewalkWalker,vehicleParts,lightPhase,SKY } from '../src/art.js';
import { figureParts, joints, residents, paintUniform } from '../src/figures.js';
import { INTERSECTIONS,SAILINGS,VEHICLES,HOIST_SECONDS } from '../src/config.js';
import {indicator} from '../src/routes.js';
test('all vehicle silhouettes fit the fixed instance pools and have lights',()=>{
  for(const kind of Object.keys(VEHICLES)){const parts=vehicleParts(kind);assert.ok(parts.filter(p=>p.role==='body').length<=55,kind);assert.ok(parts.filter(p=>p.role!=='body').length<=10,kind);assert.ok(parts.some(p=>p.role==='headlight'),kind);for(const p of parts)for(const key of ['x','y','z','sx','sy','sz'])assert.ok(Number.isFinite(p[key])&&(key.length<2||p[key]>0),kind+key);}
});
test('all resident archetypes, road crew and officer have coloured, jointed 3D models',()=>{
  for(const style of ['officer','worker',...residents.keys()]){
    const parts=figureParts(style);
    assert.deepEqual(Object.keys(parts).sort(),Object.keys(joints).sort());
    for(const geo of Object.values(parts)){
      assert.equal(geo.attributes.position.count,geo.attributes.color.count);
      geo.computeBoundingSphere();assert.ok(Number.isFinite(geo.boundingSphere.radius)&&geo.boundingSphere.radius>.05);
    }
    if(style==='officer'){
      const original=parts.body.attributes.color.array.slice();paintUniform(parts,0xcc5439);
      assert.notDeepEqual(original,parts.body.attributes.color.array);
      assert.ok(parts.rightArm.boundingSphere.radius>parts.leftArm.boundingSphere.radius);
    }
  }
});
test('lighting wraps at midnight and remains bounded across the full cycle',()=>{
  assert.deepEqual(lightPhase(0),lightPhase(1));assert.deepEqual(lightPhase(-.25),lightPhase(.75));for(let t=0;t<1;t+=.001){const p=lightPhase(t);assert.ok(p.index>=0&&p.index<SKY.length-1&&p.blend>=0&&p.blend<=1&&p.night>=0&&p.night<=1);}
});
test('turn lamps follow the route, stop after the turn and switch to hazards for breakdowns',()=>{
  const car={id:0,turn:1,s:0,route:{exitS:12}};
  assert.equal(indicator(car,.1),1);
  assert.equal(indicator(car,.5),0);
  car.turn=2;assert.equal(indicator(car,.1),-1);
  car.s=12;assert.equal(indicator(car,.1),0);
  car.broken=2;assert.equal(indicator(car,.1),2);
  assert.equal(vehicleParts('taxi').filter(p=>p.role==='indicator').length,4);
});

test('the preview crane loads and unloads both ships without changing any orders',()=>{
  const game={liveTour:true,orders:[],time:0},cargo=[];
  const view={person(){},instance(batch,x,y,z,w,h,d){
    if(w===1.57&&h===1.16) cargo.push({x,y,z});
  }};
  for(const [phase,positions] of [[0,[18.6,18.6]],[1,[24.8,18.6]],[2,[24.8,24.8]],[3,[24.8,18.6]],[4,[18.6,18.6]]]){
    game.time=(phase+4-.29)*HOIST_SECONDS;cargo.length=0;
    drawPortCrane(view,game);
    assert.deepEqual(cargo.map(c=>c.x),positions);
  }
  assert.deepEqual(game.orders,[]);
});

function clearance(map){
  // Bake the same local transforms as the renderer. Use conservative boxes, including rounded edges.
  const city=new THREE.Group(),solids=[];
  buildCity({city,map,geometry:{},postGrade:3,postSkills:new Set(['board','ledger','radio','dividend','crew','survey']),
    up:new THREE.Vector3(0,1,0),lampPositions:[],sign(){},
    box(parent,...args){return this.mesh(parent,'box',...args);},
    mesh(parent,kind,x,y,z,w,h,d,color,rx=0){
      const o=new THREE.Object3D();o.position.set(x,y,z);o.scale.set(w,h,kind==='plane'?0:d);o.rotation.x=rx;parent.add(o);return o;
    }});
  city.updateMatrixWorld(true);
  city.traverse(o=>{
    if(o.isGroup)return;
    const b=new THREE.Box3(new THREE.Vector3(-.5,-.5,-.5),new THREE.Vector3(.5,.5,.5)).applyMatrix4(o.matrixWorld);
    if(b.max.y>.50&&b.min.y<2.32)solids.push(b);
  });
  return function clear({x,z},radius=.43){
    const hit=solids.find(b=>Math.hypot(Math.max(b.min.x-x,0,x-b.max.x),Math.max(b.min.z-z,0,z-b.max.z))<radius);
    assert.ok(!hit,`${map.id} at ${x},${z} touches ${JSON.stringify(hit)}`);
  }
}

test('both pavements and all four eight-person queues clear the street furniture and school route',()=>{
  for(const map of INTERSECTIONS){
    const game=new Simulation({map,director:false});
    const clear=clearance(map);
    for(let i=0;i<8;i++){
      for(let t=0;t<17;t+=.08)clear(sidewalkWalker(map,i,t));
      for(const d of game.directions)clear(game.queuePoint(d,i));
    }
    if(map.id==='harbor')for(const ship of Object.values(SAILINGS))clear({x:21.67,z:ship.z+3.46});
    game.waitingPeople.fill(8);
    for(const d of game.directions)game.cross(d);
    for(let i=0;i<240;i++){
      game.updatePeople(.05);
      const people=game.people.filter(p=>p.active);
      for(const p of people){
        clear(p,.38);
        for(const q of people)if(p!==q)assert.ok(Math.hypot(p.x-q.x,p.z-q.z)>.72,'pedestrians keep their stride apart');
      }
    }
    if(map.id==='garden'){
      const school=new Simulation({mode:'schoolRun',director:false});school.cross(0);
      for(let i=0;i<600&&school.people.some(p=>p.active);i++){
        school.updatePeople(.05);
        for(const p of school.people)if(p.active)clear(p,.30);
      }
      assert.equal(school.stats.pupils,3);
    }
  }
});

test('reeds stay off the landing and the recovery convoy can exit on either bank',()=>{
  const clear=clearance(HIGHWAY);
  for(let x=13;x<16.3;x+=.2)for(let z=4.2;z<5.7;z+=.2)clear({x,z},.21);
  for(const incident of ['crash','repair'])for(const blocked of [0,2]){
    const game=new Simulation({mode:'highway',incident,director:false}),h=game.highway;
    Object.assign(h,{phase:'draining',blocked});
    for(let i=0;i<324;i++){
      updateConvoy(game,1/60);
      const lead=h.vehicles.at(-1);
      for(const car of h.vehicles){
        const half=car.length/2,end=half+(car===lead?4:0);
        for(let l=-half;l<=end;l+=.2)
          clear({x:car.x+l*car.dx,z:car.z+l*car.dz},.86);
      }
    }
  }
});
