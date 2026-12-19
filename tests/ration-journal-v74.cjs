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
async function setup({theme="light",width=390,height=844,key=false}={}){
 const ctx=await browser.newContext({...devices["iPhone 13"],defaultBrowserType:undefined,viewport:{width,height},screen:{width,height},colorScheme:theme,serviceWorkers:"block",reducedMotion:"reduce"});
 const p=await ctx.newPage();p.setDefaultTimeout(7500);p.errors=[];
 p.on("pageerror",e=>p.errors.push(String(e)));
 p.on("request",r=>{if(!r.url().startsWith(url.split("/ration/")[0]+"/")&&!r.url().startsWith("data:"))p.errors.push("external "+r.url())});
 await ctx.route("**/*",route=>route.request().url().startsWith(url.split("/ration/")[0]+"/")?route.continue():route.abort());
 await ctx.addInitScript(({seed,key,width,height})=>{
  if(!localStorage.getItem("tarelka-v1"))localStorage.setItem("tarelka-v1",JSON.stringify(seed));
  localStorage.setItem("ration-voice3",key?"apple":"keyboard");
  window.cameraRequests=0;
  Object.defineProperty(navigator,"mediaDevices",{configurable:true,value:{getUserMedia:async()=>{++window.cameraRequests;throw new DOMException("Test permission denied","NotAllowedError");}}});
  const vv=new EventTarget();
  Object.assign(vv,{height,width,offsetTop:0,offsetLeft:0,scale:1});
  Object.defineProperty(window,"visualViewport",{value:vv,configurable:true});
  window.vv=(h,o=0)=>{vv.height=h;vv.offsetTop=o;vv.dispatchEvent(new Event("resize"));vv.dispatchEvent(new Event("scroll"));};
  if(key)localStorage.setItem("tarelka-gemini","fixture_gemini_not_real_000000");
  const f=window.fetch.bind(window);window.fetch=(i,o)=>new URL(i instanceof Request?i.url:i,location.href).origin===location.origin?f(i,o):Promise.reject(new Error("Blocked external test request"));
  window.mockSpeech="150 грамм"; window.mockCalls=0;
  window.SpeechRecognition=class{start(){this.onstart?.();setTimeout(()=>this.onresult?.({results:[[{transcript:window.mockSpeech}]]}),15)}stop(){setTimeout(()=>this.onend?.(),0)}abort(){}};
 },{seed,key,width,height});
 await p.goto(url);await p.locator("[data-meal]").first().waitFor();
 return [p,ctx];
}
async function graphics(theme,width,height){
 const [p,c]=await setup({theme,width,height});
 try{
  assert.equal(await p.locator(".food-goal-card").count(),4);
  assert.equal(await p.locator(".food-goal-card .food-goal-bar").count(),4);
  assert.deepEqual(await p.locator(".food-goal-card progress").evaluateAll(a=>a.map(e=>e.value)),[460,22,13,71]);
  assert.equal(await p.evaluate(()=>document.documentElement.scrollWidth),width);
  const bound=await p.locator("#rDiaryCompose").boundingBox();
  assert.ok(bound.y>=0&&bound.y+bound.height<=height);
  assert.deepEqual(await p.locator("#rDiaryCompose button:visible,#rComposeText").evaluateAll(a=>a.map(b=>b.getBoundingClientRect().height>=44&&b.getBoundingClientRect().width>=44)),[true,true,true]);
  await tap(p,"#rMenu");await p.getByRole("navigation",{name:"Разделы"}).waitFor();
  assert.equal(await p.locator("#rDiary").getAttribute("aria-current"),"page");
  await tap(p,"#rMenuClose");
  if(process.env.SHOTS&&engine==="chromium"&&width===390)await p.screenshot({path:path.join(process.env.SHOTS,"ration-v74-"+theme+".png")});
  await voice(p,2);assert.equal(await p.locator("#askBtn,#addBtn,.diary-nav,.meal-add").count(),0);
  assert.deepEqual(p.errors,[]);console.log("PASS diary geometry/drawer/sole assistant entry",theme,width,height);
 }finally{await c.close()}
}
async function localRepeat(){
 const [p,c]=await setup({key:false});
 try{
  await voice(p,2);
  await send(p,"тот же сыр что был вчера только 17 грамм");
  const card=visibleDraft(p);await card.getByText(/51 ккал/).first().waitFor();
  assert.equal(await card.getByRole("textbox",{name:"Граммы: Сыр Гауда"}).inputValue(),"17");
  assert.equal((await saved(p)).length,2);
  await card.getByRole("button",{name:"Записать в дневник",exact:true}).tap();let rows=await saved(p);const id=rows.at(-1).id;
  assert.deepEqual([rows.at(-1).name,rows.at(-1).g,rows.at(-1).kcal,rows.at(-1).meal],["Сыр Гауда",17,51,"dinner"]);
  await send(p,"нет, там было 100 грамм");
  await p.getByRole("button",{name:"Сохранить новый вес",exact:true}).waitFor();assert.equal((await saved(p)).find(e=>e.id===id).g,17);
  await p.getByRole("button",{name:"Сохранить новый вес",exact:true}).tap();assert.equal((await saved(p)).find(e=>e.id===id).g,100);
  await p.getByRole("button",{name:"Отменить изменение",exact:true}).tap();assert.equal((await saved(p)).find(e=>e.id===id).g,17);
  await send(p,"ещё 20 грамм");await visibleDraft(p).getByText(/60 ккал/).first().waitFor();
  await visibleDraft(p).getByRole("button",{name:"Записать в дневник",exact:true}).tap();
  rows=await saved(p);assert.deepEqual(rows.slice(-2).map(e=>[e.g,e.kcal]),[[17,51],[20,60]]);
  await send(p,"убери Сыр Гауда из дневника");
  await p.getByRole("button",{name:"Сыр Гауда · 20 г",exact:true}).tap();
  assert.equal((await saved(p)).length,4);
  await p.getByRole("button",{name:"Подтвердить удаление",exact:true}).tap();assert.equal((await saved(p)).length,3);
  await p.getByRole("button",{name:"Отменить изменение",exact:true}).tap();assert.equal((await saved(p)).length,4);
  await tap(p,"#askClose");await backDay(p);await voice(p,0);
  await send(p,"обед как вчера");const history=visibleDraft(p);await history.getByRole("textbox",{name:"Граммы: Сыр Эдам"}).waitFor();
  assert.equal((await saved(p,date(-1))).length,2);
  await history.getByRole("button",{name:"Записать в дневник",exact:true}).tap();
  assert.equal((await saved(p,date(-1))).at(-1).meal,"breakfast");
  await send(p,"Рис варёный 150 г");await visibleDraft(p).getByText(/195 ккал/).first().waitFor();
  assert.deepEqual(p.errors,[]);console.log("PASS repeat selected-day anchor, 17g, saved edit+undo, extra, choose/delete/undo, whole meal, catalogue offline");
 }finally{await c.close()}
}
async function label(){
 const [p,c]=await setup({key:true,theme:"dark"});
 try{
  await p.evaluate(()=>{GeminiAI.json=async()=>{++window.mockCalls;return {reply:"КБЖУ прочитаны.",labelDetected:true,actions:[{type:"label",name:"Тестовый сыр",grams:100,per100:{kcal:250,p:20,f:18,c:1}}]};};});
  await meal(p,0);await tap(p,"#rComposeCam");await p.locator("#rPhotoDlg[open]").waitFor();
  await p.waitForFunction(()=>window.cameraRequests===1);
  assert.match(await p.locator("#rPhotoStatus").textContent(),/Нет доступа/);
  const chooserP=p.waitForEvent("filechooser");await tap(p,"#rPhotoGallery");
  const chooser=await chooserP;await chooser.setFiles({name:"fixture.png",mimeType:"image/png",buffer:png});
  await p.locator("#askThumbs img").waitFor();await tap(p,"#sendBtn");
  await p.getByText("Сколько граммов записать?",{exact:true}).waitFor();
  assert.equal(await p.getByRole("button",{name:"Записать в дневник",exact:true}).count(),0);
  await tap(p,"#micBtn");await p.waitForFunction(()=>document.querySelector("#askText").value.includes("150 грамм"));await tap(p,"#micBtn");
  await sendReady(p);await visibleDraft(p).getByText(/375 ккал/).first().waitFor();
  const details=visibleDraft(p).getByText("Уточнить данные на 100 г",{exact:true});await details.tap();assert.equal(await visibleDraft(p).getByRole("textbox",{name:"Ккал на 100 г: Тестовый сыр"}).inputValue(),"250");await details.tap();
  assert.equal(await p.evaluate(()=>window.mockCalls),1);assert.equal((await saved(p)).length,2);
  await send(p,"нет, там 200 грамм");await visibleDraft(p).getByText(/500 ккал/).first().waitFor();
  if(process.env.SHOTS&&engine==="chromium")await p.screenshot({path:path.join(process.env.SHOTS,"ration-v74-label.png")});
  await visibleDraft(p).getByRole("button",{name:"Записать в дневник",exact:true}).tap();
  assert.deepEqual((await saved(p)).slice(-1).map(e=>[e.g,e.kcal]),[[200,500]]);
  assert.equal(await p.evaluate(()=>window.mockCalls),1);
  assert.deepEqual(p.errors,[]);console.log("PASS label photo asks grams, 150g voice > 375kcal, correction >500kcal, one provider call, explicit confirmation");
 }finally{await c.close()}
}

