const fs=require("node:fs"),path=require("node:path"),http=require("node:http");
const assert=require("node:assert/strict");const{chromium,webkit,devices}=require("playwright");
const root=process.env.RATION_ROOT||path.join(__dirname,"..","ration-iphone"),engine=process.env.ENGINE||"chromium";
// Historical reproduction of the removed editable diary dock; use a pinned v80 RATION_ROOT.
if(fs.readFileSync(path.join(root,"index.html"),"utf8").includes('id="rComposeOpen"')){
  console.log("SKIP v80 editable dock was removed; run ration-composer-v81.cjs for the current design");
  process.exit(0);
}
const mime={".html":"text/html; charset=utf-8",".css":"text/css",".js":"application/javascript",".png":"image/png",".webmanifest":"application/manifest+json"};
const server=http.createServer((req,res)=>{
  const u=new URL(req.url,"http://127.0.0.1"),n=path.basename(u.pathname.endsWith("/")?"index.html":u.pathname);
  try{const b=fs.readFileSync(path.join(root,n));res.setHeader("content-type",mime[path.extname(n)]||"text/plain");res.end(n==="index.html"?b.toString().replace(/<link\s+rel="(?:preconnect|dns-prefetch)"[^>]*>\s*/gi,""):b)}
  catch{res.writeHead(404).end()}
});
const frame=p=>p.evaluate(()=>new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r))));
const near=(a,b,s)=>assert.ok(Math.abs(a-b)<=2,JSON.stringify({a,b,s}));
let browser,origin;
async function setup({w=390,h=844,mode="apple",theme="dark",motion="no-preference"}={}){
  const c=await browser.newContext({...devices["iPhone 13"],defaultBrowserType:undefined,viewport:{width:w,height:h},screen:{width:w,height:h},colorScheme:theme,serviceWorkers:"block",reducedMotion:motion});
  const p=await c.newPage(); p.setDefaultTimeout(7500);p.errors=[];
  p.on("pageerror",e=>p.errors.push(String(e)));
  await c.route("**/*",route=>route.request().url().startsWith(origin+"/")?route.continue():route.abort());
  await c.addInitScript(({w,h,mode})=>{
    localStorage.setItem("ration-voice3",mode);
    if(!localStorage.getItem("tarelka-v1"))localStorage.setItem("tarelka-v1","{}");
    const now=new Date(),date=[now.getFullYear(),String(now.getMonth()+1).padStart(2,"0"),String(now.getDate()).padStart(2,"0")].join("-");
    if(!localStorage.getItem("ration-chat-today-v1"))localStorage.setItem("ration-chat-today-v1",JSON.stringify({version:1,day:date,meals:{dinner:{rows:Array.from({length:12},(_,i)=>({role:i%2?"me":"assistant",text:"Тестовое сообщение "+i+". ".repeat(1)+"Рис на ужин, вес порции для проверки прокрутки. ".repeat(2)})),refs:[]}}}));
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
    document.addEventListener("animationstart",e=>{if(e.target.id==="askSheet")window.askAnimations.push(e.animationName);});
    window.askAnimations=[];
  },{w,h,mode});
  await p.goto(origin+"/ration/ration-iphone/");
  await p.locator('#meals button[data-meal="dinner"]').tap();
  return [p,c];
}
const tap=(p,id)=>p.locator(id).tap();
const geometry=p=>p.evaluate(()=>{
  const el=id=>document.getElementById(id);
  const dock=el("rDiaryCompose"),dialog=el("askSheet"),composer=el("composer"),field=el("rComposeText"),chat=el("chat");
  const rect=x=>{const r=x.getBoundingClientRect();return {left:r.left,top:r.top,bottom:r.bottom,width:r.width,height:r.height};};
  const vv=window.visualViewport;
  return {dock:rect(dock),dialog:rect(dialog),composer:rect(composer),field:rect(field),chat:rect(chat),chatY:chat.scrollTop,
    keyboard:dock.hasAttribute("data-dock-keyboard"),sheetKeyboard:dialog.hasAttribute("data-keyboard"),
    visible:getComputedStyle(dock).visibility==="visible",open:dialog.open,active:document.activeElement?.id,
    compact:dialog.hasAttribute("data-compact"),visualBottom:vv.height+vv.offsetTop,layoutHeight:document.documentElement.clientHeight,
    gap:parseFloat(getComputedStyle(dock).getPropertyValue("--r-keyboard-gap")),width:innerWidth, scrollY:window.scrollY,animations:window.askAnimations.slice()};
});
const apply=async(p,h,top=0,kind="resize",w=390)=>{
  await p.evaluate(([h,top,kind,w])=>changeViewport(h,top,kind,w),[h,top,kind,w]); await frame(p);
  return geometry(p);
};

