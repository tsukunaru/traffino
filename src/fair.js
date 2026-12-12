import * as THREE from 'three';

const berry=0xbb344e, crimson=0xe4514b, petrol=0x25626d, gold=0xf6af32, ivory=0xffefc6;
const paints=[crimson,0x33b2a1,gold,0x618fc1,0xcd577a];
const hub=8.74,radius=5.96,step=Math.PI/5;

export function buildFair(v,g){
  const wheel=new THREE.Group();
  wheel.position.set(-18.12,0,-18.74);wheel.rotation.y=.32;
  g.add(wheel);wheel.updateMatrix();v.wheelBase=wheel.matrix;v.wheelPosition=wheel.position;
  const frame=(...args)=>v.box(wheel,...args);
  frame(0,.39,0,9.3,.24,4.1,petrol);
  frame(0,.55,0,9.42,.12,4.22,ivory);
  for(const z of [-1.4,1.4]){
    for(const side of [-1,1]){
      frame(side*3.5,.9,z,.92,.75,.9,berry);
      frame(side*3.5,1.28,z,.98,.14,.95,gold);
      frame(side*1.75,4.94,z,.44,8.48,.46,petrol).rotation.z=side*.43;
      frame(side*1.75,4.94,z+.25,.13,8.37,.06,ivory).rotation.z=side*.43;
    }
    frame(0,3.8,z,4.45,.22,.33,petrol);
    frame(0,5.1,z,3.32,.2,.29,petrol);
    v.mesh(wheel,'cylinder',0,hub,z,1.72,.44,1.72,petrol,Math.PI/2);
    v.mesh(wheel,'cylinder',0,hub,z+Math.sign(z)*.25,1.39,.18,1.39,gold,Math.PI/2);
  }
  v.mesh(wheel,'cylinder',0,hub,0,.68,3.95,.68,berry,Math.PI/2);
  for(let i=0;i<5;i++){
    const a=step*i*2;
    frame(Math.sin(a)*.26,hub+Math.cos(a)*.26,1.8,.22,.66,.095,ivory).rotation.z=-a;
  }
  // Three lit fairground counters. The striped eaves overhang the serving ledge.
  for(const [x,ink,title] of [[-22.66,berry,'POP'],[-18.12,petrol,'★'],[-13.58,0xb35967,'ICE']]){
    const shop=new THREE.Group();shop.position.set(x,0,-10.65);g.add(shop);
    const box=(...args)=>v.box(shop,...args);
    box(0,.4,0,3.88,.27,2.52,ivory);
    box(0,1.07,0,3.57,1.13,2.12,ink);
    box(0,1.65,.18,3.83,.18,2.48,ivory);
    box(0,2.29,-1.02,3.48,1.16,.11,petrol);
    for(const side of [-1,1])box(side*1.68,2.33,.83,.16,1.63,.16,gold);
    for(let i=0;i<9;i++){
      const c=i%2?ivory:ink,dx=(i-4)*.437;
      box(dx,3.22,.13,.442,.17,2.81,c,.19);
      box(dx,2.84,1.48,.445,.34,.15,c);
      v.mesh(shop,'sphere',dx,2.67,1.48,.43,.22,.15,c);
      box(dx,1.02,1.08,.24,.68,.054,c);
      if(i%2)v.mesh(shop,'sphere',dx,2.57,.96,.16,.19,.16,ivory).material=v.lampMaterial;
    }
    box(0,3.72,.23,2.2,1.17,.23,ivory);
    box(0,3.72,.36,2.06,1.03,.12,ink);
    v.sign(shop,title,0,3.72,.43,1.91,.91,'#ffec9c');
    for(let i=0;i<5;i++){
      const px=(i-2)*.55,pz=.72-i%2*.4;
      v.mesh(shop,'cylinder',px,1.94,pz,.34,.41,.34,i%2?gold:berry);
      for(const s of [-1,1])v.mesh(shop,'sphere',px+s*.078,2.17,pz,.24,.22,.28,title==='ICE'?paints[i]:ivory);
    }
  }

  // Big top with alternating canvas gores and a scalloped valance.
  const tent=new THREE.Group();
  tent.position.set(16.6,0,-18.68);tent.rotation.y=-.22;g.add(tent);
  const round=(...args)=>v.mesh(tent,'cylinder',...args);
  round(0,.41,0,10.96,.29,10.96,petrol);
  round(0,.61,0,10.83,.18,10.83,ivory);
  v.geometry.canvasGore??=new THREE.ConeGeometry(.5,1,3,1,true,0,Math.PI/8);
  round(0,2.2,0,9.7,3.22,9.7,berry);
  for(let i=0;i<16;i++){
    const a=i*Math.PI/8,b=a+Math.PI/16,dx=Math.sin(b),dz=Math.cos(b),c=i%2?ivory:crimson;
    v.mesh(tent,'canvasGore',0,6.14,0,11.43,4.42,11.43,c).rotation.y=a;
    v.box(tent,dx*5.59,3.77,dz*5.59,2.27,.39,.19,c).rotation.y=b;
    v.mesh(tent,'sphere',dx*5.59,3.55,dz*5.59,2.21,.86,.27,c).rotation.y=b;
    if(i>0&&i<15)v.box(tent,dx*4.86,2.17,dz*4.86,1.98,2.95,.18,c).rotation.y=b;
    v.mesh(tent,'sphere',dx*5.76,3.71,dz*5.76,.21,.23,.21,gold).material=v.lampMaterial;
    round(Math.sin(a)*5.35,2.28,Math.cos(a)*5.35,.117,3.45,.117,gold);
  }
  v.box(tent,0,2.07,5.01,3.52,2.94,.18,0x402c4b);
  for(const side of [-1,1]){
    v.box(tent,side*1.34,2,5.17,.76,2.92,.14,berry).rotation.z=side*.24;
    v.box(tent,side*1.36,1.69,5.27,.83,.24,.14,gold);
  }
  v.box(tent,0,4.21,5.58,3.82,1.2,.36,gold);
  v.box(tent,0,4.21,5.81,3.59,1,.13,petrol);
  v.sign(tent,'★ ★ ★',0,4.19,5.89,3.5,1.03,'#ffdc67');
  round(0,8.85,0,.12,2.36,.12,petrol);
  v.mesh(tent,'sphere',0,8.23,0,.76,.76,.76,gold);
  v.mesh(tent,'sphere',0,10.1,0,.29,.29,.29,gold);
  for(let i=0;i<7;i++)v.box(tent,.18+i*.314,9.42,Math.sin(i)*.163,.348,1.1-i*.14,.12,crimson).rotation.y=-Math.cos(i)*.45;

  // Flush paving at the coach door and a tactile line on the platform.
  for(let i=0;i<9;i++){
    v.box(g,4.22,.338,-10.65-i*.584,.33,.017,.531,gold);
    for(const dx of [-.074,.074])for(const dz of [-.14,0,.14])
      v.mesh(g,'sphere',4.22+dx,.354,-10.65-i*.584+dz,.065,.044,.065,ivory);
  }
  for(const [x,z] of [[-24.95,-10.53],[22.75,-10.34]]){
    v.mesh(g,'cylinder',x,.63,z,.58,.67,.58,petrol);
    for(let i=0;i<5;i++){
      const a=i*2.4,r=i===4?0:.64,h=i===4?3.9:2.84+.24*(i%2);
      const tether=v.box(g,x,.91,z,.029,h,.029,ivory);
      const dx=r*Math.sin(a),dz=r*Math.cos(a);
      tether.position.set(x+dx*.5,.92+h*.5,z+dz*.5);
      tether.quaternion.setFromUnitVectors(v.up,new THREE.Vector3(dx,h,dz).normalize());
      v.mesh(g,'sphere',x+dx,.94+h,z+dz,.87,1.08,.87,paints[i]);
      v.mesh(g,'sphere',x+dx+.14,1.15+h,z+dz+.383,.125,.18,.08,ivory);
    }
  }
  // Drooping strings between the tent forecourt and the edge of the boardwalk.
  for(const [x,end,z] of [[11.36,23.35,-11.35],[-24.55,-11.87,-8.37]]){
    for(const post of [x,end]){
      v.mesh(g,'cylinder',post,2.37,z,.11,4.22,.11,petrol);
      v.mesh(g,'sphere',post,4.52,z,.29,.31,.29,gold);
    }
    const dx=(end-x)/16;
    for(let i=0;i<16;i++){
      const y=4.37-Math.sin(i*Math.PI/16)*.96,next=4.37-Math.sin((i+1)*Math.PI/16)*.96;
      v.box(g,x+(i+.5)*dx,(y+next)/2,z,dx+.034,.038,.038,petrol).rotation.z=Math.atan2(next-y,dx);
      v.mesh(g,'sphere',x+i*dx,y-.134,z,.21,.26,.21,ivory).material=v.lampMaterial;
      v.mesh(g,'cone',x+(i+.5)*dx,(y+next)/2-.265,z,.57,.53,.072,paints[i%5],Math.PI);
    }
  }
}

