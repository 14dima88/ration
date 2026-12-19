const fs=require("node:fs"),path=require("node:path"),http=require("node:http");
const assert=require("node:assert/strict");const{chromium,webkit,devices}=require("playwright");
const root=process.env.RATION_ROOT||path.join(__dirname,"..","ration-iphone"),engine=process.env.ENGINE||"chromium";
const mime={".html":"text/html; charset=utf-8",".css":"text/css",".js":"application/javascript",".png":"image/png",".webmanifest":"application/manifest+json"};
const server=http.createServer((req,res)=>{
  const u=new URL(req.url,"http://127.0.0.1"),n=path.basename(u.pathname.endsWith("/")?"index.html":u.pathname);
  try{const b=fs.readFileSync(path.join(root,n));res.setHeader("content-type",mime[path.extname(n)]||"text/plain");res.end(n==="index.html"?b.toString().replace(/<link\s+rel="(?:preconnect|dns-prefetch)"[^>]*>\s*/gi,""):b)}
  catch{res.writeHead(404).end()}
});
const frame=p=>p.evaluate(()=>new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r))));
const tap=(p,id)=>p.locator(id).tap();
const near=(a,b,s)=>assert.ok(Math.abs(a-b)<=2,JSON.stringify({a,b,s}));
let browser,origin;
async function setup({w=390,h=844,mode="apple",theme="dark",motion="no-preference"}={}){
  const c=await browser.newContext({...devices["iPhone 13"],defaultBrowserType:undefined,viewport:{width:w,height:h},screen:{width:w,height:h},colorScheme:theme,serviceWorkers:"block",reducedMotion:motion});
  const p=await c.newPage();p.setDefaultTimeout(7500);p.errors=[];
  p.on("pageerror",e=>p.errors.push(String(e)));
  await c.route("**/*",route=>route.request().url().startsWith(origin+"/")?route.continue():route.abort());
  await c.addInitScript(({w,h,mode})=>{
    localStorage.setItem("ration-voice3",mode);
    if(!localStorage.getItem("tarelka-v1"))localStorage.setItem("tarelka-v1","{}");
    const now=new Date(),date=[now.getFullYear(),String(now.getMonth()+1).padStart(2,"0"),String(now.getDate()).padStart(2,"0")].join("-");
    localStorage.setItem("ration-chat-today-v1",JSON.stringify({version:1,day:date,meals:{dinner:{rows:Array.from({length:12},(_,i)=>({role:i%2?"me":"assistant",text:"Архив "+i+". "+"Тестируем естественную прокрутку длинного списка сообщений. ".repeat(2)})),refs:[]}}}));
    const vv=new EventTarget();
    Object.assign(vv,{height:h,width:w,offsetTop:0,offsetLeft:0,scale:1});
    Object.defineProperty(window,"visualViewport",{value:vv,configurable:true});
    window.changeViewport=(height,offsetTop=0,kind="resize",width=w)=>{
      Object.assign(vv,{height,width,offsetTop});
      vv.dispatchEvent(new Event(kind));
    };
    window.speechTests=[];
    window.SpeechRecognition=class {
      start(){speechTests.push(this);queueMicrotask(()=>this.onstart?.());}
      say(t){this.onresult?.({results:[[{transcript:t}]]});}
      stop(){queueMicrotask(()=>this.onend?.());}
      abort(){queueMicrotask(()=>this.onend?.());}
    };
    window.chatAnimations=[];
    document.addEventListener("animationstart",e=>{if(e.target.id==="askSheet")window.chatAnimations.push(e.animationName);});
  },{w,h,mode});
  await p.goto(origin+"/ration/ration-iphone/");
  await tap(p,'#meals button[data-meal="dinner"]');
  return [p,c];
}

const measures=p=>p.evaluate(()=>{
  const el=id=>document.getElementById(id);
  const dock=el("rDiaryCompose"),dialog=el("askSheet"),composer=el("composer"),field=el("askText"),chat=el("chat");
  const rect=x=>{const r=x.getBoundingClientRect();return {left:r.left,top:r.top,bottom:r.bottom,width:r.width,height:r.height};};
  const vv=window.visualViewport;
  return {dock:rect(dock),dialog:rect(dialog),composer:rect(composer),field:rect(field),chat:rect(chat),chatY:chat.scrollTop,
    chatMax:chat.scrollHeight-chat.clientHeight,keyboard:dialog.hasAttribute("data-keyboard"),
    visible:getComputedStyle(dock).visibility==="visible",open:dialog.open,active:document.activeElement?.id,
    compact:dialog.hasAttribute("data-compact"),visualBottom:vv.height+vv.offsetTop,layoutHeight:document.documentElement.clientHeight,
    screenHeight:dialog.style.getPropertyValue("--ask-screen-height"),scrollY:window.scrollY,animations:window.chatAnimations.slice(),
    formPosition:getComputedStyle(composer).position,dialogPosition:getComputedStyle(dialog).position,locked:document.body.classList.contains("locked")};
});
async function viewport(p,h,top=0,kind="resize",w=390){
  await p.evaluate(([h,top,kind,w])=>changeViewport(h,top,kind,w),[h,top,kind,w]);await frame(p);
  return measures(p);
}
const sameForm=(a,b)=>{near(a.composer.top,b.composer.top,b);near(a.composer.bottom,b.composer.bottom,b);near(a.field.top,b.field.top,b);near(a.dialog.bottom,b.dialog.bottom,b);};
const originalData=p=>p.evaluate(()=>localStorage.getItem("tarelka-v1"));

