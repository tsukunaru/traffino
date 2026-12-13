import * as THREE from 'three';
import { buildFair, animateFair } from './fair.js';
import { rotate } from './routes.js';
import { TRAM, FAIR, VEHICLES, SERVICE, SCHOOL_PATH, SAILINGS, HOIST_SECONDS } from './config.js';

export const PALETTE={cream:0xffe7b0,stone:0xe8cfa4,road:0x656974,ink:0x333c50,glass:0x476674,coral:0xde7058,mint:0x72b8ac,yellow:0xebbc55,lime:0xb8bd67,plum:0x785463,white:0xfff3d2};
// Eight keyframes, with the final midnight repeating the first for a seamless day.
export const OFFICER_POST={x:5.65,z:5.70};
export const SKY=[
  [0,0x252d53,0x77779c,0x99bcff,.65], [.18,0x586589,0xcaa398,0xf8bb8d,.85],
  [.25,0xd9cab0,0xffedcf,0xffd396,2.4], [.42,0xafd6dd,0xffecd1,0xffefc9,3.0],
  [.61,0xd2dbc2,0xffe6be,0xffdea6,2.6], [.73,0xbe889d,0xffcea0,0xffac70,1.8],
  [.83,0x60658f,0xd097aa,0xb0bbff,.8], [1,0x252d53,0x77779c,0x99bcff,.65]
];
export function lightPhase(time,out={}) {
  const t=((time%1)+1)%1;let i=0;while(i<SKY.length-2&&t>SKY[i+1][0])i++;
  out.index=i;out.blend=(t-SKY[i][0])/(SKY[i+1][0]-SKY[i][0]);out.night=Math.max(0,Math.min(1,Math.max((.25-t)/.075,(t-.72)/.11)));return out;
}

// Battery streetcar with two driving cabs, glazed folding doors and roof vents.
export function tramParts(){
  const parts=[],red=0xc74a35,cream=0xffe6af,ink=0x293d49,brass=0xe6a348,glass=0x335369;
  const box=(x,y,z,sx,sy,sz,color,rx=0,rz=0,lit=false)=>parts.push({x,y,z,sx,sy,sz,color,rx,rz,lit});
  box(0,.52,0,1.44,.32,7.36,ink);
  box(0,.94,0,TRAM.width,.78,TRAM.length,red);
  box(0,1.33,0,1.68,.16,7.53,cream);
  box(0,2.29,0,1.68,.16,7.53,cream);
  box(0,1.42,0,1.46,.06,7.35,0x684639);
  box(0,1.26,0,1.75,.09,7.6,brass);
  box(0,2.4,0,1.76,.13,7.56,red);
  box(0,2.51,0,1.68,.17,7.48,cream);
  box(0,2.62,0,1.28,.13,5.92,0xb5b7ad);
  for(const s of [-1,1]){
    box(0,.67,s*3.79,1.52,.17,.13,ink);
    box(0,1.87,s*3.77,.062,.84,.05,ink);
    box(0,2.17,s*3.77,1.43,.1,.045,glass);
    box(0,1.45,s*3.77,1.44,.095,.044,ink);
    box(0,1.53,s*3.59,1.22,.15,.23,ink);
    for(const x of [-.35,.35]){
      box(x*2.15,1.84,s*3.7,.14,.95,.15,cream);
      box(x*1.52,.94,s*3.81,.22,.21,.08,ink);
      box(x*1.52,.94,s*3.86,.15,.145,.038,s>0?0xffefb5:0xff8065,0,0,true);
    }
    box(0,2.36,s*3.835,.59,.48,.12,ink);
    box(0,2.51,s*3.906,.23,.05,.024,0xffd26c,0,0,true);
    box(0,2.35,s*3.906,.055,.34,.024,0xffd26c,0,-.48*s,true);
    box(0,2.75,s*1.86,1.1,.19,1.47,0xe5d6b3);
    for(let i=-3;i<=3;i++)box(0,2.86,s*1.86+.15*i,.85,.042,.075,0x56646c);
    box(0,.5,s*2.35,1.39,.38,1.58,ink);
    for(let i=-2;i<=2;i++){
      const z=i*.82;
      box(s*.79,1.82,z+.41,.11,.86,.084,cream);
      box(s*.79,2.13,z,.094,.14,.78,glass);
      box(s*.79,1.47,z,.092,.12,.78,ink);
      box(s*.47,1.51,z-.29,.46,.39,.09,0x774231);
    }
    box(s*.79,1.82,-2.05,.11,.86,.084,cream);
    box(s*.66,2.11,0,.035,.035,4.02,brass);
    box(s*.38,1.81,2.02,.049,.89,.049,brass);
    box(s*.38,1.81,-2.02,.049,.89,.049,brass);
    box(s*.86,.78,0,.032,.076,7.18,cream);
    for(const end of [-1,1]){
      box(s*.86,1.44,end*2.67,.04,1.66,1.03,ink);
      for(const gap of [-.231,.231]){
        box(s*.89,1.45,end*2.67+gap,.035,1.53,.421,brass);
        box(s*.915,1.73,end*2.67+gap,.027,.91,.32,glass);
      }
      box(s*.85,1.82,end*3.46,.04,.77,.41,glass);
      box(s*.87,1.83,end*3.47,.018,.65,.27,0x638795);
    }
  }
  box(0,2.72,0,1.11,.16,1.62,red);
  box(0,2.82,-.5,.76,.045,.15,cream);
  box(0,2.82,.04,.16,.045,1.12,cream);
  parts.at(-1).yaw=-.48;
  return parts;
}

export function drawTram(v,game){
  const t=game.tram,extent=game.map.extent,call=t.phase==='calling';
  for(const side of [-1,1]){
    v.instance(v.cars,side*.57,.216,0,.16,.026,extent*2,0x383c46);
    v.instance(v.cars,side*.57,.235,0,.075,.016,extent*2,0xb7bdbe);
    for(const end of [-1,1]){
      for(let i=0;i<5;i++)v.instance(v.lights,side*.72,.244,end*(8.55+i*.35),.075,.026,.18,t.release?0x70eeae:0xffbe54);
    }
  }
  const root=v.carRoot;
  root.position.set(0,0,t.z);root.rotation.set(0,0,0);root.scale.set(1,1,1);root.updateMatrix();
  const base=root.matrix;
  for(const p of v.dutyModels.tram){
    const lens=p.lit&&p.y<1;
    const color=lens&&(t.direction===2)?(p.z>0?0xff8065:0xffefb5):p.color;
    v.instance(p.lit?v.lights:v.cars,p.x,p.y,p.z,p.sx,p.sy,p.sz,color,p.rx,p.yaw??0,p.rz,base);
  }
  for(const side of [-1,1])for(const end of [-1,1])for(const axle of [-.46,.46]){
    v.instance(v.wheels,side*.57,.47,end*2.35+axle,.46,.17,.46,0x36404b,t.z/.23,0,Math.PI/2,base);
  }
  v.instance(v.fumes,0,.25,0,3.8,11,1,0x211c28,-Math.PI/2,0,0,base);
  if(call&&v.controlling){
    const y=3.85+(v.reducedMotion?0:Math.sin(game.time*4)*.16);
    for(const side of [-1,1])v.instance(v.lights,side*.43,y,0,1.21,.34,.34,0xffcd46,0,0,side*.65,base);
  }
  const sign=t.direction===0?1:-1;
  v.person(0,t.z+sign*3.27,20,game.time,false,t.direction===0?0:Math.PI,'ride');
  for(const seat of [-2,-1,1,2]){
    const side=seat%2?1:-1;
    v.person(side*.43,t.z+seat*.82,40+seat+t.trip*7,game.time,false,side*1.35,'ride');
  }
}

