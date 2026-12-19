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
async function setup({theme="light",width=390,height=844,key=false,groq=false,data=seed}={}){
 const ctx=await browser.newContext({...devices["iPhone 13"],defaultBrowserType:undefined,viewport:{width,height},screen:{width,height},colorScheme:theme,serviceWorkers:"block",reducedMotion:"reduce",acceptDownloads:true});
 const p=await ctx.newPage();p.setDefaultTimeout(7500);p.errors=[];
 p.on("pageerror",e=>p.errors.push(String(e)));
 p.on("request",r=>{if(!r.url().startsWith(url.split("/ration/")[0]+"/")&&!r.url().startsWith("data:"))p.errors.push("external "+r.url())});
 await ctx.route("**/*",route=>route.request().url().startsWith(url.split("/ration/")[0]+"/")?route.continue():route.abort());
 await ctx.addInitScript(({seed,key,width,height,groq})=>{
  if(!localStorage.getItem("tarelka-v1"))localStorage.setItem("tarelka-v1",JSON.stringify(seed));
  localStorage.setItem("ration-voice3",key?"apple":"keyboard");
  window.cameraRequests=0;
  Object.defineProperty(navigator,"canShare",{configurable:true,value:()=>false});
  Object.defineProperty(navigator,"mediaDevices",{configurable:true,value:{getUserMedia:async()=>{++window.cameraRequests;throw new DOMException("Test permission denied","NotAllowedError");}}});
  const vv=new EventTarget();
  Object.assign(vv,{height,width,offsetTop:0,offsetLeft:0,scale:1});
  Object.defineProperty(window,"visualViewport",{value:vv,configurable:true});
  window.vv=(h,o=0)=>{vv.height=h;vv.offsetTop=o;vv.dispatchEvent(new Event("resize"));vv.dispatchEvent(new Event("scroll"));};
  if(key)localStorage.setItem("tarelka-gemini","fixture_gemini_not_real_000000");if(groq)localStorage.setItem("ration-groq","fixture_groq_not_real_000000");
  const f=window.fetch.bind(window);window.fetch=(i,o)=>new URL(i instanceof Request?i.url:i,location.href).origin===location.origin?f(i,o):Promise.reject(new Error("Blocked external test request"));
  window.mockSpeech="150 грамм"; window.mockCalls=0;
  window.SpeechRecognition=class{start(){this.onstart?.();setTimeout(()=>this.onresult?.({results:[[{transcript:window.mockSpeech}]]}),15)}stop(){setTimeout(()=>this.onend?.(),0)}abort(){}};
 },{seed:data,key,width,height,groq});
 await p.goto(url);await p.locator("[data-meal]").first().waitFor();
 await p.evaluate(()=>{GeminiAI.groqText=async()=>{++window.mockCalls;throw new Error("Unplanned provider call");};});
 return [p,ctx];
}


