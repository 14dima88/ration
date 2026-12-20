const fs=require("node:fs"),path=require("node:path"),http=require("node:http");
const assert=require("node:assert/strict");const{chromium,webkit,devices}=require("playwright");
const root=process.env.RATION_ROOT||path.join(__dirname,"..","ration-iphone"),engine=process.env.ENGINE||"chromium";
const png=Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR4nGP4z8DwHwAFAAH/iZk9HQAAAABJRU5ErkJggg==","base64");
const mime={".html":"text/html; charset=utf-8",".css":"text/css",".js":"application/javascript",".png":"image/png",".webmanifest":"application/manifest+json"};
const server=http.createServer((req,res)=>{
  const u=new URL(req.url,"http://127.0.0.1"),n=path.basename(u.pathname.endsWith("/")?"index.html":u.pathname);
  try{const b=fs.readFileSync(path.join(root,n));res.setHeader("content-type",mime[path.extname(n)]||"text/plain");res.end(n==="index.html"?b.toString().replace(/<link\s+rel="(?:preconnect|dns-prefetch)"[^>]*>\s*/gi,""):b);}
  catch{res.writeHead(404).end();}
});
let browser,origin;
const tap=async(p,id)=>{
  const target=p.locator(id);
  if(engine==="webkit"){
    await target.evaluate(e=>{ const r=e.getBoundingClientRect(); if(r.top<0||r.bottom>innerHeight)e.scrollIntoView({block:"center",behavior:"instant"}); });
    await target.waitFor({state:"visible"});
  }
  // WPE's actionability stability wait can stall in headless mode, even on live v81.
  // force still dispatches a real touch to the visible target rather than calling its handler.
  await target.tap({force:engine==="webkit"});
};
const frame=p=>p.evaluate(()=>new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r))));
const state=p=>p.evaluate(()=>{
  const el=id=>document.getElementById(id);
  const a=el("micBtn"),b=el("sendBtn"),field=el("askText");
  const rect=e=>{const r=e.getBoundingClientRect();return {x:r.x,y:r.y,w:r.width,h:r.height,right:r.right,bottom:r.bottom};};
  return {mic:!a.hidden,send:!b.hidden,sendBlocked:b.getAttribute("aria-disabled")==="true",micOn:a.getAttribute("aria-pressed")==="true",
    devices:window.cameraRequests,calls:window.calls.slice(),photo:el("askThumbs").querySelector("img")?.src||"",
    text:field.value,records:window.speech.map(s=>({active:s.active,aborted:s.aborted})),
    micBox:rect(a),sendBox:rect(b),textBox:rect(field),attachBox:rect(el("rAttach")),uiWidth:document.documentElement.clientWidth,scrollWidth:document.documentElement.scrollWidth,
    draft:JSON.parse(localStorage.getItem("tarelka-v1")),focus:document.activeElement?.id,keyboard:el("askSheet").hasAttribute("data-keyboard"),
    layout:getComputedStyle(el("composer")).position,day:el("askEntryContext").textContent,askOpen:el("askSheet").open};
});
async function setup({w,h,theme,mode="apple"}){
  const c=await browser.newContext({...devices["iPhone 13"],defaultBrowserType:undefined,viewport:{width:w,height:h},screen:{width:w,height:h},colorScheme:theme,serviceWorkers:"block",reducedMotion:"reduce"});
  const p=await c.newPage();p.setDefaultTimeout(7500);p.errors=[];
  p.on("pageerror",e=>p.errors.push(String(e)));
  await c.route("**/*",route=>route.request().url().startsWith(origin+"/")?route.continue():route.abort());
  await c.addInitScript(({w,h,mode})=>{
    if(!localStorage.getItem("tarelka-v1"))localStorage.setItem("tarelka-v1","{}");
    localStorage.setItem("ration-voice3",mode);
    localStorage.setItem("tarelka-gemini","fixture_photo_no_real_key");
    window.calls=[];window.cameraRequests=0;window.speech=[];
    window.SpeechRecognition=class {
      start(){this.active=true;this.aborted=false;speech.push(this);queueMicrotask(()=>this.onstart?.());}
      say(t){this.onresult?.({results:[[{transcript:t}]]});}
      stop(){this.active=false;queueMicrotask(()=>this.onend?.());}
      abort(){this.aborted=true;this.stop();}
    };
    Object.defineProperty(navigator,"mediaDevices",{configurable:true,value:{getUserMedia:async()=>{
      ++window.cameraRequests;
      throw new DOMException("Test permission denied","NotAllowedError");
    }}});
    const vv=new EventTarget();
    Object.assign(vv,{height:h,width:w,offsetTop:0,offsetLeft:0,scale:1});
    Object.defineProperty(window,"visualViewport",{value:vv,configurable:true});
    window.vv=(height,top=0)=>{Object.assign(vv,{height,offsetTop:top});vv.dispatchEvent(new Event("resize"));};
  },{w,h,mode});
  await p.goto(origin+"/ration/ration-iphone/");
  await p.waitForFunction(()=>!!document.querySelector('#meals button[data-meal="dinner"]'));
  await p.evaluate(()=>{
    GeminiAI.json=(prompt,opts)=>new Promise(resolve=>{
      calls.push({text:prompt.match(/Сообщение пользователя: ([^\n]*)/)?.[1]||"",context:prompt.match(/На экране открыт день ([\d-]+), выбран приём пищи (\w+)/)?.slice(1),images:opts.images?.map(b=>[b.type,b.size])||[]});
      window.finishPhoto=()=>resolve({reply:"Этикетка прочитана.",labelDetected:true,actions:[{type:"label",name:"Сыр Гауда",grams:17,per100:{kcal:250,p:20,f:18,c:1}}]});
    });
  });
  return [p,c];
}

