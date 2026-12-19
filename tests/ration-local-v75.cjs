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
 const ctx=await browser.newContext({...devices["iPhone 13"],defaultBrowserType:undefined,viewport:{width,height},screen:{width,height},colorScheme:theme,serviceWorkers:"block",reducedMotion:"reduce"});
 const p=await ctx.newPage();p.setDefaultTimeout(7500);p.errors=[];
 p.on("pageerror",e=>p.errors.push(String(e)));
 p.on("request",r=>{if(!r.url().startsWith(url.split("/ration/")[0]+"/")&&!r.url().startsWith("data:"))p.errors.push("external "+r.url())});
 await ctx.route("**/*",route=>route.request().url().startsWith(url.split("/ration/")[0]+"/")?route.continue():route.abort());
 await ctx.addInitScript(({seed,key,width,height,groq})=>{
  if(!localStorage.getItem("tarelka-v1"))localStorage.setItem("tarelka-v1",JSON.stringify(seed));
  localStorage.setItem("ration-voice3",key?"apple":"keyboard");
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
 },{seed:data,key,width,height,groq});
 await p.goto(url);await p.locator("[data-meal]").first().waitFor();
 await p.evaluate(()=>{GeminiAI.groqText=async()=>{++window.mockCalls;throw new Error("Unplanned provider call");};});
 return [p,ctx];
}