async function diaryDock({theme,motion,w=390,h=844}){
 const [p,c]=await setup({theme,motion,w,h});
 try {
  await p.evaluate(()=>scrollTo(0,document.scrollingElement.scrollHeight));
  const initial=await geometry(p);
  await p.locator("#rComposeText").focus();
  let s=await apply(p,h-34,12,"resize",w);assert.equal(s.keyboard,false,JSON.stringify(s));near(s.dock.bottom,initial.dock.bottom,s);
  const top=Math.max(16,Math.floor(h*.12));
  for (const [height,offset,kind] of [[h-270,0,"resize"],[h-270,top,"scroll"],[h-302,top-12,"resize"],[h-302,2,"scroll"]]){
    s=await apply(p,height,offset,kind,w);
    assert.ok(s.visible && s.keyboard && s.active==="rComposeText",JSON.stringify(s));
    near(s.visualBottom-s.dock.bottom,s.gap,s);near(s.field.bottom,s.dock.bottom-1,s);
  }
  // Also exercise a truly resized layout plane, rather than only an overlay atop a fixed screen.
  if(h>650){
    await p.setViewportSize({width:w,height:h-200});
    s=await apply(p,h-284,38,"resize",w);
    assert.ok(s.layoutHeight<h,JSON.stringify(s));
    near(s.visualBottom-s.dock.bottom,s.gap,s);
    await p.locator("#rComposeText").evaluate(e=>e.blur());
    await frame(p);
    s=await geometry(p);assert.ok(s.keyboard,JSON.stringify(s));near(s.visualBottom-s.dock.bottom,s.gap,s);
    await p.setViewportSize({width:w,height:h});
  }
  await p.locator("#rComposeText").evaluate(e=>e.blur());
  s=await apply(p,h,0,"resize",w);
  assert.ok(!s.keyboard && s.visible,JSON.stringify(s));near(s.dock.bottom,initial.dock.bottom,s);
  assert.deepEqual(p.errors,[]);console.log("PASS diary field stays above the keyboard across independent viewport pans + resizes, no toolbar false positive",w,h,theme,motion);
 }finally{await c.close();}
}