async function launcher(theme,motion){
 const [p,c]=await setup({theme,motion});
 try{
  let sample=await measures(p);
  assert.equal(await p.locator("#rDiaryCompose :is(input,textarea,[contenteditable])").count(),0);
  assert.equal(await p.locator("#rDiaryCompose button:visible").count(),3);
  assert.equal(await p.locator("#rComposeOpen").innerText(),"Записать: ужин");
  await p.evaluate(()=>scrollTo(0,document.scrollingElement.scrollHeight));await frame(p);
  const before=await measures(p),data=await originalData(p);
  assert.ok(before.scrollY>100);
  await tap(p,"#rComposeOpen");
  sample=await measures(p);
  assert.ok(sample.open&&sample.locked&&!sample.visible,JSON.stringify(sample));
  assert.equal(sample.active,"askText",JSON.stringify(sample));
  assert.equal(sample.formPosition,"static",JSON.stringify(sample));
  assert.equal(sample.dialogPosition,"absolute",JSON.stringify(sample));
  assert.equal(await p.locator('[data-ask-meal="dinner"]').getAttribute("aria-pressed"),"true");
  let open=await viewport(p,540,0);
  assert.ok(open.keyboard&&open.screenHeight==="540px"&&open.composer.bottom<=540,JSON.stringify(open));
  for (const [h,top] of [[540,94],[463,23],[585,176],[540,41]]){
    const scrolled=await viewport(p,h,top,"scroll");
    sameForm(open,scrolled);
    near(scrolled.scrollY,open.scrollY,scrolled);
  }
  await p.locator("#askText").fill("Рис варёный 150 г");
  await p.locator("#askText").press("Enter");
  await p.locator("#chat").getByText(/195 ккал/).first().waitFor();
  assert.equal(await originalData(p),data);
  await viewport(p,844,0);await tap(p,"#askClose");
  await p.waitForFunction(y=>Math.abs(window.scrollY-y)<3,before.scrollY);
  assert.equal(await p.locator("#askSheet[open]").count(),0);
  assert.equal(await originalData(p),data);
  assert.deepEqual(p.errors,[]);console.log("PASS diary button opens and synchronously focuses sole normal-flow editor, exact meal/typed Enter/non-write, preserves diary scroll",theme,motion);
 }finally{await c.close();}
}

async function nativeResize(){
  const [p,c]=await setup({theme:"light",motion:"reduce"});
  try{
    await tap(p,"#rComposeOpen");
    await p.setViewportSize({width:390,height:540});
    let s=await viewport(p,540,0);
    assert.ok(s.keyboard&&s.layoutHeight===540,JSON.stringify(s));
    assert.equal(s.screenHeight,"",JSON.stringify(s));
    assert.ok(s.composer.bottom<=540&&s.composer.bottom>525,JSON.stringify(s));
    await p.setViewportSize({width:390,height:844});
    s=await viewport(p,844,0);
    assert.ok(!s.keyboard&&s.screenHeight===""&&s.composer.bottom>820,JSON.stringify(s));
    assert.deepEqual(p.errors,[]);console.log("PASS actual layout viewport resize uses native/CSS geometry, never a JS height or fixed override");
  }finally{await c.close();}
}