export function vehicleParts(kind,onDuty=false) {
  const v=VEHICLES[kind],w=v.width,l=v.length,p=[],big=v.bus||['truck','van','ambulance','firetruck','garbage'].includes(kind);
  const part=(x,y,z,sx,sy,sz,color,role='body')=>p.push({x,y,z,sx,sy,sz,color,role});
  const c=kind==='ambulance'?PALETTE.white:v.color;
  const coach=kind==='tourist'&&onDuty;
  part(coach?.24:0,.54,0,coach?1.12:w,.58,l*.95,c);p.at(-1).shape='chassis';part(0,.27,0,w*.81,.15,l*.76,PALETTE.ink);
  if(coach){
    // Leave a stairwell and space for both doors to fold inwards.
    for(const [z,length] of [[-1.08,2.4],[1.74,1.08]]){
      part(-.55,.59,z,.46,.49,length,c);
      part(-.55,.82,z,.46,.14,length,PALETTE.ink);
    }
    const {cream,ink}=PALETTE,trim=0xe6a43b;
    part(0,2.38,0,w,.17,4.62,cream);
    part(0,2.49,0,w*.84,.085,4.1,c);
    part(.23,.82,0,1.09,.14,4.65,ink);
    part(0,1.23,2.18,1.45,.12,.25,ink);
    part(.35,1.34,2.02,.37,.075,.22,ink);
    for(const s of [-1,1]){
      const x=s*.76;
      part(x,2.24,0,.074,.21,4.64,c);
      part(x,2.13,0,.081,.052,4.64,trim);
      for(const z of [-2.27,-1.45,-.66,.08,1.24,2.22])part(x,1.49,z,.092,1.38,.08,cream);
      part(x,1.06,-1.12,.093,.48,2.39,c);
      part(x,1.06,1.77,.093,.48,1,c);
      part(x,1.31,-1.12,.11,.08,2.39,trim);
      part(x,1.31,1.77,.11,.08,1,trim);
      part(0,1.02,s*2.28,1.48,.33,.06,c);
      part(0,2.155,s*2.27,1.48,.29,.11,ink);
      for(let j=0;j<5;j++)part(.15*(j-2),2.16,s*2.34,.075,.12,.02,trim);
      part(s*.81,.82,-1.1,.059,.089,2.45,cream);
      const leaf=FAIR.door+s*.27;
      for(const [x,y,z,sy,sz,color] of [[-.8,1.32,leaf,1.94,.54,ink],[-.83,1.46,leaf,1.28,.41,0x537586],[-.85,.644,leaf,.12,.49,trim]]){
        part(x,y,z,.052,sy,sz,color);p.at(-1).hinge=s;
      }
    }
    part(.75,1,FAIR.door,.1,.59,1.09,c);
    part(-.77,.37,FAIR.door,.28,.09,1.04,trim);
    part(-.46,.59,FAIR.door,.33,.11,1.04,ink);
    for(let i=0;i<3;i++)part(-.38,1.14,-.6-i*.78,.54,.42,.12,0x6a3641);
  }else if(v.bus){
    part(0,1.17,-.05,w*.97,1.13,l*.94,c);part(0,1.78,-.06,w,.16,l*.91,PALETTE.cream);
    part(0,1.28,l*.465,w*.80,.64,.04,PALETTE.glass);
    for(const side of [-1,1])for(let i=0;i<5;i++)part(side*w*.493,1.35,-l*.35+i*l*.165,.04,.58,l*.13,PALETTE.glass);
    part(w*.5,.89,l*.29,.04,1.17,.55,PALETTE.ink);part(w*.52,1.10,l*.29,.035,.54,.43,PALETTE.glass);
    part(0,.83,l*.48,w*.94,.15,.045,PALETTE.cream);
    part(0,1.58,l*.472,w*.44,.15,.038,PALETTE.ink);
    part(0,1.58,l*.478,w*.30,.055,.034,PALETTE.yellow);
    part(0,1.91,-l*.18,w*.69,.14,l*.23,0xe6d4ad);
    for(let i=0;i<4;i++)part(0,1.988,-l*(.25-i*.048),w*.48,.029,.08,0x829394);
    for(const side of [-1,1])part(side*w*.502,.94,-l*.12,.028,.106,l*.65,PALETTE.cream);
  }else if(big){
    part(0,1.08,l*.26,w*.93,.8,l*.37,c);part(0,1.24,l*.447,w*.79,.43,.04,PALETTE.glass);
    const cargo=kind==='truck'?(onDuty?0x297b7b:0xd5af78):kind==='garbage'?0x689c7d:c;
    part(0,1.16,-l*.19,w*.99,1.10,l*.58,cargo);
    if(onDuty&&kind==='truck')p.at(-1).container=true;
    part(0,1.76,-l*.20,w,.12,l*.60,kind==='firetruck'?0xffeed0:cargo);
    if(onDuty&&kind==='truck')p.at(-1).container=true;
    for(const side of [-1,1])part(side*w*.47,1.24,l*.26,.045,.38,l*.24,PALETTE.glass);
    if(kind==='truck'||kind==='van')for(let i=0;i<3;i++)part(0,.9+i*.23,-l*.485,w*.85,.035,.03,PALETTE.cream);
    if(kind==='ambulance'){
      const teal=0x357f80;
      part(0,1.835,-l*.18,.23,.035,.80,teal);part(0,1.84,-l*.18,.78,.035,.23,teal);
      part(0,1.48,l*.42,w*.89,.065,.30,PALETTE.white);
      for(const side of [-1,1]){
        part(side*w*.505,1.26,-l*.18,.03,.63,.19,teal);part(side*w*.51,1.26,-l*.18,.03,.20,.65,teal);
        part(side*w*.51,.74,0,.03,.11,l*.9,teal);
        part(side*w*.24,1.16,-l*.488,w*.455,.98,.05,0xd7d8bd);
        part(side*w*.24,1.36,-l*.499,w*.34,.32,.045,PALETTE.glass);
        part(side*.095,1.01,-l*.503,.045,.15,.035,PALETTE.ink);
        part(side*w*.21,1.08,l*.454,w*.29,.029,.035,0x354c52);
        for(let i=0;i<3;i++)part(side*w*.508,.86,-l*.41+i*.28,.032,.075,.16,0xe8a854);
      }
      part(0,.39,-l*.52,w*.74,.08,.22,0x849697);
    }
    if(kind==='firetruck'){
      for(const z of [-l*.39,-l*.02])part(0,1.89,z,w*.74,.15,.19,0x465659);
      part(0,1.245,l*.454,.07,.45,.043,c);
      for(const side of [-1,1]){
        for(const z of [-l*.34,-l*.10]){
          part(side*w*.50,1.13,z,.045,.74,l*.20,0x6a8382);
          for(let row=0;row<3;row++)part(side*w*.522,.93+row*.19,z,.035,.033,l*.17,0xc0c8b7);
        }
        part(side*.45,2,-l*.20,.09,.14,l*.54,0x859b9a);
      }
      for(let i=0;i<7;i++)part(0,2.01,-l*.43+i*l*.075,.90,.075,.075,0xb6bfb8);
    }
    if(kind==='garbage')part(0,1.05,-l*.49,w*.7,.65,.14,PALETTE.ink);
  }else{
    part(0,1.035,-l*.055,w*.89,.59,l*.59,0x426575);p[p.length-1].shape='cab';
    part(0,1.344,-l*.061,w*.83,.082,l*.345,c);
    for(const side of [-1,1]){
      part(side*w*.439,1.028,-l*.047,.05,.48,.087,c);
      part(side*w*.44,.817,-l*.057,.05,.055,l*.53,c);
    }
    part(0,.852,l*.32,w*.76,.059,l*.275,c);
    part(0,.836,-l*.39,w*.8,.056,l*.16,c);
    if(kind==='car'||kind==='taxi'){
      for(const side of [-1,1]){
        part(side*w*.35,.68,l*.481,.40,.25,.071,0x495767);
        part(side*w*.35,.69,-l*.481,.40,.23,.071,0x72494b);
        part(side*w*.51,.51,0,.04,.06,l*.38,0x687889);
        part(side*w*.448,.98,-l*.165,.04,.041,.14,PALETTE.cream);
      }
      part(0,.84,-l*.43,w*.65,.044,.055,0xe0cfa6);
    }
    if(kind==='taxi'){
      part(0,1.40,0,.65,.065,.36,PALETTE.ink);part(0,1.52,0,.56,.22,.3,PALETTE.cream);
      for(const side of [-1,1]){
        for(let i=-1;i<=1;i++)part(i*.135,1.52,side*.16,.079,.09,.024,PALETTE.ink);
        for(let i=0;i<6;i++)part(side*w*.512,.61+(i%2)*.118,-l*.18+i*.149,.028,.118,.149,PALETTE.ink);
      }
    }
    if(kind==='police')for(const side of [-1,1]){
      part(side*w*.501,.63,-.04,.035,.28,l*.73,PALETTE.white);
      for(let i=0;i<5;i++)part(side*w*.521,.62+(i%2)*.08,-l*.24+i*.22,.025,.085,.20,0x3e627d);
      part(side*w*.24,.89,l*.32,.065,.028,l*.21,PALETTE.white);
    }
    if(kind==='pizza'){part(0,1.49,-.15,.75,.22,.66,0xf6c45b);part(0,1.61,-.15,.44,.04,.41,0xd2644e);}
    if(kind==='reckless'){part(0,1.1,-l*.44,w*1.04,.11,.29,PALETTE.ink);part(0,.86,l*.32,.19,.03,l*.28,PALETTE.cream);}
  }
  for(const side of [-1,1]){
    part(side*w*.52,big?1.22:1.07,l*(big?.32:.18),.19,.12,.18,c);
    part(side*w*.54,big?1.22:1.07,l*(big?.32:.18)-.055,.15,.08,.083,0xa9cbca);
    if(coach)continue;
    part(side*w*.505,.78,l*.01,.028,.039,l*.66,PALETTE.cream);
    part(side*w*.466,big?1.03:.94,l*.08,.038,.043,.14,PALETTE.ink);
  }
  part(0,.59,l*.502,w*.43,.17,.045,PALETTE.ink);
  for(let i=0;i<2;i++)part(0,.55+i*.068,l*.502+.025,w*.35,.020,.023,0xaab9b4);
  if(!coach)for(const side of [-1,1]){
    part(side*w*.486,.51,l*.28,.052,.089,l*.18,c);
    if(big)part(side*w*.505,.50,l*.23,.14,.08,.55,0x849697);
  }
  part(0,.447,-l*.492,w*.26,.095,.025,PALETTE.cream);
  part(0,.46,l*.48,w*.88,.16,.14,PALETTE.cream);part(0,.44,-l*.48,w*.83,.13,.12,PALETTE.ink);
  for(const side of [-1,1]){
    part(side*w*.30,.68,l*.497,.25,.20,.045,0xffebb4,'headlight');
    part(side*w*.30,.69,-l*.501,.23,.17,.05,0xb54f4b,'brake');
    for(const end of [-1,1])part(side*w*.446,.705,end*l*.493,.137,.14,.12,0xe5a454,'indicator');
  }
  if(onDuty){
    if(kind==='truck')for(const z of [-1.72,-.16])part(0,1.27,z,1.63,1.16,.09,0xe9cf88);
    const roof=kind==='tourist'?2.585:1.91;
    part(0,roof,-.8,.95,.08,.95,0x31444a);p.at(-1).yaw=Math.PI/4;
    part(0,roof+.06,-.8,.71,.05,.71,0xffdc79);p.at(-1).yaw=Math.PI/4;
  }
  if(v.emergencyPriority){
    const roof=big?1.48:1.39,z=big?l*.24:0;
    part(0,roof+.045,z,w*.73,.09,.31,PALETTE.ink);
    for(const side of [-1,1])part(side*w*.236,roof+.15,z,w*.255,.15,.25,side<0?0xff7967:0x8dd9ff,'siren');
  }
  return p;
}

