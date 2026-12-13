import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

const ink=0x322f34, cream=0xffe9be, brass=0xd89c43, leather=0x654539;
export const residents=[
  {coat:0xc55843,skin:0xc68a62,hair:0x3f302b,pants:0x41586a,size:1.00}, // Bicycle messenger
  {coat:0x598a82,skin:0xe7b794,hair:0xa5a094,pants:0x564956,size:.94}, // Gardener
  {coat:0xf1cc8c,skin:0x915e47,hair:0x352d2e,pants:0x4d6670,size:1.07}, // Baker
  {coat:0x4e7fa0,skin:0xf0c29e,hair:0xac6945,pants:0x735c55,size:.78}, // Schoolchild
  {coat:0x98617a,skin:0xb08062,hair:0x4b3433,pants:0x475867,size:1.03}, // Photographer
  {coat:0x809159,skin:0xe2b08a,hair:0x69514a,pants:0x435963,size:1.00}, // Commuter
  {coat:0x534c70,skin:0xae7852,hair:0x392d29,pants:0x615665,size:1.05}, // Cellist
  {coat:0x5d9a91,skin:0xc58766,hair:0x49332e,pants:0x466e70,size:.98}, // Nurse
  {coat:0x616f89,skin:0xe1ad81,hair:0x774737,pants:0x424e58,size:1.10}, // Mechanic
  {coat:0xdb9650,skin:0xa86d54,hair:0x382e30,pants:0x3c4a51,size:.92}, // Skater
  {coat:0x729958,skin:0xebb388,hair:0x8b4d35,pants:0x685869,size:.97}, // Florist
  {coat:0xa27962,skin:0xca9577,hair:0xc6beb1,pants:0x4b595d,size:.96}, // Retired teacher
];
const outfits=[0x457a87,0xb65d4c,0xc89e57,0x637c54,0x866882,0x4e6883];
export const residentLooks=Array.from({length:residents.length*outfits.length},(_,i)=>{
  const style=i%residents.length, kit=Math.floor(i/residents.length);
  return {style,kit,coat:kit?outfits[(style+kit)%outfits.length]:residents[style].coat,
    build:[.95,1.08,1,.91,1.04,1.10][(style+kit)%6],stride:[.9,1.08,.96,1.13,.84,1.02][(style+kit*5)%6]};
});
export function residentAt(id,seed=0){return residentLooks[((id*29+(seed>>>0)%residentLooks.length)%residentLooks.length+residentLooks.length)%residentLooks.length];}
export const classmates=[
  {style:3, kit:0, coat:0x507f97, size:.80, build:.97, stride:1.04},
  {style:4, kit:4, coat:0xd19a4c, size:.75, build:1.02, stride:.96},
  {style:10,kit:5, coat:0x729883, size:.83, build:.94, stride:1.07}
];
export const roadWorker={coat:0x344e60,skin:0xc28c68,hair:0x513c32,pants:0x314b59,size:1.05};
const officer={coat:0x32675f,skin:0xdfa377,hair:0x504338,pants:0x334756,size:1.20};
export const joints={body:[0,0,0],head:[0,1.36,0],leftLeg:[-.135,.68,0],rightLeg:[.135,.68,0],leftArm:[-.30,1.24,0],rightArm:[.30,1.24,0]};
const oval=new THREE.SphereGeometry(.5,12,8), block=new RoundedBoxGeometry(1,1,1,1,.14), drum=new THREE.CylinderGeometry(.5,.5,1,16);
const smallOval=new THREE.SphereGeometry(.5,8,5),simpleBlock=new THREE.BoxGeometry(),smallDrum=new THREE.CylinderGeometry(.5,.5,1,8);
const matrix=new THREE.Object3D(), tint=new THREE.Color();

