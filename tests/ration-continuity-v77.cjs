const fs=require("node:fs"),path=require("node:path"),http=require("node:http"),assert=require("node:assert/strict");const{chromium,webkit,devices}=require("playwright");
const root=process.env.RATION_ROOT||path.join(__dirname,"..","ration-iphone"),engine=process.env.ENGINE||"chromium";
const mime={".html":"text/html; charset=utf-8",".css":"text/css",".js":"application/javascript",".png":"image/png",".webmanifest":"application/manifest+json"};
const server=http.createServer((req,res)=>{const u=new URL(req.url,"http://127.0.0.1"),n=path.basename(u.pathname.endsWith("/")?"index.html":u.pathname);try{const b=fs.readFileSync(path.join(root,n));res.setHeader("content-type",mime[path.extname(n)]||"text/plain");res.end(n==="index.html"?b.toString().replace(/<link\s+rel="(?:preconnect|dns-prefetch)"[^>]*>\s*/gi,""):b)}catch{res.writeHead(404).end()}});
const date=(n=0)=>{const d=new Date();d.setDate(d.getDate()+n);return d.getFullYear()+"-"+String(d.getMonth()+1).padStart(2,"0")+"-"+String(d.getDate()).padStart(2,"0");};
const food=(id,name,meal,g,kcal,p,f,c)=>({id,name,meal,g,kcal,p,f,c});
const seed={["d-"+date()]:{items:[food("1","Овсяная каша","breakfast",220,370,20,12,53),food("2","Клубника","breakfast",170,90,2,1,18)]},["d-"+date(-1)]:{items:[food("y1","Сыр Гауда","lunch",100,300,20,23,1),food("y2","Ржаной хлеб","lunch",60,120,4,0,20)]},["d-"+date(-2)]:{items:[food("b1","Сыр Эдам","lunch",100,280,19,21,0)]}};
const tap=(p,id)=>p.locator(id).tap();
const text=(p,v)=>p.locator("#askText").fill(v);
const send=async(p,v)=>{await text(p,v);await tap(p,"#sendBtn");};
const saved=(p,day=date())=>p.evaluate(day=>JSON.parse(localStorage.getItem("tarelka-v1"))["d-"+day]?.items||[],day);
const meal=async(p,i)=>{const a=p.locator("[data-meal]").nth(i);if(await a.getAttribute("aria-expanded")!=="true")await a.tap();};
const voice=async(p,i)=>{await meal(p,i);await tap(p,"#rComposeMic");await p.locator("#askSheet[open]").waitFor();await p.locator("[data-ask-meal]").nth(i).waitFor();assert.equal(await p.locator("[data-ask-meal]").nth(i).getAttribute("aria-pressed"),"true")};
const backDay=async p=>{await tap(p,'#rQuick [data-item="date"]');await tap(p,"#prev");await tap(p,"#rDateClose");};
const drawer=async(p,id)=>{await tap(p,"#rMenu");await tap(p,id);};
const water=async p=>{const b=p.locator("#well-water");if(await b.getAttribute("aria-expanded")!=="true")await b.tap();await p.getByRole("button",{name:"Открыть журнал воды",exact:true}).tap();};
const sendReady=async p=>{await p.locator("#sendBtn:visible").waitFor();await tap(p,"#sendBtn");};
const visibleDraft=p=>p.locator("#chat .draft").filter({has:p.getByRole("button",{name:"Записать в дневник",exact:true})}).last();
const png=Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR4nGP4z8DwHwAFAAH/iZk9HQAAAABJRU5ErkJggg==","base64");
let browser,url;
async function setup({theme="light",width=390,height=844,key=false,groq=false,data=seed,inputVoice=key?"apple":"keyboard"}={}){
 const ctx=await browser.newContext({...devices["iPhone 13"],defaultBrowserType:undefined,viewport:{width,height},screen:{width,height},colorScheme:theme,serviceWorkers:"block",reducedMotion:"reduce"});
 const p=await ctx.newPage();p.setDefaultTimeout(7500);p.errors=[];
 p.on("pageerror",e=>p.errors.push(String(e)));
 p.on("request",r=>{if(!r.url().startsWith(url.split("/ration/")[0]+"/")&&!r.url().startsWith("data:"))p.errors.push("external "+r.url())});
 await ctx.route("**/*",route=>route.request().url().startsWith(url.split("/ration/")[0]+"/")?route.continue():route.abort());
 await ctx.addInitScript(({seed,key,width,height,groq,inputVoice})=>{
  if(!localStorage.getItem("tarelka-v1"))localStorage.setItem("tarelka-v1",JSON.stringify(seed));
  localStorage.setItem("ration-voice3",inputVoice);
  window.cameraRequests=0;
  Object.defineProperty(navigator,"mediaDevices",{configurable:true,value:{getUserMedia:async()=>{++window.cameraRequests;throw new DOMException("Test permission denied","NotAllowedError");}}});
  const vv=new EventTarget();
  Object.assign(vv,{height,width,offsetTop:0,offsetLeft:0,scale:1});
  Object.defineProperty(window,"visualViewport",{value:vv,configurable:true});
  window.vv=(h,o=0)=>{vv.height=h;vv.offsetTop=o;vv.dispatchEvent(new Event("resize"));vv.dispatchEvent(new Event("scroll"));};
  if(key)localStorage.setItem("tarelka-gemini","fixture_gemini_not_real_000000");if(groq)localStorage.setItem("ration-groq","fixture_groq_not_real_000000");
  const f=window.fetch.bind(window);window.fetch=(i,o)=>new URL(i instanceof Request?i.url:i,location.href).origin===location.origin?f(i,o):Promise.reject(new Error("Blocked external test request"));
  window.mockSpeech="150 грамм"; window.mockCalls=0;
  window.SpeechRecognition=class{start(){this.onstart?.();setTimeout(()=>this.onresult?.({results:[[{transcript:window.mockSpeech}]]}),15)}stop(){setTimeout(()=>this.onend?.(),0)}abort(){}};
 },{seed:data,key,width,height,groq,inputVoice});
 await p.goto(url);await p.locator("[data-meal]").first().waitFor();
 await p.evaluate(()=>{GeminiAI.groqText=async()=>{++window.mockCalls;throw new Error("Unplanned provider call");};});
 return [p,ctx];
}