function building(v,parent,x,z,w,h,d,color,shop='',roof='') {
  const g=new THREE.Group();g.position.set(x,.28,z);parent.add(g);const box=(...a)=>v.box(g,...a);
  if(roof==='school'){
    // Recess the entrance behind the hinged doors, leaving room for the last stride.
    const wing=(w-1.88)/2;
    box(0,(h+2.36)/2,0,w,h-2.36,d,color);
    box(0,1.18,-.47,w,2.36,d-.94,color);
    for(const side of [-1,1]){
      const xx=side*(w-wing)/2;
      box(xx,1.18,d/2-.47,wing,2.36,.94,color);
      box(xx,.16,0,wing+.14,.32,d+.22,0xc69d81);
    }
    box(0,.09,d/2-.26,1.88,.18,1.07,PALETTE.stone);
  }else{
    box(0,h/2,0,w,h,d,color);
    box(0,.16,0,w+.22,.32,d+.22,0xc69d81);
  }
  box(0,h+.06,0,w+.45,.28,d+.45,PALETTE.cream);box(0,h+.24,0,w-.42,.16,d-.42,0xcab985);
  if(roof!=='school')for(const side of [-1,1]){box(side*w/2,h+.4,0,.19,.62,d+.25,PALETTE.cream);box(0,h+.4,side*d/2,w,.62,.19,PALETTE.cream);}
  const floors=Math.max(1,Math.floor(h/2.6)),front=d/2+.06;
  // Porcelain courses turn the corners and break up the bare stucco.
  for(const s of [-1,1]){
    for(let i=0;i<Math.floor(h/.56);i++)box(s*(w/2-.16),.31+i*.56,-d/2,.42,.3,.16,PALETTE.stone);
    if(!shop&&roof!=='depot'){
      const xx=s*(w/2-.18);
      box(xx,h*.53,front,.145,h*.94,.135,PALETTE.cream);
      box(xx,.59,front,.255,1.14,.20,PALETTE.stone);
    }
  }
  for(let row=0;row<floors;row++){
    const y=1.65+row*2.5+(shop?.32:0);if(y+.75>h)continue;
    if(row>0&&!shop&&roof!=='school')box(0,row*2.5-.15,0,w+.12,.16,d+.14,PALETTE.cream);
    const cols=shop&&w>6?3:2;
    for(let col=0;col<cols;col++){
      if(!row&&(shop||roof==='depot'))continue;
      const xx=(col-(cols-1)/2)*(w/(cols+.3))*(roof==='school'?1.36:1);
      const ww=cols===3?w*.205:roof==='school'?1.84:w*.25,hh=1.35;
      if(row===0&&col===0&&roof!=='school'){
        box(xx,1.19,front,1.25,2.38,.22,PALETTE.cream);
        box(xx,1.10,front+.12,1.02,2.2,.09,PALETTE.glass);
        box(xx,1.56,front+.184,.74,.92,.055,PALETTE.plum).material=v.quietWindowMaterial;
        box(xx,.56,front+.18,.74,.68,.06,0x356365);
        box(xx+.40,.97,front+.24,.076,.24,.085,brassColor);
        box(xx,.068,front+.36,1.51,.15,.68,PALETTE.stone);
        box(xx,2.4,front+.23,1.62,.13,.55,PALETTE.cream);
        continue;
      }
      box(xx,y,front,ww+.25,hh+.22,.15,PALETTE.cream);box(xx,y,front+.09,ww,hh,.12,PALETTE.plum);
      const win=box(xx-.06,y+.01,front+.16,ww*.78,hh*.86,.03,0x574650);win.material=(row+col)%3?v.windowMaterial:v.quietWindowMaterial;
      box(xx,y-hh/2-.03,front+.2,ww+.38,.16,.33,PALETTE.cream);
      box(xx-.065,y,front+.20,.065,hh*.88,.045,PALETTE.cream);
      box(xx-.065,y+.25,front+.21,ww*.82,.053,.04,PALETTE.cream);
      if(row===1&&col===0&&!shop&&!roof){
        box(xx,y-.8,front+.51,ww+.65,.19,.95,PALETTE.cream);
        box(xx,y-.27,front+.96,ww+.55,.072,.077,PALETTE.glass);
        for(let k=-2;k<=2;k++)box(xx+k*(ww+.47)/4,y-.482,front+.96,.053,.492,.053,PALETTE.glass);
        for(const s of [-1,1])box(xx+s*(ww+.47)/2,y-.27,front+.51,.073,.072,.94,PALETTE.glass);
        box(xx,y-.61,front+1.062,ww*.81,.259,.303,0xbd583e);
        for(let k=-1;k<=1;k++){
          const px=xx+k*ww*.26;
          v.mesh(g,'sphere',px,y-.437,front+1.087,ww*.32,.23,.293,0x537947);
          v.mesh(g,'sphere',px+.027,y-.325,front+1.129,.157,.142,.144,k?0xffbe44:PALETTE.coral);
        }
      }
    }
    if(!shop||row)for(const side of [-1,1]){const win=box(side*(w/2+.04),y,0,.13,1.35,d*.46,PALETTE.plum);win.material=v.windowMaterial;box(side*(w/2+.08),y-.76,0,.3,.12,d*.51,PALETTE.cream);}
    for(const xx of [-w*.245,w*.245]){
      const rear=-d*.5;
      box(xx,y,rear-.07,w*.25+.18,1.48,.12,PALETTE.cream);
      box(xx,y,rear-.15,w*.24,1.24,.07,PALETTE.glass).material=v.quietWindowMaterial;
      box(xx,y+.13,rear-.21,w*.24,.06,.04,PALETTE.stone);
      box(xx,y-.77,rear-.14,w*.28,.13,.26,PALETTE.stone);
    }
    if(row%2===0&&!shop&&!roof){box(w*.23,y-.84,front+.34,.92,.56,.54,PALETTE.white);v.mesh(g,'cylinder',w*.23,y-.84,front+.64,.35,.055,.35,0x897577,Math.PI/2);}
  }
  // Plinths, drainpipes and recessed windows continue around the side elevations.
  for(const side of [-1,1]){
    const sx=side*(w/2+.13);
    v.mesh(g,'cylinder',sx,h*.49,-d*.41,.12,h*.95,.12,0x71918b);
    for(let y=1.2;y<h;y+=2.5){
      box(sx,y,-d*.41,.18,.115,.20,PALETTE.cream);
      if(y+1.06>h||shop&&y<2)continue;
      box(sx,y+.42,0,.12,1.2,.09,PALETTE.cream);
      box(sx,y+.58,0,.13,.08,d*.44,PALETTE.cream);
    }
    for(let y=.7;y<h-.5;y+=1.28)box(side*(w*.5-.12),y,front-.04,.40,.26,.20,PALETTE.stone);
  }
  if(roof==='school'||roof==='clock')return;
  // Glazed rooflights and narrow brass mullions catch the afternoon light.
  if(w>=6 && !shop) {
    box(0,h+.435,d*.18,w*.38,.24,1.29,PALETTE.cream);
    box(0,h+.61,d*.18,w*.34,.14,1.11,PALETTE.glass);
    for(const offset of [-.1,0,.1])box(w*offset,h+.694,d*.18,.075,.035,1.12,PALETTE.cream);
  }
  if(shop!=='CAFE'){
    box(w*.25,h+.98,-d*.18,.98,1.34,1.05,color);box(w*.25,h+1.68,-d*.18,1.18,.14,1.21,PALETTE.cream);
    box(-w*.25,h+.48,-d*.16,1.18,.45,.82,0xb0b9ac);
    for(let vent=0;vent<5;vent++)box(-w*.25-.43+vent*.21,h+.72,-d*.16,.068,.055,.65,PALETTE.glass);
    box(w*.25,h+1.79,-d*.18,.63,.10,.65,PALETTE.ink);
  }
  if(!shop&&w<6&&x>0){
    // Angled rooftop collector in a raised frame.
    box(0,h+.48,d*.22,w*.65,.31,1.08,PALETTE.stone);
    for(let i=-1;i<=1;i++)box(i*w*.197,h+.71,d*.22,w*.182,.088,1.04,0x436d82).rotation.x=.20;
  }
  if(shop==='MARKET'||shop==='DOCK'){
    const band=shop==='MARKET'?0x497e51:0x536d86;
    box(0,h+.70,d*.31,w*.66,.74,.18,band);
    for(const i of [-1,0,1]){
      const xx=i*w*.20;
      if(shop==='MARKET'){
        v.mesh(g,'sphere',xx,h+1.23,d*.31,.93,.9,.82,[0xf67b31,0xcb4939,0xedbe46][1+i]);
        v.mesh(g,'sphere',xx+.24,h+1.69,d*.31,.55,.18,.27,0x598749).rotation.z=.47;
      }else box(xx,h+.71,d*.31+.13,.59,.22,.12,PALETTE.white).rotation.z=.66;
    }
  }
  if(shop){
    for(const side of [-1,1]){
      const edge=side*(w*.5+.075);
      box(edge,1.51,d*.1,.19,1.97,d*.54,PALETTE.cream);
      box(edge+side*.1,1.52,d*.1,.09,1.75,d*.49,PALETTE.glass);
      for(let k=-1;k<=1;k++)box(edge+side*.16,1.52,d*(.10+k*.15),.08,1.76,.085,PALETTE.cream);
      for(let k=0;k<6;k++)box(edge+side*.43,2.63,d*(-.16+k*.105),.95,.17,d*.105,k%2?PALETTE.cream:color).rotation.z=-side*.16;
    }
    box(0,1.36,front+.14,w*.86,2.06,.2,PALETTE.cream);const glass=box(0,1.36,front+.26,w*.81,1.86,.07,0x54899a);glass.material=v.shopWindowMaterial;for(let i=-1;i<=1;i++)box(i*w*.255,1.4,front+.32,.1,1.9,.08,PALETTE.cream);
    box(-w*.07,1.21,front+.39,.07,.44,.07,PALETTE.cream);box(w*.065,1.21,front+.39,.07,.44,.07,PALETTE.cream);
    if(shop!=='MARKET')for(const side of [-1,1]){box(side*w*.47,.37,front+.5,.5,.59,.5,0xc38a60);v.mesh(g,'sphere',side*w*.47,.91,front+.5,.69,.87,.64,0x8fac6b);}
    for(let i=0;i<8;i++){const aw=v.box(g,-w*.48+(i+.5)*w*.12,2.68,front+.66,w*.121,.19,1.5,i%2?PALETTE.cream:color);aw.rotation.x=.12;box(-w*.48+(i+.5)*w*.12,2.5,front+1.36,w*.121,.35,.12,i%2?PALETTE.cream:color);}
    box(0,3.23,front+.17,w*.87,.87,.23,PALETTE.cream);
    box(0,3.23,front+.30,w*.83,.69,.08,shop==='PIZZA'?0xc24734:0x31665f);
    v.sign(g,shop,0,3.23,front+.35,w*.80,.715,'#fff2bb');
    for(const s of [-1,1]){
      box(s*w*.388,3.22,front+.365,.085,.085,.05,brassColor);
      box(s*w*.345,1.01,front+.373,w*.158,.08,.19,PALETTE.stone);
      for(let k=-1;k<=1;k++)box(s*w*.345+k*w*.047,1.22,front+.37,w*.037,.34+(k+1)*.075,.11,[0xe67645,0xf6c84f,0x7db48a][1+k]);
    }
    if(shop==='PIZZA'){
      const pizza=new THREE.Group();pizza.position.set(0,h+1.8,.05);g.add(pizza);
      v.mesh(pizza,'cylinder',0,0,0,2.7,.26,2.7,0xdca157,Math.PI/2);v.mesh(pizza,'cylinder',0,0,.17,2.39,.06,2.39,0xffdb79,Math.PI/2);
      for(const [px,py] of [[-.6,.45],[.5,.59],[0,-.24],[-.65,-.5],[.7,-.4]])v.mesh(pizza,'cylinder',px,py,.22,.38,.05,.38,0xd77753,Math.PI/2);
      for(const s of [-1,1])box(s*1.68,h+.63,.46,.115,.61,.112,PALETTE.ink);
      box(0,h+1.11,.48,w*.543,.832,.126,0xb64133);
      v.sign(g,'PIZZA',0,h+1.11,.56,w*.52,.783,'#fff1bd');
    }
    if(shop==='CAFE'){
      v.mesh(g,'cylinder',0,h+.55,.15,1.85,.12,1.85,PALETTE.cream);v.mesh(g,'cylinder',0,h+1.1,.15,1.24,1.1,1.24,PALETTE.white);v.mesh(g,'cylinder',0,h+1.68,.15,1.37,.12,1.37,PALETTE.cream);v.mesh(g,'cylinder',0,h+1.75,.15,1.06,.035,1.06,0x6a4439);v.mesh(g,'torus',.78,h+1.16,.15,.83,.85,.65,PALETTE.cream);
    }
    if(shop==='MARKET')for(const side of [-1,1]){const cx=side*w*.32;box(cx,.47,front+.87,1.55,.67,.85,0xb98755);box(cx,.86,front+.93,1.38,.1,.72,PALETTE.cream);for(let k=0;k<6;k++)v.mesh(g,'sphere',cx+(k%3-1)*.36,1.02,front+.78+Math.floor(k/3)*.31,.32,.33,.32,side<0?0xe79755:0xa5bb64);}
  }
}

function clockHall(v, g, x, z) {
  const p = PALETTE;
  building(v, g, x, z, 7, 6.4, 5.8, p.mint,'','clock');
  v.box(g, x, 8.6, z, 3.5, 4.6, 3.5, p.coral);
  for (const angle of [0, Math.PI / 2, Math.PI, -Math.PI / 2]) {
    const face = new THREE.Group();
    face.position.set(x, 9, z); face.rotation.y = angle; g.add(face);
    v.mesh(face, 'cylinder', 0, 0, 1.80, 2.65, .18, 2.65, p.ink, Math.PI/2);
    v.mesh(face, 'cylinder', 0, 0, 1.94, 2.30, .13, 2.30, p.cream, Math.PI/2);
    for(let hour=0;hour<12;hour++){
      const mark=hour*Math.PI/6;
      v.box(face,.94*Math.sin(mark),.94*Math.cos(mark),2.03,.09,.20,.07,p.plum).rotation.z=-mark;
    }
    v.mesh(face,'cylinder',0,0,2.12,.22,.21,.22,brassColor,Math.PI/2);
    for(const side of [-1,1])v.box(face,side*1.52,0,1.77,.16,3.65,.18,p.cream);
  }
  for (let level=0;level<4;level++) {
    const width=4.4-level*.85;
    v.box(g,x,11.15+level*.49,z,width,.55,width,p.glass);
  }
  v.mesh(g,'sphere',x,13.1,z,.68,.72,.68,p.yellow);
}

function schoolhouse(v,g){
  const p=PALETTE,x=15,z=-19.8;
  for(let i=1;i<SCHOOL_PATH.length;i++){
    const [ax,az]=SCHOOL_PATH[i-1],[bx,bz]=SCHOOL_PATH[i],dx=bx-ax,dz=bz-az;
    const length=Math.hypot(dx,dz),slabs=Math.ceil(length/.9);
    for(let n=0;n<slabs;n++){
      const t=(n+.5)/slabs;
      v.box(g,ax+dx*t,.184+i*.0007,az+dz*t,1.05,.314,length/slabs-.03,n%2?0xe4c49c:0xedcfaa).rotation.y=Math.atan2(dx,dz);
    }
  }
  for(const side of [-1,1]){
    const bx=side*4.18,bz=-7.65;
    v.mesh(g,'cylinder',bx,.44,bz,.47,.30,.47,p.ink);
    v.mesh(g,'cylinder',bx,1.43,bz,.15,2.02,.15,p.cream);
    for(let i=0;i<3;i++)v.mesh(g,'cylinder',bx,.80+i*.56,bz,.16,.29,.16,p.ink);
    v.mesh(g,'cylinder',bx,2.42,bz,.43,.12,.43,p.ink);
    v.mesh(g,'sphere',bx,2.62,bz,.49,.42,.49,p.yellow).material=v.crossingLampMaterial;
    v.mesh(g,'cylinder',bx,2.84,bz,.32,.08,.32,p.ink);
  }
  building(v,g,x,z,8.6,5.2,6.5,0xc7755d,'','school');
  const box=(dx,y,dz,w,h,d,color)=>v.box(g,x+dx,y,z+dz,w,h,d,color);
  // Two pitched ceramic roof planes, ridge caps and a projecting stone portico.
  for(const side of [-1,1]){
    box(0,6.18,side*1.72,9.5,.30,3.89,0x497674).rotation.x=side*.33;
    for(let i=-4;i<=4;i++)box(i,6.34,side*1.72,.072,.092,3.87,0x70958b).rotation.x=side*.33;
    box(side*1.36,1.71,4.13,.29,2.95,.31,p.cream);
    box(side*1.36,.43,4.13,.48,.50,.51,p.stone);
    box(side*1.36,3.1,4.13,.5,.24,.54,p.cream);
  }
  box(0,1.53,2.37,1.92,2.25,.11,0x263e40);
  for(const s of [-1,1])box(s*.925,1.49,3.38,.162,2.3,.39,p.cream);
  box(0,2.67,3.38,2.14,.20,.41,p.cream);
  box(0,6.89,0,9.45,.24,.28,p.cream);
  for(let i=0;i<3;i++)box(0,.15+i*.12,4.82-i*.29,3.53-i*.14,.16,.83,p.stone);
  box(0,3.25,3.79,3.62,.28,1.33,p.cream);
  // The open belfry and its suspended bell are readable from the overhead camera.
  box(0,6.96,.1,1.96,.22,1.81,p.cream);
  for(const dx of [-.75,.75])for(const dz of [-.56,.76])box(dx,7.56,dz,.18,1.02,.18,p.cream);
  v.mesh(g,'cylinder',x,7.991,z+.1,.061,.61,.062,p.ink);
  v.mesh(g,'cone',x,8.63,z+.1,2.70,1.16,2.70,0x427268).rotation.y=Math.PI/8;
  v.mesh(g,'sphere',x,9.22,z+.1,.25,.33,.25,brassColor);
  for(let i=0;i<4;i++)box(2.6+i*.56,.69,5.1,.11,.97,.12,p.glass);
  box(3.42,.96,5.1,1.9,.12,.15,p.cream);
}
const brassColor=0xd79a48;