export function figureParts(style,low=false) {
  const parade=style==='parade',hero=style==='officer'||parade, worker=style==='worker', look=hero?officer:worker?roadWorker:residents[style], {coat,skin,hair,pants}=look;
  const parts={}, coloredUniform=[], eyeRanges=[];
  let pieces=[],vertexOffset=0, headCount=0;
  const headPieces=[],headCloth=[];
  function shape(base,x,y,z,w,h,d,color,rz=0,rx=0) {
    if(low){
      if(Math.max(w,h,d)<.045)return;
      base=base===oval?smallOval:base===block?simpleBlock:base===drum?smallDrum:base;
    }
    const g=base.index?base.toNonIndexed():base.clone();
    const head=!parts.body && y>=1.45;
    matrix.position.set(x,head?y-joints.head[1]:y,z);matrix.scale.set(w,h,d);matrix.rotation.set(rx,0,rz);matrix.updateMatrix();g.applyMatrix4(matrix.matrix);
    const count=g.attributes.position.count, rgb=new Float32Array(count*3);
    tint.setHex(color);
    const pos=g.attributes.position, normal=g.attributes.normal;
    for(let i=0;i<count;i++){
      const shade=.90+.10*Math.max(-1,normal.getY(i));
      const warmth=color===skin?Math.max(0,1-Math.abs(pos.getY(i)-.25)*8)*.04:0;
      rgb[i*3]=tint.r*(shade+warmth);rgb[i*3+1]=tint.g*shade;rgb[i*3+2]=tint.b*(shade-warmth*.4);
    }
    if(hero&&color===coat)(head?headCloth:coloredUniform).push({start:head?headCount:vertexOffset,count});
    g.setAttribute('color',new THREE.BufferAttribute(rgb,3));
    const fabric=new Float32Array(count);
    if(color===coat)for(let i=0;i<count;i++)fabric[i]=.90+.10*normal.getY(i);
    g.setAttribute('fabric',new THREE.BufferAttribute(fabric,1));
    if(head){headCount+=count;headPieces.push(g);}else{vertexOffset+=count;pieces.push(g);}
  }
  const ball=(...a)=>shape(oval,...a), box=(...a)=>shape(block,...a), cyl=(...a)=>shape(drum,...a);
  function finish(key){
    const geometry=mergeGeometries(pieces);geometry.userData.cloth=coloredUniform.splice(0);
    parts[key]=geometry;pieces=[];vertexOffset=0;
  }
  // The jacket flares at the hem, tapers around the waist and rounds over the shoulders.
  const profile=[[.19,.60],[.28,.64],[.26,.79],[.28,1.03],[.31,1.18],[.30,1.26],[.18,1.32],[.10,1.33]];
  const skirt=style===1||style===10, broad=hero||worker||style===2||style===8;
  const tailor=new THREE.LatheGeometry(profile.map(([r,y])=>new THREE.Vector2(r*(skirt&&y<.8?1.22:broad&&y>1.05?1.08:1),y-(skirt&&y<.8?.10:0))),low?10:20);
  shape(tailor,0,0,0,1,1,.74,coat);
  ball(0,1.35,0,.22,.24,.20,style===3?0x527777:skin);
  // Face rings define a broad brow, high cheeks and a forward chin in profile.
  const capped=hero||worker||[0,2,3,6,7,8,9,11].includes(style);
  // Fit both the skull and the hair shell inside the crown, preserving the brow.
  const crownY=y=>capped&&y>.16?.16+(y-.16)*.51:y;
  const outline=[[.008,-.32,.06],[.14,-.28,.055],[.211,-.205,.033],[.269,-.12,.019],[.303,-.035,.008],[.307,.077,0],[.295,.19,-.01],[.246,.268,-.018],[.13,.321,-.012],[.004,.335,0]];
  const contour=new THREE.CatmullRomCurve3(outline.map(p=>new THREE.Vector3(...p)),false,'centripetal');
  const rings=contour.getPoints(low?18:42).map(p=>p.toArray());
  const headMesh=new THREE.LatheGeometry(rings.map(([r,y])=>new THREE.Vector2(r,y)),low?18:48);
  const verts=headMesh.attributes.position;
  const bulge=(x,y,w,h)=>Math.exp(-(x*x/(w*w)+y*y/(h*h)));
  for(let i=0;i<verts.count;i++){
    const x=verts.getX(i),y=verts.getY(i),z=verts.getZ(i);
    const front=Math.max(0,z/.30), cheek=Math.abs(x);
    const nose=(hero?.086:style===3?.052:.069)*bulge(x,y+.058,.063,.056)+.043*bulge(x,y-.001,.050,.135);
    const relief=nose+.035*bulge(cheek-.163,y+.075,.081,.079)-.018*bulge(cheek-.108,y-.021,.083,.060)
      +.026*bulge(cheek-.115,y-.078,.103,.033)+.023*bulge(x,y+.18,.096,.053);
    verts.setY(i,crownY(y));
    verts.setZ(i,z*.93+rings[i%rings.length][2]+front*relief);
    const jawBlend=THREE.MathUtils.smoothstep(-y,.025,.18);
    verts.setX(i,x*(1+jawBlend*(hero||style===8?.06:style===6?-.09:0)));
  }
  headMesh.computeVertexNormals();
  shape(headMesh,0,1.67,0,style===3?.95:1,style===1?.92:1,1,skin);
  const smileLift=hero?.006:style===3||style===10?.025:style===11?.008:.014;
  const iris=hero?0x577061:style===3?0x436f79:0x78533f;

  // A continuous hairline follows the temples, the part and the nape.
  const segments=low?16:32,rows=low?8:16;
  const hairShell=new THREE.LatheGeometry(Array.from({length:rows+1},(_,j)=>new THREE.Vector2(.30,j/rows)),segments);
  const scalp=hairShell.attributes.position;
  for(let i=0;i<scalp.count;i++){
    const angle=Math.floor(i/(rows+1))*Math.PI*2/segments, t=(i%(rows+1))/rows;
    const front=Math.cos(angle), bob=style===10||style===7;
    const hairline=(bob?-.097:-.01)+(bob?.25:.165)*front+.027*Math.sin(angle*2+(Number.isInteger(style)?style:.4));
    const y=hairline+(.335-hairline)*t;
    const k=Math.max(1,rings.findIndex(p=>p[1]>=y-1e-6)),a=rings[k-1],b=rings[k];
    const f=Math.max(0,Math.min(1,(y-a[1])/(b[1]-a[1]||1)));
    const volume=(capped?.022:.040)*(1-t)+.009*Math.sin(angle*7+t*3)*(1-t);
    const r=(a[0]+(b[0]-a[0])*f+volume)*(t===1?0:1);
    scalp.setXYZ(i,Math.sin(angle)*r, crownY(y+(capped?.018:.046)*t),front*r*.95+a[2]+(b[2]-a[2])*f);
  }
  hairShell.computeVertexNormals();shape(hairShell,0,1.67,0,style===3?.95:1,style===1?.92:1,1,hair);
  if(!capped)for(let i=0;i<3;i++){
    ball(-.13+i*.076,1.851+i*.013,.179-i*.013,.184,.104,.117,hair,.33);
  }
  if(!low){
    const locks=hero?5:style===4?9:6;
    for(let i=0;i<locks;i++){
      const a=(i/(locks-1)-.5)*3.55;
      ball(Math.sin(a)*.235,(capped?1.735:1.79)+.048*Math.cos(a),-.071-Math.cos(a)*.15,
        .146,.20+(i%2)*.041,.143,hair,Math.sin(a)*.25);
    }
  }
  for(const side of [-1,1]){
    ball(side*.287,1.63,.008,.11,.18,.12,skin);
    ball(side*.252,1.765,.108,.084,.186,.124,hair,-side*.17);
    ball(side*.301,1.636,.050,.047,.094,.051,0xb87859);
    const eyeStart=headCount;
    const eyeY=1.691+(hero?side*.004:0), eyeZ=.265;
    ball(side*.110,eyeY,eyeZ,.103,.061,.037,0xf5ddba);
    ball(side*.108,eyeY+.001,eyeZ+.017,.061,.058,.019,iris);
    ball(side*.108,eyeY+.002,eyeZ+.026,.032,.039,.010,ink);
    ball(side*.108-.009,eyeY+.012,eyeZ+.032,.019,.018,.008,cream);
    eyeRanges.push([eyeStart,headCount]);
    if(!low&&!hero&&!worker){
      ball(side*.107,1.721,.275,.11,.015,.019,hair,side*.046);
      if(style===3||style===10||style===4)for(let k=0;k<3;k++)
        ball(side*(.132+k*.023),1.621+k%2*.017,.257-k*.01,.013,.012,.012,0xaa6846);
    }
    ball(side*.112,1.721,.262,.113,.027,.035,skin,side*.055);
    ball(side*.114,1.747+(hero?side*.009:0),.254,hero?.153:.132,hero?.045:.031,.045,hair,side*(hero?.17:.085));

    box(side*.07,1.266,.16,.108,.12,.034,hero?cream:coat,-side*.45);
  }
  const smile=new THREE.CatmullRomCurve3([[-.061,.005,0],[-.027,-.007,.015],[.023,-.006,.017],[.066,smileLift,0]].map(p=>new THREE.Vector3(...p)));
  shape(new THREE.TubeGeometry(smile,8,.009,5,false),.004,1.506,.281,1,1,1,0x895948);
  if(hero){
    for(const side of [-1,1]){
      ball(side*.062,1.548,.281,.161,.073,.074,hair,side*.23);
      ball(side*.128,1.552,.270,.084,.042,.048,hair,side*.41);
      ball(side*.17,1.742,.212,.071,.037,.051,0x756451,side*.12);
    }
    const crown=new THREE.LatheGeometry([[.24,0],[.294,.028],[.376,.105],[.361,.166],[.28,.201],[0,.207]].map(([r,y])=>new THREE.Vector2(r,y)),20);
    shape(crown,0,1.858,-.008,1,1,.87,parade?0xfff0ce:coat,-.045,-.09);
    cyl(0,1.86,.007,.652,.097,.55,ink);
    ball(0,1.81,.178,.64,.070,.49,0x303737,0,.09);
    const badge=new THREE.Shape();
    badge.moveTo(0,-.074);badge.quadraticCurveTo(-.087,-.035,-.085,.065);
    badge.lineTo(-.036,.061);badge.lineTo(0,.093);badge.lineTo(.036,.061);badge.lineTo(.085,.065);
    badge.quadraticCurveTo(.087,-.035,0,-.074);
    const crest=new THREE.ExtrudeGeometry(badge,{depth:.015,bevelEnabled:true,bevelSize:.008,bevelThickness:.006,bevelSegments:1});
    shape(crest,0,1.91,.302,1,1,1,brass);
    ball(0,1.924,.325,.061,.067,.021,0xffdb7a);
    for(const side of [-1,1])ball(side*.273,1.857,.168,.047,.047,.032,brass);
    cyl(0,1.873,.012,.657,.019,.558,brass);
    box(0,1.13,.215,.068,.24,.034,ink);
    for(const side of [-1,1]){
      box(side*.29,1.26,.012,.16,.045,.18,brass,side*-.16);
      box(side*.155,1.04,.188,.115,.097,.027,coat);
      box(side*.155,1.082,.208,.127,.027,.03,cream);
    }
    if(parade){
      // A folded ribbon and a suspended enamel medal sit in front of the jacket.
      box(-.148,1.164,.242,.108,.089,.017,0xa93430);
      for(const side of [-1,1])box(-.148+side*.029,1.164,.254,.014,.089,.012,cream);
      cyl(-.148,1.086,.254,.117,.023,.117,brass,0,Math.PI/2);
      cyl(-.148,1.086,.27,.078,.016,.078,0x236185,0,Math.PI/2);
      ball(-.148,1.086,.285,.039,.043,.01,0xffdb73);
      for(const i of [0,1]){
        const braid=new THREE.CatmullRomCurve3([[.32,1.27,.06],[.30,1.1-i*.031,.186],[.21,1.01-i*.03,.247],[.075,1.115,.26]].map(p=>new THREE.Vector3(...p)));
        shape(new THREE.TubeGeometry(braid,16,.012,6,false),0,0,0,1,1,1,i?brass:0xffdd85);
      }
    }else box(-.126,1.157,.208,.089,.093,.024,brass,.1);
    box(.031,.998,.207,.061,.55,.038,leather,-.48);
    cyl(0,.770,0,.557,.089,.409,ink);box(0,.771,.216,.11,.063,.027,brass);
    for(let j=0;j<3;j++)ball(.02,1.09-j*.117,.217,.038,.04,.024,brass);
    box(.17,1.145,.209,.108,.12,.044,ink);
    for(let j=0;j<3;j++)box(.17,1.13+j*.024,.235,.076,.008,.008,0x9baa96);
    // Tailored lapels, belt loops, radio cord and flapped pouch.
    for(const side of [-1,1]){
      box(side*.117,1.213,.174,.11,.208,.049,parade?0x152947:0x244c4b,side*.47);
      box(side*.195,.776,.16,.045,.116,.039,leather,side*.15);
      box(side*.166,.91,.162,.138,.037,.034,0x285550,side*.14);
    }
    const cord=new THREE.CatmullRomCurve3([[.17,1.22,.21],[.23,1.27,.175],[.285,1.22,.105],[.278,1.00,.04],[.23,.85,.12]].map(p=>new THREE.Vector3(...p)));
    shape(new THREE.TubeGeometry(cord,14,.014,5,false),0,0,0,1,1,1,ink);
    box(.221,.758,.106,.137,.193,.113,leather);
    box(.221,.815,.166,.143,.064,.03,0x825b43);
    box(-.248,.79,.074,.098,.21,.108,ink);box(-.248,.94,.08,.027,.16,.023,ink);
  } else if(worker){
    ball(0,1.923,-.005,.65,.29,.57,0xf6b535);
    cyl(0,1.872,.019,.722,.05,.653,0xfbd36a);
    box(0,2.044,0,.087,.05,.34,0xffcf5c);
    for(const side of [-1,1]){
      ball(side*.295,1.688,0,.116,.16,.14,0xdd8c37);
      box(side*.143,1.01,.133,.215,.52,.16,0xd9e749,-side*.08);
      box(side*.14,1.16,.223,.053,.245,.025,0xfff3c4,-side*.16);
      box(side*.14,.91,.23,.218,.055,.025,0xf0ead0);
    }
    cyl(0,.862,0,.555,.076,.431,0xd2dd49);
    box(0,1.03,-.163,.47,.44,.12,0xd9e749);
    box(0,.94,-.232,.43,.05,.024,0xfff3c4);
  } else if(style===0 || style===3){
    ball(0,1.952,-.015,.68,.249,.57,style===0?0xddae46:0xba614d);
    ball(0,1.904,.185,.57,.054,.44,style===0?0x96673a:0x84504a);
    if(!low){
      ball(0,2.079,-.027,.073,.047,.068,cream);
      box(0,1.974,.264,.098,.067,.028,cream);
      for(const s of [-1,1])ball(s*.332,1.956,-.012,.013,.036,.034,leather);
    }
    box(.03,1.025,.2,.058,.54,.036,leather,-.49);
    box(style===0?.23:0,.89,style===0?.07:-.225,style===0?.22:.43,.36,.18,style===0?leather:0xca9554);
    box(0,1.21,.20,.19,.065,.04,cream);
    if(style===3){
      ball(0,.995,-.244,.471,.439,.22,0xaf6849);
      box(0,1.094,-.356,.396,.163,.055,0xdc9f5b);
      if(!low){
        box(0,.925,-.36,.293,.154,.064,0xd78b42);
        box(0,.976,-.396,.291,.022,.012,cream);
        for(const s of [-1,1]){
          box(.109*s,1.038,-.391,.044,.138,.027,leather);
          box(.109*s,1.019,-.409,.053,.041,.013,brass);
        }
      }
      for(const side of [-1,1])box(side*.157,1.09,.155,.065,.395,.049,0xb0764e,side*.19);
    }else{box(.22,.914,.169,.228,.129,.035,0xa87549);box(.22,.887,.195,.042,.056,.018,brass);}
  } else if(style===1){
    ball(-.05,1.91,-.255,.295,.31,.27,hair);
    cyl(0,1.304,0,.41,.105,.32,0xce825e);box(-.138,1.12,.184,.097,.29,.045,0xce825e,-.18);
    for(const side of [-1,1]){const rim=new THREE.TorusGeometry(.052,.009,5,12);shape(rim,side*.112,1.68,.285,1.3,1,.65,leather);}
    box(0,1.68,.287,.083,.014,.02,leather);
  } else if(style===2){
    cyl(0,1.952,0,.56,.16,.48,cream);
    for(const [x,y,z] of [[-.16,2.04,0],[.15,2.05,-.02],[0,2.10,.06]])ball(x,y,z,.38,.30,.33,0xffebcc);
    box(0,.91,.182,.39,.56,.051,0x6b8780);box(0,.89,.218,.24,.112,.025,0x46675e);
    for(const side of [-1,1])box(side*.153,1.21,.168,.046,.23,.036,0x6b8780,side*-.18);
  } else if(style===4){
    for(let i=0;i<8;i++)ball(Math.cos(i*.785)*.20,1.888+Math.sin(i*2)*.03,Math.sin(i*.785)*.16,.245,.245,.23,hair);
    for(const side of [-1,1])box(side*.08,1.126,.205,.025,.31,.03,leather,-side*.38);
    box(0,.958,.24,.23,.15,.115,ink);ball(0,.96,.32,.111,.108,.062,0x8ca9a8);
  } else if(style===6){
    cyl(0,1.853,0,.634,.067,.566,0x393e51);
    ball(.025,1.922,-.01,.742,.229,.652,0x4e4c5c,.115); // beret and a wood instrument case
    ball(-.14,1.297,-.254,.34,.57,.186,0x814f35);
    ball(-.14,.94,-.257,.45,.48,.19,0x814f35);
    box(-.14,1.43,-.259,.085,.35,.10,leather);
  } else if(style===7){
    cyl(0,1.895,-.014,.649,.113,.586,0xefe8ce);
    ball(0,1.944,-.014,.676,.141,.605,0xf6efd9);
    box(0,1.923,.284,.154,.086,.029,0x39847c);
    const tube=new THREE.CatmullRomCurve3([[-.125,1.266,.072],[-.133,1.17,.208],[-.113,1.00,.227],[0,.937,.235],[.111,1.00,.226],[.134,1.17,.206],[.127,1.266,.072]].map(p=>new THREE.Vector3(...p)));
    shape(new THREE.TubeGeometry(tube,16,.014,5,false),0,0,0,1,1,1,0x30474d);
    cyl(.111,1,.238,.082,.031,.082,cream,0,Math.PI/2);
  } else if(style===8){
    ball(0,1.919,-.01,.675,.25,.617,0x495967);
    box(0,1.968,.286,.106,.059,.023,brass);
    ball(0,1.892,.177,.61,.065,.37,0x394551);
    box(0,.91,.209,.37,.49,.059,0x435966);
    for(const side of [-1,1]){box(side*.149,1.16,.195,.06,.25,.046,0x435966,side*-.13);ball(side*.14,1.09,.241,.033,.033,.018,brass);}
  } else if(style===9){
    ball(0,1.906,-.018,.666,.312,.584,0x6989a5);
    for(const side of [-1,0,1])ball(side*.14,2.041,-.02,.037,.034,.235,ink);
    box(-.12,1.11,.197,.079,.30,.05,cream,-.24);
  } else if(style===10){
    for(const side of [-1,1])ball(side*.257,1.71,-.135,.165,.45,.196,hair,side*-.23);
    ball(.25,1.865,.035,.108,.111,.077,0xe5bc5d);
    box(0,.90,.237,.39,.54,.046,0x796b54);
    box(0,.835,.269,.315,.143,.044,0x554937);
    for(let i=0;i<3;i++){box(.087+i*.049,.957+i*.023,.266,.018,.18,.016,0x55734b);ball(.085+i*.055,1.048+i*.023,.266,.077,.082,.067,[cream,0xdc8858,0xe2b955][i]);}
  } else if(style===11){
    ball(0,1.913,-.026,.701,.233,.637,0x897560,-.08);ball(0,1.863,.167,.55,.054,.34,0x756554);
    for(const side of [-1,1]){const rim=new THREE.TorusGeometry(.051,.010,5,12);shape(rim,side*.112,1.68,.287,1.22,1,.58,ink);}
    box(0,1.68,.292,.09,.014,.016,brass);
    for(const side of [-1,1])box(side*.11,1.16,.18,.088,.27,.039,cream,-side*.27);
  } else {
    ball(.07,1.899,.095,.48,.18,.38,hair,.24);
    for(const side of [-1,1])box(side*.09,1.16,.181,.085,.26,.041,0xaab989,-side*.28);
    for(let j=0;j<3;j++)ball(.025,1.05-j*.12,.207,.037,.04,.03,brass);
  }
  finish('body');
  parts.head=mergeGeometries(headPieces);parts.head.userData.cloth=headCloth;
  // Adjust the complete sculpt, including features, so jaws, profiles and hats stay aligned.
  if(!hero&&!worker){
    const pos=parts.head.attributes.position;
    const jaw=[.88,.90,1.13,.83,.98,1.06,.86,.93,1.16,.90,.85,1.06][style];
    const height=[1,.95,1.03,.98,.95,1.08,1.10,1.02,.94,.96,1.04,1.08][style];
    for(let i=0;i<pos.count;i++){
      const y=pos.getY(i),lower=Math.max(0,Math.min(1,(.38-y)/.24));
      pos.setXYZ(i,pos.getX(i)*(1+(jaw-1)*lower),y*height,pos.getZ(i)+(style===11?.023:0)*lower);
    }
  }
  if(!hero){
    // Negative fabric encodes the signed distance to the eyelid. Only heads use flex for blinking.
    const pos=parts.head.attributes.position,mask=parts.head.attributes.fabric;
    for(const [a,b] of eyeRanges){
      let y=0;
      for(let i=a;i<b;i++)y+=pos.getY(i);
      for(let i=a;i<b;i++)mask.setX(i,y/(b-a)-pos.getY(i)-2);
    }
  }else{
    const pos=parts.head.attributes.position, blink=new Float32Array(pos.count*3);
    for(const [start,end] of eyeRanges)for(let i=start;i<end;i++)blink[i*3+1]=(1.686-joints.head[1]-pos.getY(i))*.91;
    parts.head.morphTargetsRelative=true;parts.head.morphAttributes.position=[new THREE.BufferAttribute(blink,3)];
  }
  for(const side of [-1,1]){
    const trouser=new THREE.LatheGeometry([[.066,-.52],[.091,-.49],[.086,-.37],[.103,-.27],[.099,-.22],[.12,-.082],[.122,-.012],[.074,.04]].map(([x,y])=>new THREE.Vector2(x,y)),low?8:14);
    shape(trouser,0,0,0,1,1,1.12,pants,side*.033);
    box(0,-.506,.005,.177,.06,.194,hero?ink:pants);
    ball(0,-.554,.063,.21,.167,.335,hero?0x393b39:leather);
    box(0,-.611,.055,.211,.046,.312,ink);
    if(!low&&!hero&&!worker){
      box(0,-.586,.07,.210,.019,.30,style===3||style===9?cream:0x9b6949);
      cyl(0,-.472,.004,.191,.043,.202,style===3?0xead8a8:0x40525c);
    }
    if(!low){for(const step of [0,1])box(0,-.49-step*.016,.113+step*.043,.117,.015,.022,hero?0x605951:cream);}
    finish(side<0?'leftLeg':'rightLeg');
    const sleeve=new THREE.LatheGeometry([[.075,-.418],[.087,-.384],[.083,-.318],[.090,-.265],[.098,-.238],[.093,-.21],[.105,-.132],[.122,-.047],[.113,.013],[.073,.058],[.016,.068]].map(([r,y])=>new THREE.Vector2(r,y)),low?8:16);
    const sleevePos=sleeve.attributes.position;
    for(let i=0;i<sleevePos.count;i++){const y=sleevePos.getY(i);sleevePos.setX(i,sleevePos.getX(i)+side*Math.min(.048,-y*.18));sleevePos.setZ(i,sleevePos.getZ(i)+Math.max(0,-y-.22)*.22);}
    sleeve.computeVertexNormals();shape(sleeve,0,0,0,1,1,1,coat);
    if(hero){
      cyl(side*.04,-.25,.018,.181,.060,.18,0xe6c477);
      box(side*.12,-.162,0,.024,.11,.105,cream);
    }
    cyl(side*.045,-.397,.042,hero?.20:.169,hero?.115:.075,.18,hero?0x233d45:coat);
    if(hero)cyl(side*.045,-.43,.042,.20,.035,.19,0xffe8bd);
    if(parade)for(const y of [-.395,-.349])cyl(side*.045,y,.042,.21,.023,.20,brass);
    ball(side*.047,-.489,.055,.138,.188,.15,hero?0xfff0d3:skin);
    ball(side*-.018,-.47,.107,.080,.111,.084,hero?cream:skin);
    if(!low&&!worker&&!hero){
      for(let k=0;k<3;k++)ball(side*.048,-.529-k%2*.011,.013+k*.044,.102,.107,.056,skin);
      if(side<0&&(style===0||style===4||style===8)){
        cyl(-.042,-.438,.042,.16,.032,.151,leather);
        ball(-.119,-.436,.05,.024,.079,.07,brass);
      }
    }
    if(worker){
      cyl(side*.042,-.30,.022,.181,.056,.18,0xe3d59c);
      ball(side*.047,-.493,.055,.154,.19,.17,0xb88851);
    }
    if(hero){
      for(let digit=0;digit<4;digit++)ball(side*(.002+digit*.031),-.537+Math.abs(digit-1)*.012,.085,.048,.105,.082,0xffefd6);
    }
    if(hero&&side>0){
      for(let i=0;i<6;i++)cyl(.064,-.586-i*.119,.065,.103,.124,.103,i%2?cream:ink);
      ball(.064,-1.234,.065,.104,.078,.104,cream);
    }
    if(style===11&&side<0){
      cyl(.052,-.76,.10,.036,.55,.036,leather,0,.12);
      ball(.052,-.493,.086,.11,.051,.12,brass);
    }
    if(style===5&&side<0){
      box(-.05,-.61,.051,.042,.13,.14,leather);box(-.055,-.774,.055,.127,.285,.40,leather);
      box(-.128,-.726,.055,.023,.039,.37,brass);
    }
    finish(side<0?'leftArm':'rightArm');
  }
  return parts;
}