const exactDaySeed={
 ["d-"+date()]:{items:[food("t1","Рис варёный","snack",80,104,2.2,.2,22.4)]},
 ["d-"+date(-1)]:{items:[food("y0","Рис басмати","lunch",60,72,2,.4,14),food("y1","Рис варёный","snack",100,130,2.7,.3,28),food("y2","Яблоко","snack",180,93,.5,.4,24)]},
 ["d-"+date(-2)]:{items:[food("b1","Рис варёный","snack",155,202,4,1,43)]}
};
const confirm=p=>p.getByRole("button",{name:"Подтвердить удвоение",exact:true});
async function named(){
 const [p,c]=await setup({theme:"dark",groq:true,data:exactDaySeed});
 try{
  const cur=await saved(p), prev=await saved(p,date(-1)), older=await saved(p,date(-2));
  await backDay(p);await voice(p,3);
  await send(p,"перенеси рис с перекуса на обед");
  const button=p.getByRole("button",{name:"Подтвердить перенос",exact:true});
  await button.waitFor();assert.deepEqual(await saved(p,date(-1)),prev);
  await button.evaluate(b=>{b.click();b.click();b.click()});
  let rows=await saved(p,date(-1));assert.deepEqual(rows.map(x=>[x.id,x.meal,x.g,x.kcal]),[["y0","lunch",60,72],["y1","lunch",100,130],["y2","snack",180,93]]);
  await send(p,"увеличь порцию риса вдвое на обед");
  await p.getByRole("button",{name:"Рис варёный · 100 г · Обед · дневник",exact:true}).tap();
  const first=confirm(p).first();await first.waitFor();
  await send(p,"увеличь порцию риса варёный вдвое");
  const second=confirm(p).last();await second.waitFor();
  assert.equal(await confirm(p).count(),2);
  assert.deepEqual(await saved(p,date(-1)),rows);
  await second.evaluate(b=>{b.click();b.click();b.click()});
  let changed=await saved(p,date(-1));
  assert.deepEqual(changed.map(x=>[x.id,x.meal,x.g,x.kcal,x.p]),[["y0","lunch",60,72,2],["y1","lunch",200,260,5.4],["y2","snack",180,93,.5]]);
  await first.tap();await p.getByText("Запись уже изменилась. Открой её и повтори.",{exact:true}).waitFor();assert.deepEqual(await saved(p,date(-1)),changed);
  const undo=p.getByRole("button",{name:"Отменить изменение",exact:true});
  await undo.last().tap();assert.deepEqual(await saved(p,date(-1)),rows);
  await undo.first().tap();assert.deepEqual(await saved(p,date(-1)),prev);
  await send(p,"перенеси рис с перекуса на обед завтра");
  await p.getByText(/Перейди на дату записи/).waitFor();
  await send(p,"перенеси рис с перекуса на обед");
  const cancel=p.getByRole("button",{name:"Не менять",exact:true}).last();
  await cancel.tap();assert.deepEqual(await saved(p,date(-1)),prev);
  assert.deepEqual(await saved(p),cur);assert.deepEqual(await saved(p,date(-2)),older);
  assert.equal(await p.evaluate(()=>window.mockCalls),0);assert.deepEqual(p.errors,[]);
  console.log("PASS selected-day move/double, ambiguity, same ID and exact macros, stale and double-confirm, undo/cancel, explicit other date blocked, no provider");
 }finally{await c.close();}
}
async function draftsAndPriority(){
 const data={...exactDaySeed,catalog:{items:[{id:"rice-own",name:"Рис варёный",p:40,f:6,c:70,kcal:525,portion:300,code:"4006381333931"}]}};
 const [p,c]=await setup({data});
 try{
  await voice(p,3);
  await send(p,"150 г риса варёный");await visibleDraft(p).getByText(/195 ккал/).first().waitFor();
  await send(p,"удвой порцию риса");
  await p.getByRole("button",{name:"Рис варёный · 150 г · Перекус · черновик",exact:true}).tap();
  await visibleDraft(p).getByText(/390 ккал/).first().waitFor();
  assert.deepEqual(await saved(p),exactDaySeed["d-"+date()].items);
  await send(p,"перенеси рис в черновике с перекуса на обед");
  const card=visibleDraft(p);
  assert.equal(await card.getByLabel("Приём пищи для этой еды").inputValue(),"lunch");
  await card.getByRole("button",{name:"Не записывать",exact:true}).tap();
  await send(p,"Рис 30 г");
  await p.getByText("Нашёл несколько вариантов. Выбери нужный:",{exact:true}).last().waitFor();
  const recent=p.getByRole("button",{name:/^Рис варёный · 130 ккал \/ 100 г · недавнее$/});
  assert.equal(await recent.count(),1);
  assert.ok(await p.getByRole("button",{name:/^(?:Рис белый, сухой|Рисовый хлебец|Рис басмати) · /}).count());
  await recent.tap();await visibleDraft(p).getByText(/39 ккал/).first().waitFor();
  assert.deepEqual(await saved(p),exactDaySeed["d-"+date()].items);
  assert.deepEqual(p.errors,[]);
  console.log("PASS named draft vs diary choice, local catalog precedence and specific answer, different generic matches not guessed");
 }finally{await c.close();}
}
async function gramsAndBarcode(){
 const data={...exactDaySeed,catalog:{items:[{id:"rice-own",name:"Рис тестовый",p:2.7,f:.3,c:28,kcal:130,portion:300,code:"4006381333931"}]}};
 const [p,c]=await setup({theme:"dark",key:true,data});
 try{
  await p.evaluate(()=>{GeminiAI.json=async()=>{++window.mockCalls;return {reply:"КБЖУ прочитаны.",labelDetected:true,actions:[{type:"label",name:"Тестовый сыр",grams:99,per100:{kcal:250,p:20,f:18,c:1}}]};};});
  const cur=await saved(p);
  await tap(p,"#rComposeOpen");await p.locator("#askText").fill("40");await tap(p,"#sendBtn");
  await p.getByText(/К какому продукту относится число/).waitFor();
  await tap(p,"#askClose");
  await meal(p,3);await tap(p,"#rComposeCam");const chooserP=p.waitForEvent("filechooser");
  await tap(p,"#rPhotoGallery");
  await (await chooserP).setFiles({name:"fixture.png",mimeType:"image/png",buffer:png});
  await p.locator("#askThumbs img").waitFor();await sendReady(p);
  await p.getByText("Сколько граммов записать?",{exact:true}).waitFor();
  await p.getByText("Этикетка",{exact:true}).first().waitFor();
  assert.equal(await visibleDraft(p).count(),0);
  await send(p,"-4");await p.getByText("Укажи вес от 0,1 до 20 000 г.",{exact:true}).last().waitFor();assert.equal(await visibleDraft(p).count(),0);
  await send(p,"0");assert.equal(await visibleDraft(p).count(),0);
  await send(p,"40,4");
  await visibleDraft(p).getByText(/101 ккал/).first().waitFor();
  assert.equal(await visibleDraft(p).getByRole("textbox",{name:"Граммы: Тестовый сыр",exact:true}).inputValue(),"40.4");
  assert.deepEqual(await saved(p),cur);assert.equal(await p.evaluate(()=>window.mockCalls),1);
  await visibleDraft(p).getByRole("button",{name:"Записать в дневник",exact:true}).tap();await tap(p,"#askClose");
  await tap(p,"#rComposeCam");await tap(p,"#rPhotoBarcode");await p.locator("#camDlg[open]").waitFor();
  await tap(p,"#camKeyboard");await p.locator("#camCode").fill("4006381333931");
  await p.locator("#camManual button[type=submit]").tap();
  await p.locator("#useDlg[open]").waitFor();assert.equal(await p.locator("#uG").inputValue(),"");
  assert.equal(await p.locator("#uSource").isVisible(),true);assert.match(await p.locator("#uPer").innerText(),/130 ккал/);
  const afterPhoto=await saved(p);
  await tap(p,"#uAdd");assert.deepEqual(await saved(p),afterPhoto);
  await p.locator("#uG").fill("25");assert.match(await p.locator("#uSum").innerText(),/33 ккал/);
  await p.locator("#uAdd").evaluate(b=>{b.click();b.click();b.click()});
  assert.deepEqual((await saved(p)).slice(-1).map(x=>[x.name,x.g,x.kcal,x.meal]),[["Рис тестовый",25,33,"snack"]]);
  assert.equal((await saved(p)).length,afterPhoto.length+1);assert.deepEqual(p.errors,[]);
  console.log("PASS plain grams only after local question, invalid negatives/zero, label/photo source and barcode choice blank→25 with confirmation");
 }finally{await c.close();}
}
(async()=>{
 await new Promise(r=>server.listen(0,"127.0.0.1",r));url="http://127.0.0.1:"+server.address().port+"/ration/ration-iphone/";
 browser=engine==="webkit"?await webkit.launch({executablePath:process.env.WEBKIT_PATH}):await chromium.launch({executablePath:process.env.CHROMIUM_PATH,args:["--no-sandbox","--disable-dev-shm-usage"]});
 try{for(const t of [named,draftsAndPriority,gramsAndBarcode])try{await t();}catch(e){console.error(e);process.exitCode=1;}}finally{await browser.close();server.close()}
})().catch(e=>{console.error(e);server.close();process.exitCode=1;});