function synthetic(p, type){
  return p.locator("#chat").evaluate((g,type)=>{
    const ev=new Event(type,{bubbles:true,cancelable:true});
    const r=g.getBoundingClientRect();
    Object.defineProperty(ev,"touches",{value:type==="touchstart"?[{clientX:r.left+16,clientY:r.top+16}]:[]});
    g.dispatchEvent(ev);
  },type);
}
async function dragHistory(config){
  const [p,c]=await setup(config);
  const {w=390,h=844}=config,kh=h===844?525:348;
  try {
    await tap(p,"#rComposeOpen");await viewport(p,kh,0,"resize",w);
    const chat=p.locator("#chat");
    assert.equal(await p.locator("#askConversation .msg").count(),12);
    await chat.evaluate(g=>g.scrollTop=70);await frame(p);
    const steady=await measures(p);
    assert.ok(steady.keyboard&&steady.chatMax>300&&steady.active==="askText",JSON.stringify(steady));
    let realDrag=false;
    const cdp=engine==="chromium"?await c.newCDPSession(p):null;
    const x=Math.round(steady.chat.left+80), y=Math.round(steady.chat.top+Math.min(60,steady.chat.height/2));
    if(cdp){
      await cdp.send("Input.dispatchTouchEvent",{type:"touchStart",touchPoints:[{x,y}]});
      realDrag=true;
    }else await synthetic(p,"touchstart");
    let shifted=await viewport(p,kh+90,22,"resize",w);sameForm(steady,shifted);
    shifted=await viewport(p,kh-52,97,"scroll",w);sameForm(steady,shifted);
    if(cdp){
      for(const delta of [15,30,58])await cdp.send("Input.dispatchTouchEvent",{type:"touchMove",touchPoints:[{x,y:y+delta}]});
      await p.waitForFunction(y=>Math.abs(document.getElementById("chat").scrollTop-y)>5,steady.chatY);
    }else await chat.evaluate(g=>g.scrollTop=145);
    shifted=await viewport(p,kh+78,9,"resize",w);sameForm(steady,shifted);
    if(cdp)await cdp.send("Input.dispatchTouchEvent",{type:"touchEnd",touchPoints:[]});
    else await synthetic(p,"touchend");
    await viewport(p,kh,0,"resize",w);
    // Opposite event order: change the offset first, then an extra height after touchcancel.
    await synthetic(p,"touchstart");
    shifted=await viewport(p,kh-39,147,"scroll",w);sameForm(steady,shifted);
    await chat.evaluate(g=>g.scrollTop=165);
    shifted=await viewport(p,kh+125,60,"resize",w);sameForm(steady,shifted);
    await synthetic(p,"touchcancel");
    shifted=await viewport(p,kh+39,19,"resize",w);sameForm(steady,shifted);
    await viewport(p,kh,0,"resize",w);
    await p.waitForTimeout(140);
    shifted=await measures(p);
    sameForm(steady,shifted);
    assert.ok(shifted.chatY!==steady.chatY&&shifted.open&&shifted.active==="askText",JSON.stringify(shifted));
    near(steady.scrollY,shifted.scrollY,shifted);
    assert.deepEqual(shifted.animations,[]);
    const shrunk=await viewport(p,218,25,"resize",w);
    assert.ok(shrunk.compact&&shrunk.chat.height>0&&shrunk.field.bottom<=218,JSON.stringify(shrunk));
    await viewport(p,h,0,"resize",w);
    assert.deepEqual(p.errors,[]);console.log("PASS opposing pan/false resize orders while touching history, it alone scrolls; settled resize and compact layout",w,h,realDrag?"real Chromium touch sequence":"WebKit DOM touch fixture");
  }finally{await c.close();}
}

async function sameDraftAndVoice(){
 const [p,c]=await setup({theme:"dark",motion:"reduce"});
 try{
  await tap(p,"#rComposeOpen");await p.locator("#askText").fill("Неотправленный текст");
  await tap(p,"#askClose");await tap(p,"#rComposeOpen");
  assert.equal(await p.locator("#askText").inputValue(),"Неотправленный текст");
  await p.locator("#askText").fill("");
  await tap(p,"#askClose");await tap(p,"#rComposeMic");
  await p.waitForFunction(()=>window.speechTests.length===1);
  assert.equal(await p.locator('[data-ask-meal="dinner"]').getAttribute("aria-pressed"),"true");
  await p.evaluate(()=>{speechTests[0].say("17 грамм сыра");speechTests[0].stop();});
  assert.equal(await p.locator("#askText").inputValue(),"17 грамм сыра");
  await tap(p,"#askClose");await tap(p,"#rComposeCam");
  await p.locator("#rPhotoDlg[open]").waitFor();
  assert.deepEqual(p.errors,[]);console.log("PASS reopened direct entry keeps unsent draft; one-tap mic and camera paths still available on selected meal");
 }finally{await c.close();}
}

(async()=>{
  await new Promise(r=>server.listen(0,"127.0.0.1",r));origin="http://127.0.0.1:"+server.address().port;
  browser=engine==="webkit"?await webkit.launch({executablePath:process.env.WEBKIT_PATH})
    :await chromium.launch({executablePath:process.env.CHROMIUM_PATH,args:["--no-sandbox","--disable-dev-shm-usage"]});
  try { for(const test of [
    ()=>launcher("dark","no-preference"),()=>launcher("light","reduce"),nativeResize,
    ()=>dragHistory({w:390,h:844,theme:"dark",motion:"no-preference"}),
    ()=>dragHistory({w:320,h:568,theme:"light",motion:"reduce"}),sameDraftAndVoice]){
    try{await test();}catch(e){console.error(e);process.exitCode=1;}
  }}finally{await browser.close();server.close();}
})().catch(e=>{console.error(e);server.close();process.exitCode=1;});