// Hand luggage shares the right wrist transform. Six meshes serve the entire town.
export function belongings(kit){
  const pieces=[];
  const put=(base,x,y,z,w,h,d,color,angle=0)=>{
    const geom=base.index?base.toNonIndexed():base.clone();
    matrix.position.set(x,y,z);matrix.rotation.set(0,0,angle);matrix.scale.set(w,h,d);matrix.updateMatrix();
    geom.applyMatrix4(matrix.matrix);
    const rgb=new Float32Array(geom.attributes.position.count*3);tint.setHex(color);
    for(let i=0;i<rgb.length;i+=3)tint.toArray(rgb,i);
    geom.setAttribute('color',new THREE.BufferAttribute(rgb,3));pieces.push(geom);
  };
  const b=(...a)=>put(block,...a),o=(...a)=>put(oval,...a),c=(...a)=>put(drum,...a);
  if(kit===0){ // A folded street map.
    for(let i=0;i<3;i++){b(.055,-.55,.10+i*.067,.137,.225,.079,i%2?0xa9be97:0xf1ddb1,.12);b(.055,-.54,.145+i*.067,.13,.019,.012,0x778e8b,.30);}
  }else if(kit===1){ // Market basket, arched handle, baguette and apples.
    const handle=new THREE.TorusGeometry(.106,.016,5,12,Math.PI);
    put(handle,.061,-.627,.065,.62,1,.8,leather);
    b(.065,-.735,.069,.24,.22,.27,0xc69155);b(.065,-.645,.069,.251,.043,.28,brass);
    o(.075,-.58,.013,.077,.28,.067,0xdeac6f,-.23);
    o(.128,-.631,.116,.098,.104,.088,0xb35a44);
  }else if(kit===2){ // Furled umbrella with bound canopy and ferrule.
    c(.048,-.61,.075,.031,.22,.031,leather);
    put(new THREE.ConeGeometry(.5,1,7),.049,-.81,.074,.152,.35,.15,0x985664,Math.PI);
    c(.049,-.76,.074,.115,.022,.12,cream);c(.048,-1.003,.075,.026,.061,.027,brass);
  }else if(kit===3){ // A bouquet wrapped in paper.
    put(new THREE.ConeGeometry(.5,1,8),.05,-.57,.128,.17,.26,.18,0xc59d73,Math.PI);
    for(let i=0;i<5;i++){const x=.05+Math.cos(i*2.4)*.081,z=.13+Math.sin(i*2.4)*.068;
      c(x,-.43,z,.016,.15,.016,0x4c7251);o(x,-.353+(i%2)*.03,z,.095,.085,.09,[0xe19180,cream,brass][i%3]);}
  }else if(kit===4){ // Clothbound books, visible pages and spines.
    for(let i=0;i<2;i++){const x=.067+i*.062;b(x,-.61,.104,.057,.256,.185,cream);b(x+.025,-.61,.104,.013,.272,.195,i?0x426a73:0xa75443);b(x,-.61,.01,.066,.272,.023,i?0x426a73:0xa75443);}
  }else{ // Enamel flask with a metal shoulder and carrying strap.
    c(.064,-.712,.097,.156,.277,.154,0x498481);c(.064,-.575,.097,.144,.031,.144,cream);
    c(.064,-.543,.097,.105,.056,.105,ink);b(.144,-.643,.099,.028,.177,.028,leather);
  }
  return mergeGeometries(pieces);
}