const ARCHIVE="ration-chat-today-v1";
const diary=async p=>p.evaluate(()=>JSON.parse(localStorage.getItem("tarelka-v1")));
const archive=async p=>p.evaluate(key=>JSON.parse(localStorage.getItem(key)||"null"),ARCHIVE);
const shots=process.env.SHOTS;
async function saveScreenshot(p,name){if(shots&&engine==="chromium")await p.screenshot({path:path.join(shots,name+".png"),scale:"css"});}
async function manualEntry(p){
 await meal(p,2);
 await tap(p,"#rComposeCam");await p.locator("#rPhotoDlg[open]").waitFor();assert.equal(await p.evaluate(()=>window.cameraRequests),0);
 await tap(p,"#rPhotoTake");const dialog=p.locator("#rManualFacts[open]");await dialog.waitFor();
 for(const [id,value] of [["rManualName","Этикетка тест"],["rManualKcal","250"],["rManualP","4,5"],["rManualF","1,4"],["rManualC","24,6"]])await dialog.locator("#"+id).fill(value);
 await dialog.getByRole("button",{name:"Продолжить в чате",exact:true}).tap();
 await p.getByText("Сколько граммов записать?",{exact:true}).waitFor();await send(p,"40");
 const card=visibleDraft(p);await card.getByText(/100 ккал/).first().waitFor();
 await p.waitForFunction(()=>{
  const buttons=[...document.querySelectorAll("#chat .draft button")];
  const button=buttons.find(b=>b.textContent==="Записать в дневник"&&b.getClientRects().length);
  if(!button)return false;
  const b=button.getBoundingClientRect(), zone=document.querySelector("#chat").getBoundingClientRect();
  return b.top>=zone.top-1&&b.bottom<=zone.bottom+1;
 });
 return card;
}
async function continuousLabel(){
 const [p,c]=await setup({theme:"dark"});
 try{
  const before=await diary(p), card=await manualEntry(p);
  assert.deepEqual(await diary(p),before);assert.equal(await p.evaluate(()=>window.mockCalls),0);
  assert.equal(await card.getByRole("textbox",{name:"Граммы: Этикетка тест",exact:true}).inputValue(),"40");
  await saveScreenshot(p,"v77-label-draft");
  await card.getByRole("button",{name:"Записать в дневник",exact:true}).evaluate(b=>{b.click();b.click();b.click()});
  const rows=await saved(p), last=rows.at(-1), data=await archive(p);
  assert.deepEqual([last.name,last.g,last.kcal,last.p,last.meal],["Этикетка тест",40,100,1.8,"dinner"]);
  assert.deepEqual(data.meals.dinner.refs,[last.id]);assert.ok(!(await diary(p)).catalog);
  await p.reload();await voice(p,2);
  await p.locator("#rChatRestored:visible").waitFor();
  assert.equal(await p.locator("#askConversation .draft,#askConversation input,#askConversation img").count(),0);
  await send(p,"нет, там было 100 грамм");
  const next=p.getByRole("button",{name:"Сохранить новый вес",exact:true});await next.waitFor();
  assert.equal((await saved(p)).at(-1).g,40);
  await saveScreenshot(p,"v77-reloaded-correction");
  await next.tap();assert.deepEqual((await saved(p)).slice(-1).map(x=>[x.id,x.g,x.kcal,x.p]),[[last.id,100,250,4.5]]);
  assert.equal((await saved(p)).length,rows.length);
  assert.deepEqual(p.errors,[]);console.log("PASS manual label without provider/catalog, 4,5 preserved, 40 g→100 kcal, same stable ID after cold reload and explicit amendment");
 }finally{await c.close();}
}
async function privacyAndIsolation(){
 const [p,c]=await setup({theme:"dark",key:true,inputVoice:"keyboard"});
 try{
  await voice(p,1);const before=await saved(p);await send(p,"сколько калорий осталось");
  const a=await archive(p);assert.ok(a.meals.lunch.rows.some(r=>r.text==="сколько калорий осталось"));
  await p.evaluate(()=>{RationChatSession.add(askDay,addMeal,"me","Пароль тестовый SUPPOSED_SECRET_0000000");RationChatSession.add(askDay,addMeal,"me","https://secrets.example.test");});
  const t=JSON.stringify(await archive(p));assert.ok(!/Пароль|SUPPOSED|secrets\.example|fixture_gemini/.test(t));
  await p.reload();await voice(p,0);assert.equal(await p.locator("#askConversation .msg").count(),0);
  await tap(p,"#askClose");await voice(p,1);await p.locator("#rChatRestored:visible").waitFor();
  assert.ok(await p.getByText("сколько калорий осталось",{exact:true}).count());
  await p.evaluate(()=>{window.lastPrompt="";GeminiAI.json=async prompt=>{window.lastPrompt=prompt;return {reply:"Синтетический ответ.",actions:[]};};});
  await send(p,"Какой список ингредиентов нужен для супа?");
  await p.getByText("Синтетический ответ.",{exact:true}).waitFor();
  assert.match(await p.evaluate(()=>window.lastPrompt),/Предыдущие сообщения: \[\]/);
  assert.doesNotMatch(await p.evaluate(()=>window.lastPrompt),/сколько калорий осталось|SUPPOSED_SECRET/);
  await tap(p,"#rChatClear");await tap(p,"#rChatClearCancel");assert.ok(await p.getByText("сколько калорий осталось",{exact:true}).count());
  await tap(p,"#rChatClear");await tap(p,"#rChatClearConfirm");
  assert.equal(await p.locator("#askConversation .msg").count(),0);assert.equal((await archive(p))?.meals?.lunch,undefined);
  assert.deepEqual(await saved(p),before);
  await p.reload();await voice(p,1);assert.equal(await p.locator("#askConversation .msg").count(),0);
  assert.deepEqual(p.errors,[]);console.log("PASS separated meals, local archive not in Gemini prompt, filter token/URL, cancel-clear and persisted deletion");
 }finally{await c.close();}
}
async function noStaleDraftOrRef(){
 const [p,c]=await setup({theme:"light"});
 try{
  const card=await manualEntry(p);
  assert.ok(await card.count());
  await p.reload();await voice(p,2);
  assert.equal(await p.locator("#askConversation .draft").count(),0);
  await send(p,"нет, там было 100 грамм");
  assert.equal(await p.getByRole("button",{name:"Сохранить новый вес",exact:true}).count(),0);
  await tap(p,"#askClose");const again=await manualEntry(p);
  await p.evaluate(()=>{
   const set=Storage.prototype.setItem;Storage.prototype.setItem=function(k,v){
    if(k==="tarelka-v1")throw new DOMException("Test quota","QuotaExceededError");return set.call(this,k,v);
   };window.restoreStorage=()=>Storage.prototype.setItem=set;
  });
  const before=await saved(p);
  await again.getByRole("button",{name:"Записать в дневник",exact:true}).tap();
  await p.getByText("Не удалось сохранить. Освободи место и попробуй снова.",{exact:true}).waitFor();
  assert.deepEqual(await saved(p),before);assert.deepEqual((await archive(p)).meals.dinner.refs,[]);
  await p.evaluate(()=>restoreStorage());
  await again.getByRole("button",{name:"Записать в дневник",exact:true}).tap();
  await tap(p,"#askClose");await p.getByRole("button",{name:/^Этикетка тест/}).first().tap();
  await tap(p,"#eDel");await tap(p,"#eDel");await p.reload();await voice(p,2);
  await send(p,"нет, там было 100 грамм");
  assert.equal(await p.getByRole("button",{name:"Сохранить новый вес",exact:true}).count(),0);
  assert.deepEqual(await saved(p),before);
  assert.deepEqual(p.errors,[]);console.log("PASS no stale draft/action after reload, storage failure stays unconfirmed, deleted referenced row cannot be amended");
 }finally{await c.close();}
}
async function expiry(){
 const [p,c]=await setup({theme:"dark"});
 try{
  await voice(p,0);await send(p,"сколько калорий осталось");
  assert.ok((await archive(p))?.meals?.breakfast?.rows?.length);
  await p.clock.setFixedTime(new Date(date(1)+"T13:00:00"));
  await p.reload();await voice(p,0);
  assert.equal(await p.locator("#askConversation .msg").count(),0);
  assert.equal(await archive(p),null);
  await tap(p,"#askClose");await backDay(p);await voice(p,0);
  assert.equal(await p.locator("#askConversation .msg").count(),0);
  assert.deepEqual(p.errors,[]);console.log("PASS archive expires on local date change and does not appear on the past day");
 }finally{await c.close();}
}
async function explicitMemory(){
 const [p,c]=await setup({theme:"dark",key:true,inputVoice:"keyboard"});
 try{
  const memo="Обычный творог для теста: 5%.";
  await p.evaluate(memo=>{GeminiAI.json=async()=>({reply:"Можно добавить заметку.",actions:[{type:"remember",note:memo},{type:"remember",note:memo}]});},memo);
  await tap(p,"#rComposeOpen");
  await p.locator("#askText").fill("Предложи короткое правило для моих завтраков");
  await tap(p,"#sendBtn");
  const cards=p.getByRole("group",{name:"Предложение для памяти"});
  await cards.getByText(memo,{exact:true}).waitFor();assert.equal(await cards.count(),1);
  assert.deepEqual((await diary(p)).memory?.list||[],[]);
  await cards.getByRole("button",{name:"Не сейчас",exact:true}).tap();
  assert.deepEqual((await diary(p)).memory?.list||[],[]);
  await send(p,"Предложи снова правило для завтраков");
  const latest=cards.last();await latest.getByText(memo,{exact:true}).waitFor();
  await latest.getByRole("button",{name:"Запомнить",exact:true}).evaluate(b=>{b.click();b.click();b.click();});
  assert.deepEqual((await diary(p)).memory.list,[memo]);
  await tap(p,"#askClose");
  await p.evaluate(()=>{GeminiAI.json=async()=>({reply:"Сверь этикетку.",labelDetected:true,actions:[{type:"label",name:"Тестовый сыр",per100:{kcal:250,p:20,f:18,c:1}}]});});
  await meal(p,0);await tap(p,"#rComposeCam");
  const chooser=p.waitForEvent("filechooser");await tap(p,"#rPhotoGallery");
  await (await chooser).setFiles({name:"synthetic-label.png",mimeType:"image/png",buffer:png});
  await p.locator("#askThumbs img").waitFor();await send(p,"150 г");await visibleDraft(p).getByText(/375 ккал/).first().waitFor();
  await visibleDraft(p).getByRole("textbox",{name:"Граммы: Тестовый сыр"}).fill("200");
  await visibleDraft(p).getByRole("button",{name:"Записать в дневник",exact:true}).tap();
  const proposal=cards.last();await proposal.getByText(/Уточнённая порция.*200 г/).waitFor();
  assert.deepEqual((await diary(p)).memory.list,[memo]);
  await proposal.getByRole("button",{name:"Не сейчас",exact:true}).tap();
  assert.deepEqual((await diary(p)).memory.list,[memo]);assert.deepEqual(p.errors,[]);
  console.log("PASS exact offered memory; no write on suggestion, decline or photo correction; approve once on triple tap");
 }finally{await c.close();}
}
(async()=>{
 await new Promise(r=>server.listen(0,"127.0.0.1",r));url="http://127.0.0.1:"+server.address().port+"/ration/ration-iphone/";
 browser=engine==="webkit"?await webkit.launch({executablePath:process.env.WEBKIT_PATH}):await chromium.launch({executablePath:process.env.CHROMIUM_PATH,args:["--no-sandbox","--disable-dev-shm-usage"]});
 try{for(const t of [continuousLabel,privacyAndIsolation,noStaleDraftOrRef,expiry,explicitMemory])try{await t();}catch(e){console.error(e);process.exitCode=1;}}finally{await browser.close();server.close()}
})().catch(e=>{console.error(e);server.close();process.exitCode=1;});