const waitOpen=(p,id)=>p.locator(id+"[open]").waitFor();
const same=(p,day=date())=>saved(p,day);
const proof=process.env.SHOTS;
async function saveScreenshot(p,name){
 if(!proof||engine!=="chromium")return;
 await p.screenshot({path:path.join(proof,name+".png"),scale:"css",animations:"disabled"});
}
async function inspect(p,id,min=44){
 const b=await p.locator(id).boundingBox(), size=await p.evaluate(()=>({w:innerWidth,h:innerHeight}));
 assert.ok(b&&b.width>=min&&b.height>=min&&b.x>=-1&&b.x+b.width<=size.w+1,JSON.stringify({id,b,size}));
}
async function noGreen(p,id){
 const css=await p.locator(id).evaluateAll(a=>a.filter(n=>!!n.getClientRects().length).map(n=>{
    const x=getComputedStyle(n);return [n.id||n.textContent.slice(0,40),x.color,x.backgroundColor,x.backgroundImage,x.outlineColor];
 }));
 assert.ok(css.length,"eligible controls in "+id);
 for(const row of css){
   const hues=row.slice(1).flatMap(s=>[...s.matchAll(/rgba?\(\s*(\d+),\s*(\d+),\s*(\d+)/g)]);
   assert.ok(!hues.some(([,r,g,b])=>+g>70&&+g>+r*1.14&&+g>+b*1.12),JSON.stringify(row));
 }
}
async function settings(){
 const [p,c]=await setup({theme:"dark"});
 try{
  await tap(p,"#navGear");await waitOpen(p,"#setDlg");
  assert.equal(await p.locator("#setTitle").innerText(),"Профиль");
  await tap(p,"#navGoal");await waitOpen(p,"#goalDlg");
  await inspect(p,"#gClose");await inspect(p,"#gSave");await noGreen(p,"#gSave,#gUse,#presets button");
  await p.locator("#gKcal").fill("1199");await tap(p,"#gSave");await p.getByText("Укажи калории от 1200 до 6000.",{exact:true}).waitFor();
  await p.locator("#gKcal").fill("2850");await saveScreenshot(p,"v76-dark-goals");
  await tap(p,"#gSave");assert.equal(await p.evaluate(()=>JSON.parse(localStorage.getItem("tarelka-v1")).goal.kcal),2850);
  await tap(p,"#navTheme");await p.locator("#set-theme:visible").waitFor();
  await noGreen(p,"#set-theme button");
  await tap(p,'[data-theme-pick="light"]');assert.equal(await p.evaluate(()=>document.documentElement.dataset.theme),"light");
  await noGreen(p,"#set-theme button");
  await saveScreenshot(p,"v76-light-theme");
  await tap(p,'[data-theme-pick="dark"]');assert.equal(await p.evaluate(()=>document.documentElement.dataset.theme),"dark");
  await saveScreenshot(p,"v76-dark-theme");
  await tap(p,'[data-theme-pick="auto"]');await p.emulateMedia({colorScheme:"light"});
  await p.waitForFunction(()=>getComputedStyle(document.documentElement).getPropertyValue("--r-bg").trim()==="#f5f5f7");
  await p.emulateMedia({colorScheme:"dark"});
  await tap(p,"#setBack");await tap(p,"#navApi");
  await p.locator("#set-api:visible").waitFor();
  assert.equal(await p.locator(".r-settings-top button:visible").count(),2);
  assert.equal(await p.locator(".r-settings-top #setTitle:visible").count(),1);
  await inspect(p,"#setBack");await inspect(p,"#setClose");
  await tap(p,'[data-ai-mode="fast"]');await tap(p,'[data-voice="keyboard"]');
  assert.equal(await p.evaluate(()=>GeminiAI.mode()),"fast");
  assert.equal(await p.evaluate(()=>GeminiAI.voice()),"keyboard");
  await noGreen(p,"#set-api button[aria-pressed],#set-api button.primary,#set-api a");
  await saveScreenshot(p,"v76-dark-assistant-settings");
  for(const id of ["#keyInput","#groqInput"])assert.equal(await p.locator(id).getAttribute("type"),"password");
  const advanced=p.getByText("Какие данные отправляются",{exact:true});
  await advanced.first().tap();await p.getByText(/Google получает сообщение, фото или аудио/).waitFor();
  await advanced.last().tap();await p.getByText(/Groq получает текст текущего сообщения/).waitFor();
  await tap(p,"#setBack");await tap(p,"#navMemory");await p.locator("#memInput").fill("Тестовая локальная заметка");await tap(p,"#memAdd");
  await p.getByText("Тестовая локальная заметка",{exact:true}).waitFor();
  await p.getByRole("button",{name:"Забыть: Тестовая локальная заметка",exact:true}).tap();
  await tap(p,"#setBack");await tap(p,"#navSync");await p.locator("#set-sync:visible").waitFor();
  assert.equal(await p.locator("#srvCode").getAttribute("type"),"password");
  await p.locator("#srvUrl").fill("https://example.test");await tap(p,"#srvSave");await p.getByText(/Адрес должен выглядеть/).waitFor();
  await tap(p,"#codeNew");assert.ok(await p.evaluate(()=>RationSync.config().code.length>=32&&!RationSync.config().on));
  await noGreen(p,"#set-sync button:not(.danger)");
  await tap(p,"#setBack");await tap(p,"#navProfile");await p.locator("#prName").fill("Профиль для теста");
  await p.locator("#prSex").selectOption("m");await p.locator("#prAge").fill("30");await p.locator("#prHeight").fill("180");await p.locator("#prWeight").fill("74");
  await tap(p,"#prCalc");await p.getByText(/Примерная норма/).waitFor();
  await tap(p,"#prSave");await p.getByText("Профиль сохранён.",{exact:true}).waitFor();
  await tap(p,"#setClose");assert.deepEqual(p.errors,[]);
  console.log("PASS goals validation/save, live auto/light/dark, one header, API modes/privacy, memory, Claude inactive, profile calculator/storage");
 }finally{await c.close();}
}
async function catalogAndBackup(){
 const [p,c]=await setup({theme:"dark"});
 try{
  const cur=await same(p);
  await drawer(p,"#diarySearch");await p.getByRole("heading",{name:"Продукты",exact:true}).waitFor();await saveScreenshot(p,"v76-dark-catalog");
  await noGreen(p,"#scanBtn,#photoScanBtn,#newBtn,#netBtn");
  await p.locator("#search").fill("рис варёный");await p.getByRole("button",{name:/^Рис варёный/}).first().tap();
  await waitOpen(p,"#useDlg");await noGreen(p,"#uAdd,#uEdit");await tap(p,"#uClose");
  await tap(p,"#newBtn");await waitOpen(p,"#prodDlg");await noGreen(p,"#labelBtn,#pSave");
  await saveScreenshot(p,"v76-dark-new-product");
  for(const [id,value] of [["pName","Тестовая крупа"],["pKcal","300"],["pP","9"],["pF","3"],["pC","60"]])await p.locator("#"+id).fill(value);
  await tap(p,"#pSave");await waitOpen(p,"#useDlg");await p.locator("#uG").fill("75");await p.locator("#uMeal").selectOption("dinner");
  await tap(p,"#uAdd");await p.locator("#meals .log-name",{hasText:"Тестовая крупа"}).waitFor();
  assert.deepEqual((await same(p)).slice(-1).map(x=>[x.name,x.meal,x.g,x.kcal]),[["Тестовая крупа","dinner",75,225]]);
  await p.getByRole("button",{name:/Тестовая крупа/}).tap();await waitOpen(p,"#editDlg");await noGreen(p,"#eSave");
  await tap(p,"#eDel");await p.getByRole("button",{name:"Точно удалить?",exact:true}).waitFor();await tap(p,"#eClose");
  assert.equal((await same(p)).length,cur.length+1);
  await drawer(p,"#diaryHistory");await p.getByRole("heading",{name:"История",exact:true}).waitFor();
  const download=p.waitForEvent("download");await tap(p,"#exportBtn");assert.match((await download).suggestedFilename(),/^ration-/);
  const json=JSON.stringify({app:"tarelka",data:{goal:{kcal:2750,p:150,f:65,c:380}}});
  await p.locator("#importFile").setInputFiles({name:"synthetic-diary.json",mimeType:"application/json",buffer:Buffer.from(json)});
  await waitOpen(p,"#restoreDlg");await noGreen(p,"#restoreCancel,#restoreConfirm");await tap(p,"#restoreCancel");
  assert.equal((await same(p)).length,cur.length+1);
  await p.locator("#importFile").setInputFiles({name:"synthetic-diary.json",mimeType:"application/json",buffer:Buffer.from(json)});
  await waitOpen(p,"#restoreDlg");await tap(p,"#restoreConfirm");await p.getByText("Дневник восстановлен.",{exact:true}).waitFor();
  assert.equal((await same(p)).length,0);
  await drawer(p,"#rDiary");
  await tap(p,'#rQuick [data-item="date"]');await waitOpen(p,"#rDateDlg");await tap(p,"#prev");await tap(p,"#rDateClose");
  await tap(p,"#rComposeCam");await waitOpen(p,"#rPhotoDlg");await tap(p,"#rPhotoBarcode");await waitOpen(p,"#camDlg");
  await tap(p,"#camKeyboard");await p.locator("#camCode:visible").waitFor();assert.equal(await p.evaluate(()=>window.cameraRequests),1);
  await tap(p,"#camClose");assert.deepEqual(p.errors,[]);
  console.log("PASS searchable catalog, explicit create/portion/edit/delete cancel, downloadable backup and cancel/restore, dated route, photo/scanner fallback");
 }finally{await c.close();}
}
async function layout(theme,width,height){
 const [p,c]=await setup({theme,width,height});
 try{
  assert.equal(await p.evaluate(()=>document.documentElement.scrollWidth),width);
  await tap(p,"#navGear");await tap(p,"#navApi");
  for(const id of ["#setBack","#setClose","#keySave","#groqSave"])await inspect(p,id);
  assert.equal(await p.locator("#setDlg").evaluate(e=>e.scrollWidth<=e.clientWidth),true);
  await noGreen(p,"#set-api button[aria-pressed],#keySave,#groqSave");
  await tap(p,"#setClose");await tap(p,'#rQuick [data-item="goal"]');
  await waitOpen(p,"#goalDlg");await inspect(p,"#gSave");await noGreen(p,"#gSave");
  assert.equal(await p.locator("#goalDlg").evaluate(e=>e.scrollWidth<=e.clientWidth),true);
  await tap(p,"#gClose");assert.deepEqual(p.errors,[]);
  console.log("PASS layout/focus/contrast",theme,width,height);
 }finally{await c.close();}
}
async function keyboard(){
 const [p,c]=await setup({theme:"dark"});
 try{
  await meal(p,0);
  await p.locator('[data-inline-meal="breakfast"]').fill("Рис");
  await p.waitForFunction(()=>getComputedStyle(document.activeElement).outlineColor==="rgb(255, 177, 58)");
  for(const [h,o] of [[695,0],[540,24],[435,140],[630,68]]){
    await p.evaluate(([h,o])=>vv(h,o),[h,o]);
    await p.waitForFunction(()=>getComputedStyle(document.querySelector("#rDiaryCompose")).visibility==="hidden");
    assert.equal(await p.locator("#rDiaryCompose").evaluate(e=>getComputedStyle(e).pointerEvents),"none");
  }
  await p.locator('[data-inline-meal="breakfast"]').evaluate(e=>e.blur());
  await p.evaluate(()=>new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r))));
  assert.equal(await p.locator("#rDiaryCompose").evaluate(e=>getComputedStyle(e).visibility),"hidden");
  await p.evaluate(()=>vv(844));await p.waitForFunction(()=>getComputedStyle(document.querySelector("#rDiaryCompose")).visibility==="visible");
  await p.getByRole("button",{name:"В черновик: Рис варёный",exact:true}).tap();
  await p.getByRole("textbox",{name:"Граммы: Рис варёный",exact:true}).fill("45");
  await p.evaluate(()=>vv(484,110));await p.waitForFunction(()=>document.querySelector("#view-today").hasAttribute("data-inline-keyboard"));
  assert.equal(await p.locator("#rPendingNotice").evaluate(e=>getComputedStyle(e).visibility),"hidden");
  await p.evaluate(()=>document.activeElement.blur());await p.evaluate(()=>vv(844));
  await p.waitForFunction(()=>!document.querySelector("#view-today").hasAttribute("data-inline-keyboard"));
  await tap(p,"#rSaveDiary");assert.equal((await same(p)).at(-1).g,45);
  await p.locator("#rComposeText").fill("150 г риса");
  await p.evaluate(()=>vv(530,36));await p.waitForFunction(()=>document.querySelector("#rDiaryCompose").hasAttribute("data-dock-keyboard"));
  assert.equal(await p.locator("#rDiaryCompose").evaluate(e=>getComputedStyle(e).visibility),"visible");
  const b=await p.locator("#rDiaryCompose").boundingBox();assert.ok(b.y+b.height<=566);
  await p.evaluate(()=>vv(844));await p.getByRole("button",{name:"Отправить ассистенту",exact:true}).tap();await waitOpen(p,"#askSheet");
  await noGreen(p,"#askMeals button[aria-pressed=true],#askManualQuick");
  assert.deepEqual(p.errors,[]);console.log("PASS inline iOS-like visual viewport shifts, no composer overlap, pending draft intact, ordinary composer still tracks its own keyboard");
 }finally{await c.close();}
}
async function exactDecimalAndLeave(){
 const [p,c]=await setup({theme:"light",key:true});
 try {
  await p.evaluate(()=>{GeminiAI.json=async()=>({reply:"Этикетка читается.",labelDetected:true,
    actions:[{type:"label",name:"Тестовая этикетка",per100:{kcal:250,p:4.5,f:1.4,c:24.6}}]});});
  await meal(p,0);await tap(p,"#rComposeCam");
  const chooser=p.waitForEvent("filechooser");await tap(p,"#rPhotoGallery");
  await (await chooser).setFiles({name:"synthetic-label.png",mimeType:"image/png",buffer:png});
  await p.locator("#askThumbs img").waitFor();await sendReady(p);
  await p.getByText("Сколько граммов записать?",{exact:true}).waitFor();await send(p,"150 г");
  const card=visibleDraft(p);
  await card.getByText(/375 ккал/).first().waitFor();
  await card.getByText("Уточнить данные на 100 г",{exact:true}).tap();
  const raw=card.getByRole("textbox",{name:"Белки на 100 г: Тестовая этикетка",exact:true});
  assert.equal(await raw.inputValue(),"4.5");
  await raw.fill("4,5");await card.getByText(/Б 6.8/).first().waitFor();
  assert.equal((await same(p)).some(x=>x.name==="Тестовая этикетка"),false);
  await card.getByRole("button",{name:"Записать в дневник",exact:true}).tap();
  assert.deepEqual((await same(p)).slice(-1).map(x=>[x.name,x.g,x.kcal,x.p]),[["Тестовая этикетка",150,375,6.8]]);
  await tap(p,"#askClose");
  await meal(p,2);await p.getByRole("searchbox",{name:"Найти продукт: Ужин",exact:true}).fill("Рис");
  await p.getByRole("button",{name:"В черновик: Рис варёный",exact:true}).tap();
  await p.getByRole("textbox",{name:"Граммы: Рис варёный",exact:true}).fill("71,4");
  await tap(p,"#navGear");await waitOpen(p,"#rLeaveDlg");await inspect(p,"#rLeaveSave");await inspect(p,"#rLeaveCancel");
  await noGreen(p,"#rLeaveSave,#rLeaveCancel");await tap(p,"#rLeaveCancel");
  assert.equal(await p.getByRole("textbox",{name:"Граммы: Рис варёный",exact:true}).inputValue(),"71,4");
  assert.equal((await same(p)).filter(e=>e.name==="Рис варёный").length,0);
  assert.deepEqual(p.errors,[]);console.log("PASS review case 4.5 stays 4.5, explicit save at ≥44 px, cancelling exit preserves a fractional manual draft");
 }finally{await c.close();}
}
(async()=>{
 await new Promise(r=>server.listen(0,"127.0.0.1",r));url="http://127.0.0.1:"+server.address().port+"/ration/ration-iphone/";
 browser=engine==="webkit"?await webkit.launch({executablePath:process.env.WEBKIT_PATH}):await chromium.launch({executablePath:process.env.CHROMIUM_PATH,args:["--no-sandbox","--disable-dev-shm-usage"]});
 try{for(const t of [settings,catalogAndBackup,keyboard,exactDecimalAndLeave,...[["dark",390,844],["light",390,844],["light",320,568],["dark",844,390]].map(z=>()=>layout(...z))])try{await t();}catch(e){console.error(e);process.exitCode=1;}}finally{await browser.close();server.close()}
})().catch(e=>{console.error(e);server.close();process.exitCode=1;});