// A draped outer garment per wardrobe, open at the front so the uniform below remains visible.
export function outerwear(kit){
  const pieces=[];
  const palette=[0x8b654a,0x536d70,0xb37355,0x3f625d,0x64758a,0x977760],color=palette[kit];
  function put(base,x,y,z,w,h,d,hex,rz=0){
    const g=base.index?base.toNonIndexed():base.clone();
    matrix.position.set(x,y,z);matrix.scale.set(w,h,d);matrix.rotation.set(0,0,rz);matrix.updateMatrix();g.applyMatrix4(matrix.matrix);
    const rgb=new Float32Array(g.attributes.position.count*3);tint.setHex(hex);
    for(let i=0;i<rgb.length;i+=3)tint.toArray(rgb,i);
    g.setAttribute('color',new THREE.BufferAttribute(rgb,3));pieces.push(g);
  }
  function cloth(rings,opening,hex){
    const points=rings.map(([r,y])=>new THREE.Vector2(r,y));
    const shell=new THREE.LatheGeometry(points,24,opening,Math.PI*2-2*opening);
    put(shell,0,0,0,1.06,1,.88,hex);
  }
  const box=(...p)=>put(block,...p),ball=(...p)=>put(oval,...p);
  if(kit===0){ // Cross-body mail satchel.
    box(-.01,1.01,.192,.052,.61,.045,leather,-.62);
    box(-.203,.803,.148,.257,.232,.149,color,-.11);
    box(-.207,.866,.22,.264,.108,.034,0xab8057,-.11);
    box(-.195,.826,.246,.040,.042,.017,brass,-.11);
  }else if(kit===1){ // Corduroy waistcoat, cut away on both sides of the placket.
    cloth([[.30,.79],[.276,.89],[.301,1.08],[.324,1.20],[.296,1.26],[.202,1.30]],.47,color);
    for(const side of [-1,1])box(side*.19,.927,.174,.129,.036,.038,0x82998b,side*.11);
  }else if(kit===2){ // Rain cape, rolled throat and brass clasp.
    cloth([[.34,.985],[.375,1.033],[.372,1.16],[.338,1.26],[.167,1.34]],.13,color);
    cloth([[.384,1.022],[.383,1.049]],.14,0xd1a278);ball(0,1.27,.188,.068,.067,.043,brass);
  }else if(kit===3){ // Ribbed wool scarf with two hanging ends.
    ball(0,1.326,0,.45,.154,.375,color);
    for(const side of [-1,1]){
      box(side*.089,1.158,.178,.119,side<0?.30:.25,.062,color,side*.23);
      for(let i=0;i<3;i++)box(side*.092+(i-1)*.036,side<0?.99:1.028,.196,.017,.061,.025,0xd5b791,side*.23);
    }
  }else if(kit===4){ // Flared walking coat, centre vent and welt pockets.
    cloth([[.351,.493],[.369,.522],[.343,.68],[.294,.82],[.29,1.015],[.322,1.19],[.299,1.25],[.19,1.30]],.34,color);
    for(const side of [-1,1]){box(side*.182,.828,.177,.123,.035,.05,0x465465,side*-.31);box(side*.301,.647,.085,.021,.177,.027,0x506477);}
  }else{ // A hood resting against the back, with drawcords and a front pouch.
    ball(0,1.238,-.115,.54,.279,.33,color);
    for(const side of [-1,1])box(side*.107,1.185,.202,.025,.18,.028,cream,side*.11);
    box(0,.874,.198,.318,.135,.061,color);
  }
  return mergeGeometries(pieces);
}

export function paintUniform(parts,hex){
  tint.setHex(hex);
  for(const geometry of Object.values(parts)){
    const color=geometry.attributes.color;
    for(const {start,count} of geometry.userData.cloth)
      for(let i=start;i<start+count;i++)color.setXYZ(i,tint.r,tint.g,tint.b);
    color.needsUpdate=true;
  }
}