async function integration(){
 const [p,c]=await setup({theme:"light"});
 const recipes=p.locator("#rationRecipesDlg"), wellness=p.locator("#ration-wellness");
 try{
  await backDay(p);await meal(p,2);await drawer(p,"#rRecipes");
  await recipes.getByRole("button",{name:/Новый рецепт/}).tap();
  await recipes.getByLabel("Название блюда",{exact:true}).fill("Каша Димы");
  await recipes.getByLabel("Вид блюда",{exact:true}).selectOption("raw");
  await recipes.getByRole("button",{name:/Добавить ингредиент/}).tap();
  await recipes.getByLabel("Найти в каталоге",{exact:true}).fill("рис варёный");
  await recipes.getByRole("button",{name:/Рис варёный/}).tap();
  await recipes.getByLabel("Вес в рецепте, г",{exact:true}).fill("200");
  await recipes.getByRole("button",{name:"Готово",exact:true}).tap();
  await recipes.getByRole("button",{name:"Сохранить рецепт",exact:true}).tap();
  assert.equal((await saved(p,date(-1))).length,2);
  await recipes.getByLabel("Вес порции, г",{exact:true}).fill("150");
  await recipes.getByRole("button",{name:"Записать порцию",exact:true}).tap();
  await p.locator("#rationRecipesDlg:not([open])").waitFor({state:"attached"});
  assert.deepEqual((await saved(p,date(-1))).slice(-1).map(e=>[e.name,e.meal,e.g,e.kcal]),[["Каша Димы","dinner",150,195]]);
  await voice(p,2);
  await send(p,"Каша Димы 150 г");
  await visibleDraft(p).getByText(/195 ккал/).first().waitFor();
  await visibleDraft(p).getByRole("button",{name:"Записать в дневник",exact:true}).tap();
  await send(p,"сколько калорий осталось");
  await p.getByText(/Калории, вчера: 810 из 2800 ккал\. 1990 ккал осталось/).waitFor();
  await tap(p,"#askClose");
  await drawer(p,"#diarySearch");
  await tap(p,"#catalogRecipes");await recipes.getByText("Каша Димы",{exact:true}).waitFor();
  await recipes.getByRole("button",{name:"Закрыть",exact:true}).tap();
  await drawer(p,"#rDiary");
  await water(p);
  assert.equal(await wellness.locator('input[type=date]').inputValue(),date(-1));await tap(p,'#ration-wellness [data-rw=water250]');
  await wellness.getByText("Добавлено: 250 мл.",{exact:true}).waitFor();
  await tap(p,'#ration-wellness [data-tab=measure]');
  await wellness.locator('form[data-form=measure] [name=v]').fill("74,5");
  await wellness.locator('form[data-form=measure] button[type=submit]').tap();
  await tap(p,'#ration-wellness [data-tab=workout]');
  await wellness.locator('form[data-form=workout] [name=title]').fill("Тестовая прогулка");
  await wellness.locator('form[data-form=workout] [name=min]').fill("20");
  await wellness.locator('form[data-form=workout] button[type=submit]').tap();
  await tap(p,'#ration-wellness [data-tab=stats]');
  await wellness.getByText(/Дней с записями: 2 из 7/).waitFor();
  await wellness.getByText(/545 ккал/).first().waitFor();
  await tap(p,'#ration-wellness [data-rw=period30]');
  await wellness.getByText(/Дней с записями: 2 из 30/).waitFor();
  const model=await p.evaluate(()=>({journal:RationWellness.snapshot(),meal:JSON.parse(localStorage.getItem("tarelka-v1"))}));
  assert.deepEqual(model.journal.entries.map(x=>x.kind).sort(),["measure","water","workout"]);
  assert.ok(Array.isArray(model.meal.recipes.list));
  assert.ok(!Object.values(model.meal).some(v=>v?.entries?.some(x=>x.kind==="water")));
  await tap(p,'#ration-wellness [data-rw=close]');
  await p.reload();assert.equal((await saved(p,date(-1))).length,4);
  await backDay(p);await water(p);
  await wellness.getByText("250 мл",{exact:true}).first().waitFor();
  assert.deepEqual(p.errors,[]);console.log("PASS integrated drawer recipe, exact AI recipe/selected day, local totals, wellness date/water/weight/training/7&30/stores/reload");
 }finally{await c.close()}
}
async function routes(){
 const [p,c]=await setup({theme:"dark"});
 try{
  await backDay(p);await meal(p,2);
  const old=await saved(p,date(-1)), before=await saved(p);
  await p.getByRole("searchbox",{name:"Найти продукт: Ужин",exact:true}).fill("рис варёный");
  const add=p.getByRole("button",{name:"В черновик: Рис варёный",exact:true});
  await add.tap();assert.equal(await p.getByRole("button",{name:"Уже в черновике: Рис варёный",exact:true}).isDisabled(),true);
  const grams=p.getByRole("textbox",{name:"Граммы: Рис варёный",exact:true});
  assert.equal(await grams.inputValue(),"100");
  assert.equal(await grams.evaluate(e=>document.activeElement===e&&e.selectionStart===0),true);
  await grams.fill("150");
  assert.match(await p.locator(".r-inline-rows").textContent(),/195 ккал/);
  assert.deepEqual(await saved(p,date(-1)),old);
  await tap(p,"#rPendingJump");assert.deepEqual(await saved(p,date(-1)),old);
  await tap(p,"#rSaveDiary");
  assert.deepEqual((await saved(p,date(-1))).slice(-1).map(e=>[e.name,e.meal,e.kcal]),[["Рис варёный","dinner",195]]);
  assert.deepEqual(await saved(p),before);assert.equal((await saved(p,date(-1))).length,old.length+1);
  await p.getByRole("button",{name:"Создать продукт: Ужин",exact:true}).tap();
  await p.locator("#pName").fill("Тест фасоли");for(const [id,x] of [["pKcal","95"],["pP","7"],["pF","1"],["pC","14"]])await p.locator("#"+id).fill(x);
  await tap(p,"#pSave");assert.equal(await p.locator("#uMeal").inputValue(),"dinner");
  assert.equal((await saved(p,date(-1))).length,old.length+1);await tap(p,"#uClose");
  await drawer(p,"#rTheme");await tap(p,'[data-theme-pick="light"]');assert.equal(await p.evaluate(()=>document.documentElement.dataset.theme),"light");
  await tap(p,"#setClose");await tap(p,"#navGear");await tap(p,"#navProfile");await p.locator("#prName").fill("Тест");await tap(p,"#prSave");await tap(p,"#setBack");
  assert.equal(await p.locator("#navProfileSub").innerText(),"Тест");await tap(p,"#setClose");
  await tap(p,"#rComposeCam");await p.locator("#rPhotoDlg[open]").waitFor();
  assert.equal(await p.evaluate(()=>window.cameraRequests),0);
  await tap(p,"#rPhotoTake");await p.locator("#rManualFacts[open]").waitFor();await tap(p,"#rManualClose");await tap(p,"#askClose");
  await tap(p,"#rComposeCam");await tap(p,"#rPhotoBarcode");await p.locator("#camDlg[open]").waitFor();await tap(p,"#camKeyboard");
  await p.waitForFunction(()=>window.cameraRequests===1);
  assert.match(await p.locator("#catalogContext").innerText(),/Ужин, вчера/);
  assert.deepEqual(await saved(p),before);
  await tap(p,"#camClose");await p.reload();
  assert.equal(await p.evaluate(()=>document.documentElement.dataset.theme),"light");
  assert.deepEqual(await saved(p),before);
  assert.deepEqual(p.errors,[]);console.log("PASS real inline search/create date+meal; profile/theme; camera denied/manual with one request; no incidental diary write");
 }finally{await c.close()}
}
async function dockKeyboard(){
 const [p,c]=await setup({theme:"dark"});
 try{
  await meal(p,2);
  const field=p.getByRole("textbox",{name:"Написать ассистенту",exact:true});
  await field.fill("Рис варёный 150 г");
  assert.equal(await p.locator("#askSheet[open]").count(),0);
  const before=await saved(p);
  for(const [h,o] of [[660,0],[644,6],[490,0],[650,3],[844,0]]){
   await p.evaluate(([h,o])=>vv(h,o),[h,o]);await p.waitForTimeout(35);
   const b=await p.locator("#rDiaryCompose").boundingBox();
   assert.ok(b.y+b.height<=h+o+1,JSON.stringify({b,h,o}));
   assert.equal(await field.evaluate(e=>document.activeElement===e),true);
  }
  await tap(p,"#rComposeSend");await visibleDraft(p).getByText(/195 ккал/).first().waitFor();
  assert.deepEqual(await saved(p),before);
  await tap(p,"#askClose");await tap(p,"#rComposeMic");
  assert.equal(await p.locator("#askText").evaluate(e=>e===document.activeElement),true);
  await text(p,"проверяю клавиатуру");
  for(const [h,o] of [[720,0],[644,6],[490,0],[630,3]]){
    await p.evaluate(([h,o])=>vv(h,o),[h,o]);await p.waitForTimeout(35);
    const b=await p.locator("#sendBtn").boundingBox();
    assert.ok(b && b.y+b.height<=h+o+1,JSON.stringify({b,h,o}));
  }
  await tap(p,"#askKeyboardDown");await p.evaluate(()=>vv(844));await tap(p,"#askClose");
  assert.deepEqual(await saved(p),before);
  assert.deepEqual(p.errors,[]);console.log("PASS text before opening chat; seven keyboard transitions and visible send; no implied write");
 }finally{await c.close();}
}
async function leavingAndRepeat(){
 const [p,c]=await setup({theme:"light"});
 try{
  await meal(p,2);
  const q=p.getByRole("searchbox",{name:"Найти продукт: Ужин",exact:true});
  const initial=await saved(p);
  const stage=async()=>{await q.fill("рис варёный");await p.getByRole("button",{name:"В черновик: Рис варёный",exact:true}).tap();};
  await stage();await tap(p,"#navGear");await p.locator("#rLeaveDlg[open]").waitFor();await tap(p,"#rLeaveCancel");
  assert.equal(await p.locator(".r-inline-unsaved:visible").count(),1);assert.deepEqual(await saved(p),initial);
  await tap(p,"#navGear");await tap(p,"#rLeaveDiscard");await p.locator("#setDlg[open]").waitFor();await tap(p,"#setClose");
  assert.equal(await p.locator(".r-inline-unsaved:visible").count(),0);assert.deepEqual(await saved(p),initial);
  await stage();await p.getByRole("textbox",{name:"Граммы: Рис варёный"}).fill("abc");
  await tap(p,"#navGear");await tap(p,"#rLeaveSave");assert.match(await p.locator("#rLeaveStatus").textContent(),/Не сохранилось/);
  await tap(p,"#rLeaveCancel");await p.getByRole("textbox",{name:"Граммы: Рис варёный"}).fill("17,5");
  await tap(p,"#navGear");await tap(p,"#rLeaveSave");await p.locator("#setDlg[open]").waitFor();await tap(p,"#setClose");
  assert.deepEqual((await saved(p)).slice(-1).map(x=>[x.name,x.g,x.meal]),[["Рис варёный",17.5,"dinner"]]);
  await meal(p,1);const previous=await saved(p,date(-1)), current=await saved(p);
  await p.getByRole("button",{name:"Повторить: Обед с предыдущего дня",exact:true}).tap();
  await visibleDraft(p).getByRole("textbox",{name:"Граммы: Сыр Гауда"}).waitFor();
  assert.deepEqual(await saved(p),current);assert.equal(await p.evaluate(()=>window.mockCalls),0);
  await visibleDraft(p).getByRole("button",{name:"Записать в дневник",exact:true}).tap();
  assert.equal((await saved(p)).length,current.length+previous.length);
  assert.deepEqual(await saved(p,date(-1)),previous);
  assert.deepEqual(p.errors,[]);console.log("PASS cancel/discard/save unsaved rows; invalid and fractional portions; one-click previous meal remains explicit and local");
 }finally{await c.close()}
}
async function repeatVoiceAndLateCamera(){
 const [p,c]=await setup({theme:"dark",key:true});
 try {
  await p.evaluate(()=>{window.mockSpeech="150 грамм";});
  await tap(p,"#rComposeMic");
  for(let n=0;n<4;n++){
    await p.waitForFunction(()=>document.querySelector("#askText").value.includes("150 грамм"));
    await tap(p,"#micBtn");await p.locator("#sendBtn:visible").waitFor();
    assert.equal(await p.locator("#askText").inputValue(),"150 грамм");
    if(n<3){await p.locator("#askText").fill("");await tap(p,"#micBtn");}
  }
  await tap(p,"#askClose");
  await p.evaluate(()=>{
    window.stops=0;window.cameraRequests=0;
    navigator.mediaDevices.getUserMedia=()=>new Promise(resolve=>{++window.cameraRequests;window.resolveCamera=()=>resolve({getTracks:()=>[{stop:()=>++window.stops}]});});
  });
  await tap(p,"#rComposeCam");await p.waitForFunction(()=>window.cameraRequests===1);
  await tap(p,"#rPhotoClose");await p.evaluate(()=>window.resolveCamera());
  await p.waitForFunction(()=>window.stops===1);
  assert.equal(await p.locator("#rPhotoDlg[open]").count(),0);
  assert.equal(await p.locator("#rPhotoVideo").evaluate(e=>e.srcObject),null);
  assert.deepEqual(p.errors,[]);console.log("PASS four repeat dictations and late camera permission after close stops tracks");
 }finally{await c.close();}
}
(async()=>{
 await new Promise(r=>server.listen(0,"127.0.0.1",r));url="http://127.0.0.1:"+server.address().port+"/ration/ration-iphone/";
 browser=engine==="webkit"?await webkit.launch({executablePath:process.env.WEBKIT_PATH}):await chromium.launch({executablePath:process.env.CHROMIUM_PATH,args:["--no-sandbox","--disable-dev-shm-usage"]});
 const run=async f=>{try{await f()}catch(e){console.error(e);process.exitCode=1;}};
 try{for(const dims of [["light",390,844],["dark",390,844],["light",320,568],["dark",844,390]])await run(()=>graphics(...dims));
 await run(localRepeat);await run(label);await run(integration);await run(routes);await run(dockKeyboard);await run(leavingAndRepeat);await run(repeatVoiceAndLateCamera);}finally{await browser.close();server.close()}
})().catch(e=>{console.error(e);server.close();process.exitCode=1;});