function drawQuay(v, g, e) {
  const p = PALETTE;
  v.quayTarget={x:21.4,z:-17};
  // The east approach continues over a causeway between the two basins.
  for (const side of [-1, 1]) {
    const length=e-6.46,center=side*(e-length/2);
    // A cutaway edge, dark beside the pilings, with a bright line of ripples between hull and pier.
    v.box(g,e-2.95,.05,center+side*.045,6.1,.48,length+.09,0x206477);
    v.box(g,e-3,.245,center,5.95,.18,length,0x389da6);
    v.box(g,e-5.37,.337,center,1.21,.016,length-.09,0x28828b);
    v.box(g,e-3,.285,side*6.43,6.03,.31,.16,0x935e48);
    for(let i=0;i<18;i++){
      const z=side*(7.1+i*1.16);
      for(const bank of [-1,1]){
        if(side>0&&bank<0&&i>=3&&i<=9)continue;
        const x=e-3+bank*(2.25+.14*Math.sin(i*1.5));
        v.box(g,x,.365,z,.24+.17*(i%3),.023,.074,i%2?0x83d6ce:0x5abebb).userData.ripple=i*2.7+bank;
        if(i%3===0)v.box(g,x-.08,.364,z+side*.19,.22,.022,.053,0xb5ece0).userData.ripple=i*2.7+bank;
      }
    }
    // The two stevedores work in gaps in the quay rail.
    const sections=side===1?[[6.2,10.36],[17.78,26.8]]:[[6.2,7.23],[9.46,17.5],[19.79,26.8]];
    for(const [a,b] of sections){
      const count=Math.ceil((b-a)/3.12);
      for(let j=0;j<=count;j++)v.box(g,e-6.15,.83,side*(a+(b-a)*j/count),.24,1.28,.24,p.cream);
      v.box(g,e-6.15,1.25,side*(a+b)/2,.15,.12,b-a,p.glass);
      v.box(g,e-5.99,.40,side*(a+b)/2,.29,.26,b-a,0x905e47);
      for(let j=0;j<count;j++){
        const z=side*(a+(b-a)*(j+.5)/count);
        v.mesh(g,'cylinder',e-5.85,.56,z,.31,.72,.31,0x624b42);
        v.mesh(g,'cylinder',e-5.85,.92,z,.36,.10,.36,p.yellow);
        v.mesh(g,'torus',e-5.65,.53,z,.67,.67,.67,p.ink).rotation.y=Math.PI/2;
      }
    }
  }
  const x=e-3, z=23;
  v.lighthouseTarget={x,z:19.2};
  v.mesh(g,'cylinder',x,.60,z,4.2,.52,4.2,p.stone);
  for(let i=0;i<5;i++){
    const diameter=2.65-.19*i;
    v.mesh(g,'cylinder',x,1.4+1.1*i,z,diameter,1.13,diameter,i%2?p.coral:p.white);
  }
  v.mesh(g,'cylinder',x,6.417,z,1.97,.28,1.97,p.cream);
  v.mesh(g,'cylinder',x,6.65,z,2.55,.25,2.55,p.ink);
  for(let i=0;i<8;i++){
    const a=i*Math.PI/4;
    v.mesh(g,'cylinder',x+Math.sin(a)*1.149,6.985,z+Math.cos(a)*1.149,.074,.47,.074,p.ink);
    v.box(g,x+Math.sin(a+.393)*1.062,7.194,z+Math.cos(a+.393)*1.062,.902,.074,.072,p.cream).rotation.y=a+.393;
  }
  for(let i=0;i<3;i++){
    const r=1.32-.188*i;
    v.box(g,x,1.35+i*2.2,z+r,.49,.59,.19,p.ink);
    v.box(g,x,1.35+i*2.2,z+r+.105,.324,.414,.061,p.cream).material=v.windowMaterial;
  }
  for(let i=0;i<5;i++){
    const a=1+i*1.26;
    v.mesh(g,'cylinder',x+Math.sin(a)*1.88,.64,z+Math.cos(a)*1.88,.24,.21,.24,p.glass);
  }
  v.box(g,x+1.23,1.24,z,.24,1.12,.84,p.cream);
  v.box(g,x+1.36,1.24,z,.09,1,.65,0x366273);
  v.mesh(g,'sphere',x+1.43,1.24,z+.19,.10,.10,.10,p.yellow);
  v.mesh(g,'cylinder',x,7.28,z,1.55,1.1,1.55,p.yellow).material=v.lampMaterial;
  for(const offset of [-.81,.81])v.box(g,x+offset,7.28,z,.16,1.2,.15,p.ink);
  v.mesh(g,'cylinder',x,8,z,2.45,.34,2.45,p.coral);
  v.mesh(g,'cone',x,8.528,z,2.39,.79,2.39,0xcc573b);
  v.mesh(g,'sphere',x,8.975,z,.258,.28,.258,brassColor);
  for(let plank=0;plank<13;plank++)
    v.box(g,e-5.25,.67,11.2+plank*.49,1.65,.25,.47,plank%3?p.stone:0xbe8562);
  for(const postZ of [11.1,14.1,17.1]){
    v.mesh(g,'cylinder',e-4.48,.72,postZ,.32,1.35,.32,p.glass);
    v.mesh(g,'cylinder',e-4.48,1.41,postZ,.34,.11,.34,p.yellow);
    if(postZ!==14.1){
      v.mesh(g,'cylinder',e-4.48,1.62,postZ,.23,.33,.23,p.cream).material=v.lampMaterial;
      v.mesh(g,'cone',e-4.48,1.85,postZ,.43,.16,.43,p.ink);
    }
  }
  const boatX=e-2.52, boatZ=14,boatStart=g.children.length;
  v.mesh(g,'sphere',boatX,.71,boatZ,2.75,1.15,6.25,p.glass);
  v.box(g,boatX,1.19,boatZ,2.3,.31,4.9,p.cream);
  v.box(g,boatX,1.93,boatZ+.6,1.72,1.22,1.98,p.mint);
  for(const end of [-1,1]){
    v.box(g,boatX,2.15,boatZ+.6+end*1.01,1.42,.50,.08,p.glass).material=v.shopWindowMaterial;
    for(const off of [-.61,0,.61])v.box(g,boatX+off,2.15,boatZ+.6+end*1.065,.063,.55,.06,p.cream);
  }
  v.box(g,boatX,2.64,boatZ+.60,2.03,.20,2.23,p.coral);
  v.mesh(g,'cylinder',boatX,3.10,boatZ+.65,.095,.85,.095,p.cream);
  v.mesh(g,'sphere',boatX,3.55,boatZ+.65,.19,.19,.19,p.yellow).material=v.lampMaterial;
  v.mesh(g,'torus',boatX,1.34,boatZ-1.83,.77,.77,.77,p.coral).rotation.x=Math.PI/2;
  v.mesh(g,'cylinder',boatX,2.2,boatZ-1.0,.59,1.55,.59,p.ink);
  v.mesh(g,'cylinder',boatX,2.90,boatZ-1.0,.66,.30,.66,p.yellow);
  for(const side of [-1,1]){
    for(let i=0;i<3;i++)v.mesh(g,'torus',boatX+side*1.28,.82,boatZ-1.5+i*1.5,.57,.57,.57,p.ink).rotation.y=Math.PI/2;
    v.box(g,boatX+side*.866,2.1,boatZ+.62,.07,.53,1.31,p.glass).material=v.shopWindowMaterial;
    v.box(g,boatX+side*.902,2.1,boatZ+.62,.062,.59,.086,p.cream);
  }
  for(const part of g.children.slice(boatStart))part.userData.bob=true;
  for(const railX of [16.4,20.8]){
    v.box(g,railX,.26,-17.5,.17,.13,20.2,p.glass);
    for(let i=0;i<15;i++)v.box(g,railX,.18,-26.8+i*1.32,.68,.10,.26,0x956f54);
  }
  if(!v.geometry.bargeHull){
    const hull=new THREE.Shape();
    hull.moveTo(-1.30,-4.55);hull.quadraticCurveTo(-1.49,-4.55,-1.49,-4.2);
    hull.lineTo(-1.49,3.49);hull.quadraticCurveTo(-1.35,4.22,0,4.85);
    hull.quadraticCurveTo(1.35,4.22,1.49,3.49);hull.lineTo(1.49,-4.2);
    hull.quadraticCurveTo(1.49,-4.55,1.30,-4.55);hull.closePath();
    v.geometry.bargeHull=new THREE.ExtrudeGeometry(hull,{depth:.42,bevelSize:.12,bevelThickness:.11,bevelSegments:2,curveSegments:5}).rotateX(-Math.PI/2);
  }
  for(const ship of Object.values(SAILINGS)){
    const bx=24.8,bz=ship.z;
    // A landing outside the crane rails keeps the signaler clear of suspended loads.
    v.box(g,21.64,.18,bz+3.46,1.56,.18,2.38,p.stone);
    for(const dz of [2.74,4.14]){
      v.mesh(g,'cylinder',22.16,.47,bz+dz,.26,.45,.26,p.ink);
      v.mesh(g,'cylinder',22.16,.69,bz+dz,.36,.10,.36,p.yellow);
    }
    v.mesh(g,'bargeHull',bx,.44,bz,1,1,1,ship.color);
    v.mesh(g,'bargeHull',bx,.92,bz,.98,.18,.99,p.cream);
    for(const side of [-1,1]){
      v.box(g,bx+side*1.32,1.13,bz,.12,.19,7.10,ship.color);
      for(const dz of [-2.7,.3,2.6])v.mesh(g,'torus',bx+side*1.64,.78,bz+dz,.73,.73,.73,p.ink).rotation.y=Math.PI/2;
    }
    v.box(g,bx,1.48,bz+3.67,2.13,.91,1.62,ship.color);
    v.box(g,bx,1.77,bz+3.67,2.16,.33,1.65,p.glass).material=v.shopWindowMaterial;
    v.box(g,bx,2.01,bz+3.67,2.32,.17,1.83,p.cream);
    for(const side of [-1,1]){
      v.mesh(g,'torus',bx+side*1.12,1.43,bz+3.59,.62,.62,.62,p.coral).rotation.y=Math.PI/2;
      for(const dz of [-.21,.21])v.box(g,bx+side*1.125,1.43,bz+3.59+dz,.14,.065,.114,p.white);
    }
    v.mesh(g,'cylinder',bx-.48,2.46,bz+3.38,.074,.83,.074,p.ink);
    v.box(g,bx-.48,2.69,bz+3.72,.05,.29,.64,ship.color);
    v.mesh(g,'sphere',bx-.48,2.93,bz+3.38,.16,.16,.16,p.cream).material=v.lampMaterial;
    for(const side of [-1,1])v.mesh(g,'cylinder',bx+side*.53,1.135,bz-4.21,.18,.24,.18,p.ink);
    for(const side of [-1,1])v.box(g,bx+side*1.09,1.76,bz+3.68,.07,.35,.08,p.cream);
    for(const side of [-1,0,1])v.box(g,bx+side*.88,1.76,bz+2.84,.085,.38,.07,p.cream);
    v.mesh(g,'cylinder',bx+.62,2.31,bz+3.90,.37,.69,.37,p.ink);
    for(let i=0;i<ship.mark.length;i++)v.mesh(g,'cylinder',bx+.62,2.25+i*.18,bz+3.90,.39,.09,.39,p.cream);
    for(let i=0;i<3;i++)v.box(g,bx,1.025,bz-3+i*2.35,1.74,.07,2.17,0x7f9188);
  }
  for(const [cx,cy,cz,color] of [[12.8,1.15,-12,p.mint],[12.8,1.15,-15,p.coral],[12.8,3.05,-15,p.yellow]]) {
    v.box(g,cx,cy,cz,4.6,1.85,2.1,color);
    for(const side of [-1,1]){
      for(let rib=-2;rib<=2;rib+=.5)v.box(g,cx+rib,cy,cz+side*1.06,.10,1.6,.12,color);
      v.box(g,cx+side*2.31,cy,cz,.06,1.68,1.94,p.glass);
      for(const leaf of [-1,1]){
        v.box(g,cx+side*2.355,cy,cz+leaf*.47,.065,1.55,.88,color);
        v.box(g,cx+side*2.4,cy,cz+leaf*.24,.06,1.55,.06,p.cream);
        v.box(g,cx+side*2.425,cy-.35,cz+leaf*.34,.065,.06,.24,p.ink);
      }
    }
  }
}