async function photo(p,m="gallery",open=false){
  if(open)await tap(p,"#rAttach");else await tap(p,"#rComposeCam");
  await p.locator("#rPhotoDlg[open]").waitFor();
  await p.waitForFunction(()=>/Нет доступа к камере/.test(document.querySelector("#rPhotoStatus").textContent));
  const pending=p.waitForEvent("filechooser");
  await tap(p,m==="gallery"?"#rPhotoGallery":"#rPhotoTake");
  const picker=await pending;
  const selector=m==="gallery"?"askGalFile":"askCamFile";
  assert.equal(await picker.element().getAttribute("id"),selector);
  await picker.setFiles({name:"fixture-label.png",mimeType:"image/png",buffer:png});
  await p.locator("#askThumbs img").waitFor();
  await frame(p);
}

async function meal(p,previous){
  if(previous){
    await tap(p,'#rQuick [data-item="date"]');
    await tap(p,"#prev");await tap(p,"#rDateClose");
  }
  const b=p.locator('#meals button[data-meal="dinner"]');
  if(await b.getAttribute("aria-expanded")!=="true"){
    await b.evaluate(e=>e.scrollIntoView({block:"center",behavior:"instant"}));await frame(p);
    await tap(p,'#meals button[data-meal="dinner"]');
  }
}

function hits(s){
  assert.ok(s.mic&&s.send&&!s.sendBlocked&&s.photo,JSON.stringify(s));
  assert.equal(s.layout,"static");
  assert.ok(s.attachBox.w>=44&&s.micBox.w>=44&&s.sendBox.w>=44&&s.textBox.w>=90,JSON.stringify(s));
  assert.ok(Math.max(s.attachBox.bottom,s.micBox.bottom,s.sendBox.bottom,s.textBox.bottom)-Math.min(s.attachBox.bottom,s.micBox.bottom,s.sendBox.bottom,s.textBox.bottom)<=2,JSON.stringify(s));
  assert.ok(s.micBox.x>=s.textBox.right&&s.sendBox.x>=s.micBox.right&&s.sendBox.right<=s.uiWidth&&s.scrollWidth<=s.uiWidth,JSON.stringify(s));
}

async function legacy(){
  const [p,c]=await setup({w:390,h:844,theme:"dark"});
  try{
    await meal(p,false);await photo(p);
    const s=await state(p);
    assert.ok(s.send&&!s.mic&&s.photo&&s.calls.length===0,JSON.stringify(s));
    assert.deepEqual(p.errors,[]);console.log("PASS reproduced exact v81: gallery attaches local image and hides Mic when Send appears");
  }finally{await c.close();}
}

