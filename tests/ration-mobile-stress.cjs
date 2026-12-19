const fs=require("node:fs"),http=require("node:http"),path=require("node:path"),assert=require("node:assert/strict");
const {chromium,webkit,devices}=require("playwright");
// Run from the repository with Playwright available: node tests/ration-mobile-stress.cjs
// Install Playwright browser(s) normally, or specify CHROMIUM_PATH; ENGINE=webkit selects WebKit, with optional WEBKIT_PATH.
// RATION_TEST_ROOT can point to an exact checked-out ration-iphone folder.
// APP=base runs only the three known failing v68 reproductions against that folder.
const root=process.env.RATION_TEST_ROOT||path.resolve(__dirname,"..","ration-iphone"), mode=process.env.APP||"candidate";
const prefix="/ration/ration-iphone/";
const types={".html":"text/html; charset=utf-8",".js":"application/javascript",".png":"image/png",".webmanifest":"application/manifest+json"};
const server=http.createServer((req,res)=>{const u=new URL(req.url,"http://127.0.0.1"),f=u.pathname===prefix?"index.html":path.basename(u.pathname);try{const b=fs.readFileSync(path.join(root,f));res.setHeader("content-type",types[path.extname(f)]||"text/plain");res.end(b)}catch{res.writeHead(404).end()}});
const dateKey=()=>{const d=new Date();d.setDate(d.getDate()-1);return d.getFullYear()+"-"+String(d.getMonth()+1).padStart(2,"0")+"-"+String(d.getDate()).padStart(2,"0");};
const initial={["d-"+dateKey()]:{items:[{id:"s1",name:"Тестовый сыр",meal:"lunch",g:100,kcal:300,p:20,f:24,c:1}]}};
const mockedResponse={reply:"Тестовый ответ",actions:[{type:"add",items:[{name:"Тестовый рис",grams:150,kcal:195,protein:4,fat:1,carbs:42}]}]};
let browser, url;const samples=[];
const waitFrame=(p,n=2)=>p.evaluate(n=>new Promise(r=>{const f=()=>--n?requestAnimationFrame(f):r();requestAnimationFrame(f);}),n);
const getStore=p=>p.evaluate(()=>JSON.parse(localStorage.getItem("tarelka-v1")));
const assertIntact=async p=>assert.deepEqual(await getStore(p),initial);
const engine=process.env.ENGINE||"chromium";
async function fixture({theme="light",width=390,height=844,voice="apple",groq=false,key=true,motion="reduce"}={}){
 const ctx=await browser.newContext({...devices["iPhone 13"],defaultBrowserType:undefined, viewport:{width,height},screen:{width,height},colorScheme:theme,serviceWorkers:"block",reducedMotion:motion});
 const p=await ctx.newPage();p.setDefaultTimeout(7500);p.errors=[];
 p.on("pageerror",e=>p.errors.push(String(e)));
 p.on("request",r=>{if(!r.url().startsWith(url.split("/ration/")[0]+"/")&&!r.url().startsWith("data:"))p.errors.push("unmocked network: "+r.url())});
 await ctx.route("**/*",route=>route.request().url().startsWith(url.split("/ration/")[0]+"/")?route.continue():route.abort());
 await ctx.addInitScript(({voice,initial,groq,key,width,height})=>{
  // Strictly offline outside the loopback fixture; no real provider packets or credentials.
  const actualFetch=window.fetch.bind(window);
  window.fetch=(input,init)=>{
    const address=new URL(input instanceof Request ? input.url : input,location.href);
    if(address.origin!==location.origin) return Promise.reject(new Error("Blocked external test request"));
    return actualFetch(input,init);
  };
  localStorage.setItem("tarelka-v1",JSON.stringify(initial));
  localStorage.setItem("ration-voice3",voice);
  if(groq)localStorage.setItem("ration-groq","fixture_groq_not_real_000000");
  if(key)localStorage.setItem("tarelka-gemini","fixture_gemini_not_real_000000");
  if (!window.MediaRecorder) Object.defineProperty(window,"MediaRecorder",{value:class TestMediaRecorder {},configurable:true});
  window.speechN=0;window.perms=[];window.cameraN=0;window.requests=[];window.groqRequests=[];
  window.SpeechRecognition=class {
   start(){this.onstart?.();const n=++window.speechN;setTimeout(()=>this.onresult?.({results:[[{transcript:"Фраза "+n}]]}),15);}
   stop(){setTimeout(()=>this.onend?.(),0);}
   abort(){setTimeout(()=>{this.onresult?.({results:[[{transcript:"поздно"}]]});this.onend?.();},10);}
  };
  Object.defineProperty(navigator,"mediaDevices",{configurable:true,value:{getUserMedia:options=>{
    if(options.video){window.cameraN++;return Promise.reject(new DOMException("Test deny","NotAllowedError"));}
    return new Promise((resolve,reject)=>window.perms.push({resolve,reject}));
  }}});
  const vv=new EventTarget();
  Object.assign(vv,{height,width,offsetTop:0,offsetLeft:0,scale:1});
  Object.defineProperty(window,"visualViewport",{value:vv,configurable:true});
  window.vv=(h,o=0)=>{vv.height=h;vv.offsetTop=o;vv.dispatchEvent(new Event("resize"));vv.dispatchEvent(new Event("scroll"));};
 },{voice,initial,groq,key,width,height});
 await p.goto(url);await p.locator(".meal-add").first().waitFor();
 await p.evaluate(()=>{
  GeminiAI.json=(prompt,opts)=>new Promise((resolve,reject)=>window.requests.push({prompt,opts,resolve,reject}));
  GeminiAI.groqText=(text,signal)=>new Promise((resolve,reject)=>window.groqRequests.push({text,signal,resolve,reject}));
 });
 return {p,ctx};
}
const opened=p=>p.locator("#askSheet[open]").waitFor();
const tap=(p,id)=>p.locator(id).tap();
const text=(p,v)=>p.locator("#askText").fill(v);
const read=p=>p.locator("#askText").inputValue();
async function open(p,i=0){await p.locator(".meal-add").nth(i).tap();await tap(p,"#mealEntryVoice");await opened(p)}
const pending=(p,n=1,kind="requests")=>p.waitForFunction(([n,k])=>window[k].length>=n,[n,kind]);
const settle=(p,i,response=mockedResponse)=>p.evaluate(([i,x])=>window.requests[i].resolve(x),[i,response]);
const reject=(p,i,code,kind="requests")=>p.evaluate(([i,code,k])=>window[k][i].reject(Object.assign(new Error(code),{code})),[i,code,kind]);
const noErrors=p=>assert.deepEqual(p.errors,[]);
const check=async(name,fn)=>{try{await fn();console.log("PASS",name);samples.push(name)}catch(e){console.error("FAIL",name,e);if(mode!=="base")process.exitCode=1;}};
async function race(){
 const {p,ctx}=await fixture();try {
  await open(p);await text(p,"Старый завтрак");await tap(p,"#sendBtn");await pending(p);
  await p.evaluate(()=>{ document.querySelector("#askClose").click(); document.querySelectorAll(".meal-add")[2].click(); document.querySelector("#mealEntryVoice").click(); });
  await opened(p);
  await p.evaluate(()=>{document.querySelector("#askText").value="Новый ужин";document.querySelector("#sendBtn").click();});
  assert.equal(await p.evaluate(()=>window.requests.length),2,"new request usable immediately after reopen");
  await waitFrame(p,3);
  assert.deepEqual(await p.evaluate(()=>requests.map(r=>r.opts.signal.aborted)),[true,false]);
  await reject(p,0,"rate_limited");await waitFrame(p);
  assert.equal(await read(p),"");
  assert.doesNotMatch(await p.locator("#askStatus").innerText(),/лимит/iu);
  await settle(p,1);await p.getByText("Тестовый ответ",{exact:true}).waitFor();await assertIntact(p);
  await tap(p,"#askClose");await open(p);
  assert.equal(await read(p),"Старый завтрак");assert.equal(await p.getByText("Тестовый ответ",{exact:true}).count(),0);
  noErrors(p);
 }finally{await ctx.close()}
}
async function drafts(){
 const {p,ctx}=await fixture();try{
  await open(p);await text(p,"150 г");await tap(p,"#sendBtn");await pending(p);
  await p.evaluate(()=>document.querySelector("#sendBtn").click());
  assert.equal(await p.evaluate(()=>requests.length),1);
  await settle(p,0);await p.locator("#chat .draft").waitFor();
  await tap(p,"[data-ask-meal=lunch]");assert.equal(await p.locator("#chat .draft").count(),0);
  await tap(p,"[data-ask-meal=breakfast]");await p.locator("#chat .draft").waitFor();
  assert.equal(await p.locator("#chat .draft input").first().inputValue(),"150");
  const save=p.getByRole("button",{name:/записать в дневник/i});await save.waitFor();
  await save.evaluate(b=>{b.click();b.click();b.click()});
  const value=await getStore(p),added=Object.values(value).flatMap(x=>x.items||[]).filter(x=>x.name==="Тестовый рис");
  assert.deepEqual(added.map(x=>[x.g,x.kcal,x.meal]),[[150,195,"breakfast"]]);noErrors(p);
 }finally{await ctx.close()}
}
async function keyboard(theme,width,height,motion){
 const {p,ctx}=await fixture({theme,width,height,motion,voice:"keyboard",key:false});
 try {
  await open(p);
  assert.notEqual(await p.evaluate(()=>document.activeElement.id),"askText");
  assert.equal(await p.locator("#askSheet").evaluate(e=>getComputedStyle(e).animationName==="none"),motion==="reduce");
  const full=(await p.locator("#askSheet").boundingBox()).height;
  for(let n=0;n<8;n++){
   await tap(p,"#micBtn");assert.equal(await p.evaluate(()=>document.activeElement.id),"askText");
   const heights=[height-42,height-88,Math.max(165,height-240)];
   for(let j=0;j<heights.length;j++){
    const h=heights[j],o=j*6;await p.evaluate(([h,o])=>vv(h,o),[h,o]);await waitFrame(p);
    const b=await p.locator("#askSheet").boundingBox(), f=await p.locator("#askText").boundingBox(),send=await p.locator("#sendBtn").boundingBox();
    assert.ok(Math.abs((b.y+b.height)-(h+o))<=2,JSON.stringify({height,b,h,o}));
    assert.ok(f.y>=o-1 && send.y+send.height<=h+o+1,JSON.stringify({send,f,h,o}));
   }
   await text(p,"Длинная фраза "+n+"\n".repeat(4)+"Проверка ввода");
   await tap(p,"#askKeyboardDown");
   await p.evaluate(height=>vv(height),height);await waitFrame(p);
   assert.notEqual(await p.evaluate(()=>document.activeElement.id),"askText");
   assert.equal(await p.locator("#askKeyboardDown:visible").count(),0);
   assert.ok(Math.abs((await p.locator("#askSheet").boundingBox()).height-full)<=2);
  }
  await tap(p,"#micBtn");
  await p.evaluate(()=>{ document.querySelector("#askText").dispatchEvent(new CompositionEvent("compositionstart")); document.querySelector("#sendBtn").click(); });
  assert.equal(await p.evaluate(()=>document.activeElement.id),"askText");
  await p.evaluate(()=>document.querySelector("#askText").dispatchEvent(new CompositionEvent("compositionend")));
  await tap(p,"#sendBtn");
  assert.notEqual(await p.evaluate(()=>document.activeElement.id),"askText");
  assert.match(await p.locator("#askStatus").innerText(),/нужен ключ/);
  assert.match(await read(p),/Проверка ввода/);await assertIntact(p);noErrors(p);
 }finally{await ctx.close()}
}
async function dictation(){
 const {p,ctx}=await fixture({key:false});try {
  await open(p,2);
  for(let n=1;n<=12;n++){
   await tap(p,"#micBtn");
   await p.waitForFunction(n=>document.querySelector("#askText").value.includes("Фраза "+n),n);
   await tap(p,"#sendBtn");
   await p.locator('#micBtn[aria-pressed=false]').waitFor();
   assert.match(await read(p),new RegExp("Фраза "+n+"$"));
  }
  assert.equal(await p.evaluate(()=>window.speechN),12);
  await tap(p,"#micBtn");await p.waitForFunction(()=>document.querySelector("#askText").value.includes("Фраза 13"));
  await tap(p,"#micCancel");assert.doesNotMatch(await read(p),/Фраза 13/);
  await tap(p,"#askClose");await open(p,2);await waitFrame(p);
  assert.doesNotMatch(await read(p),/поздно/);
  await assertIntact(p);noErrors(p);
 }finally{await ctx.close()}
}
async function micPermission(){
 const {p,ctx}=await fixture({voice:"gemini"});try{
  await open(p);await tap(p,"#micBtn");await p.waitForFunction(()=>perms.length===1);
  await tap(p,"#micBtn");await tap(p,"#askClose");await open(p,1);await tap(p,"#micBtn");await waitFrame(p);
  assert.equal(await p.evaluate(()=>perms.length),1);
  await p.evaluate(()=>{window.released=0;perms[0].resolve({getTracks:()=>[{stop(){window.released++}}]})});
  await p.waitForFunction(()=>window.released===1);
  await tap(p,"#micBtn");await p.waitForFunction(()=>perms.length===2);
  await p.evaluate(()=>perms[1].reject(new DOMException("Denied","NotAllowedError")));
  await p.getByText(/Микрофон не разрешён/).waitFor();
  await tap(p,"#micBtn");await p.waitForFunction(()=>perms.length===3);
  await p.evaluate(()=>perms[2].reject(new DOMException("Denied","NotAllowedError")));
  await p.getByText(/Микрофон не разрешён/).waitFor();noErrors(p);
 }finally{await ctx.close()}
}
async function recovery(kind){
 const groq=kind==="groqRequests";const {p,ctx}=await fixture({groq,key:!groq,voice:"keyboard"});try {
  await open(p);await text(p,"Первая фраза");await tap(p,"#sendBtn");await pending(p,1,kind);
  await text(p,"Второй текст");await reject(p,0,groq?"groq_limit":"rate_limited",kind);
  await p.getByRole("button",{name:"Вернуть предыдущий запрос"}).waitFor();
  assert.equal(await read(p),"Второй текст");
  await p.getByRole("button",{name:"Вернуть предыдущий запрос"}).tap();assert.equal(await read(p),"Второй текст");
  await text(p,"");await p.getByRole("button",{name:"Вернуть предыдущий запрос"}).tap();assert.equal(await read(p),"Первая фраза");
  await tap(p,"#sendBtn");await pending(p,2,kind);
  if(groq)await p.evaluate(()=>groqRequests[1].resolve({reply:"Исправный ответ",items:[]}));
  else await settle(p,1,{reply:"Исправный ответ",actions:[]});
  await p.getByText("Исправный ответ",{exact:true}).waitFor();
  await text(p,"Повреждённый ответ");await tap(p,"#sendBtn");await pending(p,3,kind);
  if(groq)await p.evaluate(()=>groqRequests[2].resolve({reply:"Не показывать"}));else await settle(p,2,{reply:"Не показывать"});
  await p.getByText(/Не удалось разобрать ответ/).waitFor();assert.equal(await read(p),"Повреждённый ответ");
  await assertIntact(p);noErrors(p);
 }finally{await ctx.close()}
}
const png=Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR4nGP4z8DwHwAFAAH/iZk9HQAAAABJRU5ErkJggg==","base64");
async function attachPhoto(p){
 const chooserPromise=p.waitForEvent("filechooser");
 await tap(p,"#askGal");
 const chooser=await chooserPromise;
 await chooser.setFiles({name:"fixture.png",mimeType:"image/png",buffer:png});
}
async function photo(){
 const {p,ctx}=await fixture();try{
  await open(p);
  await p.evaluate(()=>{const orig=window.createImageBitmap.bind(window);
   window.createImageBitmap=(...args)=>new Promise((r,j)=>{window.releasePhoto=()=>orig(...args).then(r,j)});
  });
  await attachPhoto(p);await p.waitForFunction(()=>typeof releasePhoto==="function");
  await tap(p,"#askClose");await open(p,3);await p.evaluate(()=>releasePhoto());await waitFrame(p,4);
  assert.equal(await p.locator("#askThumbs img").count(),0);
  // Complete a new photo and retry with unreadable and then valid nutrition data.
  await attachPhoto(p);await p.evaluate(()=>releasePhoto());await p.locator("#askThumbs img").waitFor();
  await text(p,"этого 150 г");await tap(p,"#sendBtn");await pending(p);
  await settle(p,0,{reply:"Не читается",labelDetected:true,actions:[]});await p.locator("#askLabelManual:visible").waitFor();
  await attachPhoto(p);await p.evaluate(()=>releasePhoto());await p.locator("#askThumbs img").waitFor();
  await text(p,"этого 150 г");await tap(p,"#sendBtn");await pending(p,2);
  await settle(p,1,{reply:"Проверь этикетку",labelDetected:true,actions:[{type:"label",name:"Тестовая этикетка",grams:100,per100:{kcal:250,p:10,f:10,c:20}}]});
  await p.locator("#chat .draft").waitFor();
  assert.equal(await p.locator("#chat .draft .drow input").inputValue(),"150");
  await p.getByText(/375 ккал/).first().waitFor();await assertIntact(p);noErrors(p);
 }finally{await ctx.close()}
}
async function swipe(){
 const {p,ctx}=await fixture({motion:"no-preference"});try {
  await open(p);await p.evaluate(()=>{
    const d=document.querySelector("#askSheet"),top=d.getBoundingClientRect().top;
    for(const [name,y] of [["touchstart",top+8],["touchmove",top+255],["touchend",top+255]]){
     const e=new Event(name,{bubbles:true,cancelable:true});
     Object.defineProperty(e,"touches",{value:name==="touchend"?[]:[{clientY:y}]});d.dispatchEvent(e);
    }
    document.querySelector("#askClose").click();document.querySelectorAll(".meal-add")[2].click();document.querySelector("#mealEntryVoice").click();
  });
  await p.waitForTimeout(300);await opened(p);await p.locator('[data-ask-meal=dinner][aria-pressed=true]').waitFor();
  noErrors(p);
 }finally{await ctx.close()}
}
(async()=>{
 await new Promise(r=>server.listen(0,"127.0.0.1",r));url="http://127.0.0.1:"+server.address().port+prefix;
 browser=engine==="webkit"?await webkit.launch({executablePath:process.env.WEBKIT_PATH}):await chromium.launch({executablePath:process.env.CHROMIUM_PATH,headless:true,args:["--no-sandbox","--disable-dev-shm-usage"]});
 if(mode==="base"){await check("baseline close/reopen race",race);await check("baseline pending permission spam",micPermission);await check("baseline swipe close/reopen",swipe);}
 else{
  await check("Gemini late failure / immediate new request / independent draft context",race);
  await check("isolated per-meal draft and triple confirmation writes once",drafts);
  await check("12 dictations, stop via Send does not submit, cancel leaves no late text",dictation);
  await check("pending microphone request locked, late permission stopped, deny/retry recovers",micPermission);
  await check("Gemini rate limit, malformed reply, edit preserved and retry",()=>recovery("requests"));
  await check("Groq rate limit, malformed reply, edit preserved and retry",()=>recovery("groqRequests"));
  await check("late photo isolation and retry unreadable → 150 g / 375 kcal label",photo);
  await check("delayed swipe cannot close newly opened sheet",swipe);
  for(const [theme,width,height,motion] of [["light",390,844,"no-preference"],["dark",390,844,"reduce"],["light",320,568,"reduce"],["dark",844,390,"reduce"]])
    await check("8× keyboard/focus + 24 viewport changes "+[theme,width,height,motion].join(" "),()=>keyboard(theme,width,height,motion));
 }
 console.log("TOTAL",engine,mode,samples.length);
})().catch(e=>{console.error(e);process.exitCode=1}).finally(async()=>{await browser?.close();server.close()});