const sampleLoads=[{sailing:'gullCargo',bay:1,liftAt:0},{sailing:'waveCargo',bay:1,liftAt:1}];
export function drawPortCrane(v,game){
  const box=(x,y,z,w,h,d,c,rz=0)=>v.instance(v.cars,x,y,z,w,h,d,c,0,0,rz);
  const homeZ=-17.5,shore=18.6,deck=24.8,high=4.8;
  let z=homeZ,x=shore,hook=high,workingBerth=null;
  // The spreader returns home before the next accepted container can use the crane.
  const ease=(t,a,b)=>THREE.MathUtils.smoothstep(t,a,b);
  // In the district preview, run the same lifts backwards to unload, without issuing orders.
  const tour=game.liveTour!==undefined;
  const phase=tour?2-Math.abs(2-(game.time/HOIST_SECONDS+.29)%4):0;
  if(tour||game.mode==='dockRun')for(const order of tour?sampleLoads:game.orders){
    if(order.liftAt===undefined)continue;
    const t=tour?phase-order.liftAt:(game.time-order.liftAt)/HOIST_SECONDS,ship=SAILINGS[order.sailing];
    const bay=ship.z-3+order.bay*2.35;
    const quayTop=1.48, deckTop=2.28;
    let cx=t>=.76?deck:shore,top=t>=.76?deckTop:quayTop;
    if(t>=0&&t<1){
      if(t>=.15&&t<.86)workingBerth=ship;
      z=homeZ+(bay-homeZ)*(ease(t,0,.15)-ease(t,.86,1));
      x=shore+(deck-shore)*(ease(t,.37,.63)-ease(t,.86,1));
      hook=high-(high-quayTop)*(ease(t,.15,.25)-ease(t,.25,.37))
        -(high-deckTop)*(ease(t,.63,.76)-ease(t,.76,.86));
      if(t>=.25&&t<.76){cx=x;top=hook;}
    }
    box(cx,top-.58,bay,1.57,1.16,2.17,ship.color);
    for(const side of [-1,1]){
      for(let rib=0;rib<5;rib++)box(cx+side*.79,top-.58,bay-.82+rib*.41,.05,1.01,.07,ship.color);
      box(cx,top-.56,bay+side*.95,1.62,1.18,.08,0xe9cf88);
    }
  }
  for(const leg of [16.4,20.8]){
    box(leg,.55,z,.64,.44,2.4,PALETTE.ink);
    for(const side of [-1,1]){
      box(leg,3.38,z+side*.84,.28,5.51,.27,PALETTE.yellow);
      v.instance(v.wheels,leg,.43,z+side*.86,.40,.30,.40,PALETTE.ink,0,0,Math.PI/2);
    }
  }
  for(const side of [-1,1]){
    box(20.8,6.27,z+side*.69,10.8,.32,.21,PALETTE.yellow);
    box(20.8,7.13,z+side*.69,10.8,.14,.16,PALETTE.yellow);
    for(let j=0;j<8;j++)box(16+j*1.34,6.70,z+side*.69,.12,1.52,.11,PALETTE.yellow,j%2?.94:-.94);
  }
  box(16.42,5.70,z+1.24,1.21,.95,1.14,PALETTE.glass);
  box(16.42,6.22,z+1.24,1.35,.13,1.28,PALETTE.cream);
  box(16.42,5.32,z+1.24,1.32,.27,1.24,PALETTE.yellow);
  for(const side of [-1,1]){
    for(const edge of [15.52,26.06])box(edge,6.69,z+side*.69,.18,1.02,.21,PALETTE.ink);
    for(const end of [-1,1])box(16.42+end*.59,5.79,z+1.24+side*.54,.078,.75,.084,PALETTE.cream);
    box(x+side*.65,hook+.20,z,.24,.095,1.85,PALETTE.ink);
  }
  v.instance(v.lights,16.42,6.43,z+1.24,.26,.24,.26,workingBerth?0xff9326:0x99d3b0);
  box(x,6.22,z,1.33,.40,1.68,PALETTE.ink);
  for(const side of [-1,1])box(x+side*.55,(6.04+hook+.14)/2,z,.046,6.04-hook-.14,.046,PALETTE.ink);
  box(x,hook+.10,z,1.58,.16,2.10,PALETTE.yellow);
  for(const ship of Object.values(SAILINGS))
    v.person(21.67,ship.z+3.46,-ship.mark.length,game.time,false,2.4,workingBerth===ship?'guide':'idle');
}

function dutyStation(v, city) {
  const p=PALETTE, booth=new THREE.Group();
  booth.position.set(11.6,.22,10.9);
  booth.rotation.y=-.28;
  city.add(booth);
  v.postPosition=booth.position;
  const box=(...parts)=>v.box(booth,...parts);
  const round=(...parts)=>v.mesh(booth,'cylinder',...parts);

  // Stepped kerb, enamel panels, glazed corner and a folding street counter.
  box(0,.14,0,4.9,.28,3.95,p.stone);
  box(-.3,.17,2.05,2.8,.19,.54,p.cream);
  box(0,.30,0,4.44,.19,3.46,p.ink);
  box(0,.90,0,4.29,1.18,3.35,p.mint);
  for(const x of [-1.55,-.78,0,.78,1.55])box(x,.91,1.68,.055,1.08,.09,p.glass);
  box(0,1.5,0,4.48,.18,3.51,p.cream);
  box(0,2.23,-1.58,4.2,1.42,.14,p.glass);
  for(const x of [-2.04,2.04]){
    box(x,2.24,0,.12,1.49,3.09,p.glass).material=v.shopWindowMaterial;
    box(x,2.23,.06,.18,1.51,.11,p.cream);
    for(const z of [-1.57,1.57])box(x,2.25,z,.19,1.56,.2,p.cream);
  }
  box(0,2.27,-1.45,1.82,.74,.1,p.cream);
  for(const x of [-1.49,1.43]){
    box(x,2.26,-1.44,.64,.92,.18,p.plum);
    for(const h of [1.98,2.25,2.52])box(x,h,-1.29,.58,.10,.24,p.cream);
  }
  for(const y of [2.1,2.31,2.53])box(0,y,-1.38,1.32,.046,.04,p.glass);
  box(-.18,1.57,1.76,3.25,.17,.60,p.plum);
  box(-.18,1.67,1.79,3.28,.08,.62,p.cream);
  for(const x of [-1.35,1])box(x,1.42,1.76,.13,.43,.55,p.ink).rotation.x=-.2;
  box(0,3.03,0,4.69,.25,3.79,p.ink);
  box(0,3.19,0,4.75,.14,3.86,p.yellow);
  box(0,3.32,0,4.63,.17,3.74,p.mint);
  box(0,3.45,-.12,3.86,.12,3.05,p.glass);
  for(const x of [-1.5,-.75,0,.75,1.5])box(x,3.53,-.12,.06,.05,2.85,p.mint);
  // Glazed eaves, a striped canvas valance and the lamp over the working counter.
  for(let i=0;i<8;i++){
    const x=-1.82+i*.52, color=i%2?p.cream:p.mint;
    box(x,2.99,1.92,.521,.12,.72,color).rotation.x=.23;
    box(x,2.83,2.24,.521,.19,.12,color);
  }
  const taskLamp=box(-.92,2.78,.97,.93,.14,.36,p.cream);
  taskLamp.material=v.lampMaterial;
  box(-1.47,1.81,1.57,.25,.25,.24,p.coral);
  for(const x of [-1.53,-1.42])box(x,2.01,1.58,.05,.32,.05,p.yellow).rotation.z=x===-1.53?.18:-.1;
  for(const z of [-.97,.1,1.16])box(2.16,.95,z,.08,.83,.05,p.glass);
  box(2.2,.89,.23,.13,.61,.85,p.cream);
  for(const y of [.72,.87,1.02])box(2.29,y,.23,.07,.05,.66,p.glass);
  // A raised street number and three signal lenses read at diorama scale.
  box(-1.1,3.64,1.48,1.75,.73,.25,p.cream);
  box(-1.10,3.66,1.64,1.58,.58,.08,p.glass);
  v.sign(booth,'01',-1.1,3.66,1.69,1.43,.55,'#fff1c7');
  for(const [i,col] of [p.coral,p.yellow,p.mint].entries())round(.22+i*.38,3.15,1.98,.22,.06,.22,col,Math.PI/2);
  for(let i=0;i<v.postGrade;i++)box(1.58-i*.28,2.89,1.92,.15,.3,.055,p.yellow).rotation.z=-.42;

  if(v.postSkills.has('board')){
    // The double-arrow enamel board faces the junction outside the booth.
    for(const x of [-3.07,-2.27])box(x,1.2,1.15,.11,1.94,.12,p.ink);
    box(-2.67,2,1.15,1.62,1.40,.21,p.cream);
    box(-2.67,2,1.29,1.44,1.22,.12,p.glass);
    box(-2.99,1.98,1.38,.105,.65,.06,p.white);
    for(const side of [-1,1])box(-2.99+side*.1,2.23,1.38,.095,.29,.06,p.yellow).rotation.z=side*.78;
    box(-2.47,1.9,1.38,.105,.47,.06,p.white);
    box(-2.30,2.10,1.38,.41,.105,.06,p.white);
    for(const side of [-1,1])box(-2.19,2.10+side*.1,1.38,.29,.095,.06,p.yellow).rotation.z=-side*.78;
  }
  if(v.postSkills.has('ledger')){
    box(.85,1.84,1.65,.81,.30,.62,p.mint);
    box(.85,2.03,1.63,.69,.13,.55,p.cream);
    round(.85,2.19,1.45,.31,.69,.31,p.white).rotation.z=Math.PI/2;
    box(.85,2.05,1.90,.50,.045,.35,p.white).rotation.x=.25;
  }
  if(v.postSkills.has('radio')){
    round(1.66,3.69,-1.22,.43,.47,.43,p.cream);
    round(1.66,4.71,-1.22,.105,2.15,.105,p.ink);
    for(const [y,w] of [[4.75,.82],[5.12,1.19],[5.47,1.63]])box(1.66,y,-1.22,w,.075,.095,p.yellow);
    box(-.86,1.88,1.63,.79,.38,.51,p.ink);
    for(const x of [-1.10,-.96,-.82])box(x,1.9,1.90,.045,.18,.06,p.cream);
  }
  if(v.postSkills.has('survey')){
    box(2.82,.92,1.5,.13,1.75,.13,p.ink);
    box(2.82,1.84,1.5,1.2,.92,.12,p.cream);
    box(2.82,1.84,1.59,.16,.71,.06,p.glass);
    box(2.82,1.8,1.6,1.05,.13,.06,p.glass);
  }
  if(v.postSkills.has('crew')){
    box(-1.12,.49,2.62,.95,.58,.56,p.coral);
    box(-1.12,.82,2.62,1,.13,.58,p.yellow);
    box(-1.12,.94,2.62,.39,.10,.13,p.ink);
  }
  if(v.postSkills.has('dividend')){
    box(.74,.98,1.78,1.65,.72,.14,p.glass);
    box(.74,1.02,1.88,1.44,.55,.07,p.yellow);
    v.sign(booth,'+'+SERVICE.premium,.74,1.03,1.93,1.38,.52,'#343f44');
  }
}

function tree(v,g,x,y,z,h,kind){
  const pine=kind===2,wood=0x87593e;
  const trunk=(dx,dy,dz,w,l)=>v.mesh(g,'cylinder',x+dx,y+dy,z+dz,w,l,w,wood);
  trunk(0,h*.26,0,.29,h*.57);trunk(0,.15,0,.39,.33);
  for(let i=0;i<4;i++){
    const a=i*Math.PI/2+.43;
    trunk(.21*Math.cos(a),.078,.21*Math.sin(a),.13,.53).rotation.set(0,-a,1.31,'YXZ');
  }
  const phase=x*.21+z*.37;
  const leaf=(shape,dx,dy,dz,w,l,d,tint)=>{
    const crown=v.mesh(g,shape,x+dx,y+dy,z+dz,w,l,d,tint);
    crown.userData.wind=phase;
    return crown;
  };
  if(pine){
    for(let i=0;i<4;i++){
      const radius=h*(.34-.066*i),dy=h*(.34+i*.164);
      const tint=[0x305f59,0x457a63,0x619768,0x84b875][i];
      leaf('cone',0,dy,0,2*radius,h*.37,2*radius,tint).rotation.y=i*.4;
      for(let j=0;j<5;j++){
        const a=j*1.257+i*.67;
        leaf('cone',radius*.56*Math.cos(a),dy-h*.077,radius*.56*Math.sin(a),radius*.81,h*.23,radius*.85,tint).rotation.set(0,-a,-.25,'YXZ');
      }
    }
    return;
  }
  const narrow=kind===1,r=narrow?.54:.86;
  const palette=narrow?[0x426e57,0x558855,0x79a653,0xacc362]:kind===3?[0xb66140,0xd78142,0xf2a049,0xffcb61]:[0x326b61,0x478966,0x73a758,0x9ec85e];
  for(let i=0;i<9;i++){
    const a=i*2.4+phase,dx=Math.cos(a),dz=Math.sin(a),reach=r*(i<6?1:.64);
    if(i<5)trunk(dx*reach*.46,h*(.394+i*.018),dz*reach*.46,.14,reach*1.32).rotation.set(0,-a,-.82,'YXZ');
    const lift=h*(.51+i*.036);
    leaf('sphere',dx*reach,lift,dz*reach,r*1.55,h*.36,r*1.46,palette[Math.floor(i/3)]).rotation.y=a;
    leaf('sphere',dx*(reach+r*.34),lift+h*.087,dz*(reach+r*.34),r*.82,h*.17,r*.73,palette[1+Math.floor(i/3)]);
    if(kind===0&&i<6)leaf('sphere',dx*(reach+r*.69),lift-.085,dz*(reach+r*.69),.19,.21,.19,i%2?0xf57442:0xffb33e);
  }
  leaf('sphere',0,h*.81,0,r*1.83,h*.41,r*1.84,palette[3]);
}

export function sidewalkWalker(map,id,time,out={}){
  const d=id%4,phase=time*.387+id*.83,lane=map.width/2+(id<4?.98:2.13);
  const quay=map.id==='harbor'&&d===1;
  rotate(-lane,quay?-18.87+Math.sin(phase)*2.12:-20.3+Math.sin(phase)*3.76,d,out);
  const stride=Math.cos(phase);
  out.heading=-d*Math.PI/2+Math.PI*THREE.MathUtils.smoothstep(-stride,-.21,.21);
  out.stride=Math.abs(stride);
  return out;
}