async function chatScroll({motion}){
 const [p,c]=await setup({motion});
 try {
  await p.locator("#rComposeText").focus();
  await apply(p,540,48);
  await tap(p,"#rComposeMic");
  await p.locator("#askSheet[open]").waitFor();
  await p.waitForFunction(()=>window.speechTests.length===1);
  let s=await geometry(p); assert.ok(s.open&&!s.visible&&s.sheetKeyboard,JSON.stringify(s));
  await apply(p,844,0);
  await p.evaluate(()=>speechTests[0].stop());
  await p.getByText("Речь не расслышана. Попробуй ещё раз.",{exact:true}).waitFor();
  await tap(p,"#micBtn");
  await p.waitForFunction(()=>window.speechTests.length===2);
  await p.evaluate(()=>{speechTests[1].say("17 грамм сыра");speechTests[1].stop();});
  await p.waitForFunction(()=>document.querySelector("#askText").value==="17 грамм сыра");
  await p.locator("#chat").evaluate(e=>e.scrollTop=80);await frame(p);
  const initial=await geometry(p); assert.ok(initial.chatY>=50,JSON.stringify(initial));
  s=await apply(p,844,36,"scroll");
  near(initial.composer.bottom,s.composer.bottom,s);near(initial.dialog.top,s.dialog.top,s);near(initial.chatY,s.chatY,s);
  await p.locator("#askText").focus();
  s=await apply(p,545,37); assert.ok(s.sheetKeyboard,JSON.stringify(s));
  await p.locator("#chat").evaluate(e=>e.scrollTop=80);await frame(p);
  const before=await geometry(p);
  const fieldBefore=await p.locator("#askText").evaluate(e=>e.style.height);
  s=await apply(p,545,92,"scroll");
  near(s.visualBottom-s.composer.bottom,8,s);near(before.chatY,s.chatY,s);
  assert.equal(await p.locator("#askText").evaluate(e=>e.style.height),fieldBefore);
  assert.equal(await p.locator("#askText").inputValue(),"17 грамм сыра");
  s=await apply(p,215,42);
  assert.ok(s.compact && s.open && s.composer.bottom<=s.visualBottom,JSON.stringify(s));
  // Scroll or swipe starting inside a message, even near the header in the very short viewport, must not dismiss.
  await p.evaluate(()=>{
    const chat=document.querySelector("#chat"),r=chat.getBoundingClientRect(),x=r.left+10,y=r.top+4;
    for(const [type,clientY] of [["touchstart",y],["touchmove",y+125],["touchend",y+125]]){
      const e=new Event(type,{bubbles:true,cancelable:true});
      Object.defineProperty(e,"touches",{value:type==="touchend"?[]:[{clientX:x,clientY}]});
      chat.dispatchEvent(e);
    }
  });
  await p.waitForTimeout(225);s=await geometry(p);
  assert.ok(s.open && s.sheetKeyboard,JSON.stringify(s));assert.equal(s.active,"askText",JSON.stringify(s));
  await p.locator("#askText").evaluate(e=>e.blur());
  s=await apply(p,844); assert.ok(s.open&&!s.sheetKeyboard,JSON.stringify(s));
  assert.deepEqual(s.animations,[]);
  assert.equal(await p.locator("#askText").inputValue(),"17 грамм сыра");
  await tap(p,"#askClose");
  assert.ok((await geometry(p)).visible);
  assert.deepEqual(p.errors,[]);console.log("PASS keyboard→chat→two mic attempts, fixed chat composer, no pan jump/reanimation, message swipe doesn't dismiss",motion);
 }finally{await c.close();}
}

async function intentionalHandle(){
 const [p,c]=await setup({motion:"reduce"});
 try{
  await tap(p,"#rComposeMic");await apply(p,844);await p.locator("#askGrab").waitFor();
  await p.locator("#askGrab").evaluate(g=>{
    const r=g.getBoundingClientRect(),x=r.left+15,y=r.top+4;
    for(const [type,clientY] of [["touchstart",y],["touchmove",y+155],["touchend",y+155]]){
      const e=new Event(type,{bubbles:true,cancelable:true});Object.defineProperty(e,"touches",{value:type==="touchend"?[]:[{clientX:x,clientY}]});g.dispatchEvent(e);
    }
  });
  await p.locator("#askSheet[open]").waitFor({state:"detached"});
  assert.ok((await geometry(p)).visible);assert.deepEqual(p.errors,[]);
  console.log("PASS deliberate swipe from dedicated handle still closes and reduced motion doesn't animate the panel");
 }finally{await c.close();}
}

(async()=>{
  await new Promise(r=>server.listen(0,"127.0.0.1",r));origin="http://127.0.0.1:"+server.address().port;
  browser=engine==="webkit"?await webkit.launch({executablePath:process.env.WEBKIT_PATH})
    :await chromium.launch({executablePath:process.env.CHROMIUM_PATH,args:["--no-sandbox","--disable-dev-shm-usage"]});
  try { for(const test of [
    ()=>diaryDock({theme:"dark",motion:"no-preference"}),
    ()=>diaryDock({theme:"light",motion:"reduce"}),
    ()=>diaryDock({theme:"light",motion:"reduce",w:320,h:568}),
    ()=>chatScroll({motion:"no-preference"}),
    ()=>chatScroll({motion:"reduce"}),intentionalHandle]){
    try{await test();}catch(e){console.error(e);process.exitCode=1;}
  }}finally{await browser.close();server.close();}
})().catch(e=>{console.error(e);server.close();process.exitCode=1;});