export function animateFair(v,time,night){
  const base=v.wheelBase;
  const box=(x,y,z,w,h,d,c,roll=0,light=false)=>v.instance(light?v.lights:v.cars,x,hub+y,z,w,h,d,c,0,0,roll,base);
  const twoPi=Math.PI*2;
  const glow=(x,y,z,size,color,matrix)=>v.instance(v.lightPools,x,y,z,size,size,1,color,0,0,0,matrix);
  if(night>.06){
    for(const x of [-22.66,-18.12,-13.58]){
      glow(x,3.54,-10.21,4.27,0xffbd52);
      v.instance(v.lightPools,x,.34,-8.51,5,4,1,0xffbd52,-Math.PI/2);
    }
    glow(15.29,4.05,-12.86,5.9,0xffab4c);
    glow(0,hub,1.98,4.91,0xff972d,base);
    v.instance(v.lightPools,4.93,.36,-12.84,4.16,6.51,1,0xfabc64,-Math.PI/2);
  }
  for(let i=0;i<10;i++){
    const a=i*step+time*twoPi/43,dx=Math.cos(a),dy=Math.sin(a);
    const x=dx*radius,y=dy*radius,c=paints[i%paints.length];
    if(night>.06)glow(x,y,1.19,2.3,0xffb936,base);
    for(const side of [-1,1]){
      const z=side*1.05;
      box(x*.5,y*.5,z,radius,.14,.16,ivory,a);
      box(x*.49,y*.49,z+side*.086,radius*.75,.053,.04,gold,a);
      for(let j=0;j<3;j++){
        const mid=a+(j+.5)*step/3,r=radius*Math.cos(step/6),t=mid+Math.PI/2;
        box(r*Math.cos(mid),r*Math.sin(mid),z,1.29,.19,.19,crimson,t);
        const bright=night>.28;
        box(r*Math.cos(mid),r*Math.sin(mid),z+side*.1,bright?.39:.17,.17,.08,bright&&j===0?0xffbd3d:ivory,t,true);
      }
      const b=a+step/2;
      box(Math.cos(b)*3.76,Math.sin(b)*3.76,z,2.5,.085,.081,petrol,b+Math.PI/2);
    }
    // The gondola pivots on the axle, so the floor remains level as the rim rotates.
    box(x,y,0,.13,.13,2.28,gold);
    box(x,y-.22,0,.17,.48,.16,petrol);
    box(x,y-.47,0,1.62,.17,1.48,c);
    box(x,y-.582,0,1.51,.086,1.41,ivory);
    box(x,y-1.6,0,1.48,.55,1.31,c);
    box(x,y-1.31,0,1.54,.12,1.36,gold);
    box(x,y-1.91,0,1.23,.12,1.12,petrol);
    for(const sx of [-1,1])for(const sz of [-1,1])box(x+sx*.65,y-.93,sz*.59,.093,.82,.093,ivory);
    for(const side of [-1,1]){
      box(x,y-.966,side*.56,1.27,.68,.07,0x3c6171);
      box(x+side*.63,y-.966,0,.07,.68,1.13,0x53808b);
      if(night>.35)box(x+.19,y-.705,side*.608,.58,.064,.04,0xffdb80,0,true);
      box(x-.22,y-.963,side*.61,.081,.67,.05,ivory);
      box(x+.32,y-.82,side*.612,.32,.073,.037,0x99d1cb,-.66);
    }
  }
}