function streetBench(v,g,x,z){
  const iron=0x334f51,brass=0xe6b35a;
  const box=(dx,y,dz,...part)=>v.box(g,x+dx,y,z+dz,...part);
  for(const s of [-1,1]){
    for(const end of [-1,1])box(s*.86,.507,end*.236,.105,.48,.112,iron).rotation.x=end*-.13;
    box(s*.86,.71,0,.13,.115,.77,iron);
    box(s*.86,1.02,-.33,.115,.75,.098,iron).rotation.x=-.14;
    box(s*.98,.875,.194,.08,.36,.078,iron);
    box(s*.98,1.05,0,.11,.08,.62,brass).rotation.x=.075;
    for(const y of [.975,1.21])v.mesh(g,'cylinder',x+s*.86,y,z-.182-(y-.975)*.14,.064,.045,.064,brass,Math.PI/2);
  }
  for(let i=0;i<4;i++)box(0,.802,-.241+i*.163,2.18,.087,.148,i%2?0xcf7541:0xdf9250);
  for(let i=0;i<2;i++)box(0,.974+i*.237,-.242-i*.034,2.24,.20,.094,i?0xe49a57:0xbc623a).rotation.x=-.14;
  // Ribbed litter bin on a cast foot, outside both armrests.
  for(const [y,w,h,color] of [[.33,.59,.12,iron],[.704,.54,.69,0x478278],[1.05,.64,.105,brass],[1.13,.69,.095,iron],[1.18,.42,.022,0x182b33]])
    v.mesh(g,'cylinder',x+1.68,y,z,w,h,w,color);
  for(let i=0;i<8;i++)box(1.68+Math.sin(i*.785)*.27,.708,Math.cos(i*.785)*.27,.05,.57,.05,0x79ab8d);
}

// The steel leaves turn about the two abutments. Rails, paint and ribs follow the same hinge.
function drawLiftBridge(v,h,time,night){
  v.quayTarget=h;
  const p=PALETTE,root=v.sceneryRoot??=new THREE.Object3D();
  const part=(x,y,z,w,height,d,color,rx=0,ry=0,rz=0,batch=v.cars)=>
    v.instance(batch,x,y,z,w,height,d,color,rx,ry,rz,root.matrix);
  const pivot=(x,y,z,rx,rz=0)=>{
    root.position.set(x,y,z);root.rotation.set(rx,0,rz);root.updateMatrix();
  };
  for(const s of [-1,1]){
    pivot(0,0,s*5.8,s*h.angle*1.21);
    part(0,.015,-s*2.9,9.65,.29,5.75,p.stone);
    part(0,.15,-s*2.9,8,.12,5.74,p.road);
    for(const z of [1.45,4.35])part(0,.221,-s*z,.11,.018,1.45,p.cream);
    for(const edge of [-1,1]){
      part(edge*3.84,.221,-s*2.9,.075,.018,5.74,p.cream);
      part(edge*4.52,-.04,-s*2.9,.28,.59,5.72,0x345766);
      part(edge*4.48,1.11,-s*2.9,.16,.17,5.65,0x518589);
      for(let j=0;j<4;j++){
        part(edge*4.48,.65,-s*(.65+j*1.64),.16,1.05,.17,0x41676c);
        if(j<3)part(edge*4.48,.64,-s*(1.47+j*1.64),.1,1.8,.11,0x9eb7af,(j%2?1:-1)*1.1);
      }
      part(edge*4.48,1.22,-s*5.51,.21,.18,.23,h.angle?p.yellow:p.cream,0,0,0,v.lights);
    }
    for(const z of [.35,2.88,5.44])part(0,-.17,-s*z,8.94,.19,.25,0x53757b);
    for(const x of [-3.6,-1.2,1.2,3.6])part(x,-.15,-s*2.9,.24,.31,5.66,0x345766);

    // Barriers swing over the inbound lanes only.
    pivot(s*4.27,1.24,s*12.23,0,-s*(1-h.gate)*1.50);
    part(-s*2.09,0,0,4.19,.24,.18,p.white);
    for(let i=0;i<5;i++)part(-s*(.45+i*.81),0,0,.4,.252,.2,0xd94736);
    part(-s*4.14,0,0,.22,.29,.26,h.resume?0xff542d:p.yellow,0,0,0,v.lights);
  }

  // A double-ended passenger boat shuttles between the two landings.
  const wake=Math.max(0,1-Math.abs(h.x)/15);
  pivot(h.x,Math.sin(time*1.82)*.046,h.z,Math.sin(time*1.34)*.023);
  part(0,.04,0,7.36,.91,2.55,0x25445a);
  part(0,.42,0,7.48,.32,2.63,0xdf6141);
  part(0,.66,0,7.42,.19,2.72,p.cream);
  part(0,1.34,0,4.95,1.25,2.24,0xffe6b6);
  part(0,2.01,0,5.46,.21,2.56,0x378384);
  part(0,2.52,0,2.36,.85,1.83,p.white);
  part(0,3.01,0,2.65,.21,2.05,0xd95132);
  part(0,3.52,0,.095,1.01,.095,p.ink);
  part(0,3.78,0,.89,.075,.075,p.ink);
  part(0,4.06,0,.18,.17,.18,0xffed9b,0,0,0,v.lights);
  for(const s of [-1,1]){
    for(let n=-2;n<=2;n++)part(n*.91,1.53,s*1.123,.69,.58,.065,night>.34?0xffd690:0x31516a,0,0,0,night>.34?v.lights:v.cars);
    if(night>.1)part(0,-.254,s*1.44,7,2.4,1,0xffbb63,-Math.PI/2,0,0,v.lightPools);
    for(const x of [-.54,.54])part(x,2.56,s*.92,.88,.48,.055,0x284859);
    for(const z of [-.4,.4])part(s*1.18,2.56,z,.055,.48,.61,0x284859);
    part(s*1.93,2.38,0,.48,.74,.54,p.ink);
    part(s*1.93,2.61,0,.51,.18,.57,p.yellow);
    for(const z of [-1.22,1.22]){
      part(s*3.03,1.15,z,1.12,.084,.085,p.white);
      for(const x of [2.57,3.5])part(s*x,.94,z,.08,.51,.08,p.white);
    }
    part(s*3.5,1.15,0,.09,.09,2.46,p.white);
    for(const x of [-2.7,-1.35,1.35,2.7])part(x,.21,s*1.32,.42,.18,.42,p.ink,Math.PI/2,0,0,v.wheels);
    if(wake>.01)for(let i=0;i<6;i++){
      const n=(time*2+i)%6;
      part(Math.sign(h.bank)*(3.45+n*.6*wake),-.21,s*(.82+n*.29),.69,.13,.29*wake,0xd0f1e7,0,-s*Math.sign(h.bank)*.47,0,v.particles);
    }
    const x=s*15;
    v.person(x-s*.9,-3.29,33+s,time,false,Math.atan2(h.x-x,3),h.resume&&s*h.bank>0?'guide':null);
    v.person(x+s*.50,-4.32,39+s,time,false,Math.atan2(h.x-x,4));
    if(h.calling&&v.controlling){
      const y=5.22+Math.sin(time*4)*.22;
      part(s*.44,y-.12,0,1.42,.39,.5,p.ink,0,0,s*.65);
      part(s*.44,y,0,1.27,.32,.48,v.aim?.type==='lift'?0xfff8d4:0xffc33c,0,0,s*.65,v.lights);
    }
  }
}

function riverBridge(v){
  const g=v.city,p=PALETTE, road=v.map;
  const box=(...args)=>v.box(g,...args);
  box(0,-1.27,0,43,1.5,66,0xb39c78);
  for(const side of [-1,1])box(0,-.28,side*19.2,42.8,.53,27.5,0x94ac76);
  box(0,-.37,0,42.7,.15,11.1,0x68b1ba);
  for(const side of [-1,1])for(let i=0;i<13;i++){
    const x=side*(6.35+(i*3.37)%13.72),z=Math.sin(2.9*i)*4;
    if(x>11&&x<18&&z>2||road.lift&&Math.abs(x)>11&&z< -1.7)continue;
    box(x,-.282,z,.46+i%4*.36,.018,.07,0xa0cbc3).userData.ripple=i;
  }
  for(const z of [-4.9,4.9])box(0,-.58,z,road.width+1.6,.95,1.6,0xb8a78b);
  if(road.lift){
    for(const s of [-1,1]){
      // Timber landing with a ticket kiosk on each side of the channel.
      const quay=s*15,kiosk=quay+s*2.35;
      box(quay,-.09,-4.15,7.23,.42,3.98,0x875a46);
      for(let i=0;i<16;i++)box(quay+(i-7.5)*.45,.16,-4.15,.42,.1,3.98,i%3?0xd89a62:0xd08b53);
      for(const end of [-1,1]){
        v.mesh(g,'cylinder',quay+end*3.42,.09,-2.36,.33,1.44,.33,0x54433c);
        v.mesh(g,'cylinder',quay+end*3.42,.82,-2.36,.37,.11,.37,p.yellow);
      }
      box(kiosk,1.25,-4.65,1.94,2.16,1.94,s<0?0x318076:0xc85339);
      box(kiosk,1.52,-3.66,1.56,1.03,.10,p.glass).material=v.shopWindowMaterial;
      const pole=quay-s*3.13;
      v.mesh(g,'cylinder',pole,1.68,-5.7,.14,3.15,.14,p.ink);
      v.mesh(g,'cylinder',pole,3.16,-5.7,.37,.56,.37,p.yellow).material=v.lampMaterial;
      v.mesh(g,'cone',pole,3.53,-5.7,.69,.34,.69,p.ink);
      v.lampPositions.push({x:pole+s*.8,z:-4.7});
      box(kiosk,1.51,-3.59,.08,1.06,.08,p.cream);
      box(kiosk,1.01,-3.55,1.73,.14,.35,p.cream);
      box(kiosk,2.36,-4.65,2.24,.22,2.25,p.cream);
      for(let i=-2;i<=2;i++)box(kiosk+i*.43,2.13,-3.36,.43,.13,.94,i%2?p.cream:p.yellow).rotation.x=.26;
      box(0,.015,s*19.35,9.65,.29,27.1,p.stone);
      box(0,.15,s*19.32,8,.12,27.04,p.road);
      for(const side of [-1,1]){
        box(side*3.84,.221,s*19.25,.075,.018,26.9,p.cream);
        box(side*4.48,.37,s*6.28,.67,.64,.77,0x345766);
        v.mesh(g,'cylinder',side*4.49,.42,s*6,.63,.77,.63,p.yellow).rotation.z=Math.PI/2;
      }
      box(s*4.27,.81,s*12.23,.54,1.31,.53,p.yellow);
      box(s*4.27,1.22,s*12.23,.56,.45,.57,p.ink);
    }
  }else{
    box(0,.015,0,road.width+1.65,.29,65.8,p.stone);
    box(0,.15,0,road.width,.12,65.7,p.road);
    for(const side of [-1,1])box(side*3.84,.221,0,.075,.018,65,p.cream);
  }
  for(let z=-31;z<=31;z+=3)if(!road.lift||Math.abs(z)>6.6)box(0,.221,z,.11,.018,1.45,p.cream);
  for(const side of [-1,1]){
    for(const z of [-9,9])box(side*4.38,.33,z,.70,.27,6,p.stone);
    if(!road.lift){
      box(side*4.55,-.05,0,.24,.46,15.9,0x455b59);
      for(let i=0;i<8;i++){
        const z=-7.5+i*2.15;
        box(side*4.48,.75,z,.18,1.22,.23,0x526e6a);
        box(side*4.48,.31,z,.37,.11,.44,0x435355);
        if(i<7)box(side*4.48,.77,z+1.075,.095,2.25,.095,0x779181).rotation.x=(i%2?1:-1)*1.27;
        if(i%2===0)box(side*4.59,1.08,z,.06,.10,.26,p.cream);
      }
      for(const y of [.67,1.13])box(side*4.48,y,0,.16,.16,16.2,0x688b7d);
    }
    for(let z=-28;z<=29;z+=6)if(Math.abs(z)>10&&(side*z>0||Math.abs(z)>=20)){
      box(side*4.8,.60,z,.19,.99,.23,p.white);
      box(side*4.8,.87,z,.20,.20,.24,p.ink);
    }
    box(side*road.lane,.23,side*(road.entry+1.55),3.5,.025,.24,p.white);
    // Paved refuges keep the two signalers outside the traffic lane.
    const bayZ=side*(road.entry+2.6);
    box(side*5.40,.11,bayZ,2.70,.20,3.8,0xcdba98);
    for(const dz of [-1.6,1.6]){
      box(side*6.53,.61,bayZ+dz,.20,.89,.20,p.ink);
      box(side*6.53,.89,bayZ+dz,.22,.21,.22,p.yellow);
    }
    box(side*5.79,.46,bayZ+.90,.76,.49,.48,0x50736a);
    box(side*5.79,.72,bayZ+.90,.81,.10,.52,0x394d4d);
    box(side*5.79,.81,bayZ+.90,.32,.10,.10,p.stone);
  }
  // Keep the recovery shoulder, the M17 sign and the fuel forecourt clear.
  for(const [x,z,h,kind] of [
    [-18.8,-28,5.5,2],[-15,-25,4,2],[-10,-27,4.7,1],[-19.1,-8.7,4.8,2],[-8.6,-7.7,3.8,0],
    [17.6,-26.4,5.1,2],[13,-28.3,4.3,3],[8.6,-25,3.5,2],[18.4,-22.6,5.4,2],[14.5,-8.84,4.3,2],[10.5,-8.8,4,0],[18.6,-7.5,3.2,1],
    [-17.2,8.2,4.8,2],[-13.65,8.68,3.9,3],[-19.1,11,3.8,2],[-8.75,22.94,4,2],[-14.3,24.5,4.8,2],[-18.2,24,4.3,1],[-12,27.8,4.7,0],
    [18.6,9,3.9,0],[13,13,4,1],[9.2,20,3.5,2],[15.4,20.7,4.8,2],[18.6,25,4.6,2],[12.2,27.8,3.8,3]
  ]){
    tree(v,g,x,-.02,z,h,kind);
    for(let i=0;i<6;i++){
      const a=i*2.4+x,dx=Math.cos(a)*1.13,dz=Math.sin(a)*1.13;
      v.mesh(g,'sphere',x+dx,.11,z+dz,.53,.42,.52,i%2?0x72974b:0x648149);
      v.mesh(g,'cone',x+dx+.19,.21,z+dz,.21,.56,.18,0xb7bd59).rotation.z=.34;
    }
  }
  for(const side of [-1,1])for(let i=0;i<9;i++){
    const x=side*(5.4+i*1.76),z=(i%2?1:-1)*(5.23+i%3*.15);
    if(x>12&&x<17&&z>0)continue;
    if(road.lift&&z<0&&Math.abs(x)>10.9&&Math.abs(x)<19.2)continue;
    v.mesh(g,'sphere',x,-.18,z,.74+i%3*.22,.48,.67,0xa7a68f);
    for(let j=0;j<3;j++)box(x+.33+j*.12,.05+j%2*.14,z-.15,.07,.75+j%2*.23,.07,0x8f9c57).rotation.z=(j-1)*.17;
  }
  // Cork-coloured split rails and rough grass lead down to the bank.
  for(const [x,z,side] of [[-11.75,8.18,1],[-16.4,-7.1,1],[9.1,8.05,1],[15.42,-23.28,-1],[-19.74,21.64,1],[11.3,17.4,1]]){
    for(let i=0;i<4;i++){
      const px=x+i*1.78*side;
      box(px,.52,z,.155,1.14,.161,0x885735);
      box(px,1.08,z,.19,.075,.19,0xeab574);
      if(i<3)for(const y of [.42,.858])box(px+.89*side,y,z+.13,1.79,.141,.10,0xc58a4d);
    }
  }
  for(const side of [-1,1])for(const end of [-1,1])for(let n=0;n<11;n++){
    const x=side*(7.1+n*1.25),z=end*(5.78+.29*Math.sin(n));
    if(x>12&&x<17&&z>0)continue;
    if(road.lift&&z<0&&Math.abs(x)>10.9&&Math.abs(x)<19.2)continue;
    v.mesh(g,'sphere',x,-.185,z,.98+Math.sin(n)*.37,.64,1.11,0x8c9382);
    for(let k=0;k<4;k++){
      const dx=x+(k-1.5)*.136;
      v.mesh(g,'cone',dx,.171,z+.26*end,.16,.51+(k+n)%3*.23,.17,k%2?0xa9b54f:0x688647).rotation.z=(1.5-k)*.26;
    }
  }
  // A moored skiff and wooden landing give the waterline a readable scale.
  box(14.6,-.04,4.76,3.4,.24,1.88,0xb5936c);
  for(let i=0;i<8;i++)box(13.15+i*.41,.095,4.76,.35,.06,1.88,0xcfac7a);
  for(const x of [13.12,16.08])box(x,-.06,3.98,.22,1.02,.24,0x836e54);
  const boatStart=g.children.length;
  v.mesh(g,'sphere',14.6,-.20,2.88,3.48,.64,1.14,p.coral);
  v.mesh(g,'sphere',14.6,.06,2.88,2.97,.23,.88,0x835f4d);
  for(const x of [13.95,15.2])box(x,.15,2.88,.23,.09,.82,p.cream);
  for(const side of [-1,1]){
    box(14.55,.254,2.88+side*.28,2.49,.077,.068,0xf5c976).rotation.y=.13*side;
    box(15.7,.254,2.88+side*.135,.52,.085,.131,0xe29d54).rotation.y=.13*side;
  }
  for(const part of g.children.slice(boatStart))part.userData.bob=true;
  box(-13.4,.098,-18.5,9.3,.37,6.3,p.stone);
  building(v,g,-13.4,-18.5,8.6,3.4,5.6,p.mint,'','depot');
  box(-12.8,.12,-12.4,9.9,.15,5.8,0xada68e);
  box(-13.45,2,-15.59,4.8,3.15,.16,0x556d70);
  for(let y=.65;y<3.3;y+=.38)box(-13.45,y,-15.48,4.67,.08,.08,0x91a49a);
  v.sign(g,'17',-10.15,2.48,-15.55,1.0,.7,'#fff1cb');
  for(const x of [-11.3,-9.7]){
    box(x,.65,-11.7,.60,1.33,.56,p.coral);box(x,1.54,-11.7,.74,.65,.59,p.cream);
    box(x,1.58,-11.38,.46,.25,.04,p.glass);
  }
  for(const x of [-11.9,-9.07])box(x,1.7,-11.7,.12,3.1,.12,p.ink);
  box(-10.48,3.31,-11.7,4.43,.25,1.78,p.coral);box(-10.48,3.47,-11.7,4.48,.10,1.82,p.cream);
  for(const x of [8.0,13.7])box(x,2,-21,.19,3.9,.2,p.ink);
  box(10.85,3.46,-21,6.42,2.16,.23,p.cream);
  box(10.85,3.46,-20.84,6.18,1.96,.09,0x377363);
  v.sign(g,'M 17',10.85,3.5,-20.77,5.6,1.60,'#fff1cb');
  v.mesh(g,'cylinder',OFFICER_POST.x,.18,OFFICER_POST.z,1.75,.25,1.75,p.cream);
  v.postPosition={x:OFFICER_POST.x,z:OFFICER_POST.z};
}

