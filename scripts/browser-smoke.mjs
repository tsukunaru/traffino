import { MOTORS, AMBIENCE, EFFECTS } from '../src/sound.js';
import { createServer } from 'node:http';
import { spawn } from 'node:child_process';
import { readFile, writeFile, mkdir, mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { resolve, join, sep, extname } from 'node:path';
import assert from 'node:assert/strict';
import { buildGame } from './build.mjs';
import { playBot } from '../tests/bot.mjs';
import { freshSave,SAVE_KEY } from '../src/progress.js';
import { BALANCE,VEHICLES,INTERSECTIONS } from '../src/config.js';

const release=process.argv.includes('--release'),production=process.argv.includes('--production')||release,art=process.argv.includes('--art');
const desktop=process.env.TRAFFINO_TEST_EXE,hardware=process.argv.includes('--gpu');
const native=hardware||process.argv.includes('--native');
const renderEnvironment=native?'Chromium / ANGLE D3D11 requested':'Chromium / SwiftShader requested';
if (!desktop) await buildGame(!production);await mkdir('artifacts',{recursive:true});
const root=resolve('dist'),mime={'.html':'text/html','.js':'text/javascript','.css':'text/css','.svg':'image/svg+xml','.ogg':'audio/ogg'};
const server=createServer(async(req,res)=>{try{const path=new URL(req.url,'http://localhost').pathname;if(path==='/sdk.js'){res.writeHead(200,{'content-type':'text/javascript'});res.end('/* local fallback */');return;}if(path==='/favicon.ico'){res.writeHead(204);res.end();return;}const file=resolve(root,'.'+(path==='/'?'/index.html':decodeURIComponent(path)));if(!file.startsWith(root+sep))throw Error('path');res.writeHead(200,{'content-type':mime[extname(file)]??'text/plain','cache-control':'no-store'});res.end(await readFile(file));}catch{res.writeHead(404);res.end();}});
if (!desktop) await new Promise(r=>server.listen(0,'127.0.0.1',r));
const url=desktop?null:`http://127.0.0.1:${server.address().port}/`,profile=await mkdtemp(join(tmpdir(),'traffino-qa-'));
const chrome=spawn(desktop||process.env.CHROME_PATH||'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe',[...(desktop?['--disable-backgrounding-occluded-windows','--disable-features=CalculateNativeWinOcclusion']:['--headless=new']),'--mute-audio','--no-first-run','--no-default-browser-check',...(native?['--use-angle=d3d11']:['--use-angle=swiftshader','--enable-unsafe-swiftshader']),'--remote-debugging-port=0',`--user-data-dir=${profile}`,...(desktop?[]:['about:blank'])],{windowsHide:true,stdio:'ignore'});
const sleep=ms=>new Promise(r=>setTimeout(r,ms));let socket,cdp,evaluate;const errors=[],checks=[];
try {
  let endpoint;
  for(let i=0;i<(desktop?450:100);i++){try{const port=(await readFile(join(profile,'DevToolsActivePort'),'utf8')).split('\n')[0];const pages=await fetch(`http://127.0.0.1:${port}/json/list`).then(r=>r.json());endpoint=pages.find(p=>p.type==='page')?.webSocketDebuggerUrl;if(endpoint)break;}catch{}await sleep(100);}
  assert.ok(endpoint,'Chrome debugging endpoint');socket=new WebSocket(endpoint);await new Promise((r,j)=>{socket.addEventListener('open',r,{once:true});socket.addEventListener('error',j,{once:true});});
  let id=0;const pending=new Map(),assets=new Set();
  socket.addEventListener('message',({data})=>{const m=JSON.parse(data);if(m.method==='Network.responseReceived'&&m.params.response.status===200)assets.add(m.params.response.url);if(m.method==='Runtime.exceptionThrown')errors.push(m.params.exceptionDetails.exception?.description??m.params.exceptionDetails.text);if(m.method==='Runtime.consoleAPICalled'&&m.params.type==='error')errors.push(m.params.args.map(a=>a.value??a.description).join(' '));if(m.id&&pending.has(m.id)){const p=pending.get(m.id);pending.delete(m.id);clearTimeout(p.timer);m.error?p.reject(Error(m.error.message)):p.resolve(m.result);}});
  cdp=(method,params={})=>new Promise((resolve,reject)=>{const request=++id;pending.set(request,{resolve,reject,timer:setTimeout(()=>{pending.delete(request);reject(Error('CDP timeout: '+method));},method==='Page.captureScreenshot'?60000:20000)});socket.send(JSON.stringify({id:request,method,params}));});
  evaluate=async expression=>{const r=await cdp('Runtime.evaluate',{expression,returnByValue:true,awaitPromise:true});if(r.exceptionDetails)throw Error(r.exceptionDetails.exception?.description??r.exceptionDetails.text);return r.result.value;};
  const wait=async expression=>{for(let i=0;i<(desktop?650:180);i++){if(await evaluate(`Boolean(${expression})`))return;await sleep(60);}throw Error('Timeout: '+expression);};
  // With reduced motion the zoom and angle are immediate, but the new camera matrix still needs a frame.
  const waitForCamera=condition=>wait('!__traffino.view.dirty&&('+condition+')');
  const click=async selector=>{const point=await evaluate(`(()=>{const e=document.querySelector(${JSON.stringify(selector)});if(!e||e.disabled)throw Error('Unavailable button: '+${JSON.stringify(selector)});e.scrollIntoView({block:'center',inline:'nearest'});const r=e.getBoundingClientRect();return {x:r.x+r.width/2,y:r.y+r.height/2};})()`);await cdp('Input.dispatchMouseEvent',{type:'mousePressed',...point,button:'left',clickCount:1});await cdp('Input.dispatchMouseEvent',{type:'mouseReleased',...point,button:'left',clickCount:1});};
  const mouse=(type,p,button='left')=>cdp('Input.dispatchMouseEvent',{type,...p,button,buttons:type==='mouseReleased'?0:button==='right'?2:1,clickCount:1});
  const drag=async(from,to)=>{await mouse('mousePressed',from);await mouse('mouseMoved',to);};
  const stopTraffic=async()=>{
    await cdp('Input.dispatchKeyEvent',{type:'keyDown',key:' ',code:'Space',windowsVirtualKeyCode:32});
    await cdp('Input.dispatchKeyEvent',{type:'keyUp',key:' ',code:'Space',windowsVirtualKeyCode:32});
  };
  const learn=async id=>{
    await click('#skill-'+id);
    await click('[data-action="learn"][data-value="'+id+'"]');
  };
  const enterShift=async()=>{
    await click('[data-action="reply"][data-value="traffic"]');
    await wait('document.querySelector(".your-line")&&document.querySelector(".speech-balloon")===document.activeElement');
    await click('[data-action="startStory"]');
  };
  const shot=async(name,format='png')=>{const image=await cdp('Page.captureScreenshot',{format,...(format==='webp'?{quality:91}:{})});await writeFile('artifacts/'+name+'.'+format,Buffer.from(image.data,'base64'));};
  const viewport=async(w,h)=>{await cdp('Emulation.setDeviceMetricsOverride',{width:w,height:h,deviceScaleFactor:1,mobile:w<h});await sleep(120);await evaluate('new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(()=>requestAnimationFrame(resolve))))');};
  const check=(name,value)=>{assert.ok(value,name);checks.push(name);};
  const startRecording=()=>evaluate(`(()=>{const audio=__traffino.audio,out=audio.ctx.createMediaStreamDestination();audio.output.connect(out);
      const rec=new MediaRecorder(out.stream,{mimeType:'audio/webm;codecs=opus'}),chunks=[];
      rec.ondataavailable=e=>chunks.push(e.data);
      window.endRadioClip=()=>new Promise(resolve=>{rec.onstop=()=>{audio.output.disconnect(out);out.stream.getTracks().forEach(t=>t.stop());
        const reader=new FileReader();reader.onload=()=>resolve(reader.result);reader.readAsDataURL(new Blob(chunks,{type:rec.mimeType}));};rec.stop();});
      rec.start();})()`);
  const finishRecording=async name=>{
    const clip=await evaluate('endRadioClip().then(data=>window.radioClip=data)');
    await writeFile('artifacts/'+name+'.webm',Buffer.from(clip.split(',')[1],'base64'));
    const levels=await evaluate(`(async()=>{
      const buffer=await __traffino.audio.ctx.decodeAudioData(await (await fetch(window.radioClip)).arrayBuffer());
      const left=buffer.getChannelData(0),right=buffer.getChannelData(1);
      let peak=0,difference=0;
      for(let i=0;i<left.length;i++){
        peak=Math.max(peak,Math.abs(left[i]),Math.abs(right[i]));
        difference+=Math.abs(left[i]-right[i]);
      }
      return {duration:buffer.duration,peak,difference:difference/left.length};
    })()`);
    check('stereo recording has signal on distinct channels and headroom',levels.duration>1&&levels.peak>.001&&levels.peak<1&&levels.difference>.00001);
    console.log('Recorded',name,levels);
  };
  await cdp('Page.enable');await cdp('Runtime.enable');
  if (desktop) {
    await cdp('Network.enable');
    await cdp('Page.bringToFront');
    await cdp('Emulation.setFocusEmulationEnabled',{enabled:true});
    await wait('document.querySelector(".hero")');
    check('standalone origin', await evaluate('location.href==="traffino://game/"'));
  }
  if(desktop&&process.argv.includes('--marked')){
    // This launch uses its own temporary user-data-dir. Exercise the release build with real input and clock.
    const save=freshSave();
    save.story[0]=1;save.contracts.schoolRun=6;save.settings.language='ru';save.revision=2;
    const before=await evaluate(`traffinoProfile.write(false,${JSON.stringify(JSON.stringify(save))});performance.timeOrigin`);
    await cdp('Page.reload');await wait(`performance.timeOrigin>${before}&&document.querySelector(".hero")`);
    await click('[data-action=story]');await click('[data-action=shiftTab][data-value=contracts]');
    check('cross traffic on the signed job card',await evaluate('document.querySelector(".marked-notice small").textContent.includes("Восток")'));
    await click('[data-action=contract][data-value=schoolRun]');
    await wait('document.querySelector("[data-action=practice]")');
    const report=await evaluate('traffinoProfile.read(false)');
    check('missing the bus closes one unpaid shift',JSON.parse(report).runs===1&&JSON.parse(report).coins===0);
    await click('[data-action=practice]');
    for(const type of ['keyDown','keyUp'])await cdp('Input.dispatchKeyEvent',{type,code:'KeyW',key:'w',windowsVirtualKeyCode:87});
    await wait('document.querySelector("#marked-vehicle:not([hidden])")');
    check('W gives the starred north bus green',await evaluate('document.querySelector("#road-0").getAttribute("aria-checked")==="true"'));
    await wait('document.querySelector(".run-practice.cleared")');
    check('practice leaves the Windows career file intact',await evaluate('traffinoProfile.read(false)')===report);
    await click('[data-action=retry]');
    check('retry starts a paid shift from the beginning',await evaluate('document.querySelector("#hud-time").textContent==="1:30"&&document.querySelector("#hud-pay").textContent.includes("◈")'));
    check('no runtime errors',!errors.length);
    console.log('Windows practice PASS:',checks);
  }else if(desktop){
    await cdp('Page.reload');await wait('document.querySelector(".hero")&&document.readyState==="complete"');
    check('painted controls load from the Windows package',await evaluate('Promise.all(["nav","controls","map","sign"].map(async name=>{const img=new Image();img.src="assets/ui-"+name+".webp";await img.decode();return img.naturalWidth>0})).then(loaded=>loaded.every(Boolean))'));
    check('local assets only',assets.has('traffino://game/game.js')&&[...assets].every(url=>url.startsWith('traffino://game/')||url.startsWith('data:')));
    await shot('steam-menu');
    // Observe the actual packaged Web Audio output without a debug build.
    await evaluate(`(()=>{
      const create=AudioContext.prototype.createDynamicsCompressor;
      AudioContext.prototype.createDynamicsCompressor=function(){
        const limiter=create.call(this),meter=this.createAnalyser();
        limiter.connect(meter);
        window.outputPeak=()=>{const p=new Float32Array(meter.fftSize);meter.getFloatTimeDomainData(p);return Math.max(...p.map(Math.abs));};
        return limiter;
      };
    })()`);
    await click('[data-action="progress"]');
    await click('[data-action="visit"][data-value="fair"]');
    await wait('document.querySelector("[data-photo=hour]")');
    check('Windows can view a locked park before starting work',await evaluate('document.querySelector("[data-photo=subject]").selectedOptions[0].textContent===(document.documentElement.lang==="ru"?"Колесо обозрения":"Ferris wheel")'));
    await click('[data-action="exitPhoto"]');
    check('walking away keeps the park locked',await evaluate('document.querySelector("[data-action=map][data-value=fair]").disabled'));
    await click('[data-action="back"]');
    await click('[data-action="settings"]');
    await sleep(1600);await wait('window.outputPeak?.()>.0001');
    check('local music reaches the packaged output',assets.has('traffino://game/assets/audio/menu.ogg'));
    await evaluate(`(()=>{const input=document.querySelector('[data-setting="music"]');window.previousMusic=input.value;input.value=0;input.dispatchEvent(new Event('input',{bubbles:true}));})()`);
    await sleep(650);check('muting music isolates preview in settings',await evaluate('outputPeak()<.0001'));
    await click('[data-action="audition"][data-value="firetruck"]');await wait('outputPeak()>.001');
    check('packaged fire engine preview plays locally',assets.has('traffino://game/assets/audio/firetruck.ogg'));
    await evaluate(`(()=>{const input=document.querySelector('[data-setting="music"]');input.value=previousMusic;input.dispatchEvent(new Event('input',{bubbles:true}));})()`);
    await evaluate(`(()=>{const e=document.querySelector('[data-setting="language"]');e.value='ru';e.dispatchEvent(new Event('input',{bubbles:true}));})()`);
    await click('[data-action="back"]');
    await click('[data-action="continue"]'); await wait('document.querySelector(".mentor-print img")?.naturalWidth===640');
    check('Miro portrait in packaged briefing',await evaluate('document.querySelector(".mentor-print img").currentSrc.startsWith("traffino://game/")'));
    await shot('windows-mentor');await click('[data-action="reply"][data-value="duty"]');
    check('player can ask about pay before accepting',await evaluate('document.querySelector(".speech-balloon").textContent.includes("1 ◈")&&!!document.querySelector(".your-line")'));
    await enterShift();
    await wait('document.querySelector("#road-0")');
    check('first frame includes the mentor and road state',await evaluate('document.querySelector("#road-1").getAttribute("aria-checked")==="false"&&document.querySelector("#mentor strong").textContent==="Открой северную дорогу."'));
    await click('#road-1');await evaluate('new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve)))');
    check('first lesson waits for the correct road',await evaluate('document.querySelector("#road-1").getAttribute("aria-checked")==="false"'));
    await click('#road-0'); await wait('document.querySelector("#road-0").getAttribute("aria-checked")==="true"');
    await wait('Number(document.querySelector("#hud-score").dataset.score)>0');
    await wait('document.querySelector("#hud-pay").textContent.includes("1")');
    check('radio lesson advances on the first recorded car',await evaluate('document.querySelector("#mentor strong").textContent==="Закрой северную дорогу."&&!document.querySelector("#mentor").hidden'));
    await shot('steam-game');
    await click('[data-action="pause"]'); await click('[data-action="finish"]'); await click('[data-action="confirmFinish"]');
    await wait('document.querySelector(".results")'); check('ad-free results', await evaluate('!document.querySelector("[data-action=rewarded]")'));
    check('packaged withdrawal explains the frozen shift clock and offers a retry',await evaluate('document.querySelector(".review-fact b").textContent==="1:00"&&document.querySelector(".shift-review").textContent.includes("Миро")&&document.querySelector("[data-action=retry]").textContent.includes("Повторить")'));
    await cdp('Page.reload'); await wait('document.querySelector(".hero")');
    check('abandoning a shift preserves its records but pays zero', await evaluate(`(()=>{const s=JSON.parse(window.traffinoProfile.read(false));return s.runs===1&&s.totals.passed>=1&&s.coins===0&&s.career.served===0})()`));
    // Play a full first shift against the release HUD. Input follows its clock just like a player.
    await click('[data-action="settings"]');
    await evaluate(`(()=>{const q=document.querySelector('[data-setting="quality"]');q.value='low';q.dispatchEvent(new Event('input',{bubbles:true}));})()`);
    await click('[data-action="back"]');await click('[data-action="continue"]');await enterShift();
    await click('#road-0');await wait('Number(document.querySelector("#hud-score").dataset.score)>0');
    await click('#road-0');await wait('document.querySelector("#road-0").getAttribute("aria-checked")==="false"');
    await click('#road-1');await wait('document.querySelector("#road-1").getAttribute("aria-checked")==="true"');
    await evaluate(`(()=>{let previous=-1;function operate(){
      const clock=document.querySelector('#hud-time');if(!clock)return;
      const [m,s]=clock.textContent.split(':').map(Number),elapsed=60-m*60-s;
      if(elapsed!==previous){previous=elapsed;for(let d=0;d<4;d++){
        const b=document.querySelector('#road-'+d),go=elapsed%10<6&&d%2===1-Math.floor(elapsed/10)%2;
        if((b.getAttribute('aria-checked')==='true')!==go)b.click();
      }}requestAnimationFrame(operate);
    }operate();})()`);
    const deadline=Date.now()+240000;
    while(!await evaluate('!!document.querySelector(".results")')&&Date.now()<deadline)await sleep(500);
    check('completed shift pays the displayed total into the saved wallet',await evaluate(`(()=>{const s=JSON.parse(window.traffinoProfile.read(false)),coins=document.querySelector('.result-grid div:last-child strong');return s.story[0]>0&&s.career.served>=5&&s.coins===Number(coins?.textContent)&&s.coins>s.career.served;})()`));
    await shot('windows-paid-duty');
    await click('.payout [data-action="progress"]');await click('#skill-priority');await click('#detail-board .pin-goal');
    check('Windows career file stores the goal and first paid slip',await evaluate(`(()=>{const s=JSON.parse(window.traffinoProfile.read(false));return s.career.goal==="priority" && s.journal[0].job==="shift0" && s.journal[0].coins===s.coins && s.journal[0].periods===1})()`));
    // Upgrade an older playtest profile through the packaged UI in this disposable browser profile.
    const legacy={...freshSave(),version:2,coins:149,reputation:420,story:[2,1,1,1,1,0,0,0],totals:{passed:90},updatedAt:Date.now()};
    legacy.settings.language='ru';
    const previousBoot=await evaluate('performance.timeOrigin');
    await evaluate(`window.traffinoProfile.remove(false);window.traffinoProfile.remove(true);localStorage.setItem(${JSON.stringify(SAVE_KEY)},${JSON.stringify(JSON.stringify(legacy))})`);
    await cdp('Page.reload');await wait(`performance.timeOrigin>${previousBoot}&&document.querySelector(".hero")`);await click('[data-action="progress"]');
    await learn('ledger');await learn('dividend');
    await click('#skill-cleanPay');
    await evaluate('document.querySelector(".talent-title").scrollIntoView({block:"start"})');
    await wait('!document.querySelector("#toast").classList.contains("show")');
    await shot('talents-ru','webp');
    await click('[data-action="review"][data-value="ledger"]');
    check('review quotes balance and next rate',await evaluate('document.querySelector(".promotion-terms").textContent.includes("◈ 5 → 0")&&document.querySelector(".promotion-terms").textContent.includes("◈ 3")'));
    await shot('windows-promotion');await click('[data-action="confirmPromotion"]');
    await cdp('Page.reload');await wait('document.querySelector(".hero")');await click('[data-action="progress"]');
    check('Windows promotion survives restart with medals',await evaluate(`(()=>{const s=JSON.parse(window.traffinoProfile.read(false));return s.coins===0&&s.story[0]===2&&s.career.certified.join()==='ledger'&&!s.career.learned.length&&document.querySelector('.service-banner h2').textContent==='Старший регулировщик';})()`));
    await click('[data-action="back"]');await click('[data-action="dispatch"]');
    await click('[data-action="takeDispatch"][data-value="repair"]');
    await wait('document.querySelector("#event-banner")?.textContent.includes("Поломка автобуса")');
    await click('#road-0');await wait('document.querySelector("#road-0").getAttribute("aria-checked")==="true"&&document.querySelector("#hud-time").textContent<"2:29"');
    const [south,middle]=await evaluate(`(()=>{const road=document.querySelector('#road-2').getBoundingClientRect();return [{x:road.x+road.width/2,y:road.y+road.height/2},{x:innerWidth/2,y:innerHeight/2}]})()`);
    await drag(south,middle);await mouse('mouseReleased',middle);
    await wait('document.querySelector("#road-2.is-pending")?.getAttribute("aria-label").includes("Ожидает")');
    check('Windows bridge reports occupied vehicles and the waiting time of the requested bank',await evaluate('document.querySelector("#event-banner").textContent.includes("Машин на мосту")&&document.querySelector("#road-2 .queue-count").textContent.includes("◷")'));
    await shot('bridge-handoff','webp');
    await wait('document.querySelector("#road-2").getAttribute("aria-checked")==="true"');
    check('packaged highway hands the lane to the second convoy',await evaluate('document.querySelector("#road-0").getAttribute("aria-checked")==="false"&&document.querySelector("#road-1").hidden'));
    await click('[data-action="pause"]');await click('[data-action="finish"]');await click('[data-action="confirmFinish"]');await click('[data-action="menu"]');
    await click('[data-action="dispatch"]');await click('[data-action="riverBrief"]');await click('[data-action="riverStart"]');
    await click('#road-0');await click('#road-2');
    await wait('document.querySelector("#event-banner.calling")');
    await cdp('Input.dispatchKeyEvent',{type:'keyDown',key:'r',code:'KeyR',windowsVirtualKeyCode:82});
    await cdp('Input.dispatchKeyEvent',{type:'keyUp',key:'r',code:'KeyR',windowsVirtualKeyCode:82});
    await wait('document.querySelector("#event-banner").textContent.includes("Теплоход идёт")');
    check('Windows holds both banks during the river crossing',await evaluate('document.querySelectorAll(".road-control.is-pending[aria-checked=false]").length===2'));
    await wait('document.querySelector("#hud-objectives")?.textContent.includes("Проходы: 1/2")');
    check('packaged gates reopen both preselected approaches',await evaluate('document.querySelectorAll(".road-control[aria-checked=true]").length===2'));
    await click('[data-action="pause"]');await click('[data-action="finish"]');await click('[data-action="confirmFinish"]');await click('[data-action="menu"]');
    await click('[data-action="story"]');await click('[data-action="shiftTab"][data-value="contracts"]');await click('[data-action="contract"][data-value="schoolRun"]');
    await wait('!document.querySelector("#road-0 .order-tag").hidden');
    check('packaged school run starts with its timetable and marked bus',await evaluate('document.querySelector("#event-banner").textContent.includes("Север") && document.querySelector("#hud-objectives").textContent.includes("Рейсы в срок")'));
    await click('#ped-0');
    await wait('document.querySelector("#mentor strong").textContent.includes("переходят")');
    await wait('document.querySelector("#mentor strong").textContent.includes("на тротуаре")');
    await click('#road-0');
    await wait('document.querySelector("#hud-objectives").textContent.includes("Ученики в школе: 3/3")');
    check('the class reaches the school while traffic resumes',await evaluate('document.querySelector("#road-0").getAttribute("aria-checked")==="true" && document.querySelector("#mentor").hidden'));
    await click('[data-action="pause"]');await click('[data-action="finish"]');await click('[data-action="confirmFinish"]');await click('[data-action="menu"]');
    await click('[data-action="story"]');await click('[data-action="shiftTab"][data-value="contracts"]');await click('[data-action="contract"][data-value="dockRun"]');
    await wait('!document.querySelector("#road-3 .order-tag").hidden');
    check('west freight shows its ship on the approach',await evaluate('document.querySelector("#road-3 .order-tag").textContent==="I" && document.querySelector("#road-3").getAttribute("aria-label").includes("Чайка")'));
    await click('#road-3');await wait('document.querySelector("#hud-objectives").textContent.includes("Чайка: 1/2")');
    check('the packaged quay books a real truck to the correct vessel',await evaluate('document.querySelector("#hud-objectives").textContent.includes("Волна: 0/2")'));
    const portWallet=await evaluate('JSON.parse(window.traffinoProfile.read(false)).coins');
    await stopTraffic();await wait('document.querySelector(".incident-report")');
    check('a real port queue reaches the incident camera',await evaluate('document.querySelector(".incident-report p")?.textContent.includes("В очереди")'));
    await click('[data-action="watch"]');await sleep(600);
    await click('[data-action="watch"]');
    check('Windows replays the queue without a second payout',await evaluate(`document.querySelector(".record-bar output").textContent.startsWith("−")&&JSON.parse(window.traffinoProfile.read(false)).coins===${portWallet}`));
    await click('[data-action="report"]');
    check('the jam report names the queue and keeps the unsigned shift out of the wallet',await evaluate(`document.querySelector(".review-fact").textContent.includes("В очереди")&&document.querySelector(".review-speech p").textContent.includes("выезд")&&JSON.parse(window.traffinoProfile.read(false)).coins===${portWallet}`));
    await click('[data-action="retry"]');await wait('document.querySelector("#hud-objectives")?.textContent.includes("Чайка: 0/2")');
    await wait('document.querySelector("#road-3 .order-tag")?.hidden===false');
    check('the Windows retry starts with the original west freight',await evaluate('document.querySelector("#event-banner").textContent.includes("Запад")&&document.querySelector("#road-3 .order-tag").textContent==="I"'));
    await click('[data-action="pause"]');await click('[data-action="finish"]');await click('[data-action="confirmFinish"]');await click('[data-action="menu"]');
    await click('[data-action="story"]');await click('[data-action="shiftTab"][data-value="story"]');
    await click('[data-action="brief"][data-value="4"]');await enterShift();
    await wait('document.querySelector("#road-2.is-priority")');
    check('fifth shift dispatch identifies the ambulance on the south approach',await evaluate('document.querySelector(".crew-call strong").textContent.includes("Скорая")&&document.querySelector(".crew-call span").textContent.includes("Юг")'));
    await click('#road-2');await wait('document.querySelector(".crew-call span").textContent.includes("Выезд")');
    check('the dispatched crew crosses and releases the approach marker',await evaluate('!document.querySelector(".road-control.is-priority")'));
    await click('[data-action="pause"]');await click('[data-action="finish"]');await click('[data-action="confirmFinish"]');await click('[data-action="menu"]');
    await click('[data-action="story"]');await click('[data-action="shiftTab"][data-value="contracts"]');
    await click('[data-action="contract"][data-value="nightRun"]');
    await wait('document.querySelector("#road-3.is-priority")');
    check('Windows opens the night dispatch with the next fire engine announced',await evaluate('document.querySelector("#event-banner").textContent.includes("Пожарная")&&document.querySelector("#hud-phase").textContent==="Ночь"'));
    await click('#road-3');await wait('document.querySelector("#hud-objectives").textContent.includes("Экипажи в срок: 1/4")');
    check('the next crew takes priority after the first timed delivery',await evaluate('!!document.querySelector("#road-0.is-priority")'));
    await click('[data-action="pause"]');await click('[data-action="finish"]');await click('[data-action="confirmFinish"]');await click('[data-action="menu"]');
    // Advance only the disposable packaged test profile to supervisor.
    const beforeRail=await evaluate(`(()=>{const f=window.traffinoProfile,s=JSON.parse(f.read(false));s.career.certified.push('board');s.revision++;s.updatedAt=Date.now();f.write(false,JSON.stringify(s));return performance.timeOrigin;})()`);
    await cdp('Page.reload');await wait(`performance.timeOrigin>${beforeRail}&&document.querySelector(".hero")`);
    await click('[data-action="story"]');await click('[data-action="shiftTab"][data-value="contracts"]');
    await click('[data-action="contract"][data-value="tramRun"]');await wait('document.querySelector("#event-banner")?.classList.contains("calling")');
    for(const code of ['KeyR','KeyA'])for(const type of ['keyDown','keyUp'])await cdp('Input.dispatchKeyEvent',{type,code});
    await wait('document.querySelector("#road-3.is-pending")');
    check('Windows tram protects the cross street',await evaluate('document.querySelectorAll(".road-control[aria-checked=true]").length===2 && document.querySelector("#road-3").getAttribute("aria-checked")==="false"'));
    await wait('document.querySelector("#road-3").getAttribute("aria-checked")==="true"');
    check('Windows credits the full tram before green',await evaluate('document.querySelector("#hud-objectives").textContent.includes("Вагоны в срок: 1/3")'));
    await click('[data-action="pause"]');await click('[data-action="finish"]');await click('[data-action="confirmFinish"]');await click('[data-action="menu"]');
    const beforeFair=await evaluate(`(()=>{const f=window.traffinoProfile,s=JSON.parse(f.read(false));s.career.certified.push('survey');s.reputation=900;s.revision++;s.updatedAt=Date.now();f.write(false,JSON.stringify(s));return performance.timeOrigin;})()`);
    await cdp('Page.reload');await wait(`performance.timeOrigin>${beforeFair}&&document.querySelector(".hero")`);
    await click('[data-action="story"]');await click('[data-action="shiftTab"][data-value="contracts"]');
    await click('[data-action="contract"][data-value="fairRun"]');
    await wait('document.querySelector("#event-banner")?.classList.contains("calling")');
    await click('#ped-0');await click('#road-2');
    await wait('document.querySelector("#road-2.is-pending")');
    check('visitors hold the south coach on Windows',await evaluate('document.querySelector("#road-2").getAttribute("aria-checked")==="false"'));
    await wait('document.querySelector("#event-banner")?.textContent.includes("Посадка")');
    check('no credit before every guest is seated',await evaluate('document.querySelector("#hud-objectives").textContent.includes("Рейсы в срок: 0/3")'));
    await wait('document.querySelector("#hud-objectives")?.textContent.includes("Рейсы в срок: 1/3")');
    check('first coach clears the park on Windows',await evaluate('document.querySelector("#road-2").getAttribute("aria-checked")==="true"'));
    await click('[data-action="pause"]');await click('[data-action="finish"]');await click('[data-action="confirmFinish"]');await click('[data-action="menu"]');
    await click('[data-action=play][data-value=endless]');
    check('Windows shows both targets for the first duty',await evaluate('document.querySelector("#hud-goal").textContent.includes("/32")&&document.querySelector("#hud-objectives").textContent.includes("/3")'));
    for(const type of ['keyDown','keyUp'])await cdp('Input.dispatchKeyEvent',{type,code:'KeyF',key:'f',windowsVirtualKeyCode:70});
    await click('[data-action="pause"]');
    check('the Windows handover can be scheduled with F',await evaluate('document.querySelector(".handover").getAttribute("aria-pressed")==="true"'));
    await click('.handover');
    check('handover can be cancelled in pause on Windows',await evaluate('document.querySelector(".handover").getAttribute("aria-pressed")==="false"'));
    await click('[data-action="finish"]');await click('[data-action="confirmFinish"]');await click('[data-action="menu"]');
    const beforeReturn=await evaluate(`(()=>{const f=window.traffinoProfile,s=JSON.parse(f.read(false));s.contracts.schoolRun=1;s.revision++;s.updatedAt=Date.now();f.write(false,JSON.stringify(s));return performance.timeOrigin;})()`);
    await cdp('Page.reload');await wait(`performance.timeOrigin>${beforeReturn}&&document.querySelector(".hero")`);
    await click('[data-action="story"]');await click('[data-action="shiftTab"][data-value="contracts"]');
    check('returning client shows the south run in the Windows timetable',await evaluate('document.querySelector(".marked-notice b").textContent.includes("Юг 1:01 → 0:41")'));
    await click('[data-action=contract][data-value=schoolRun]');
    await wait('document.querySelector("#hud-required")?.textContent.includes("Юг")');
    check('Windows uses the signed client and its increased quota',await evaluate('document.querySelector("#hud-goal").textContent.includes("/23")'));
    check('no runtime errors', !errors.length);
    console.log('Windows desktop PASS:', checks);
  } else {
  await cdp('Page.addScriptToEvaluateOnNewDocument',{source:`window.__sdkQA={ready:0,starts:0,stops:0,ads:0,saves:0};window.__sdkListeners={};window.YaGames={init:async()=>({environment:{i18n:{lang:'ru'}},serverTime:()=>Date.now(),features:{LoadingAPI:{ready:()=>__sdkQA.ready++},GameplayAPI:{start:()=>__sdkQA.starts++,stop:()=>__sdkQA.stops++}},on:(n,cb)=>__sdkListeners[n]=cb,getPlayer:async()=>({getData:async()=>({}),setData:async()=>{__sdkQA.saves++;}}),isAvailableMethod:async()=>false,adv:{showFullscreenAdv:({callbacks:c})=>{__sdkQA.ads++;c.onOpen();setTimeout(()=>c.onClose(true),20);},showRewardedVideo:({callbacks:c})=>{c.onOpen();c.onRewarded();c.onClose();}}})};`});
  await cdp('Page.addScriptToEvaluateOnNewDocument',{source:'if(location.search.includes("local"))delete window.YaGames;'});
  await viewport(1280,720);await cdp('Page.navigate',{url});await wait('document.querySelector(".hero")');
  check('ready once with interactive menu',await evaluate('__sdkQA.ready===1'));
  check('station sign and Cyrillic font loaded',await evaluate('document.querySelector(".street-sign").textContent==="Traffino"&&document.fonts.check("900 24px Nunito")'));
  if(process.argv.includes('--gestures')){
    await click('[data-action="continue"]');await enterShift();
    await evaluate(`(()=>{const a=__traffino;a.progress.data.story.fill(2);a.start('endless');
      const g=a.game;g.director=false;g.clearTraffic();g.waitingPeople.fill(0);
      for(const d of g.directions)g.spawn(d,['taxi','bus','car','van'][d],0);
      for(let i=0;i<230;i++)g.tick();
      document.querySelector('.debug-panel').hidden=true;a.ui.toastElement.classList.remove('show');})()`);
    const point=(x,z)=>evaluate(`(()=>{const v=__traffino.view,p=v.project(${x},${z},.22),r=v.canvas.getBoundingClientRect();return {x:r.x+p.x,y:r.y+p.y}})()`);
    const tap=async(p,button)=>{await mouse('mousePressed',p,button);await mouse('mouseReleased',p,button);};
    const signals=async(mask,name)=>{
      const state=`__traffino.game.signals.map(Number).join("")==="${mask}"`;
      await wait(state);await sleep(100);check(name,await evaluate(state));
    };
    const north=await point(1.7,-19),east=await point(19,-1.7),inside=await point(11,-1.7),center=await point(0,0);
    check('no floating buttons during a shift',await evaluate('document.querySelectorAll("#ui button").length===0'));
    await drag(east,inside);await wait('__traffino.view.aim?.type==="direct"');
    await signals('0000','preview before release');await shot('baton-sweep','webp');
    await mouse('mouseReleased',inside);await signals('0100','swipe toward center');
    await drag(inside,east);await mouse('mouseReleased',east);await signals('0000','swipe away closes');
    await drag(east,inside);await mouse('mouseMoved',east);await mouse('mouseReleased',east);
    await signals('0000','returning to origin cancels');
    await tap(north);await signals('1000','tap on far half of the road');
    await tap(center);await signals('0000','center stops traffic');
    await tap(north);await signals('1000','reopen road');await tap(east,'right');await signals('0000','secondary click stops');
    await evaluate(`(()=>{const a=__traffino,axes=[0,0];a.game.clearTraffic();
      Object.defineProperty(navigator,'getGamepads',{configurable:true,value:()=>[{mapping:'standard',buttons:[],axes}]});
      a.pollGamepad();axes[0]=-1;a.pollGamepad();axes[0]=0;a.pollGamepad();delete navigator.getGamepads;a.padButtons=null;})()`);
    await signals('0001','stick returns to center to confirm');
    await viewport(390,844);
    await cdp('Emulation.setTouchEmulationEnabled',{enabled:true,maxTouchPoints:2});
    const touch=(type,...touchPoints)=>cdp('Input.dispatchTouchEvent',{type,touchPoints});
    const origin=await point(0,0),target=await point(0,-15);
    await touch('touchStart',origin);await touch('touchMove',target);await touch('touchCancel');
    await signals('0001','touch cancel leaves traffic unchanged');
    await touch('touchStart',origin);await touch('touchMove',target);await touch('touchEnd');
    await signals('1000','portrait sweep switches exclusively');
    await touch('touchStart',origin,target);await touch('touchEnd');await signals('0000','two finger stop');
    await evaluate('__traffino.game.waitingPeople[0]=2');
    const zebra=await point(0,-(await evaluate('__traffino.game.map.entry'))-.8);
    await touch('touchStart',zebra);await touch('touchEnd');
    await wait('__traffino.game.crossingOccupied(0)');await signals('0000','tap on zebra releases people only');
    await touch('touchStart',zebra);await touch('touchEnd');await sleep(100);
    check('a second tap on the occupied crossing cannot open the road',await evaluate('!__traffino.game.signals[0]'));
    await cdp('Emulation.setTouchEmulationEnabled',{enabled:false});await viewport(1280,720);
    await evaluate(`(()=>{const g=__traffino.game;g.clearTraffic();g.spawn(0,'car',1);
      for(let i=0;i<300;i++)g.tick();
      g.triggerEvent('turn',0);g.updateEvent(g.warningSeconds);})()`);
    await wait('!document.querySelector("#detour").hidden');
    for(const type of ['keyDown','keyUp'])await cdp('Input.dispatchKeyEvent',{type,code:'KeyR',key:'r',windowsVirtualKeyCode:82});
    await wait('document.querySelector("#detour").hidden');
    check('R redirects a banned turn without opening the road',await evaluate('__traffino.game.lanes[0][0].turn===0&&!__traffino.game.signals[0]'));
    await evaluate(`(()=>{const g=__traffino.game;g.updateEvent(g.event.remaining);
      for(let i=0;i<600&&!g.queues[0].jam;i++){if(i%30===0)g.spawn(0,'car',0);g.tick();}
      g.triggerEvent('broken',0);g.updateEvent(g.warningSeconds);})()`);
    await wait('document.querySelector("#road-0 .jam-count").textContent.startsWith("Ⅱ")');
    check('only the blocked lane shows a paused jam',await evaluate('document.querySelectorAll(".jam-count:not(:empty)").length===1&&__traffino.game.queues[0].held'));
    await evaluate('__traffino.start("highway")');await sleep(300);
    const bank=await point(0,19),bridge=await point(0,0);
    await drag(bank,bridge);await mouse('mouseReleased',bridge);await signals('0010','south bridge approach');
    await tap(bridge);await signals('0000','bridge center stops');
    await click('[data-action="pause"]');await wait('__traffino.screen==="paused"');
    check('no runtime errors',!errors.length);console.log('Gestures PASS: '+checks.length+' checks');
  }else if(process.argv.includes('--interface')){
    await evaluate('document.querySelector(".debug-panel").hidden=true');
    await evaluate('Promise.all(["nav","controls","map","sign"].map(name=>{const img=new Image();img.src="assets/ui-"+name+".webp";return img.decode()}))');
    check('painted menu icons',await evaluate('document.querySelectorAll(".menu-bottom .art-icon").length===5&&!!document.querySelector("[data-action=settings] .art-icon")'));
    const issues=[];
    for(const lang of ['ru','en']){
      await evaluate(`__traffino.setting('language', '${lang}')`);
      for(const page of ['menu','settings','story','collection','challenges','progress']){
        if(page!=='menu')await click('[data-action="'+page+'"]');
        await sleep(280);
        for(const [w,h] of [[320,568],[568,320],[390,844],[844,390],[1280,720]]){
          await viewport(w,h);
          const invalid=await evaluate(`Array.from(document.querySelectorAll('.panel,.mixer,.panel-top,.hero,button,.art-icon,.menu-bottom')).filter(el=>{
            const r=el.getBoundingClientRect();
            if(!r.width)return false;
            if(el.matches('.art-icon'))return !el.style.backgroundPosition||getComputedStyle(el).backgroundImage==='none';
            return r.x<-.5||r.right>innerWidth+.5||el.scrollWidth>el.clientWidth+1||(el.closest('.at-menu')&&(r.y<-.5||r.bottom>innerHeight+.5||el.scrollHeight>el.clientHeight+1));
          }).map(el=>el.className||el.dataset.action)`);
          if(invalid.length)issues.push([lang,page,w,invalid]);
          if(lang==='ru'&&(w===1280||w===390))await shot('desk-'+page+'-'+w,'webp');
        }
        if(page==='progress'){
          await click('[data-action="careerSection"][data-value="district"]');
          check('district shortcut '+lang,await evaluate('document.activeElement.id==="career-district"&&document.activeElement.getBoundingClientRect().top>=document.querySelector(".panel-top").getBoundingClientRect().bottom'));
        }
        if(page!=='menu')await click('[data-action="back"]');
      }
    }
    check('panels and controls fit both languages '+JSON.stringify(issues),!issues.length);
    await click('[data-action="settings"]');
    await evaluate('const slider=document.querySelector("[data-setting=music]");slider.value=.2;slider.dispatchEvent(new Event("input",{bubbles:true}))');
    check('mixer fill follows the saved setting',await evaluate('slider.style.getPropertyValue("--level")==="20%"&&slider.nextElementSibling.value==="20%"&&__traffino.progress.data.settings.music===.2'));
    await evaluate('const profile=__traffino.progress;profile.data.coins=111;profile.save();const disk=profile.storage;profile.storage={setItem(){throw Error("disk full")}};');
    await click('[data-action="reset"]');await click('[data-action="confirmReset"]');
    check('failed reset preserves career and settings screen',await evaluate('profile.data.coins===111&&__traffino.screen==="settings"&&!document.querySelector(".confirm-overlay")'));
    await evaluate('profile.storage=disk');
    await click('[data-action="reset"]');await click('[data-action="confirmReset"]');
    check('successful reset keeps language and mixer preferences',await evaluate('__traffino.screen==="menu"&&profile.data.coins===0&&profile.data.settings.music===.2&&profile.data.settings.language==="en"'));
    await click('[data-action="continue"]');await click('[data-action="reply"][data-value="duty"]');
    check('original dialogue and replies',await evaluate('!!document.querySelector(".conversation .speech-balloon")&&!!document.querySelector(".reply-choice.ready svg")&&!document.querySelector(".brief-stage .art-icon")'));
    check('no runtime errors',!errors.length);console.log('Interface PASS',checks);
  }else if(process.argv.includes('--audio')){
    await click('[data-action="settings"]');
    await evaluate('__traffino.audio.ready.then(()=>true)');
    const summary=await evaluate(`(()=>{
      const a=window.mix=__traffino.audio;
      const stats=[];
      for(const [name,buffer] of a.cache){
        let peak=0,seam=0;
        for(let c=0;c<buffer.numberOfChannels;c++){
          const pcm=buffer.getChannelData(c);
          for(const x of pcm)peak=Math.max(peak,Math.abs(x));
          seam=Math.max(seam,Math.abs(pcm.at(-1)-pcm[0]));
        }
        stats.push({name,peak,seam,duration:buffer.duration});
      }
      return stats;
    })()`);
    check('every short recording decodes, with signal and headroom',summary.length===EFFECTS.length+AMBIENCE.length+MOTORS.length&&summary.every(f=>f.peak>.001&&f.peak<1));
    check('loop joins remain quiet',summary.filter(f=>AMBIENCE.includes(f.name)||MOTORS.includes(f.name)).every(f=>f.seam<.065));
    await writeFile('artifacts/sound-levels.json',JSON.stringify(summary,null,2));
    await evaluate('document.querySelector(".debug-panel").hidden=true');await shot('mixer','webp');await viewport(390,844);
    check('sound settings fit at narrow widths',await evaluate('document.querySelector(".mixer").scrollWidth<=document.querySelector(".mixer").clientWidth'));
    await viewport(1280,720);
    await wait('mix.tracks.menu.media.currentTime>.4');
    const meter=await evaluate(`(()=>{
      const meter=window.meter=mix.ctx.createAnalyser();
      mix.output.connect(meter);
      window.peak=()=>{const p=new Float32Array(meter.fftSize);meter.getFloatTimeDomainData(p);return Math.max(...p.map(Math.abs));};
      return true;
    })()`);
    await wait('peak()>.0001');
    check('streamed music reaches the output',meter);
    await click('[data-action="audition"][data-value="ambulance"]');
    check('test sound uses the recorded ambulance',await evaluate('mix.preview.buffer===mix.cache.get("ambulance")'));
    await click('[data-action="back"]');
    await startRecording();
    await sleep(3500);
    await click('[data-action="continue"]');await enterShift();
    await wait('mix.tracks.day.media.currentTime>.5');
    await click('#road-0');
    await wait('__traffino.game.stats.passed>0');await click('#road-0');
    await evaluate(`(()=>{const g=__traffino.game;g.director=false;g.tutorial=4;g.clearTraffic();g.spawn(3,'taxi',0);g.spawn(0,'bus',0);})()`);
    await sleep(3700);await click('#road-3');await sleep(1800);
    await evaluate(`(()=>{const g=__traffino.game;g.spawn(1,'ambulance',0);})()`);
    await wait('mix.sirenCar?.kind==="ambulance"');
    await sleep(1600);await click('#road-1');await sleep(3200);
    await finishRecording('audio-preview');
    await click('[data-action="pause"]');await sleep(800);
    check('pause silences street, songs and alerts',await evaluate('peak()<.0001&&mix.currentTrack.media.paused'));
    await click('[data-action="resume"]');
    await evaluate('__traffino.progress.data.story.fill(1);__traffino.start("rush")');await wait('mix.tracks.rush?.media.currentTime>.5');
    await evaluate('__traffino.start("nightRun")');await wait('mix.tracks.evening?.media.currentTime>.5');
    check('night sounds replace foreground street noise',await evaluate('mix.loops.night.target>mix.loops.city.target'));
    check('all four music files play from game assets',await evaluate('Object.values(mix.tracks).every(t=>t.media.duration>120&&t.media.currentSrc.startsWith(location.origin))'));
    // Stress the real mix without sending a full-volume burst to the listener.
    const loud=await evaluate(`(async()=>{
      const a=mix,mute=a.ctx.createGain();mute.gain.value=0;
      a.output.disconnect(a.ctx.destination);meter.connect(mute);mute.connect(a.ctx.destination);
      a.apply({master:1,traffic:1,dispatchVolume:1,sfx:1,music:1});
      await new Promise(r=>setTimeout(r,350));
      a.event('collision',{direction:3});a.event('reckless',{direction:1});
      a.event('reward');a.event('jam',{direction:2});a.event('cargo',{direction:0});
      a.play('firetruck',.30,'Dispatch',0,.35);a.play('heavy',.36,'Traffic',0,-.4);
      let maximum=0;
      for(let i=0;i<60;i++){await new Promise(r=>setTimeout(r,15));maximum=Math.max(maximum,peak());}
      return maximum;
    })()`);
    console.log('Full volume peak',loud);
    check('simultaneous alerts, traffic and collision keep headroom at full volume',loud>.03&&loud<1);
    await evaluate('mix.apply({...mix.settings,master:0})');await sleep(850);
    check('master mute silences every channel',await evaluate('peak()<.0001'));
    await evaluate(`(()=>{
      const a=__traffino,g=a.game;
      g.director=false;g.clearTraffic();g.orders=[];
      g.spawn(0,'taxi',1);for(let i=0;i<116;i++)g.tick();
      g.spawn(0,'ambulance',0);for(let i=0;i<110;i++)g.tick();
      g.spawn(0,'bus',0);for(let i=0;i<220;i++)g.tick();
      // The accelerated setup skipped the normal rendering of the spawn particles.
      for(const effect of a.view.effects)effect.life=0;
      a.show('paused');a.show('photo');a.photoSetting('subject',5);a.photoSetting('zoom',5);
    })()`);
    await waitForCamera('Math.abs(__traffino.view.currentZoom-5)<.01');
    await click('[data-action="hidePhoto"]');await shot('night-traffic','webp');
    check('stopped traffic has paired headlamps and pools of red light',await evaluate('__traffino.view.beams.count===6&&__traffino.game.vehicles.filter(v=>v.active&&v.held).length===3'));
    check('no runtime errors',!errors.length);console.log('Audio PASS:',checks);
  }else if(hardware){
    await wait('window.__traffino');await viewport(1920,1080);
    await evaluate(`(()=>{const a=__traffino;a.progress.data.story[0]=1;a.progress.data.map='harbor';a.start('endless');const g=a.game;g.invulnerable=true;g.densityScale=2.3;g.elapsed=${BALANCE.dayDuration}*.68;g.waitingPeople.fill(7);
      for(const d of g.directions)for(let n=0;n<4;n++){const car=g.spawn(d,['car','van','bus','taxi'][n],0);if(car)car.s=20-n*4.8;}
      g.triggerEvent('works',0);g.signal(0,true);g.signal(2,true);})()`);
    await sleep(1000);
    const performanceReport=await evaluate(`new Promise(resolve=>{const a=__traffino,v=a.view,g=a.game,gl=v.renderer.getContext(),ext=gl.getExtension('WEBGL_debug_renderer_info'),samples=[];let last,peakCars=0,peakPeople=0;
      function frame(t){if(last!==undefined)samples.push(t-last);last=t;
        peakCars=Math.max(peakCars,g.vehicles.filter(c=>c.active).length);peakPeople=Math.max(peakPeople,v.crowd.reduce((sum,rig)=>sum+rig.body.count,0));
        if(samples.length<240){requestAnimationFrame(frame);return;}samples.sort((a,b)=>a-b);
        resolve({adapter:ext?gl.getParameter(ext.UNMASKED_RENDERER_WEBGL):gl.getParameter(gl.RENDERER),width:innerWidth,height:innerHeight,quality:v.qualityLevel,timeOfDay:g.timeOfDay,peakCars,peakPeople,p50:samples[119],p95:samples[227],p99:samples[237],worst:samples[239],errors:0});}
      requestAnimationFrame(frame);})`);
    check('night traffic benchmark rendered populated district',performanceReport.peakCars>=10&&performanceReport.peakPeople>=20&&errors.length===0);
    await writeFile('artifacts/city-gpu.json',JSON.stringify(performanceReport,null,2));console.log(JSON.stringify(performanceReport));
  }else if(process.argv.includes('--responders')){
    await click('[data-action="continue"]');await enterShift();
    await evaluate(`(()=>{const a=__traffino,g=a.game;document.querySelector(".debug-panel").hidden=true;
      g.director=false;g.clearTraffic();g.tutorial=4;g.elapsed=10;g.spawn(3,'taxi',0);
      for(let i=0;i<180;i++)g.tick();g.spawn(3,'ambulance',2);
      for(let i=0;i<30;i++)g.tick();g.spawn(1,'firetruck',0);
      for(let i=0;i<120;i++)g.tick();a.ui.updateHUD();a.ui.toastElement.classList.remove('show');})()`);
    await wait('document.querySelector("#road-3.is-priority")&&document.querySelector(".crew-call span").textContent.includes("Впереди машин 1")&&__traffino.audio.sirenCar?.kind==="ambulance"');
    check('only the waiting ambulance is marked across two active calls',await evaluate('document.querySelectorAll(".road-control.is-priority").length===1&&__traffino.audio.sirenCar===__traffino.game.urgentVehicle'));
    await shot('responder-dispatch','webp');
    const crewPhoto=async name=>{
      await click('[data-action="pause"]');await click('[data-action="photo"]');
      await evaluate(`(()=>{const s=document.querySelector('[data-photo="subject"]');s.value='5';s.dispatchEvent(new Event('input',{bubbles:true}));})()`);
      await waitForCamera('__traffino.view.photoSubject==="crewFocus"&&Math.abs(__traffino.view.currentZoom-7)<.03&&Math.abs(__traffino.view.cameraAngle-(__traffino.view.baseAngle+.42))<.015');
      await click('[data-action="hidePhoto"]');await shot(name,'webp');await click('.photo-reveal');
      await click('[data-action="exitPhoto"]');await click('[data-action="resume"]');
    };
    await crewPhoto('responder-ambulance');
    await startRecording();
    await click('#road-3');await wait('document.querySelector(".crew-call span").textContent.includes("На перекрёстке")');
    check('opening the approach removes its marker once the ambulance enters',await evaluate('!document.querySelector(".road-control.is-priority")'));
    await wait('document.querySelector("#road-1.is-priority")&&__traffino.audio.sirenCar?.kind==="firetruck"');
    check('HUD and siren hand off together to the east fire engine',await evaluate('document.querySelector(".crew-call span").textContent.includes("Восток")&&__traffino.game.stats.emergencyPassed===1'));
    await sleep(900);await finishRecording('responder-radio');
    await crewPhoto('responder-firetruck');
    await click('[data-action="pause"]');await click('[data-action="finish"]');await click('[data-action="confirmFinish"]');await click('[data-action="menu"]');
    await evaluate('window.solveDuty='+`(${playBot.toString()})`+';__traffino.progress.data.story.fill(1)');
    await click('[data-action="story"]');await click('[data-action="shiftTab"][data-value="contracts"]');
    check('all five dispatches fit side by side at 720p',await evaluate('new Set(Array.from(document.querySelectorAll(".contract-card"),card=>card.offsetTop)).size===1&&document.querySelector("[data-value=nightRun]").getBoundingClientRect().bottom<=innerHeight'));
    await shot('night-jobs','webp');await click('[data-action="contract"][data-value="nightRun"]');
    await evaluate(`(()=>{const a=__traffino,g=a.game;while(g.running&&g.elapsed<10.5)g.tick();a.ui.updateHUD();a.ui.toastElement.classList.remove('show');})()`);
    await wait('__traffino.view.phase.night>.95&&document.querySelector("#road-3.is-priority")');
    check('both night crews are visible with one audible priority',await evaluate('__traffino.game.orders.filter(o=>o.status==="enroute").length===2&&__traffino.view.lightPools.count>=16&&document.querySelector(".crew-call span").textContent.includes("Запад")'));
    await shot('night-dispatch','webp');
    await crewPhoto('night-crew');
    await evaluate('solveDuty(__traffino.game)');
    check('signed night dispatch pays the displayed district premium',await evaluate('__traffino.reward.bonus===20&&__traffino.progress.data.contracts.nightRun===1&&__traffino.game.stats.onSchedule>=4'));
    check('responders console clean',errors.length===0);console.log('Responder dispatch PASS: '+checks.length+' checks');
  }else if(process.argv.includes('--cast')){
    await wait('window.__traffino');
    const sheet=await evaluate(`(()=>{
      const a=__traffino,v=a.view,renderer=v.renderer,scene=new v.scene.constructor(),camera=v.camera.clone();
      const stage=v.mesh(scene,'box',0,.185,0,36,.16,12,0xe2d4bb);
      scene.background=v.color.clone().setHex(0xe9dec8);stage.receiveShadow=true;
      for(const light of [v.sun,v.fill,v.hemi])scene.add(light.clone());
      const key=scene.children[1];key.position.set(-4,9,6);key.intensity=2.5;
      const groups=v.crowdBatches;for(const batch of groups)scene.add(batch);
      const atlas=document.createElement('canvas');atlas.width=1728;atlas.height=6*224;
      const ctx=atlas.getContext('2d');renderer.setPixelRatio(1);renderer.setSize(atlas.width,224,false);
      camera.left=-9.90;camera.right=9.90;camera.top=1.285;camera.bottom=-1.285;
      camera.position.set(0,2.20,10);camera.lookAt(0,1.36,0);camera.updateProjectionMatrix();
      for(let row=0;row<6;row++){
        for(const batch of groups)batch.count=0;
        for(let col=0;col<12;col++){
          const index=row*12+col,seed=(v.boundGame.seed>>>0)%72;
          const id=((index-seed)*5%72+72)%72;
          v.person((col-5.5)*1.59,0,id,1.16+index*.18,true,.2+Math.sin(index)*.18);
        }
        for(const batch of groups){batch.instanceMatrix.needsUpdate=true;if(batch.geometry.attributes.flex)batch.geometry.attributes.flex.needsUpdate=true;if(batch.instanceColor)batch.instanceColor.needsUpdate=true;}
        renderer.render(scene,camera);ctx.drawImage(v.canvas,0,row*224);
      }
      for(const batch of groups)v.scene.add(batch);v.resize();
      return atlas.toDataURL('image/webp',.94);
    })()`);
    await writeFile('artifacts/street-cast.webp',Buffer.from(sheet.split(',')[1],'base64'));
    check('all resident lineups rendered without WebGL errors',errors.length===0);
    console.log('Cast PASS');
  }else if(process.argv.includes('--marked')){
    await wait('window.__traffino');await evaluate('document.querySelector(".debug-panel").hidden=true;window.solveDuty='+`(${playBot.toString()})`);
    await evaluate(`(()=>{const a=__traffino,s=a.progress.data;s.story.fill(1);s.reputation=920;
      s.career.certified=['board','ledger','survey'];
      Object.assign(s.contracts,{schoolRun:1,dockRun:1,nightRun:3,tramRun:4,fairRun:3});
      a.progress.save();a.ui.render();})()`);
    const open=async()=>{await click('[data-action=story]');await click('[data-action=shiftTab][data-value=contracts]');};
    await open();
    check('returning clients show the same marked runs on the card and in the timetable',await evaluate(`(()=>{
      const cards=[...document.querySelectorAll('.contract-card')];
      return cards.map(c=>c.querySelectorAll('tr.required').length).join()==='1,1,2,2,2'&&
        cards[0].querySelector('.marked-notice').textContent.includes('Юг 1:01 → 0:41')&&cards[0].querySelector('.contract-quota').textContent.includes('23')
    })()`));
    await sleep(350);await shot('marked-schedule','webp');
    for(const [w,h,lang] of [[320,568,'ru'],[568,320,'en'],[1280,720,'ru']]){
      await viewport(w,h);await evaluate('__traffino.language="'+lang+'";__traffino.ui.render()');await sleep(250);
      check('priority cards fit '+w,await evaluate('[...document.querySelectorAll(".contract-card,.marked-notice")].every(e=>e.scrollWidth<=e.clientWidth+1)'));
    }
    await click('[data-action=contract][data-value=schoolRun]');
    await evaluate('solveDuty(__traffino.game,g=>g.elapsed>=30.3);__traffino.ui.updateHUD()');
    await wait('document.querySelector("#hud-required").textContent.includes("Юг")');
    check('scheduled south school bus matches the approach and its deadline',await evaluate('__traffino.game.requiredOrders[0].due===49&&document.querySelector("#road-2 .order-tag").textContent==="★"&&document.querySelector("#road-2").getAttribute("aria-label").includes("звездой")'));
    check('the star tracks the bus without intercepting input',await evaluate(`(()=>{
      const a=__traffino,v=a.game.vehicles.find(v=>v.active&&v.order?.required),el=document.querySelector('#marked-vehicle');
      const p=a.view.project(v.x,v.z,2.9),box=el.getBoundingClientRect();
      return !el.hidden&&getComputedStyle(el).pointerEvents==='none'&&Math.abs(box.left+box.width/2-p.x)<3&&Math.abs(box.bottom-p.y)<3;
    })()`));
    await sleep(220);await shot('marked-run','webp');
    await evaluate('solveDuty(__traffino.game,g=>g.vehicles.some(v=>v.active&&v.order?.required&&v.committed));__traffino.ui.updateHUD()');
    check('the star follows a bus through the junction without marking the next driver',await evaluate('document.querySelector("#road-2 .order-tag").hidden&&!document.querySelector("#marked-vehicle").hidden'));
    await evaluate('solveDuty(__traffino.game)');await wait('document.querySelector(".results")');
    check('completed job shows the next assignment and pays one extra fee',await evaluate('__traffino.reward.fee===14&&__traffino.game.stats.requiredRuns===1&&__traffino.progress.data.contracts.schoolRun===2&&document.querySelector(".results .marked-notice b").textContent.includes("Север")'));
    await sleep(300);await shot('marked-next','webp');
    const wallet=await evaluate('__traffino.progress.data.coins');
    await click('[data-action=menu]');await open();await click('[data-action=contract][data-value=dockRun]');
    await evaluate('solveDuty(__traffino.game)');await wait('document.querySelector(".review-quotas")');
    check('missing the marked container stops the clock, names its approach and pays nothing',await evaluate(`(()=>{
      const a=__traffino,g=a.game,review=document.querySelector('.review-speech p').textContent;
      return g.reason==='goal'&&g.elapsed<35&&g.stats.gullCargo===2&&g.requiredOrders[0].status==='missed'&&
        review.includes('Север')&&review.includes('1:11')&&a.reward.coins===0&&a.progress.data.coins===${wallet}&&a.progress.data.contracts.dockRun===1;
    })()`));
    await sleep(300);await shot('marked-report','webp');
    for(const [w,h,lang] of [[320,568,'ru'],[568,320,'en'],[1280,720,'ru']]){
      await viewport(w,h);await evaluate('__traffino.language="'+lang+'";__traffino.ui.render()');
      check('practice and full retry both fit '+w,await evaluate('[...document.querySelectorAll(".results,.run-practice,.run-practice button")].every(e=>e.scrollWidth<=e.clientWidth+1)'));
    }
    await evaluate('window.failedJob=__traffino.game;window.beforeDrill=JSON.stringify(__traffino.progress.data)');
    await click('[data-action=practice]');
    await evaluate('solveDuty(__traffino.game,g=>g.elapsed>=11,{decisionTicks:8});__traffino.saveSession();__traffino.ui.updateHUD()');
    check('practice uses the original truck, a deadline clock and no wages',await evaluate(`(()=>{
      const a=__traffino,g=a.game;
      return g.practice===g.orders[1]&&g.practice.due===34&&document.querySelector('#hud-pay').textContent==='Без оплаты'&&
        document.querySelector('#hud-goal').textContent.includes('Грузовик')&&document.querySelector('#hud-time').textContent.startsWith('0:2');
    })()`));
    await sleep(250);await shot('practice-run','webp');
    await click('[data-action=pause]');await click('[data-action=confirmFinish]');
    check('pause returns to the same report without writing a session',await evaluate('__traffino.game===failedJob&&!failedJob.practiceResult&&JSON.stringify(__traffino.progress.data)===beforeDrill'));
    await click('[data-action=practice]');await evaluate('solveDuty(__traffino.game)');
    check('repeating the mistake gives the same wait and no second settlement',await evaluate('__traffino.game===failedJob&&failedJob.practiceResult.reason==="goal"&&failedJob.practiceResult.wait===failedJob.runWait&&JSON.stringify(__traffino.progress.data)===beforeDrill'));
    await click('[data-action=practice]');await evaluate('solveDuty(__traffino.game,undefined,{decisionTicks:8})');
    check('beating the deadline leaves the failed job, collection, records and wallet untouched',await evaluate(`(()=>{
      const a=__traffino;
      return a.game===failedJob&&a.game.practiceResult.margin>11&&a.reward.coins===0&&document.querySelector('.run-practice.cleared strong').textContent.includes('В запасе')&&document.querySelector('.run-practice small').textContent.includes('→')&&
        JSON.stringify(a.progress.data)===beforeDrill;
    })()`));
    await sleep(280);await shot('practice-cleared','webp');
    await click('[data-action=retry]');
    check('retry keeps the same starred truck',await evaluate('__traffino.game.seed===29&&__traffino.game.requiredOrders[0]===__traffino.game.orders[1]'));
    await evaluate('__traffino.game.end("quit");__traffino.progress.data.contracts.schoolRun=6');
    await click('[data-action=menu]');await open();
    check('a returning client warns of the side street on the job card',await evaluate('document.querySelector(".contract-card .marked-notice small").textContent.includes("Восток 0:43")'));
    await click('[data-action=contract][data-value=schoolRun]');
    await evaluate('solveDuty(__traffino.game,g=>g.elapsed>=43.2);__traffino.ui.updateHUD()');
    check('east traffic has its own countdown while the north bus stays visible',await evaluate(`(()=>{
      const a=__traffino;
      return a.game.platoon.direction===1&&a.game.stats.requiredRuns===1&&document.querySelector('#road-1 .order-tag').textContent==='»'&&
        document.querySelector('#hud-wave').innerText.includes('Восток')&&document.querySelector('#hud-required').innerText.includes('Север')&&
        document.querySelector('#event-banner').textContent.includes('автобус');
    })()`));
    await sleep(250);await shot('cross-traffic','webp');
    check('marked jobs clean console',!errors.length);console.log('Marked jobs PASS: '+checks.length+' checks');
  }else if(process.argv.includes('--review')){
    await wait('window.__traffino');await evaluate('document.querySelector(".debug-panel").hidden=true;window.solveDuty='+`(${playBot.toString()})`);
    await evaluate(`(()=>{
      const a=__traffino,s=a.progress.data;s.reputation=420;s.story.fill(1);
      a.start('dockRun',0,false,{seed:182,signedBefore:0});solveDuty(a.game);
    })()`);
    await wait('document.querySelector(".review-quotas")');
    check('full traffic quota and surplus cargo cannot conceal the short sailing',await evaluate(`(()=>{
      const a=__traffino,rows=document.querySelectorAll(".review-quotas li");
      return a.game.reason==="goal"&&a.reward.coins===0&&rows.length===3&&
        rows[0].matches(".met")&&rows[1].textContent.includes("3 / 2")&&rows[2].matches(".short")&&
        rows[2].textContent.includes("1 / 2")&&document.querySelector(".review-speech p").textContent.includes("0:25");
    })()`));
    await shot('shift-review','webp');
    await click('.ready-reward');
    check('the report opens the shift rewards it counted',await evaluate('document.querySelector(".tabs .active")?.dataset.value==="session"&&!!document.querySelector(\'[data-action=claim][data-value="cars:session"]:enabled\')'));
    await click('[data-action="back"]');await wait('document.querySelector(".review-quotas")');
    for(const [w,h] of [[320,568],[568,320]]){
      await viewport(w,h);
      check('review fits '+w+'x'+h,await evaluate(`(()=>{const p=document.querySelector('.results'),b=p.querySelector('[data-action=retry]');b.focus();const r=b.getBoundingClientRect();return p.scrollWidth<=p.clientWidth+1&&r.top>=0&&r.bottom<=innerHeight;})()`));
    }
    await viewport(1280,720);await click('[data-action="retry"]');
    await wait('__traffino.screen==="gameplay"&&__traffino.game.running');
    check('retry opens the same manifest with a fresh clock and no recorded deliveries',await evaluate('__traffino.game.seed===182&&__traffino.game.elapsed<2&&__traffino.game.stats.onSchedule===0'));
    await evaluate(`(()=>{const a=__traffino;a.game.end('quit');a.action('menu');a.action('dispatch');a.action('takeDispatch','crash');window.bridgeSeed=a.game.seed;window.worksite=[a.game.highway.blocked,a.game.highway.duration].join();a.game.end('quit');})()`);
    await click('[data-action="retry"]');
    await wait('__traffino.screen==="gameplay"&&__traffino.game.running');
    check('retry reproduces the blocked bridge lane and clearance time',await evaluate('__traffino.game.seed===bridgeSeed&&[__traffino.game.highway.blocked,__traffino.game.highway.duration].join()===worksite'));
    await evaluate(`(()=>{
      const a=__traffino;a.game.end('quit');a.action('menu');a.action('play','hardcore');
      const g=a.game;g.director=false;const runner=g.spawn(0,'reckless',0);
      for(let i=0;i<1200&&g.running&&runner.runnerAt===null;i++)g.tick();
      g.spawn(1,'car',0);for(let i=0;i<204;i++)g.tick();g.command({type:'toggle',direction:1});
      for(let i=0;i<300&&g.running;i++)g.tick();
    })()`);
    await wait('document.activeElement.dataset.action==="report"');
    await waitForCamera('Math.abs(__traffino.view.currentZoom-4)<.02');
    check('fatal scene identifies both actual approach routes and suppresses unrelated hints',await evaluate('__traffino.game.impact.runner?.kind==="reckless"&&document.querySelectorAll(".impact-legend li").length===2&&!__traffino.view.routeLines.some(line=>line.visible)'));
    await shot('junction-review','webp');
    const beforeFilm=await evaluate('JSON.stringify([__traffino.game.time,__traffino.game.stats,__traffino.progress.data])');
    check('both real stop-line entries have a marker',await evaluate('document.querySelectorAll(".entry-mark").length===2 && document.querySelectorAll(".film-state[data-state=ranRed]").length===1'));
    await click('[data-action="watch"]');
    await wait('__traffino.replay.playing&&__traffino.replay.cursor>15');
    await click('[data-action="watch"]');
    check('replay starts before the red entry',await evaluate('!__traffino.replay.playing && __traffino.replay.frame.recorded && !document.querySelector(".film-state[data-state=ranRed]")'));
    const scrub=pos=>evaluate(`(()=>{const input=document.querySelector(".film-track input");input.value=input.max*${pos};input.dispatchEvent(new Event('input',{bubbles:true}));})()`);
    await scrub(.82);await waitForCamera('Math.abs(__traffino.view.currentZoom-2.1)<.02');
    check('scrubbing reveals who ran red',await evaluate('document.querySelector(".film-state[data-state=ranRed]") && !__traffino.replay.playing'));
    await shot('impact-film','webp');
    for(const [w,h] of [[320,568],[568,320],[390,844]]){
      await viewport(w,h);
      check('replay controls fit '+w,await evaluate('(()=>{const p=document.querySelector(".incident-report"),r=p.getBoundingClientRect(),track=p.querySelector(".film-track");return r.left>=0 && r.right<=innerWidth && p.scrollWidth<=p.clientWidth+1 && track.querySelector("input").clientWidth>=track.clientWidth-1})()'));
      if(w===320)await shot('impact-film-phone','webp');
    }
    await viewport(1280,720);
    const mark=await evaluate('document.querySelector(".film-track input").focus();__traffino.replay.cursor');
    for(const type of ['keyDown','keyUp'])await cdp('Input.dispatchKeyEvent',{type,code:'ArrowLeft',key:'ArrowLeft',windowsVirtualKeyCode:37});
    check('focused slider moves a quarter second with one arrow press',mark-await evaluate('__traffino.replay.cursor')===15);
    check('gamepad scrubs both ways and toggles playback',await evaluate(`(()=>{
      const a=__traffino,f=a.replay,start=f.cursor,buttons=Array.from({length:16},()=>({pressed:false}));
      Object.defineProperty(navigator,'getGamepads',{configurable:true,value:()=>[{mapping:'standard',buttons}]});
      function tap(i){buttons[i].pressed=true;a.pollGamepad();buttons[i].pressed=false;a.pollGamepad();}
      tap(15);const right=f.cursor;tap(14);tap(2);const playing=f.playing;tap(2);
      delete navigator.getGamepads;a.padButtons=null;
      return right===start+15&&f.cursor===start&&playing&&!f.playing;
    })()`));
    await scrub(.96);
    for(const type of ['keyDown','keyUp'])await cdp('Input.dispatchKeyEvent',{type,code:'Space',key:' ',windowsVirtualKeyCode:32});
    await wait('!__traffino.replay.playing&&__traffino.replay.frame===__traffino.game');
    check('watching leaves the shift, wallet and journal unchanged',beforeFilm===await evaluate('JSON.stringify([__traffino.game.time,__traffino.game.stats,__traffino.progress.data])'));
    await click('[data-action="report"]');
    check('leaving the report releases the recording',await evaluate('!__traffino.replay&&!__traffino.ui.filmRefs&&!__traffino.game.recording'));
    check('Miro identifies the entry on red',await evaluate('document.querySelector(".review-speech").textContent.includes("«Север»")&&document.querySelector(".review-speech").textContent.includes("Всем СТОП")'));
    const incidentSeed=await evaluate('__traffino.game.seed');
    await click('[data-action="progress"]');await click('[data-action="map"][data-value="harbor"]');
    await click('[data-action="back"]');await click('[data-action="retry"]');
    await wait('__traffino.screen==="gameplay"&&__traffino.game.running');
    check('replaying the incident preserves its district after a visit to Career',await evaluate(`__traffino.game.seed===${incidentSeed}&&__traffino.game.map.id==="garden"&&__traffino.progress.data.map==="harbor"`));
    await evaluate(`(()=>{const a=__traffino,g=a.game;g.clearTraffic();g.director=false;g.spawn(0,'car',0);g.signal(0,true);
      for(let i=0;i<500&&g.running;i++){if(i===90){g.waitingPeople[0]=1;g.cross(0)}g.tick()}
    })()`);
    await wait('__traffino.game.reason==="pedestrian"');
    await scrub(.74);
    check('one pedestrian in motion before contact',await evaluate('__traffino.replay.frame.people.length===1 && __traffino.replay.frame.people[0].x<__traffino.game.impact.pedestrian.x'));
    await click('[data-action="report"]');await click('[data-action="menu"]');
    await evaluate(`(()=>{const a=__traffino;a.start("dockRun");for(let i=0;i<6400&&a.game.running;i++)a.game.tick()})()`);
    await wait('__traffino.game.reason==="jam"');
    const jam=await evaluate('document.querySelector(".incident-summary p").textContent');
    await scrub(.05);
    check('queue history changes while the shift stays closed',await evaluate('!__traffino.game.running&&__traffino.replay.frame.queues[__traffino.game.jamDirection].longest<__traffino.game.queues[__traffino.game.jamDirection].longest') && jam!==await evaluate('document.querySelector(".incident-summary p").textContent'));
    await click('[data-action="report"]');
    check('review clean console',!errors.length);console.log('Shift review PASS: '+checks.length+' checks');
  }else if(process.argv.includes('--contracts')){
    await wait('window.__traffino');
    await evaluate('document.querySelector(".debug-panel").hidden=true;window.solveDuty='+`(${playBot.toString()})`);
    const jobs=async()=>{await click('[data-action="story"]');await click('[data-action="shiftTab"][data-value="contracts"]');};
    const startJob=id=>click('[data-action="contract"][data-value="'+id+'"]');
    await jobs();
    check('fresh profile can inspect all locked district jobs',await evaluate('document.querySelectorAll(".contract-card button:disabled").length===5'));
    await click('[data-action="back"]');await click('[data-action="continue"]');await enterShift();
    await evaluate('solveDuty(__traffino.game)');await wait('document.querySelector(".results")');
    await click('[data-action="menu"]');await jobs();
    check('first signed shift opens only the school run',await evaluate('!document.querySelector("[data-value=schoolRun]").disabled && document.querySelector("[data-value=dockRun]").disabled && document.querySelector("[data-value=nightRun]").disabled'));
    await viewport(390,844);await click('.contract-card summary');
    check('printed clock and six harbor trips fit on a phone',await evaluate('document.querySelector(".panel").scrollWidth<=document.querySelector(".panel").clientWidth+1 && document.querySelectorAll(".contract-card:nth-child(2) tbody tr").length===6 && document.querySelector("tbody").textContent.includes("1:27")'));
    await click('.contract-card summary');await viewport(1280,720);
    await startJob('schoolRun');
    await click('#road-0');await wait('document.querySelector("#road-0").getAttribute("aria-checked")==="true"');await click('#ped-0');
    await wait('__traffino.input.queue.length===0');
    check('school patrol holds the class at a live approach',await evaluate('__traffino.game.pedestrianHead[0]===0&&document.querySelector("#mentor strong").textContent.includes("зебры")'));
    await stopTraffic();await wait('document.querySelector("#mentor strong").textContent.includes("свободна")');
    await click('#ped-0');await wait('__traffino.game.people.some(p=>p.active&&p.direction===0&&p.x>-.4)');
    const photographClass=async name=>{
      await click('[data-action="pause"]');await click('[data-action="photo"]');
      await evaluate(`(()=>{const s=document.querySelector('[data-photo="subject"]');s.value='2';s.dispatchEvent(new Event('input',{bubbles:true}));})()`);
      await waitForCamera('Math.abs(__traffino.view.currentZoom-6)<.02&&Math.abs(__traffino.view.cameraAngle-(__traffino.view.baseAngle+.42))<.02');
      check('camera follows a pupil at '+name,await evaluate('document.querySelector(\'[data-photo="subject"] option:checked\').textContent==="Школьный маршрут"&&__traffino.game.people.some(p=>p.active&&p.x===__traffino.view.streetTarget.x&&p.z===__traffino.view.streetTarget.z)'));
      const visiblePupil=await evaluate(`(()=>{
        const v=__traffino.view,target=v.streetTarget.clone();target.y=1.55;
        const ndc=target.clone().project(v.camera);v.roadRay.setFromCamera(ndc,v.camera);
        const hit=v.roadRay.intersectObject(v.city,true)[0];
        return !hit||hit.distance>=v.roadRay.ray.origin.distanceTo(target)-.12;
      })()`);
      await click('[data-action="hidePhoto"]');await shot(name,'webp');
      check('buildings leave a clear view of the pupil at '+name,visiblePupil);
      await click('.photo-reveal');
      await click('[data-action="exitPhoto"]');await click('[data-action="resume"]');
    };
    await photographClass('school-crossing');
    await wait('document.querySelector("#mentor strong").textContent.includes("на тротуаре")');
    await click('#road-0');await wait('__traffino.view.schoolDoorAngle>.9');
    await photographClass('school-door');
    await evaluate('solveDuty(__traffino.game)');
    check('school crossing and signed runs pay the printed fee',await evaluate('__traffino.game.stats.pupils===3 && __traffino.game.stats.onSchedule>=2 && __traffino.reward.bonus===12 && __traffino.progress.data.contracts.schoolRun===1'));
    // Exercise the port unlock threshold with the selected home district still set to the garden.
    await evaluate('__traffino.progress.data.reputation=419;__traffino.progress.save()');
    await click('[data-action="menu"]');await jobs();
    check('port requires 420 XP',await evaluate('document.querySelector("[data-value=dockRun]").disabled'));
    await evaluate('__traffino.progress.data.reputation=420;__traffino.progress.save();__traffino.ui.render()');
    await wait('!document.querySelector("#toast").classList.contains("show")');
    await shot('district-jobs','webp');await startJob('dockRun');
    await evaluate('(()=>{const g=__traffino.game;while(g.elapsed<7)g.tick();__traffino.ui.updateHUD();})()');
    check('harbor round loads its own map and marks the waiting freight',await evaluate('__traffino.view.map.id==="harbor" && __traffino.progress.data.map==="garden" && !document.querySelector("#road-3 .order-tag").hidden && document.querySelector("#event-banner").textContent.includes("Запад")'));
    await click('[data-action="pause"]');const timer=await evaluate('__traffino.game.elapsed');await sleep(150);
    check('paused timetables hold the shift clock',await evaluate('__traffino.game.elapsed')===timer);await click('[data-action="resume"]');
    await wait('!document.querySelector("#toast").classList.contains("show")');
    await shot('dock-duty','webp');
    await evaluate(`solveDuty(__traffino.game,g=>g.stats.waveCargo>=2 && g.orders.some(o=>o.sailing==='waveCargo' && g.time-o.liftAt>2.35 && g.time-o.liftAt<3.1))`);
    check('both ships actually receive scheduled trucks',await evaluate('__traffino.game.running&&__traffino.game.stats.gullCargo>=2&&__traffino.game.stats.waveCargo>=2'));
    await click('[data-action="pause"]');await click('[data-action="photo"]');
    await evaluate(`(()=>{const s=document.querySelector('[data-photo="subject"]');s.value='4';s.dispatchEvent(new Event('input',{bubbles:true}));})()`);
    await waitForCamera('Math.abs(__traffino.view.currentZoom-__traffino.view.zoom)<.02 && Math.abs(__traffino.view.cameraAngle-(__traffino.view.baseAngle+.42))<.02');
    check('both landings are staffed during the lift',await evaluate('__traffino.view.crowd.at(-1).body.count>=2'));
    await click('[data-action="hidePhoto"]');await shot('freight-berths','webp');await click('.photo-reveal');
    await click('[data-action="exitPhoto"]');await click('[data-action="resume"]');await evaluate('solveDuty(__traffino.game)');
    check('signed freight job and its premium appear in results',await evaluate('__traffino.game.reason==="complete" && __traffino.game.stats.onSchedule>=4 && __traffino.reward.bonus===16 && document.querySelector(".pay-slip").textContent.includes("◈ 12")'));
    await click('[data-action="retry"]');await wait('__traffino.screen==="gameplay"');
    const trafficSeed=await evaluate('__traffino.game.seed');
    check('retry preserves the job and home district',await evaluate('__traffino.game.mode==="dockRun" && __traffino.view.map.id==="harbor" && __traffino.progress.data.map==="garden"'));
    await click('[data-action="pause"]');await click('[data-action="finish"]');await click('[data-action="confirmFinish"]');
    check('abandoned retry pays zero',await evaluate('__traffino.reward.coins===0 && __traffino.progress.data.contracts.dockRun===1'));
    await click('[data-action="retry"]');await wait('__traffino.screen==="gameplay"');
    check('retry after an unsigned duty repeats the same traffic',await evaluate('__traffino.game.seed')===trafficSeed);
    await click('[data-action="pause"]');await click('[data-action="finish"]');await click('[data-action="confirmFinish"]');
    await click('[data-action="menu"]');await cdp('Page.reload');await wait('window.__traffino&&document.querySelector(".hero")');await jobs();
    check('both district stamps survive reopening',await evaluate('__traffino.view.map.id==="garden" && document.querySelectorAll(".contract-card footer small").length===2'));
    await evaluate('__traffino.progress.data.career.learned=["ledger","dividend","cleanPay","volume"];__traffino.ui.render()');
    await click('[data-action="tightContract"][data-value="schoolRun"]');
    check('the selected offer launches an earlier timetable',await evaluate('__traffino.game.tightPlan&&__traffino.game.orders[0].due===22'));
    await click('[data-action="pause"]');await click('[data-action="settings"]');
    await evaluate(`document.querySelector('[data-setting="quality"]').focus();document.activeElement.dispatchEvent(new KeyboardEvent('keydown',{code:'Escape',bubbles:true}))`);
    check('Escape returns to pause and restores the settings button focus',await evaluate('__traffino.screen==="paused"&&document.activeElement.dataset.action==="settings"'));
    const idle=await evaluate(`new Promise(resolve=>{const v=__traffino.view;let draws=0;const render=v.renderer.render;v.renderer.render=function(...args){draws++;return render.apply(this,args);};let n=0;function sample(){if(++n===20)draws=0;if(n<55)requestAnimationFrame(sample);else{v.renderer.render=render;resolve(draws);}}requestAnimationFrame(sample);})`);
    check('settled pause issues no renders',idle===0);
    check('controller can resume, open an approach and stop it',await evaluate(`(()=>{const a=__traffino,buttons=Array.from({length:17},()=>({pressed:false}));
      Object.defineProperty(navigator,'getGamepads',{configurable:true,value:()=>[{mapping:'standard',buttons}]});
      function tap(i){buttons[i].pressed=true;a.pollGamepad();buttons[i].pressed=false;a.pollGamepad();a.input.drain(a.game);}
      tap(9);tap(12);const opened=a.game.signals[0];tap(1);
      delete navigator.getGamepads;a.padButtons=null;return a.screen==='gameplay'&&opened&&!a.game.signals[0];})()`));
    check('contract console clean',errors.length===0);console.log('Contracts PASS: '+checks.length+' checks');
  }else if(process.argv.includes('--ledger')){
    await wait('window.__traffino');
    await evaluate('document.querySelector(".debug-panel").hidden=true;window.solveDuty='+`(${playBot.toString()})`);
    await viewport(1366,800);
    await click('[data-action="progress"]');await click('#skill-priority');
    await click('[data-action="pinTalent"][data-value="priority"]');
    check('pinning a locked talent is free and counts shared prerequisites once',await evaluate('__traffino.progress.data.coins===0 && __traffino.progress.trainingPlan().remaining===369 && document.querySelector(".goal-card .next-skill").dataset.value==="board"'));
    await click('[data-action="back"]');await click('[data-action="continue"]');await enterShift();
    await evaluate('solveDuty(__traffino.game)');await wait('document.querySelector(".results")');
    const amount=await evaluate('__traffino.reward.coins');
    check('pay slip and current plan use the newly earned balance',await evaluate(`document.querySelector(".pay-slip dl div:last-child dd").textContent==="◈ ${amount}" && document.querySelector(".goal-track progress").value===${amount} && ${amount}>0`));
    await shot('ledger-result','webp');
    const fits=()=>evaluate('document.querySelector(".panel").scrollWidth<=document.querySelector(".panel").clientWidth+1');
    await viewport(390,844);check('portrait receipt fits its panel',await fits());await shot('ledger-narrow','webp');
    check('next shift button is visible without scrolling',await evaluate('document.querySelector(".results [data-action=brief]").getBoundingClientRect().bottom<=innerHeight'));
    await click('.goal-card .next-skill');
    check('go straight from the slip to the first prerequisite',await evaluate('__traffino.screen==="progress" && document.activeElement.id==="skill-board"'));
    await viewport(1366,800);
    await click('[data-action="back"]');await click('[data-action="brief"]');await enterShift();
    await evaluate('solveDuty(__traffino.game)');await wait('document.querySelector(".results")');
    const balance=await evaluate('__traffino.progress.data.coins');
    await click('.goal-card .next-skill');await click('#detail-board .skill-buy');
    check('buying the shared root moves the plan to the cheapest branch',await evaluate(`__traffino.progress.data.coins===${balance}-48 && document.querySelector(".next-skill").dataset.value==="rhythm"`));
    await cdp('Page.reload');await wait('window.__traffino && document.querySelector(".hero")');
    await evaluate('document.querySelector(".debug-panel").hidden=true');
    await click('[data-action="progress"]');
    check('goal and paid entries survive reload',await evaluate('__traffino.progress.data.career.goal==="priority" && __traffino.progress.data.journal.length===2 && document.querySelector(".next-skill").dataset.value==="rhythm"'));
    await shot('ledger-goal','webp');
    await click('[data-action="careerSection"][data-value="journal"]');await click('.journal summary');
    check('logged pay stays at the original rate',await evaluate(`document.querySelector(".journal .pay-slip dl div:last-child dd").textContent==="◈ ${balance-amount}"`));
    await evaluate('document.querySelector(".journal").scrollIntoView({block:"start"})');await shot('ledger-journal','webp');
    await viewport(360,740);check('portrait journal fits its panel',await fits());
    await click('#skill-priority');await click('#detail-board .pin-goal');
    check('removing a goal keeps cash and purchases',await evaluate(`!document.querySelector(".goal-card") && __traffino.progress.data.coins===${balance}-48 && __traffino.progress.hasSkill("board")`));
    await viewport(1280,720);
    await click('[data-action="careerSection"][data-value="journal"]');await click('.journal summary');
    await click('.journal [data-action="replay"]');await wait('__traffino.screen==="gameplay"');
    check('replay restores the original job, district and seed',await evaluate('(()=>{const a=__traffino,r=a.progress.data.journal[0];return a.game.mode==="story" && a.game.shift===1 && a.game.seed===r.seed && a.game.map.id===r.district})()'));
    await evaluate(`(${playBot.toString()})(__traffino.game)`);await wait('document.querySelector(".results")');
    check('replay compares to this shift and cannot award the same medal bonus twice',await evaluate('(()=>{const a=__traffino,r=a.progress.data.journal;return r.length===3 && r[0].previousBest===r[1].score && r[0].medalBonus===0 && r[0].periods===1})()'));
    await evaluate('__traffino.language="en";__traffino.ui.render()');await viewport(360,740);
    check('English pay slip fits small screens',await evaluate('document.querySelector(".pay-slip").textContent.includes("Paid out")')&&await fits());
    await viewport(1280,720);
    await evaluate(`(()=>{const a=__traffino;a.language='ru';a.start('story',0);const g=a.game;Object.assign(g.stats,{passed:12,score:380,averageWait:13.05,maxFlow:1.75,playTime:60});g.end('complete')})()`);
    await wait('document.querySelector(".medal-advice")');
    check('silver shows only the three missed gold targets',await evaluate('__traffino.reward.medal===2 && document.querySelectorAll(".medal-advice li").length===3 && document.querySelector(".medal-advice").textContent.includes("390")'));
    await shot('ledger-medal','webp');
    await click('.payout [data-action=progress]');await click('[data-action=careerSection][data-value=journal]');await click('.journal summary');
    check('log preserves the same medal advice',await evaluate('document.querySelectorAll(".journal details[open] .medal-advice li").length===3'));
    await evaluate(`(()=>{const a=__traffino,p=a.progress;p.data.career.served=90;p.data.coins=120;p.learn("rhythm");a.ui.render()})()`);
    await click('[data-action="back"]');await click('.promotion-ready');
    check('review shortcut opens the promotion terms without spending coins',await evaluate('document.activeElement.id==="career-gradeReview" && __traffino.progress.data.coins===40 && __traffino.progress.grade===0 && !document.querySelector("[data-action=review][data-value=board]").disabled'));
    check('ledger clean console',!errors.length);console.log('Ledger PASS: '+checks.length+' checks');
  }else if(process.argv.includes('--series')){
    await wait('window.__traffino');
    const key=async code=>{for(const type of ['keyDown','keyUp'])await cdp('Input.dispatchKeyEvent',{type,code});};
    await evaluate('document.querySelector(".debug-panel").hidden=true;window.solveDuty='+`(${playBot.toString()})`+';__traffino.progress.data.story.fill(1);__traffino.ui.render()');
    await click('[data-action=play][data-value=endless]');
    check('both duties have clear targets',await evaluate('document.querySelector("#hud-goal").textContent.includes("/32")&&document.querySelector("#hud-objectives").textContent.includes("/3")'));
    await key('KeyF');await wait('__traffino.game.finishAfterDuty');await key('Escape');
    check('F schedules a handover without skipping to results',await evaluate('document.querySelector(".handover").getAttribute("aria-pressed")==="true"&&__traffino.game.running&&__traffino.progress.data.coins===0'));
    check('handover toast clears on pause',await evaluate('!document.querySelector("#toast").classList.contains("show")'));
    await key('KeyF');check('F also cancels a handover in pause',await evaluate('!__traffino.game.finishAfterDuty'));
    await click('.handover');
    for(const [w,h,language] of [[1280,720,'ru'],[320,568,'ru'],[568,320,'en'],[390,844,'en']]){
      await viewport(w,h);await evaluate('__traffino.language="'+language+'";__traffino.ui.render()');await sleep(250);
      check('handover fits '+w,await evaluate('(()=>{const card=document.querySelector(".pause-card");return card.scrollWidth<=card.clientWidth+1&&card.getBoundingClientRect().top>=0&&card.getBoundingClientRect().bottom<=innerHeight+1})()'));
      await shot('duty-card-'+w,'webp');
    }
    await viewport(1280,720);
    await evaluate(`(()=>{const a=__traffino;a.language='ru';a.show('gameplay');const g=a.game;g.director=false;g.clearTraffic();g.stats.passed=42;g.stats.pedestrians=3;g.elapsed=102;a.ui.updateHUD()})()`);
    check('meeting the base quota shows actual progress toward the bonus',await evaluate('document.querySelector(".game-help.met #hud-objectives").textContent.includes("3/5")'));
    await evaluate('__traffino.game.stats.pedestrians=2;__traffino.ui.updateHUD()');
    check('missing one target lights the last 20 second warning',await evaluate('document.querySelector(".game-help.due #hud-objectives").textContent.includes("2/3")'));
    await evaluate('__traffino.game.elapsed=119.98');
    await wait('document.querySelector(".results")');
    check('missing just one pedestrian keeps the unsigned period out of the wallet',await evaluate('__traffino.reward.coins===0&&document.querySelector(".review-quotas .short").textContent.includes("2 / 3")&&document.querySelector(".review-quotas .met").textContent.includes("42 / 32")'));
    await click('[data-action=menu]');
    await click('[data-action=play][data-value=rush]');
    check('rush lists the quota and the full four-way circuit goal',await evaluate('document.querySelector("#hud-goal").textContent.includes("/50")&&document.querySelector("#hud-objectives").textContent.includes("0/6")'));
    await evaluate('__traffino.game.end("quit")');await click('[data-action=menu]');
    await evaluate(`(()=>{const a=__traffino;a.start('story',1);solveDuty(a.game,g=>g.platoon);a.ui.updateHUD()})()`);
    await wait('document.querySelector("#event-banner").textContent.includes("Группа машин")');
    check('the wave marks a single approach ahead of time',await evaluate('document.querySelectorAll(".order-tag:not([hidden])").length===1&&__traffino.game.platoon.at>__traffino.game.elapsed'));
    await shot('convoy-warning','webp');
    await key('KeyF');
    check('timed job ignores the handover shortcut',await evaluate('!__traffino.game.finishAfterDuty'));
    await evaluate('__traffino.game.end("quit")');await click('[data-action=menu]');
    const cues=await evaluate(`(()=>{
      const a=__traffino,clips=[],play=a.audio.play;
      a.start('endless',0,false,{seed:31});
      a.audio.play=(clip,...args)=>{
        if(clip==='reward'||clip==='pause')clips.push(clip);
        return play.call(a.audio,clip,...args);
      };
      solveDuty(a.game,g=>{
        if(g.duty.number===3)g.finishAfterDuty=true;
        return false;
      },{pedestrianGoal:n=>Math.min(7,4+n)});
      a.audio.play=play;return clips;
    })()`);
    check('one reward per duty without a pause cue on handover',cues.join()==='reward,reward,reward');
    await wait('document.querySelector(".results")');
    check('three complete live duties award one uniform and one bonus per duty',await evaluate('__traffino.game.reason==="relieved"&&__traffino.reward.periods===3&&__traffino.reward.streakBonus===36&&__traffino.progress.data.cosmetics.includes("parade")&&document.querySelector(".pay-slip").textContent.includes("◈ 36")'));
    await sleep(350);await shot('series-result','webp');
    const balance=await evaluate('__traffino.progress.data.coins');
    await click('.payout [data-action=progress]');await click('[data-action=buy][data-value=parade]');
    check('award equips without charging the wallet',await evaluate('__traffino.progress.data.coins')===balance);
    await sleep(340);await shot('parade-unlocked','webp');
    await cdp('Page.reload');await wait('window.__traffino&&document.querySelector(".hero")');
    check('issued uniform and original amount survive reload',await evaluate(`__traffino.progress.data.selectedCosmetic==="parade"&&__traffino.progress.data.journal[0].reason==="relieved"&&__traffino.progress.data.coins===${balance}`));
    await evaluate('document.querySelector(".debug-panel").hidden=true;__traffino.view.reducedMotion=true');
    await click('[data-action=progress]');await click('[data-action=visit][data-value=garden]');
    await evaluate('__traffino.photoSetting("subject",1);__traffino.photoSetting("angle",__traffino.view.heroAngle-.22);__traffino.photoSetting("zoom",10);__traffino.action("hidePhoto")');
    await waitForCamera('__traffino.view.photoSubject==="officer"');await sleep(310);
    check('dress uniform uses the decorated body and hat',await evaluate('(()=>{const v=__traffino.view;return v.uniformLimbs.body.geometry===v.paradeParts.body&&v.face.geometry===v.paradeParts.head&&v.paradeParts.body.attributes.position.count>v.officerParts.body.attributes.position.count})()'));
    await shot('parade-officer','webp');
    const portrait=await evaluate(`(()=>{
      const v=__traffino.view,p=document.createElement('canvas'),s=v.canvas.height*.45;
      p.width=p.height=240;
      const camera=v.camera.clone(),scene=new v.scene.constructor(),fill=v.fill.clone();
      fill.position.copy(camera.position);fill.intensity=1.6;
      scene.add(v.character.clone(),v.hemi.clone(),fill);
      v.renderer.render(scene,camera);
      p.getContext('2d').drawImage(v.canvas,(v.canvas.width-s)/2,v.canvas.height*.13,s,s,0,0,240,240);
      return p.toDataURL('image/webp',.94);
    })()`);
    await writeFile('artifacts/parade.webp',Buffer.from(portrait.split(',')[1],'base64'));
    await key('Escape');await click('[data-action=buy][data-value=classic]');await click('[data-action=visit][data-value=harbor]');
    await waitForCamera('__traffino.view.map.id==="harbor"');
    check('standard uniform restored after remounting the town',await evaluate('__traffino.view.face.geometry===__traffino.view.officerParts.head'));
    check('series clean console',!errors.length);console.log('Duty streak PASS: '+checks.length+' checks');
  }else if(process.argv.includes('--tour')){
    await wait('window.__traffino');
    const before=await evaluate('document.querySelector(".debug-panel").hidden=true;JSON.stringify(__traffino.progress.data)');
    await click('[data-action="progress"]');await click('[data-action=careerSection][data-value=district]');
    await sleep(360);await shot('tour-cards','webp');
    const setPhoto=(key,value)=>evaluate(`(()=>{const e=document.querySelector('[data-photo="${key}"]');e.value=${value};e.dispatchEvent(new Event('input',{bubbles:true}))})()`);
    for(const {id,landmark} of INTERSECTIONS){
      await evaluate('__traffino.view.reducedMotion='+(id==='fair'));
      await click('[data-action=visit][data-value='+id+']');
      await waitForCamera('__traffino.tour && Math.abs(__traffino.view.currentZoom-__traffino.view.zoom)<.01 && Math.abs(__traffino.view.cameraAngle-__traffino.view.baseAngle-.42)<.01');
      check(id+' opens on its landmark',await evaluate(`__traffino.view.photoSubject==='${landmark}' && __traffino.tour.map.id==='${id}'`));
      if(id==='fair'){
        check('reduced motion waits for a deliberate start',await evaluate('__traffino.tour.liveTour===false'));
        await click('[data-action=tourMotion]');
      }
      const time=await evaluate('__traffino.tour.time');
      await sleep(240);await shot('tour-'+id,'webp');
      check(id+' moves in preview',await evaluate('__traffino.tour.time')>time);
      const tile=await evaluate(`(()=>{const a=__traffino,v=a.view;v.render(a.tour,0,a.viewSettings());const c=document.createElement('canvas');c.width=420;c.height=252;const ctx=c.getContext('2d'),sky=ctx.createLinearGradient(0,0,0,252);sky.addColorStop(0,v.skyColor.getStyle());sky.addColorStop(1,v.floorColor.getStyle());ctx.fillStyle=sky;ctx.fillRect(0,0,420,252);const width=v.canvas.height*420/252;ctx.drawImage(v.canvas,(v.canvas.width-width)/2,0,width,v.canvas.height,0,0,420,252);return c.toDataURL('image/webp',.94);})()`);
      await writeFile('artifacts/postcard-'+id+'.webp',Buffer.from(tile.split(',')[1],'base64'));
      await setPhoto('hour',23);await sleep(150);
      check(id+' keeps the chosen hour as the clock runs',await evaluate('__traffino.tour.timeOfDay===23/24 && document.querySelector(".tour-time output").textContent==="23:00"'));
      if(id==='harbor'){
        await setPhoto('subject',10);
        await waitForCamera('__traffino.view.photoSubject==="lighthouse"&&Math.abs(__traffino.view.currentZoom-3.54)<.01');
        await shot('tour-lighthouse','webp');
        check('lighthouse and tug share the frame after dark',await evaluate('(()=>{const v=__traffino.view;return v.project(25,23,9.1).y>0&&v.project(25.48,11,.34).y<v.height&&v.lampMaterial.emissiveIntensity>1})()'));
      }
      if(id==='fair'){
        for(const [w,h] of [[320,568],[568,320],[390,844]]){
          await viewport(w,h);await sleep(180);await shot('tour-'+w,'webp');
          check('tour controls fit '+w,await evaluate('(()=>{const p=document.querySelector(".photo-controls"),box=p.getBoundingClientRect(),city=document.querySelector("#world").getBoundingClientRect();return p.scrollWidth<=p.clientWidth+1&&p.scrollHeight<=p.clientHeight+1&&box.bottom<=innerHeight+1&&city.height>innerHeight*.55&&city.bottom<=box.top+1})()'));
        }
        await viewport(1280,720);
        await click('[data-action=tourMotion]');
        const frozen=await evaluate('__traffino.tour.time');
        await setPhoto('subject',0);await setPhoto('hour',8);await sleep(180);
        check('pause stops the town and allows manual changes',await evaluate('__traffino.tour.time')===frozen&&await evaluate('__traffino.tour.timeOfDay===8/24&&__traffino.view.currentZoom===1'));
        const frame=await evaluate('__traffino.view.renderer.info.render.frame');
        await sleep(220);
        check('frozen tour avoids drawing an unchanged city',await evaluate('__traffino.view.renderer.info.render.frame')===frame);
        await setPhoto('hour',21);await wait('__traffino.view.phase.night===1');
        check('moving the clock redraws the frozen town',await evaluate('__traffino.view.renderer.info.render.frame')>frame);
        for(const type of ['keyDown','keyUp'])await cdp('Input.dispatchKeyEvent',{type,code:'KeyH'});
        check('H hides controls even with the selector focused',await evaluate('!!document.querySelector(".photo-hidden")'));
        const end={x:780,y:375};
        await drag({x:460,y:375},end);await mouse('mouseReleased',end);
        await cdp('Input.dispatchMouseEvent',{type:'mouseWheel',x:640,y:360,deltaX:0,deltaY:-120});
        await wait('__traffino.view.zoom>1.1');
        check('orbit and wheel zoom leave the frame clean',await evaluate('!!document.querySelector(".photo-hidden")&&Math.abs(__traffino.view.baseAngle+Math.PI/4)<.02&&Math.abs(document.querySelector("[data-photo=zoom]").value-__traffino.view.zoom)<.01'));
        await cdp('Emulation.setTouchEmulationEnabled',{enabled:true,maxTouchPoints:2});
        const pinch=(type,span)=>cdp('Input.dispatchTouchEvent',{type,touchPoints:span?[{id:1,x:640-span,y:350},{id:2,x:640+span,y:350}]:[]});
        await pinch('touchStart',75);await pinch('touchMove',150);await pinch('touchEnd');
        check('pinch doubles zoom without revealing controls',await evaluate('!!document.querySelector(".photo-hidden")&&__traffino.view.zoom>2.3&&__traffino.view.zoom<2.5&&!__traffino.photoPoints.size'));
        await cdp('Emulation.setTouchEmulationEnabled',{enabled:false});
        check('right stick frames the scene, X starts and freezes it with HUD hidden',await evaluate(`(()=>{
          const a=__traffino,v=a.view,buttons=[{},{},{pressed:true}],axes=[0,0,1,-1],z=v.zoom,r=v.baseAngle;
          Object.defineProperty(navigator,'getGamepads',{configurable:true,value:()=>[{mapping:'standard',buttons,axes}]});
          a.pollGamepad(.1);const started=a.tour.liveTour;buttons[2].pressed=false;a.pollGamepad();buttons[2].pressed=true;a.pollGamepad();
          delete navigator.getGamepads;a.padButtons=null;
          return started&&!a.tour.liveTour&&v.zoom>z&&v.baseAngle>r&&!!document.querySelector('.photo-hidden');
        })()`));
        await mouse('mousePressed',end);await mouse('mouseReleased',end);
        check('a tap restores the controls',await evaluate('!document.querySelector(".photo-hidden")'));
        await evaluate('__traffino.view.reducedMotion=false');
      }
      await click('[data-action=hidePhoto]');
      for(const type of ['keyDown','keyUp'])await cdp('Input.dispatchKeyEvent',{type,code:'Escape'});
      await wait('__traffino.screen==="progress"');
      check(id+' restores the selected town and keyboard focus',await evaluate(`!__traffino.tour&&__traffino.view.map.id==="garden"&&document.activeElement.dataset.value==='${id}'`));
    }
    check('tour leaves the career and unlocks alone',await evaluate('JSON.stringify(__traffino.progress.data)')===before);
    check('clean tour console',!errors.length);console.log('Tour PASS: '+checks.length+' checks');
  }else if(process.argv.includes('--fair')){
    await wait('window.__traffino');
    await evaluate('document.querySelector(".debug-panel").hidden=true;window.solveDuty='+`(${playBot.toString()})`);
    await evaluate('__traffino.progress.data.story.fill(1);__traffino.progress.data.reputation=899;__traffino.progress.data.career.certified=["ledger","board"]');
    await click('[data-action="progress"]');
    check('funfair locked at 899 XP',await evaluate('document.querySelector("[data-action=map][data-value=fair]").disabled'));
    await evaluate('__traffino.progress.data.reputation++;__traffino.ui.render()');
    await click('[data-action="map"][data-value="fair"]');await click('[data-action="back"]');
    check('funfair selection changes the live town',await evaluate('__traffino.demo.map.id==="fair"&&__traffino.view.map.id==="fair"'));
    await sleep(420);await shot('fair-menu','webp');
    await click('[data-action="story"]');await click('[data-action="shiftTab"][data-value="contracts"]');
    check('district inspector required to run the coaches',await evaluate('document.querySelector("[data-value=fairRun]").disabled'));
    await evaluate('__traffino.progress.data.career.certified.push("survey");__traffino.ui.render()');
    await sleep(220);await shot('fair-jobs','webp');
    check('all five jobs fit on desktop',await evaluate('[...document.querySelectorAll(".contract-card .primary")].every(b=>b.getBoundingClientRect().right<=innerWidth&&b.getBoundingClientRect().bottom<=innerHeight)'));
    await click('[data-action="contract"][data-value="fairRun"]');
    await wait('document.querySelector("#event-banner")?.classList.contains("calling")');
    await shot('fair-call','webp');
    for(const [w,h] of [[320,568],[568,320],[390,844]]){
      await viewport(w,h);await sleep(130);
      check('park board clear of clock '+w,await evaluate('(()=>{const clock=document.querySelector(".duty-readout").getBoundingClientRect(),board=document.querySelector("#event-banner").getBoundingClientRect();return board.left>=0&&board.right<=innerWidth&&(clock.right<=board.left||clock.bottom<=board.top)})()'));
    }
    await viewport(1280,720);
    const key=async code=>{for(const type of ['keyDown','keyUp'])await cdp('Input.dispatchKeyEvent',{type,code});};
    await key('KeyR');await key('KeyS');
    await wait('__traffino.game.escort&&__traffino.game.handoff===2&&__traffino.game.crossingOccupied(0)');
    check('south waits for all three visitors',await evaluate('!__traffino.game.signals.some(Boolean)&&__traffino.game.people.filter(p=>p.active).length===3'));
    await evaluate(`(()=>{const a=__traffino,g=a.game;while(g.running&&!g.stats.boarded&&g.elapsed<24)g.tick();a.view.effects.forEach(p=>p.life=0);a.action("pause");a.action("photo");})()`);
    check('coach has opened its door at the stop',await evaluate('__traffino.game.orders[0].boarded===1&&__traffino.game.signals[2]&&__traffino.game.stats.onSchedule===0'));
    const photo=async (id,name)=>{
      await evaluate(`(()=>{const s=document.querySelector('[data-photo="subject"]');s.value='${id}';s.dispatchEvent(new Event('input',{bubbles:true}))})()`);
      await waitForCamera('Math.abs(__traffino.view.currentZoom-__traffino.view.zoom)<.003&&Math.abs(__traffino.view.cameraAngle-__traffino.view.baseAngle-.42)<.003');
      await click('[data-action="hidePhoto"]');await sleep(250);await shot(name,'webp');
      await evaluate('document.querySelector("[data-action=hidePhoto]").click()');
    };
    await photo(8,'fair-boarding');await photo(7,'fair-wheel');
    check('photographs freeze the boarding line',await evaluate('__traffino.game.stats.boarded===1&&__traffino.view.photoSubject==="wheel"'));
    await click('[data-action="exitPhoto"]');await click('[data-action="resume"]');
    await evaluate('(()=>{const g=__traffino.game;while(g.running&&g.elapsed<24)g.tick()})()');
    await wait('__traffino.game.stats.onSchedule===1');
    check('coach credited at exit',await evaluate('__traffino.game.stats.boarded===3&&__traffino.game.stats.pedestrians===3'));
    await click('[data-action="pause"]');await click('[data-action="finish"]');await click('[data-action="confirmFinish"]');
    check('quitting after a full coach pays nothing',await evaluate('__traffino.reward.coins===0'));
    await click('[data-action="retry"]');
    await evaluate('solveDuty(__traffino.game,g=>g.elapsed>=69)');
    await sleep(160);await shot('fair-night','webp');
    await click('[data-action="pause"]');await click('[data-action="photo"]');
    await photo(7,'fair-evening');await photo(0,'fair-district');
    const preview=await evaluate(`(()=>{const a=__traffino,v=a.view;v.render(a.game,0,a.viewSettings());const c=document.createElement('canvas');c.width=420;c.height=252;const ctx=c.getContext('2d');ctx.fillStyle='#59456d';ctx.fillRect(0,0,420,252);ctx.drawImage(v.canvas,0,0,420,252);return c.toDataURL('image/webp',.93);})()`);
    await writeFile('artifacts/fair-preview.webp',Buffer.from(preview.split(',')[1],'base64'));
    await click('[data-action="exitPhoto"]');await click('[data-action="resume"]');
    await evaluate('solveDuty(__traffino.game)');await wait('document.querySelector(".results")');
    check('signed fair shift records its fee and at least three groups',await evaluate('__traffino.reward.fee===36&&__traffino.progress.data.journal[0].job==="fairRun"&&__traffino.progress.data.totals.boarded>=12'));
    check('clean fair console',!errors.length);console.log('Funfair PASS: '+checks.length+' checks');
  }else if(process.argv.includes('--tram')){
    await wait('window.__traffino');
    await evaluate('document.querySelector(".debug-panel").hidden=true;window.solveDuty='+`(${playBot.toString()})`);
    await viewport(1280,720);
    await evaluate('__traffino.progress.data.story.fill(1);__traffino.progress.data.reputation=550;__traffino.progress.data.career.certified=["board"]');
    await click('[data-action="story"]');await click('[data-action="shiftTab"][data-value="contracts"]');
    check('line 7 needs two promotions',await evaluate('document.querySelector("[data-value=tramRun]").disabled && !__traffino.progress.canTakeContract("tramRun")'));
    await evaluate('__traffino.progress.data.career.certified.push("ledger");__traffino.ui.render()');
    await sleep(250);await shot('tram-jobs','webp');
    await click('[data-action="contract"][data-value="tramRun"]');
    await wait('__traffino.game?.tram');
    const until=condition=>evaluate('(()=>{const g=__traffino.game;while(g.running&&!('+condition+'))g.tick()})()');
    await until('g.tram.phase==="calling"');await wait('document.querySelector("#event-banner").classList.contains("calling")');
    await shot('tram-call','webp');
    for(const [w,h] of [[390,844],[568,320]]){
      await viewport(w,h);await shot('tram-call-'+w,'webp');
      check('call fits next to the clock at '+w,await evaluate('(()=>{const a=document.querySelector(".duty-readout").getBoundingClientRect(),b=document.querySelector("#event-banner").getBoundingClientRect();return b.left>=0&&b.right<=innerWidth&&(a.right<=b.left||a.bottom<=b.top)})()'));
    }
    await viewport(1280,720);
    const point=await evaluate('__traffino.view.project(0,__traffino.game.tram.z,2)');
    await mouse('mousePressed',point);await mouse('mouseReleased',point);
    await wait('__traffino.game.tram.phase==="passing"');
    const key=async code=>{for(const type of ['keyDown','keyUp'])await cdp('Input.dispatchKeyEvent',{type,code});};
    await key('KeyD');await wait('__traffino.game.handoff===1&&document.querySelector("#road-1").classList.contains("is-pending")');
    check('both parallel roads get green while east stays queued',await evaluate('__traffino.game.signals.join()==="true,false,true,false" && document.querySelector("#road-1").classList.contains("is-pending")'));
    await until('g.tram.z>=-1');
    await sleep(120);await shot('tram-crossing','webp');await click('[data-action="pause"]');await click('[data-action="photo"]');
    const frozen=await evaluate('__traffino.game.tram.z');
    await evaluate(`(()=>{const s=document.querySelector('[data-photo="subject"]');s.value='6';s.dispatchEvent(new Event('input',{bubbles:true}))})()`);
    await waitForCamera('__traffino.view.photoSubject==="tram" && Math.abs(__traffino.view.currentZoom-6.1)<.03');
    check('photo mode freezes the rail timetable',await evaluate('__traffino.game.tram.z')===frozen);
    await click('[data-action="hidePhoto"]');await sleep(230);await shot('tram-photo','webp');
    await evaluate('document.querySelector("[data-action=hidePhoto]").click()');
    await click('[data-action="exitPhoto"]');await click('[data-action="resume"]');
    await until('g.signals[1]');
    check('the queued road opens after the rear clears',await evaluate('__traffino.game.tram.z>12 && __traffino.game.stats.onSchedule===1 && __traffino.game.signals[1]'));
    await evaluate('solveDuty(__traffino.game,g=>g.tram.phase==="calling")');await key('KeyR');
    await wait('__traffino.game.tram.release');
    check('keyboard dispatches the southbound return',await evaluate('__traffino.game.tram.direction===2'));
    await evaluate('solveDuty(__traffino.game,g=>g.tram.phase==="calling")');
    await viewport(390,844);await cdp('Emulation.setTouchEmulationEnabled',{enabled:true,maxTouchPoints:2});
    const tap=await evaluate('__traffino.view.project(0,__traffino.game.tram.z,2)');
    await cdp('Input.dispatchTouchEvent',{type:'touchStart',touchPoints:[tap]});
    await cdp('Input.dispatchTouchEvent',{type:'touchEnd',touchPoints:[]});
    await wait('__traffino.game.tram.release');
    check('touching the car on a narrow screen releases the third run',await evaluate('__traffino.game.tram.trip===2'));
    await cdp('Emulation.setTouchEmulationEnabled',{enabled:false});await viewport(1280,720);
    await evaluate('solveDuty(__traffino.game,g=>g.tram.phase==="calling")');
    await evaluate(`(()=>{const a=__traffino,buttons=[{pressed:false},{pressed:false},{pressed:false}];
      Object.defineProperty(navigator,'getGamepads',{configurable:true,value:()=>[{mapping:'standard',buttons,axes:[0,0]}]});
      a.pollGamepad();buttons[2].pressed=true;a.pollGamepad();delete navigator.getGamepads;a.padButtons=null;})()`);
    await wait('__traffino.game.tram.release');
    check('standard gamepad X releases the fourth run',await evaluate('__traffino.game.tram.trip===3'));
    await evaluate('solveDuty(__traffino.game)');await wait('document.querySelector(".results")');
    check('rail duty pays its signed premium and enters the journal',await evaluate('__traffino.reward.fee===28 && __traffino.progress.data.journal[0].job==="tramRun" && __traffino.game.stats.alongside>=6 && __traffino.game.stats.onSchedule===4'));
    await shot('tram-paid','webp');
    check('rail console clean',errors.length===0);console.log('Tram PASS: '+checks.length+' checks');
  }else if(process.argv.includes('--river')){
    await wait('window.__traffino');await evaluate('document.querySelector(".debug-panel").hidden=true');
    await click('[data-action="dispatch"]');await click('[data-action="riverBrief"]');
    await sleep(350);
    check('the working model in the briefing does not start a shift',await evaluate('__traffino.view.previewBridge&&!__traffino.game&&__traffino.view.boundGame.highway.angle===1'));
    await shot('river-brief','webp');await click('[data-action="back"]');
    await click('[data-action="riverBrief"]');await click('[data-action="riverStart"]');
    await wait('__traffino.game?.map.lift');
    const key=async code=>{for(const type of ['keyDown','keyUp'])await cdp('Input.dispatchKeyEvent',{type,code});};
    await key('KeyW');await key('KeyS');
    await wait('__traffino.game.signals[0]&&__traffino.game.signals[2]');
    await evaluate('while(__traffino.game.elapsed<12&&__traffino.game.running)__traffino.game.tick()');
    await wait('__traffino.game.highway.calling');
    await sleep(350);await shot('river-call','webp');
    for(const [w,h] of [[390,844],[568,320]]){
      await viewport(w,h);
      await evaluate('__traffino.ui.toastText("Новая машина в гараже · Школьный автобус")');await sleep(250);
      await shot('river-call-'+w,'webp');
      check('the ferry call leaves the clock usable at '+w,await evaluate(`(()=>{
        const a=document.querySelector('.duty-readout').getBoundingClientRect(),b=document.querySelector('#event-banner').getBoundingClientRect();
        const toast=document.querySelector('#toast').getBoundingClientRect(),footer=document.querySelector('.game-footer').getBoundingClientRect();
        return b.left>=0&&b.right<=innerWidth&&(a.right<=b.left||a.bottom<=b.top)&&toast.bottom<footer.top;
      })()`));
    }
    await viewport(1280,720);
    const ship=await evaluate('__traffino.view.project(__traffino.game.highway.x,-.52,1.4)');
    await mouse('mousePressed',ship);await mouse('mouseReleased',ship);
    await wait('__traffino.game.highway.phase==="lifting"');
    check('tapping the ferry holds both signals',await evaluate('__traffino.game.signals.every(s=>!s)'));
    await stopTraffic();await key('KeyS');
    await wait('__traffino.game.greenQueued(2)&&!__traffino.game.greenQueued(0)');
    await evaluate('while(__traffino.game.running&&__traffino.game.highway.liftTime<5.55&&__traffino.game.highway.resume)__traffino.game.tick()');
    await sleep(240);await shot('river-lift','webp');
    await key('Escape');await wait('__traffino.screen==="paused"');
    const position=await evaluate('__traffino.game.highway.x');await sleep(330);
    check('pause holds the lift and the boat',await evaluate('__traffino.game.highway.angle===1&&__traffino.game.highway.x')===position);
    await click('[data-action="photo"]');
    await evaluate(`(()=>{const s=document.querySelector('[data-photo="subject"]');s.value='4';s.dispatchEvent(new Event('input',{bubbles:true}));})()`);
    await waitForCamera('Math.abs(__traffino.view.currentZoom-2.7)<.03');
    check('photo mode targets the moving ferry',await evaluate('__traffino.view.quayTarget===__traffino.game.highway'));
    await click('[data-action="hidePhoto"]');await shot('river-ferry','webp');await click('.photo-reveal');
    await click('[data-action="exitPhoto"]');await click('[data-action="resume"]');
    await evaluate('while(__traffino.game.running&&__traffino.game.highway.resume)__traffino.game.tick()');
    check('south opens alone after both gates rise',await evaluate('__traffino.game.signals.join()==="false,false,true,false"&&__traffino.game.stats.sailings===1'));
    await key('KeyW');await wait('__traffino.game.signals[0]');
    await evaluate('while(__traffino.game.running&&__traffino.game.elapsed<49)__traffino.game.tick()');
    await key('KeyR');await wait('__traffino.game.highway.phase==="lifting"');
    check('second crossing starts from the other bank',await evaluate('__traffino.game.highway.bank>0'));
    await evaluate('while(__traffino.game.running&&__traffino.game.elapsed<101)__traffino.game.tick()');
    await wait('__traffino.game.highway.calling');
    await key('KeyR');await wait('__traffino.game.highway.phase==="lifting"');
    await evaluate('while(__traffino.game.running&&__traffino.game.highway.liftTime<5.8&&__traffino.game.highway.resume)__traffino.game.tick()');
    await sleep(350);await shot('river-night','webp');
    await evaluate('while(__traffino.game.running)__traffino.game.tick()');
    await wait('document.querySelector(".results")');
    check('river shift reaches its own report',await evaluate('document.querySelector(".results").textContent.includes("Разводной мост")&&__traffino.game.stats.sailings===3'));
    await shot('river-earned','webp');
    check('river console clean',errors.length===0);console.log('Drawbridge PASS: '+checks.length+' checks');
  }else if(process.argv.includes('--highway')){
    await wait('window.__traffino');await evaluate('document.querySelector(".debug-panel").hidden=true');
    await click('[data-action="dispatch"]');await click('[data-action="takeDispatch"][data-value="crash"]');
    await wait('__traffino.game?.highway&&document.querySelector("#road-0")');
    check('highway has only two entrance controls',await evaluate('document.querySelector("#road-1").hidden&&document.querySelector("#road-3").hidden&&__traffino.view.map.id==="highway"'));
    const entrance=await evaluate(`(()=>{const a=__traffino,p=a.view.project(-a.game.map.lane,-19,.22);return {x:p.x,y:p.y};})()`);
    await cdp('Input.dispatchMouseEvent',{type:'mousePressed',...entrance,button:'left',clickCount:1});
    await cdp('Input.dispatchMouseEvent',{type:'mouseReleased',...entrance,button:'left',clickCount:1});
    await wait('__traffino.game.signals[0]&&__traffino.game.vehicles.some(v=>v.active&&v.committed)');
    checks.push('clicking the actual north entrance releases its convoy');
    await click('#road-2');await wait('__traffino.game.highway.requested===2&&__traffino.game.signals.every(s=>!s)');
    await wait('document.querySelector("#road-2").classList.contains("is-pending")&&document.querySelector("#road-2 .queue-count").textContent.includes("◷")');
    check('the queued convoy sees the occupied bridge and its own wait',await evaluate('document.querySelector("#event-banner").textContent.includes("Машин на мосту")&&document.querySelector("#road-2").title.includes("Дольше всех ждали")'));
    const photographPost=async(name)=>{
      await click('[data-action="pause"]');await click('[data-action="photo"]');
      await evaluate(`(()=>{const s=document.querySelector('[data-photo="subject"]');s.value='2';s.dispatchEvent(new Event('input',{bubbles:true}));})()`);
      await waitForCamera('Math.abs(__traffino.view.currentZoom-__traffino.view.zoom)<.03&&Math.abs(__traffino.view.cameraAngle-(__traffino.view.baseAngle+.42))<.02');
      check('the camera follows the requested signaler during '+name,await evaluate('document.querySelector(\'[data-photo="subject"] option:checked\').textContent==="Сигнальщик на мосту"&&__traffino.view.streetTarget.z>13&&__traffino.view.crowd.at(-1).rightArm.count===3'));
      await click('[data-action="hidePhoto"]');await shot(name,'webp');await click('.photo-reveal');
      await click('[data-action="exitPhoto"]');await click('[data-action="resume"]');
    };
    await photographPost('bridge-stop');
    await wait('__traffino.game.signals[2]');checks.push('opposite entrance opens after real input and lane clearance');
    await photographPost('bridge-go');
    await click('[data-action="pause"]');await click('[data-action="finish"]');await click('[data-action="confirmFinish"]');await click('[data-action="menu"]');
    check('district is restored on return',await evaluate('__traffino.view.map.id===__traffino.demo.map.id'));
    await click('[data-action="dispatch"]');await click('[data-action="takeDispatch"][data-value="crash"]');
    await evaluate(`(()=>{const a=__traffino;a.pause.set('capture',true);const g=a.game,v=a.view;
      g.director=false;g.command({type:'toggle',direction:0});v.baseAngle=.37;v.cameraAngle=.79;v.currentZoom=v.zoom=1.28;v.setProjection();
      const movie=document.createElement('canvas');movie.width=960;movie.height=540;
      const ctx=movie.getContext('2d'),stream=movie.captureStream(0),track=stream.getVideoTracks()[0],chunks=[];
      const recorder=new MediaRecorder(stream,{mimeType:'video/webm;codecs=vp8',videoBitsPerSecond:1800000});
      recorder.ondataavailable=e=>chunks.push(e.data);
      window.finishMovie=new Promise(resolve=>{recorder.onstop=async()=>{const reader=new FileReader();reader.onload=()=>resolve(reader.result);reader.readAsDataURL(new Blob(chunks,{type:'video/webm'}));track.stop();};});
      window.recordBatch=async(start,count)=>{for(let i=start;i<start+count;i++){
        if(i===35)g.command({type:'toggle',direction:2});for(let j=0;j<10;j++)g.tick();
        v.render(g,1/12,a.viewSettings());a.ui.updateHUD();
        ctx.fillStyle='#dad5c3';ctx.fillRect(0,0,960,540);ctx.drawImage(v.canvas,0,0,960,540);
        ctx.fillStyle='#253f39';ctx.fillRect(0,482,960,58);ctx.fillStyle='#fff0ca';ctx.font='800 19px Nunito';ctx.textAlign='center';
        ctx.fillText(document.querySelector('#event-banner').textContent,480,517,930);
        track.requestFrame();await new Promise(r=>setTimeout(r,65));
      }};
      recorder.start();window.stopMovie=()=>recorder.stop();
    })()`);
    for(let i=0;i<108;i+=12){
      await evaluate('recordBatch('+i+',12)');
      if(i===12)await shot('highway','webp');
    }
    await evaluate(`(()=>{const g=__traffino.game;g.highway.remaining=.02;for(let i=0;i<1800&&g.highway.clearance===0;i++)g.tick();})()`);
    check('clearance keeps both approaches red while the recovery crew departs',await evaluate('__traffino.game.highway.phase==="draining"&&__traffino.game.signals.every(open=>!open)'));
    await evaluate('recordBatch(108,12)');await shot('bridge-recovery','webp');
    await evaluate('recordBatch(120,24)');
    check('both lanes reopen after the tow leaves',await evaluate('__traffino.game.highway.phase==="open"&&__traffino.game.highway.vehicles.every(v=>!v.active)'));
    await evaluate('stopMovie()');const movie=await evaluate('finishMovie');
    await writeFile('artifacts/highway-convoys.webm',Buffer.from(movie.split(',')[1],'base64'));
    check('recording shows both convoys completing the same lane',await evaluate('__traffino.game.stats.northConvoy>=2&&__traffino.game.stats.southConvoy>=2&&__traffino.game.stats.collisions===0'));
    check('highway clean console',errors.length===0);console.log('Highway PASS: '+checks.length+' checks');
  }else if(art){
    await wait('window.__traffino');await evaluate('document.querySelector(".debug-panel").hidden=true');await shot('visual-menu');await shot('town-menu','webp');
    for(const [w,h] of [[320,568],[390,844],[568,320],[844,390],[1024,768],[1280,720],[1920,1080]]){await viewport(w,h);check(`art menu fits ${w}x${h}`,await evaluate(`(()=>{const a=document.querySelector('.start').getBoundingClientRect(),b=document.querySelector('.mode-grid').getBoundingClientRect(),c=document.querySelector('.menu-bottom').getBoundingClientRect();return a.bottom<=b.top&&b.bottom<=c.top&&c.bottom<=innerHeight;})()`));if(w===390||w===568)await shot('visual-menu-'+w);}
    await viewport(1440,900);await click('[data-action="continue"]');await enterShift();await evaluate(`(()=>{const a=__traffino,g=a.game;g.director=false;g.clearTraffic();g.tutorial=4;a.show('photo');document.querySelector('#app').classList.add('photo-hidden');g.spawn(2,'taxi',0);for(let i=0;i<180;i++)g.tick();g.timeOfDay=.41;})()`);
    const budgets=[];
    await evaluate(`(()=>{const a=__traffino,g=a.game;g.triggerEvent('works',2);a.view.render(g,0,a.viewSettings());a.photoSetting('subject',3);})()`);
    await waitForCamera('Math.abs(__traffino.view.currentZoom-4)<.03');
    check('two helmeted workers wait off road during the warning',await evaluate('__traffino.game.event.phase==="warning"&&__traffino.view.crowd.at(-1).body.count===2'));
    await evaluate(`(()=>{const a=__traffino,g=a.game;g.updateEvent(4);g.updateEvent(.02);a.view.render(g,0,a.viewSettings());a.photoSetting('subject',3);document.querySelector('#app').classList.add('photo-hidden');})()`);
    check('worksite deploys on the closed exit within scene budget',await evaluate('__traffino.game.event.phase==="active"&&__traffino.view.crowd.at(-1).body.count===2&&__traffino.view.renderer.info.render.calls<140'));
    await waitForCamera('Math.abs(__traffino.view.cameraAngle-(__traffino.view.baseAngle+.42))<.02');await shot('roadworks','webp');
    await evaluate(`(()=>{const a=__traffino,g=a.game;g.event=null;g.clearTraffic();g.signals.fill(false);const runner=g.spawn(0,'reckless',0);while(runner.runnerAt===null&&g.time<20)g.tick();g.spawn(1,'car',0);for(let i=0;i<204;i++)g.tick();g.command({type:'toggle',direction:1});for(let i=0;i<300&&!g.stats.collisions;i++)g.tick();a.view.render(g,0,a.viewSettings());a.photoSetting('subject',3);document.querySelector('#app').classList.add('photo-hidden');})()`);
    check('two actual wrecks and an incident camera after running red',await evaluate('__traffino.game.vehicles.filter(v=>v.active&&v.crashLeft>0).length===2&&!!document.querySelector(\'[data-photo="subject"] option[value="3"]\')'));
    await waitForCamera('Math.abs(__traffino.view.cameraAngle-(__traffino.view.baseAngle+.42))<.02');await shot('collision-scene','webp');
    await evaluate(`(()=>{const a=__traffino,g=a.game;g.director=false;g.clearTraffic();a.show('photo');document.querySelector('#app').classList.add('photo-hidden');const kinds=Object.keys(a.view.models);kinds.forEach((kind,i)=>{const v=g.spawn(i%4,kind,i%3);if(v){v.s=30;v.x=[-1.8,14,1.8,-14][i%4]+(i%4%2?Math.floor(i/4)*4:0);v.z=[-14,-1.8,14,1.8][i%4]+(i%4%2?0:Math.floor(i/4)*4);v.dx=i%4===1?-1:i%4===3?1:0;v.dz=i%4===0?1:i%4===2?-1:0;v.speed=4;}});g.waitingPeople=[3,2,1,2];g.people[0].active=true;Object.assign(g.people[0],{x:1,z:-6.8,t:.5,direction:0});g.signals[0]=true;g.signals[2]=true;})()`);
    for(const [subject,name] of [[1,'officer'],[2,'residents']]){
      await evaluate(`(()=>{const a=__traffino;a.photoSetting('subject',${subject});a.game.timeOfDay=.41;a.game.time=7.1;if(${subject}===1){a.view.event('directionOpened',{direction:0});a.game.time+=.48;a.view.heroAngle=a.view.heroFacing;a.view.baseAngle=a.view.heroFacing-.16;}document.querySelector('#app').classList.add('photo-hidden');})()`);
      await waitForCamera('Math.abs(__traffino.view.currentZoom-__traffino.view.zoom)<.035&&Math.abs(__traffino.view.cameraAngle-(__traffino.view.baseAngle+.42))<.015');
      if(name==='residents')check('street portrait keeps pavement in front of the camera at the lower edge',await evaluate(`(()=>{const v=__traffino.view;v.roadRay.setFromCamera({x:0,y:-1},v.camera);return v.roadRay.ray.intersectPlane(v.roadPlane,v.projected)!==null;})()`));
      await shot('model-'+name,'webp');
    }
    await evaluate('__traffino.photoSetting("subject",0);document.querySelector("#app").classList.add("photo-hidden")');
    await waitForCamera('Math.abs(__traffino.view.currentZoom-1)<.03');
    for(const [name,time] of [['day',.42],['sunset',.75],['night',.94]]){await evaluate(`__traffino.game.timeOfDay=${time}`);await sleep(250);await shot('city-'+name);if(name==='day')await shot('town-city','webp');}
    for(const quality of ['low','medium','high']){await evaluate(`(()=>{const a=__traffino;a.view.quality('${quality}');a.view.render(a.game,.016,a.viewSettings());})()`);const info=await evaluate(`(()=>{const v=__traffino.view;return {quality:'${quality}',calls:v.renderer.info.render.calls,triangles:v.renderer.info.render.triangles,geometries:v.renderer.info.memory.geometries,textures:v.renderer.info.memory.textures,finite:[v.cars,v.lights,...v.crowdBatches].every(m=>Array.from(m.instanceMatrix.array.slice(0,m.count*16)).every(Number.isFinite)),counts:{cars:v.cars.count,lights:v.lights.count,people:v.crowdBatches.reduce((sum,m)=>sum+m.count,0)}}})()`);check(quality+' bounded finite rendering',info.finite&&info.calls<140&&info.counts.cars<=112*55&&info.counts.lights<=112*10);budgets.push(info);await shot('night-'+quality);}
    await evaluate(`(()=>{const a=__traffino;a.view.quality('medium');a.game.timeOfDay=.42;a.view.zoom=3.2;a.view.baseAngle=.1;})()`);await sleep(500);await shot('vehicle-detail');
    for (const map of INTERSECTIONS) {
      await evaluate(`(()=>{const a=__traffino;a.view.setMap(${JSON.stringify(map)});a.view.zoom=.9;a.view.baseAngle=.1;a.game.timeOfDay=.42;})()`);
      await sleep(600); await shot('steam-'+map.id);
      const tile=await evaluate(`(()=>{const a=__traffino,v=a.view;v.render(a.game,0,a.viewSettings());const c=document.createElement('canvas');c.width=420;c.height=252;const ctx=c.getContext('2d');ctx.fillStyle='#e8dcc7';ctx.fillRect(0,0,420,252);ctx.drawImage(v.canvas,0,0,420,252);return c.toDataURL('image/webp',.9);})()`);
      await writeFile('artifacts/district-'+map.id+'.webp',Buffer.from(tile.split(',')[1],'base64'));
    }
    check('wind and bobbing move on the simulation clock and respect reduced motion',await evaluate(`(()=>{
      const a=__traffino,v=a.view,g=a.game,was=v.reducedMotion,start=g.time;
      v.setMap(${JSON.stringify(INTERSECTIONS.find(m=>m.id==='harbor'))});
      const sample=(t,still)=>{
        g.time=t;v.reducedMotion=still;v.render(g,.016,a.viewSettings());
        return v.movingScenery.map(({batch,index,bob})=>batch.instanceMatrix.array[index*16+(bob?13:12)]);
      };
      const first=sample(1,false),second=sample(2,false),rest=sample(3,true),later=sample(4,true);
      sample(start,was);
      return ['wind','bob','ripple'].every(key=>v.movingScenery.some((o,i)=>o[key]!==undefined&&first[i]!==second[i]))
        &&rest.every((x,i)=>Number.isFinite(x)&&x===later[i]);
    })()`));
    const equipped=await evaluate(`(()=>{const a=__traffino,v=a.view;v.setMap(${JSON.stringify(INTERSECTIONS[0])},{learned:['radio','dividend'],certified:['board','ledger']});v.render(a.game,.016,a.viewSettings());return v.renderer.info.render.calls;})()`);
    check('fully equipped station stays within draw budget',equipped<140);
    for(const mode of ['dockRun','highway']){
      const full=await evaluate(`(()=>{
        const a=__traffino,v=a.view,g=new a.game.constructor({mode:'${mode}',incident:'crash',seed:28,director:false});
        g.clearTraffic();g.timeOfDay=.94;v.setMap(g.map);v.bind(g);
        for(let i=0;i<g.vehicles.length;i++)g.spawn(g.directions[i%g.directions.length],'firetruck',0).s=15;
        v.render(g,0,a.viewSettings());
        const meshes=[v.chassis,v.cars,v.cabs,v.wheels,v.hubs,v.lights,v.lightPools,v.beams,v.fumes,v.contact,v.particles,...v.crowdBatches];
        const valid=v.wheels.count>g.vehicles.length*4 && meshes.every(m=>m.count<=m.instanceMatrix.count);
        v.setMap(a.game.map);v.bind(a.game);return valid;
      })()`);
      check(mode+' keeps every wheel and light within GPU buffers at full traffic capacity',full);
    }
    await evaluate('__traffino.show("menu");__traffino.action("progress");__traffino.action("postView")');
    await waitForCamera('Math.abs(__traffino.view.currentZoom-__traffino.view.zoom)<.04&&Math.abs(__traffino.view.cameraAngle-(__traffino.view.baseAngle+.42))<.02');
    await shot('station-detail');
    await evaluate('__traffino.action("back");__traffino.show("photo")');
    check('low quality reduces triangles',budgets[0].triangles<budgets[1].triangles);
    const memory=await evaluate(`(()=>{const a=__traffino,v=a.view,g=a.game,maps=${JSON.stringify(INTERSECTIONS)};v.currentZoom=v.zoom=1;v.cameraAngle=.42;v.baseAngle=0;v.setProjection();v.vehiclePreviews();const counts=[];for(let i=0;i<24;i++){v.setMap(maps[i%maps.length]);v.render(g,.016,a.viewSettings());if(i%maps.length===maps.length-1)counts.push({...v.renderer.info.memory});}return counts;})()`);check(`district swaps and previews keep GPU resources bounded: ${JSON.stringify([memory[0],memory.at(-1)])}`,memory.at(-1).geometries<=memory[0].geometries+1&&memory.at(-1).textures<=memory[0].textures+1);
    check('audio unlocked from input',await evaluate('__traffino.audio.ctx?.state==="running"'));await evaluate('__traffino.externalPause("focus",true)');await sleep(100);check('all audio suspended on focus loss',await evaluate('__traffino.audio.ctx.state==="suspended"'));
    check('art no console exceptions',!errors.length);await writeFile('artifacts/visual-report.json',JSON.stringify({checks,budgets,errors,environment:renderEnvironment},null,2));console.log('Visual PASS: '+checks.length+' checks');
  }else{
  await shot(production?'production-menu':'desktop-menu');
  for(const [w,h] of [[320,568],[390,844],[568,320],[844,390]]){
    await viewport(w,h);
    const menu=await evaluate(`(()=>{const start=document.querySelector('.hero .start').getBoundingClientRect(),modes=document.querySelector('.mode-grid').getBoundingClientRect(),nav=document.querySelector('.menu-bottom').getBoundingClientRect();return {start:start.toJSON(),modes:modes.toJSON(),nav:nav.toJSON(),valid:start.top>=0&&start.bottom<=modes.top&&modes.bottom<=nav.top&&nav.bottom<=innerHeight};})()`);
    check(`menu controls ${w}x${h}: ${JSON.stringify(menu)}`,menu.valid);
    if(w===320||w===844)await shot((production?'production':'development')+`-menu-${w}`);
  }
  await viewport(1280,720);
  await click('[data-action="continue"]');await wait('document.querySelector(".mentor-print img")?.naturalWidth===640');await click('[data-action="reply"][data-value="duty"]');await shot('mentor-briefing');
  if(!production){
    await viewport(390,844);await shot('mentor-phone');await viewport(568,320);
    check('compact briefing reachable without horizontal scroll',await evaluate('document.querySelector(".panel").scrollWidth<=document.querySelector(".panel").clientWidth+1'));
    await viewport(1280,720);
  }
  await enterShift();await wait('document.querySelector("#road-0")');
  if(production){check('development APIs excluded',await evaluate('typeof __traffino==="undefined"'));}
  else {await evaluate(`window.__playTest=${playBot.toString()}`);}
  for(const [w,h] of [[320,568],[390,844],[568,320],[844,390],[1024,768],[1280,720],[1280,800],[1920,1080],[2560,1080]]) {
    await viewport(w,h);
    const layout=await evaluate(`(()=>{const controls=[...document.querySelectorAll('.road-control')].map(e=>{const r=e.getBoundingClientRect();return {left:r.left,top:r.top,right:r.right,bottom:r.bottom,width:r.width,height:r.height};});return {controls,scroll:document.documentElement.scrollWidth,width:innerWidth,height:innerHeight,canvas:document.querySelector('canvas').getBoundingClientRect().width};})()`);
    check(`layout ${w}x${h}: ${JSON.stringify(layout)}`,layout.canvas>0&&layout.scroll<=w+1&&layout.controls.every(r=>r.left>=0&&r.top>=0&&r.right<=w+1&&r.bottom<=h+1&&r.width>=44&&r.height>=44&&r.width<=54&&r.height<=54));
    check(`unobstructed road controls ${w}x${h}`,await evaluate(`(()=>{const obstacles=[document.querySelector('.hud'),document.querySelector('#mentor')].filter(e=>!e.hidden).map(e=>e.getBoundingClientRect());return [...document.querySelectorAll('.road-control')].every(e=>{const r=e.getBoundingClientRect();return obstacles.every(o=>r.right<=o.left||r.left>=o.right||r.bottom<=o.top||r.top>=o.bottom);});})()`));
    if(w===390){await shot(production?'production-mobile':'mobile-gameplay');if(production)await shot('town-mobile','webp');}
    if(w===844)await shot(production?'production-landscape':'mobile-landscape');
  }
  await viewport(1280,720);
  await cdp('Input.dispatchKeyEvent',{type:'keyDown',key:'w',code:'KeyW',windowsVirtualKeyCode:87});await cdp('Input.dispatchKeyEvent',{type:'keyUp',key:'w',code:'KeyW',windowsVirtualKeyCode:87});
  await wait('document.querySelector("#road-0").getAttribute("aria-checked")==="true"');checks.push('keyboard command');
  if(!production){
    check('full road, central all-stop and inert scenery',await evaluate(`(()=>{const {view:v,game:g}=__traffino;
      const hit=(x,z)=>{const p=v.project(x,z,.22);return v.streetAt(p.x,p.y,g);};
      return [hit(-1.7,-18),hit(18,-1.7),hit(1.7,18),hit(-18,1.7),hit(1.7,-18)].map(c=>c.direction).join()==='0,1,2,3,0'&&hit(0,0).type==='stopAll'&&!hit(14,14);})()`));
  }
  await shot('signals','webp');
  await cdp('Emulation.setTouchEmulationEnabled',{enabled:true,maxTouchPoints:1});
  await wait('Number(document.querySelector("#hud-score").dataset.score)>0');
  const north=await evaluate('(()=>{const r=document.querySelector("#road-0").getBoundingClientRect();return {x:r.x+r.width/2,y:r.y+r.height/2};})()');
  await cdp('Input.dispatchTouchEvent',{type:'touchStart',touchPoints:[north]});await cdp('Input.dispatchTouchEvent',{type:'touchEnd',touchPoints:[]});
  await wait('document.querySelector("#road-0").getAttribute("aria-checked")==="false"');checks.push('touch toggles a road through its label');
  const touch=await evaluate('(()=>{const r=document.querySelector("[data-action=pause]").getBoundingClientRect();return {x:r.x+r.width/2,y:r.y+r.height/2};})()');
  await cdp('Input.dispatchTouchEvent',{type:'touchStart',touchPoints:[touch]});await cdp('Input.dispatchTouchEvent',{type:'touchEnd',touchPoints:[]});await wait('document.querySelector(".pause-card")');checks.push('touchscreen button input');
  const pausedTime=production?null:await evaluate('__traffino.game.time');await sleep(150);
  check('gameplay stop on pause',await evaluate('__sdkQA.stops>=1'));
  if(!production)check('simulation frozen on pause',await evaluate('__traffino.game.time')===pausedTime);
  await evaluate('__sdkListeners.game_api_pause();__sdkListeners.game_api_resume();');check('SDK resume preserves manual pause',await evaluate('!!document.querySelector(".pause-card")'));
  await click('[data-action="finish"]');
  await evaluate('window.dispatchEvent(new Event("blur"))');
  check('switching windows keeps the confirmation and locks resume',await evaluate('!!document.querySelector(".confirm-overlay")&&document.querySelector("[data-action=resume]").disabled'));
  await evaluate('window.dispatchEvent(new Event("focus"))');
  check('returning keeps focus on cancel and unlocks resume',await evaluate('document.activeElement.dataset.action==="cancelConfirm"&&!document.querySelector("[data-action=resume]").disabled'));
  await click('[data-action="cancelConfirm"]');
  await click('[data-action="photo"]');await wait('document.querySelector(".photo-controls")');await click('[data-action="hidePhoto"]');
  check('photo hides the entire interface',await evaluate('getComputedStyle(document.querySelector(".photo-controls")).display==="none"&&getComputedStyle(document.querySelector(".photo-reveal")).display==="none"'));
  await cdp('Input.dispatchMouseEvent',{type:'mousePressed',x:600,y:350,button:'left',clickCount:1});await cdp('Input.dispatchMouseEvent',{type:'mouseReleased',x:600,y:350,button:'left',clickCount:1});await wait('!document.querySelector(".photo-hidden")');await click('[data-action="exitPhoto"]');await click('[data-action="settings"]');
  await evaluate(`(()=>{const e=document.querySelector('[data-setting="language"]');e.value='en';e.dispatchEvent(new Event('input',{bubbles:true}));})()`);
  check('English settings',await evaluate('document.documentElement.lang==="en"&&document.querySelector("h1").textContent==="Settings"'));
  await click('[data-action="back"]');await click('[data-action="resume"]');await wait('document.querySelector("#road-0")');
  await evaluate('window.dispatchEvent(new Event("blur"))');await wait('document.querySelector(".pause-card")');await evaluate('window.dispatchEvent(new Event("focus"))');check('focus return stays paused',await evaluate('!!document.querySelector(".pause-card")'));
  await click('[data-action="resume"]');await evaluate('__sdkListeners.game_api_pause()');await wait('document.querySelector(".pause-card")');await evaluate('__sdkListeners.game_api_resume()');await wait('document.querySelector("#road-0")');checks.push('platform-only pause resumes');
  if(!production) {
    for(let shift=0;shift<8;shift++) {
      const result=await evaluate('(()=>{const a=__traffino;__playTest(a.game);return {reason:a.game.reason,medal:a.reward?.medal,coins:a.progress.data.coins};})()');
      check(`browser shift ${shift+1} completion`,result.reason==='complete'&&result.medal>0);await wait('document.querySelector(".results")');
      if(shift<=2){
        await click('[data-action="progress"]');
        await wait('document.querySelector(".service-banner")');
        if(shift===0)check('first duty starts savings for three specialities',await evaluate('document.querySelectorAll(".skill-branch").length===3&&document.querySelectorAll("[data-action=learn]:enabled").length===0'));
        else {
          const root=shift===1?'board':'ledger';
          await learn(root);
          check(root+' charged once and fitted in city',await evaluate('__traffino.view.postSkills.has("'+root+'")&&__traffino.progress.data.coins')===result.coins-48);
        }
        await click('[data-action="back"]');await wait('document.querySelector(".results")');
      }
      if(shift<7){await click('[data-action="brief"]');await enterShift();await wait('__traffino.screen==="gameplay"');}
    }
    await shot('results');await click('[data-action="menu"]');await click('[data-action="challenges"]');await click('[data-action="challengeTab"][data-value="session"]');
    const before=await evaluate('__traffino.progress.data.reputation');await click('[data-action="claim"][data-value="cars:session"]');check('session reputation claim',await evaluate('__traffino.progress.data.reputation')>before);
    await click('[data-action="back"]');await click('[data-action="progress"]');await click('[data-action="buy"][data-value="coral"]');await click('[data-action="map"][data-value="harbor"]');check('cosmetic and district selection',await evaluate('__traffino.progress.data.selectedCosmetic==="coral"&&__traffino.progress.data.map==="harbor"'));
    await click('#skill-priority');
    check('capstone lists both missing talents',await evaluate('document.querySelector("#detail-board small").textContent.includes("Dispatch radio + Steady rhythm") && document.querySelector("[data-value=priority][data-action=learn]").disabled'));
    await learn('radio');
    await click('#skill-priority');
    check('capstone still needs the sibling',await evaluate('document.querySelector("#detail-board small").textContent.endsWith("Steady rhythm")'));
    await learn('dividend');
    await click('#skill-survey');
    await evaluate('document.querySelector(".talent-title").scrollIntoView({block:"start"})');
    await shot('talents','webp');
    await click('[data-action="postView"]');await waitForCamera('Math.abs(__traffino.view.currentZoom-__traffino.view.zoom)<.04&&Math.abs(__traffino.view.cameraAngle-(__traffino.view.baseAngle+.42))<.02');
    check('tour shows equipped station',await evaluate('__traffino.view.inspectPost&&__traffino.view.postSkills.size===4'));
    await shot('duty-station');await click('[data-action="back"]');
    await viewport(390,844);await learn('rhythm');
    await click('#skill-priority');
    check('mobile tree spends shift wages and discloses the remaining price',await evaluate('document.querySelector(".panel").scrollWidth<=document.querySelector(".panel").clientWidth+1 && !document.querySelector("#skill-priority").classList.contains("locked") && document.querySelector("#detail-board small").textContent.includes("Still needed")'));
    await viewport(1280,720);
    const purse=await evaluate('__traffino.progress.data.coins');
    await click('[data-action="review"][data-value="board"]');
    check('promotion gives cancellation keyboard focus',await evaluate('document.activeElement.dataset.action==="cancelConfirm"'));
    await click('[data-action="cancelConfirm"]');
    check('declining keeps savings and restores focus',await evaluate('__traffino.progress.data.coins')===purse&&await evaluate('document.activeElement.dataset.action==="review"'));
    await click('[data-action="review"][data-value="board"]');await click('[data-action="confirmPromotion"]');
    check('promotion keeps medals, resets wallet and returns temporary gear',await evaluate('__traffino.progress.grade===1&&__traffino.progress.payRate===2&&__traffino.progress.data.coins===0&&__traffino.progress.data.story.every(Boolean)&&__traffino.view.postSkills.size===1'));
    const saved=await evaluate('JSON.stringify({coins:__traffino.progress.data.coins,story:__traffino.progress.data.story,skin:__traffino.progress.data.selectedCosmetic})');await cdp('Page.reload',{ignoreCache:true});await wait('window.__traffino&&document.querySelector(".hero")');check('save restored after reload',await evaluate('JSON.stringify({coins:__traffino.progress.data.coins,story:__traffino.progress.data.story,skin:__traffino.progress.data.selectedCosmetic})')===saved);
    check('certified board survives restart',await evaluate('__traffino.view.postSkills.has("board")&&__traffino.progress.grade===1'));
    for(const mode of ['endless','rush','hardcore']){await click(`[data-action="play"][data-value="${mode}"]`);await wait('__traffino.screen==="gameplay"');check(mode+' mode starts',await evaluate(`__traffino.game.mode===${JSON.stringify(mode)}`));
      if(mode==='hardcore'){
        await evaluate(`(()=>{const a=__traffino,g=a.game;g.director=false;g.clearTraffic();const x=g.spawn(0,'car',0),y=g.spawn(1,'taxi',0);x.s=g.map.extent-g.map.lane-2;y.s=g.map.extent+g.map.lane-2;for(const car of [x,y]){car.committed=true;car.speed=5;}for(let i=0;i<60&&g.running;i++)g.tick();})()`);
        await wait('document.activeElement.dataset.action==="report"');
        check('terminal collision stays on the 3D scene until acknowledged',await evaluate('__traffino.view.photoSubject==="incident"&&__traffino.reward.coins===0'));
        await click('[data-action="report"]');await wait('document.querySelector(".results")');await click('[data-action="menu"]');continue;
      }
      if(mode==='endless'){
        const turns=await evaluate(`(()=>{const a=__traffino,g=a.game;g.clearTraffic();g.spawn(0,'car',0).s=12;g.spawn(0,'taxi',2);g.tick();a.ui.updateHUD();return document.querySelector('#road-0 .turn-arrow').textContent;})()`);
        check('certified board previews actual second vehicle turn',turns==='↑ › ↱');
        await evaluate(`(()=>{const a=__traffino,g=a.game;g.director=false;g.clearTraffic();g.triggerEvent('works',2);g.updateEvent(4);g.updateEvent(.1);const car=g.spawn(0,'car',0);car.s=car.route.entry-4;g.tick();a.ui.updateHUD();})()`);
        await wait('document.querySelector("#detour")&&!document.querySelector("#detour").hidden');await click('#detour');
        await wait('__traffino.game.lanes[0][0].route.exit!==2');
        check('tapping a stranded car sets a detour without opening the road',await evaluate('!__traffino.game.signals[0]&&!__traffino.game.lanes[0][0].committed'));
      }
      await click('[data-action="pause"]');await click('[data-action="finish"]');await click('[data-action="confirmFinish"]');await wait('document.querySelector(".results")');await click('[data-action="menu"]');}
    await click('[data-action="settings"]');await click('[data-action="reset"]');await click('[data-action="cancelConfirm"]');check('reset cancellation preserves progress',await evaluate('__traffino.progress.data.story[7]>0'));await click('[data-action="reset"]');await click('[data-action="confirmReset"]');check('confirmed reset',await evaluate('__traffino.progress.data.coins===0&&__traffino.progress.data.story.every(v=>v===0)'));
  }
  if(release){
    const saved={...freshSave(),version:1,story:Array(8).fill(1),coins:300,reputation:1000,updatedAt:Date.now(),collection:Object.fromEntries(Object.keys(VEHICLES).map(k=>[k,{seen:2,passed:1}]))};
    const fixture=await cdp('Page.addScriptToEvaluateOnNewDocument',{source:`if(location.search.includes('release-fixture')){localStorage.removeItem(${JSON.stringify(SAVE_KEY+'.backup')});localStorage.setItem(${JSON.stringify(SAVE_KEY)},${JSON.stringify(JSON.stringify(saved))});}`});await cdp('Page.navigate',{url:url+'?release-fixture'});await wait('document.querySelector(".hero")');await cdp('Page.removeScriptToEvaluateOnNewDocument',{identifier:fixture.identifier});
    await click('[data-action="collection"]');await wait('document.querySelectorAll(".vehicle-preview").length===13');check('13 real model previews',await evaluate('Array.from(document.querySelectorAll(".vehicle-preview")).every(i=>i.complete&&i.naturalWidth===240)'));await shot('release-garage');await click('[data-action="back"]');
    for(const mode of ['endless','rush','hardcore']){
      await click(`[data-action="play"][data-value="${mode}"]`);await wait('document.querySelector("#road-0")');await click('[data-action="pause"]');await click('[data-action="photo"]');
      await evaluate(`(()=>{const e=document.querySelector('[data-photo="filter"]');e.value='1';e.dispatchEvent(new Event('input',{bubbles:true}));})()`);check(mode+' photo filter',await evaluate('document.querySelector("#world").style.filter.includes("sepia")'));
      await click('[data-action="exitPhoto"]');check(mode+' photo filter cleared',await evaluate('document.querySelector("#world").style.filter===""'));await click('[data-action="finish"]');await click('[data-action="confirmFinish"]');await wait('document.querySelector(".results")');
      check(mode+' no payout or ad on incomplete duty',await evaluate(`!document.querySelector('[data-action=rewarded]')&&JSON.parse(localStorage.getItem('${SAVE_KEY}')).coins===300`));await shot('release-results-'+mode);await click('[data-action="menu"]');
    }
    await click('[data-action="settings"]');await evaluate(`(()=>{const e=document.querySelector('[data-setting="language"]');e.value='en';e.dispatchEvent(new Event('input',{bubbles:true}));})()`);check('one release identifier',await evaluate('document.querySelector(".panel").textContent.includes("1.0.0")'));await click('[data-action="back"]');
    for(const [w,h] of [[320,568],[568,320],[1280,720]]){await viewport(w,h);check(`English menu ${w}x${h}`,await evaluate('document.documentElement.scrollWidth<=innerWidth'));await shot('release-en-'+w);}
    await viewport(1280,720);await evaluate('window.__setItem=Storage.prototype.setItem;Storage.prototype.setItem=function(){throw Error("storage blocked")};');await click('[data-action="play"][data-value="endless"]');await wait('document.querySelector("#road-0")');check('blocked local storage preserves playable UI',await evaluate('document.querySelector("#toast").textContent.includes("save")'));await evaluate('Storage.prototype.setItem=window.__setItem');
  }
  await cdp('Page.navigate',{url:url+'?local'});await wait('document.querySelector(".hero")');check('menu without platform SDK',await evaluate('typeof YaGames==="undefined"'));await click('[data-action="continue"]');await enterShift();await wait('document.querySelector("#road-0")');checks.push('gameplay without platform SDK');
  check('no console exceptions',errors.length===0);await writeFile(`artifacts/browser-${release?'release':production?'production':'development'}${process.env.CHROME_PATH?.includes('msedge')?'-edge':''}.json`,JSON.stringify({date:new Date().toISOString(),checks,errors,renderer:renderEnvironment},null,2));console.log(`Browser ${production?'production':'development'} PASS: ${checks.length} checks`);
  }
  }
} catch(error) {
  if(cdp)try{const image=await cdp('Page.captureScreenshot',{format:'png'});await writeFile('artifacts/browser-failure.png',Buffer.from(image.data,'base64'));console.error(await evaluate('({screen:document.body.innerText, hidden:document.hidden, fonts:document.fonts.status, resources:performance.getEntriesByType("resource").map(r=>[r.name,Math.round(r.duration)])})'));}catch{}
  console.error('Console:',errors);throw error;
} finally {
  socket?.close();chrome.kill();server.close();await sleep(350);
  // Only this run's newly created temporary profile may be removed.
  const absolute=resolve(profile),base=resolve(tmpdir())+sep;
  if(absolute.startsWith(base)&&absolute.slice(base.length).startsWith('traffino-qa-'))await rm(absolute,{recursive:true,force:true,maxRetries:5,retryDelay:200});
}