async function complete(config){
  const{w,h,theme,inChat=false,from="gallery"}=config;
  const[p,c]=await setup({w,h,theme});
  try{
    await meal(p,true); // historical dinner, not today's currently suggested meal
    if(inChat){
      await tap(p,"#rComposeOpen");await p.locator("#askText").fill("Сыр");
      await p.evaluate(()=>vv(410,21));await p.waitForFunction(()=>document.querySelector("#askSheet").hasAttribute("data-keyboard"));
    }
    await photo(p,from,inChat);
    if(inChat){
      await p.locator("#askText").focus();await p.evaluate(()=>vv(385,28));
      await p.waitForFunction(()=>document.querySelector("#askSheet").hasAttribute("data-keyboard"));
    }
    let s=await state(p);hits(s);
    assert.match(s.day,/вчера/iu);assert.equal(await p.locator('[data-ask-meal="dinner"]').getAttribute("aria-pressed"),"true");
    assert.equal(s.devices,1);assert.deepEqual(s.calls,[]);
    const attached=s.photo, original=s.draft, textBefore=s.text;
    await tap(p,"#micBtn");
    await p.waitForFunction(()=>window.speech.length===1&&document.getElementById("micBtn").getAttribute("aria-pressed")==="true");
    await p.evaluate(()=>speech[0].say("Гауда 152 грамма"));
    // Simulate repeat click/keyboard entry even while the Send control is marked unavailable.
    await p.evaluate(()=>document.querySelector("#sendBtn").click());
    await p.locator("#askText").press("Enter");
    s=await state(p);
    assert.ok(s.mic&&s.send&&s.sendBlocked&&s.micOn&&s.records[0].active,JSON.stringify(s));
    assert.deepEqual(s.calls,[]);assert.equal(s.photo,attached);
    await tap(p,"#micBtn");await p.waitForFunction(()=>document.getElementById("sendBtn").getAttribute("aria-disabled")==="false");
    assert.equal((await state(p)).text,[textBefore,"Гауда 152 грамма"].filter(Boolean).join(" "));
    await tap(p,"#micBtn");
    await p.waitForFunction(()=>window.speech.length===2);
    await p.evaluate(()=>speech[1].say("нет, 150 грамм"));
    await tap(p,"#micBtn");await p.waitForFunction(()=>document.getElementById("sendBtn").getAttribute("aria-disabled")==="false");
    assert.match((await state(p)).text,/150 грамм/);
    const explicit="Сыр Гауда 150 грамм";
    await p.locator("#askText").fill(explicit);
    await tap(p,"#micBtn");
    await p.waitForFunction(()=>window.speech.length===3);
    await p.evaluate(()=>speech[2].say("Эта фраза отменена"));
    await tap(p,"#askClose");
    s=await state(p);
    assert.equal(s.askOpen,false);assert.equal(s.records[2].aborted,true);assert.equal(s.text,explicit);
    assert.deepEqual(s.calls,[]);
    await p.evaluate(v=>vv(v),h);
    await tap(p,"#rComposeOpen");await frame(p);
    s=await state(p);hits(s);
    assert.equal(s.photo,attached);assert.equal(s.text,explicit);assert.match(s.day,/вчера/iu);
    assert.deepEqual(s.draft,original);
    // Deliberate Send now uploads exactly once; a rapid second click doesn't start another request.
    await p.locator("#sendBtn").evaluate(e=>{e.click();e.click();});
    await p.waitForFunction(()=>calls.length===1&&typeof window.finishPhoto==="function");
    s=await state(p);assert.equal(s.calls[0].text,explicit);assert.equal(s.calls[0].context[1],"dinner");
    const previous=await p.evaluate(()=>{const d=new Date();d.setDate(d.getDate()-1);return d.getFullYear()+"-"+String(d.getMonth()+1).padStart(2,"0")+"-"+String(d.getDate()).padStart(2,"0");});
    assert.equal(s.calls[0].context[0],previous);
    assert.equal(s.calls[0].images.length,1);assert.ok(s.calls[0].images[0][1]>0);
    assert.deepEqual(s.draft,original);
    await p.evaluate(()=>finishPhoto());
    const draft=p.locator("#chat .draft").last();await draft.getByText(/375 ккал/).first().waitFor();
    assert.deepEqual((await state(p)).draft,original);
    await draft.getByRole("button",{name:"Записать в дневник",exact:true}).evaluate(e=>{e.click();e.click();});
    s=await state(p);
    assert.deepEqual(s.draft["d-"+previous].items.map(e=>[e.name,e.meal,e.g,e.kcal]),[["Сыр Гауда","dinner",150,375]]);
    assert.equal(s.calls.length,1);
    assert.deepEqual(p.errors,[]);
    console.log("PASS",w,h,theme,from,inChat?"from typing/keyboard open":"from diary/keyboard closed","photo + repeat/cancel/reopen dictation, edit, one image/request, prior dinner 150 g = 375 kcal, one explicit write");
  }finally{await c.close();}
}

async function systemKeyboard(){
  const [p,c]=await setup({w:320,h:568,theme:"light",mode:"keyboard"});
  try{
    await meal(p,false);await photo(p);
    let s=await state(p);hits(s);
    await tap(p,"#micBtn");s=await state(p);
    assert.equal(s.focus,"askText");assert.equal(s.records.length,0);assert.deepEqual(s.calls,[]);
    assert.match(await p.locator("#askStatus").innerText(),/микрофона на клавиатуре/u);
    await tap(p,"#askPicDel");s=await state(p);
    assert.ok(s.mic&&!s.send&&!s.photo,JSON.stringify(s));
    await p.locator("#askText").fill("Текст");
    s=await state(p);assert.ok(!s.mic&&s.send,JSON.stringify(s));
    assert.deepEqual(s.calls,[]);assert.deepEqual(p.errors,[]);
    console.log("PASS system keyboard fallback does not start website mic or transmit photo; removing photo restores ordinary composer");
  }finally{await c.close();}
}

(async()=>{
  await new Promise(r=>server.listen(0,"127.0.0.1",r));origin="http://127.0.0.1:"+server.address().port;
  browser=engine==="webkit"?await webkit.launch({executablePath:process.env.WEBKIT_PATH})
    :await chromium.launch({executablePath:process.env.CHROMIUM_PATH,args:["--no-sandbox","--disable-dev-shm-usage"]});
  try {
    const list=process.env.REPRO_V81?[legacy]:[
      ()=>complete({w:390,h:844,theme:"dark"}),
      ()=>complete({w:320,h:568,theme:"light",inChat:true,from:"camera"}),systemKeyboard];
    for(const test of list)try{await test();}catch(e){console.error(e);process.exitCode=1;}
  }finally{await browser.close();server.close();}
})().catch(e=>{console.error(e);server.close();process.exitCode=1;});