export function buildCity(v) {
  if(v.map.id==='highway'){riverBridge(v);return;}
  const g=v.city,map=v.map,e=map.extent+1,P=PALETTE;
  v.box(g,0,-.72,0,e*2,1.4,e*2,0xcfbba1);v.box(g,0,-.05,0,e*2,.18,e*2,P.stone);
  v.box(g,0,.06,0,e*2,.12,map.width+1.4,0xf2d8af);v.box(g,0,.065,0,map.width+1.4,.12,e*2,0xf2d8af);
  v.mesh(g,'plane',0,.196,0,e*2,map.width,1,P.road,-Math.PI/2);for(const side of [-1,1])v.mesh(g,'plane',0,.196,side*(e+map.width/2)/2,map.width,e-map.width/2,1,P.road,-Math.PI/2);
  for(let d=0;d<4;d++){
    const q=new THREE.Group();q.rotation.y=-d*Math.PI/2;g.add(q);
    for(let z=-e+1;z<-map.entry-2;z+=3)v.box(q,0,.206,z,.10,.018,1.38,P.cream);
    for(const side of [-1,1]){
      for(let z=-e+1;z<-map.entry-1;z+=2){
        const ramp=map.id==='fair'&&d===0&&side===1&&Math.abs(z+FAIR.stop+FAIR.door)<1.9;
        v.box(q,side*(map.width/2+.27),ramp?.24:.25,z,.42,ramp?.062:.28,1.95,ramp?P.yellow:P.cream).rotation.z=ramp?.27:0;
      }
      v.box(q,side*(map.width/2+1.55),.21,-(e+map.entry)/2,2,.22,e-map.entry-1,0xf5dbb1);
    }
    v.box(q,-map.lane,.21,-map.entry-1.6,map.width/2-.35,.024,.26,P.white);
    for(let x=-map.width/2+.3;x<map.width/2;x+=.82)v.box(q,x,.21,-map.entry-.8,.46,.026,1.09,P.white);
    // Slab joints, cast drains and a bolted inspection cover sit clear of the crossing.
    for(let z=-e+2;z<-map.entry-2;z+=2.2){
      for(const side of [-1,1])v.box(q,side*(map.width/2+1.55),.328,z,1.94,.012,.026,0xd3bfa4);
    }
    v.mesh(q,'cylinder',1.06,.207,-18,.92,.024,.92,0x56565b);
    for(const off of [-.22,0,.22])v.box(q,1.06,.225,-18+off,.63,.012,.043,0x838086);
    const drainX=map.width/2-.28,drainZ=map.id==='fair'&&d===0?-18:-13;
    v.box(q,drainX,.215,drainZ,.39,.021,1.04,0x49494e);
    for(let j=0;j<5;j++)v.box(q,drainX,.232,drainZ-.38+j*.19,.33,.02,.061,0x97928b);
    // Continue the pavement under the buildings, leaving the working quay clear.
    const block=map.id==='harbor'&&d===1?10: e-6;
    v.box(q,-(e+6)/2,.144,-6-block/2,e-6,.27,block,0xf0d4a9);
    for(const z of [-11,-21]){
      for(const [y,diameter,h,c] of [[.46,.36,.33,P.ink],[.68,.24,.13,brassColor],[3.93,.23,.15,brassColor]])
        v.mesh(q,'cylinder',-map.width/2-.23,y,z,diameter,h,diameter,c);
      v.box(q,-map.width/2-.68,4.49,z,.77,.16,.74,P.glass);
      v.box(q,-map.width/2-.68,4.58,z,.53,.08,.5,P.ink);
      v.mesh(q,'cylinder',-map.width/2-.23,2.3,z,.17,4.4,.17,P.ink);v.box(q,-map.width/2-.49,4.49,z,.90,.17,.17,P.ink);
      const lamp=v.box(q,-map.width/2-.68,4.31,z,.62,.25,.59,P.cream);lamp.material=v.lampMaterial;
      const pos=new THREE.Vector3(-map.width/2-.68,.23,z).applyAxisAngle(v.up,-d*Math.PI/2);v.lampPositions.push(pos);
    }
    for(let i=0;i<2;i++){
      if (map.id==='harbor' && d===1 && i===1) continue; // Container yard.
      const [x,z]=i===0?(d===2?[-7.77,-14.99]:d===1?[-8.26,-10.72]:[-7.64,-11.55]):[[-10.35,-15.75],[-11.12,-16.13],[-8.23,-18.68],[-11.26,-13.68]][d];
      const bed=(dx,y,dz,...args)=>v.box(q,x+dx,y,z+dz,...args);
      bed(0,.415,0,2.54,.29,2.45,0xbb8860);
      bed(0,.585,0,2.68,.16,2.57,P.cream);
      bed(0,.675,0,2.35,.055,2.24,0x79934d);
      if(d!==2||i!==0)tree(v,q,x,.70,z,i?3.96:3.34,i?1:d===3?3:0);
      for(const side of [-1,1])for(let n=0;n<5;n++){
        const xx=x-.88+n*.44,zz=z+side*.88;
        v.mesh(q,'sphere',xx,.774,zz,.52,.36,.43,n%2?0x48744d:0x719f51);
        v.mesh(q,'sphere',xx,.96,zz,.21,.16,.19,(n+d)%2?0xffbe38:0xe75d49);
      }
    }
    if(d===1){
      // A quiet pocket between the shelter and the yellow house.
      streetBench(v,q,-17.32,-7.7);
    }else streetBench(v,q,-10.65,-7.33);
  }
  const post=OFFICER_POST;
  v.mesh(g,'cylinder',post.x,.128,post.z,1.76,.18,1.76,P.stone);
  v.mesh(g,'cylinder',post.x,.24,post.z,1.58,.10,1.58,P.glass);
  v.mesh(g,'cylinder',post.x,.297,post.z,1.57,.075,1.57,P.cream);
  dutyStation(v,g);
  if(map.id==='fair')buildFair(v,g);
  else if(map.id==='harbor')building(v,g,-16,-18,7,6.2,6.2,P.glass,'DOCK');
  else {
    clockHall(v,g,-16,-18);
    // A two-tier fountain and four flower beds in front of the town hall.
    const x=-16, z=-10;
    v.box(g,x,.23,z,9.55,.18,7.2,0xa7bc88);
    v.mesh(g,'cylinder',x,.36,z,6.4,.34,5.8,P.stone);
    v.mesh(g,'cylinder',x,.67,z,4.9,.56,4.9,P.cream);
    v.mesh(g,'cylinder',x,.97,z,4.35,.11,4.35,0x70b5c5);
    v.mesh(g,'cylinder',x,1.51,z,.70,1.14,.70,P.cream);
    v.mesh(g,'cylinder',x,2.08,z,2.25,.30,2.25,P.cream);
    v.mesh(g,'cylinder',x,2.245,z,1.93,.085,1.93,0x459fae);
    v.mesh(g,'cylinder',x,2.34,z,.26,.23,.26,brassColor);
    v.mesh(g,'cylinder',x,1.04,z,1.22,.19,1.22,0xe2bb85);
    for(let k=0;k<16;k++){
      const a=k*Math.PI/8;
      v.box(g,x+Math.cos(a)*2.365,.964,z+Math.sin(a)*2.365,.329,.124,.898,k%2?P.cream:0xeac292).rotation.y=-a;
    }
    for (const side of [-1,1]) for (const end of [-1,1]) {
      const bedX=x+side*2.85, bedZ=z+end*2.05;
      v.box(g,bedX,.43,bedZ,1.8,.42,1.35,P.cream);
      v.mesh(g,'sphere',bedX,.72,bedZ,1.7,.65,1.28,0x80a778);
      for(let petal=0;petal<3;petal++)v.mesh(g,'sphere',bedX-.48+petal*.45,.98,bedZ+(petal%2)*.22,.35,.28,.35,end<0?P.yellow:P.coral);
    }
  }
  if(map.id!=='fair')building(v,g,-23,-10,4.6,5.5,5.5,P.lime);
  building(v,g,-8.9,-22.2,4.4,5.5,5.3,P.coral);
  if (map.id === 'harbor') drawQuay(v,g,e);
  else if(map.id==='garden'){
    schoolhouse(v,g);
    building(v,g,22,-10.5,5.6,7.8,6.3,P.coral);
  }
  if(map.id!=='fair')building(v,g,8.5,-22.6,4.4,5.3,4.6,P.yellow);
  building(v,g,-17.5,17.5,8.3,4.5,6.7,P.coral,'PIZZA');
  building(v,g,-23,9.1,4.5,4.2,4.2,P.yellow,'CAFE');
  building(v,g,16.7,18.3,7.2,5.8,6.4,map.id==='fair'?P.plum:P.mint,'MARKET');
  if(map.id!=='harbor')building(v,g,22.7,9.4,4.3,4.2,5.2,0xd99488);
  // Pocket gardens frame the outside of the diorama without blocking the crossings.
  const gardens=[[-22.95,-18.45,3.8,5.55,0],[-15.42,-23.49,6.73,2.66,1],
    [-9.67,20.04,4.27,8.9,1],[-23.94,18.48,2.13,7.94,1],[10.61,23.02,4.35,3.55,3]];
  if(map.id==='garden')gardens.push([22.62,-19.61,4.73,8.22,0],[23.46,18.9,2.94,8.55,1]);
  else if(map.id==='harbor')gardens.push([-16.04,-10.18,7.32,3.75,3]);
  else {
    gardens.splice(0,2,[8.6,-21.38,3.8,8.6,3]);
    gardens.push([24,-19.61,3.3,8.22,0],[23.46,18.9,2.94,8.55,1]);
  }
  for(const [x,z,w,d,kind] of gardens){
    v.box(g,x,.338,z,w,.16,d,0xc69566);
    v.box(g,x,.43,z,w-.19,.092,d-.19,0x8fac5e);
    tree(v,g,x,.473,z,kind===1?4.6:3.72,kind);
    const long=d>w,n=Math.floor(Math.max(w,d)/.755);
    for(let j=0;j<n;j++){
      const along=(j-(n-1)*.5)*.713,offset=(Math.min(w,d)*.5-.43)*Math.sign(long?x:z);
      const bx=x+(long?offset:along),bz=z+(long?along:offset);
      v.mesh(g,'sphere',bx,.697,bz,.94,.717,.87,j%2?0x548752:0x77a64d);
      if(j%3!==1)v.mesh(g,'sphere',bx-.06,1.01,bz+.086,.23,.184,.213,j%2?P.coral:P.yellow);
    }
  }
  // A stripe is a sector of the canopy, including its hanging edge.
  v.geometry.parasol??=new THREE.ConeGeometry(.5,1,2,1,true,0,Math.PI/6);
  for(const x of [-20.25,-18.5,-16.75,-15])
    for(const z of [10.1,11.86,13.62])v.box(g,x,.265,z,1.72,.094,1.72,0xd7ba98);
  for(const x of [-19.15,-16.52]){
    const z=11.66,tint=x<-18?0xd95540:0xf0a038;
    v.mesh(g,'cylinder',x,1.68,z,.077,2.77,.077,P.ink);
    for(let i=0;i<12;i++){
      const a=i*Math.PI/6,mid=a+Math.PI/12,c=i%2?tint:P.white;
      v.mesh(g,'parasol',x,2.875,z,2.38,.67,2.38,c).rotation.y=a;
      v.box(g,x+1.15*Math.sin(mid),2.484,z+1.15*Math.cos(mid),.61,.14,.064,c).rotation.y=mid;
    }
    v.mesh(g,'sphere',x,3.19,z,.155,.20,.155,brassColor);
    v.mesh(g,'cylinder',x,.387,z,.56,.14,.56,P.ink);
    v.mesh(g,'cylinder',x,1.15,z,1.25,.13,1.25,P.cream);
    for(const side of [-1,1]){
      v.box(g,x,.736,z+side*.96,.58,.122,.55,P.mint);
      v.box(g,x,1.026,z+side*1.17,.58,.53,.105,P.mint);
      for(const sx of [-.20,.20])for(const sz of [-.17,.17])v.box(g,x+sx,.505,z+side*.96+sz,.067,.41,.067,P.ink);
      v.mesh(g,'cylinder',x+side*.27,1.24,z+side*.19,.39,.048,.39,P.white);
      v.mesh(g,'cylinder',x+side*.27,1.355,z+side*.19,.22,.187,.22,tint);
      v.mesh(g,'cylinder',x+side*.27,1.454,z+side*.19,.164,.012,.164,0x6a4439);
    }
  }
  // Street-facing shelter, timetable and a slatted seat on brackets.
  for(const z of [-14.8,-10.8]){
    v.box(g,7.53,1.56,z,.14,2.62,.14,P.glass);
    v.box(g,7.53,.39,z,.36,.19,.35,P.cream);
    v.box(g,7.58,2.7,z,.98,.14,.14,P.glass);
    v.box(g,7.58,2.4,z,.108,.79,.104,P.glass).rotation.z=.73;
  }
  v.box(g,7.49,2.92,-12.8,1.71,.23,4.52,P.mint);
  v.box(g,7.33,2.802,-12.8,.24,.065,2.98,P.cream).material=v.lampMaterial;
  v.box(g,7.48,3.06,-12.8,1.76,.11,4.57,P.cream);
  for(let i=0;i<5;i++){
    const z=-14.4+i*.8;
    v.box(g,7.49,3.126,z,1.491,.05,.721,0x619c94);
    v.box(g,7.49,3.161,z,.059,.03,.734,0xc0d4b8);
  }
  v.box(g,8.12,1.56,-12.8,.12,2.56,4.12,0x79a69d);
  for(const z of [-14.44,-12.8,-11.16])v.box(g,7.75,.65,z,.64,.31,.12,P.ink);
  for(const x of [7.46,7.69,7.92])v.box(g,x,.83,-12.8,.197,.12,3.47,0xd88448);
  for(const y of [1.12,1.36])v.box(g,8.014,y,-12.8,.105,.18,3.47,0xcb7941);
  v.box(g,8,2.04,-13.6,.107,.94,1.3,P.cream);
  for(let i=0;i<4;i++)v.box(g,7.925,2.31-i*.17,-13.6,.065,.074,1.06,i?P.glass:P.coral);
  for(const z of [-14.905,-10.695])v.box(g,7.53,1.928,z,.15,.091,.099,brassColor);
  v.box(g,7.48,2.49,-10.67,1.16,.52,.163,0x276d6a);
  v.sign(g,'BUS',7.48,2.49,-10.575,1,.41,'#fff3d2');

}

export function animateCity(v,game,night){
  const still=game.liveTour===undefined&&(v.reducedMotion||v.qualityLevel==='low'),time=still?0:game.time;
  if(v.map.id==='fair'){
    animateFair(v,time,night);
    if(v.qualityLevel!=='low'){
      for(const [i,x] of [-22.74,-21.65,-18.2,-13.39].entries())
        v.person(x,-8.48,50+i,time,false,Math.PI+i*.09-0.18,i===2?'guide':null);
      v.person(14.55,-12.15,54,time,false,2.68);
      v.person(13.45,-11.74,55,time,false,1.81);
      const stride=Math.cos(time*.41);
      v.person(-19.42+4.83*Math.sin(time*.41),-7.12,56,time,Math.abs(stride),Math.atan(stride*13));
    }
  }
  if(v.map.id==='harbor'&&night>.05){
    const x=v.lighthouseTarget.x,z=23,a=time*.94;
    const lens=x+.82*Math.sin(a),depth=z+.82*Math.cos(a);
    const glow=2.2+4*Math.max(0,Math.cos(a-v.cameraAngle))**6;
    v.instance(v.lights,lens,7.36,depth,.73,.68,.12,0xffedac,0,a);
    v.instance(v.lightPools,lens,7.36,depth,glow*1.6,glow,1,0xffdd85,0,v.cameraAngle);
    v.instance(v.lightPools,x,.38,19.35,2.4,4,1,0xffca79,-Math.PI/2);
    for(const z of [11.1,17.1])v.instance(v.lightPools,23.52,.83,z,3.8,3.8,1,0xffc674,-Math.PI/2);
    for(const berth of Object.values(SAILINGS))v.instance(v.lightPools,21.67,.37,berth.z+3.46,4,4,1,0xffbf73,-Math.PI/2);
  }
  if(v.map.lift)drawLiftBridge(v,game.highway,time,night);
  if(time!==v.lastBreeze){
    v.lastBreeze=time;
    // Keep baked rotations and scales. Only translations change so shadows follow the same meshes.
    for(const {batch,index,x,y,z,wind,bob,ripple} of v.movingScenery){
      const m=batch.instanceMatrix.array,at=index*16+12;
      if(bob)m[at+1]=y+.052*Math.sin(time*1.72);
      else if(ripple!==undefined){
        m[at]=x+(v.map.id==='harbor'?.19:.71)*Math.sin(time*.91+ripple);
        m[at+2]=z+.079*Math.cos(time*1.6+ripple);
      }else{
        const bend=.018*y*(Math.sin(time*1.57+wind)+.35*Math.sin(time*2.42+wind));
        m[at]=x+bend;m[at+2]=z+bend*.43;
      }
    }
    for(const mesh of v.swayBatches)mesh.instanceMatrix.needsUpdate=true;
  }
  const dot=(x,y,z,w,h,d,c)=>v.instance(v.particles,x,y,z,w,h,d,c);
  if(v.map.id==='garden'){
    // All four clock faces tell the same in-game time.
    for(let i=0;i<4;i++){
      const pivot=v.sceneryRoot??=new THREE.Object3D();
      pivot.position.set(-16,9,-18);pivot.rotation.set(0,i*Math.PI/2,0);pivot.updateMatrix();
      for(const minute of [0,1]){
        const a=game.timeOfDay*Math.PI*(minute?48:4),r=minute?.403:.297;
        v.instance(v.cars,Math.sin(a)*r,Math.cos(a)*r,2.076+minute*.079,minute?.074:.126,r*2,.056,PALETTE.ink,0,0,-a,pivot.matrix);
      }
    }
    for(let j=0;j<6;j++){
      const a=j*Math.PI/3,dx=Math.sin(a),dz=Math.cos(a);
      for(let i=0;i<8;i++){
        const f=(i+(time*8%1))/8,r=.91+f*1.03;
        dot(-16+dx*r,2.29+.17*f-1.42*f*f,-10+dz*r,.107,.116+.242*f,.107,i%3?0x84e1e2:0xbaffee);
      }
      const f=(time*1.4+j*.151)%1;
      dot(-16+dx*.53*f,2.41+f*(3.46-3.57*f),-10+dz*.53*f,.135,.215,.135,0xa1e4e6);
      dot(-16+dx*1.951,1.036,-10+dz*1.951,.356+f*.23,.092,.35,0xa9edf1);
    }
    dot(-16,2.727,-10,.16,.714,.16,0x86d7da);
  }
  if(night>.35||still||v.map.id==='fair')return;
  // Bank into the turn above the tallest roof. Wing tips trail the shoulder beat.
  for(let i=0;i<3;i++){
    const a=time*.145+i*.48,flap=Math.sin(time*7+i)*.41+.13;
    const root=v.sceneryRoot??=new THREE.Object3D();
    root.position.set(-11+Math.sin(a)*9.7,14.7+i*.56+.47*Math.sin(a*4),-12+Math.cos(a)*8.8);
    root.rotation.set(.08,Math.PI/2+a,-.21,'YXZ');root.scale.setScalar(1);root.updateMatrix();
    v.instance(v.particles,0,0,0,.224,.19,.68,0xfff7dc,0,0,0,root.matrix);
    v.instance(v.cars,0,0,.38,.085,.064,.175,0xf2ab3e,0,0,0,root.matrix);
    for(const s of [-1,1]){
      const x=Math.cos(flap)*.44,y=Math.sin(flap)*.44;
      v.instance(v.cars,s*x*.5,y*.5,.014,.47,.063,.193,0xfff5dc,0,0,s*flap,root.matrix);
      v.instance(v.cars,s*(x+.152),y-.058,-.064,.375,.047,.124,0x516975,0,s*.41,-s*.34,root.matrix);
    }
  }
}
