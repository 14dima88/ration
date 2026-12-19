const fs = require("node:fs"), path = require("node:path"), http = require("node:http");
const assert = require("node:assert/strict");
const { chromium, webkit, devices } = require("playwright");

const candidate = process.env.RATION_ROOT || path.join(__dirname, "..", "ration-iphone");
const baseline = process.env.BASELINE_ROOT;
const engine = process.env.ENGINE || "chromium";
const mime = {".html":"text/html; charset=utf-8",".css":"text/css",".js":"application/javascript",".png":"image/png",".webmanifest":"application/manifest+json"};
const server = http.createServer((req,res)=>{
  const u = new URL(req.url,"http://127.0.0.1");
  const root = u.pathname.startsWith("/base/") ? baseline : candidate;
  if (!root) return res.writeHead(404).end();
  const file = path.basename(u.pathname.endsWith("/") ? "index.html" : u.pathname);
  try {
    let payload = fs.readFileSync(path.join(root,file));
    if (file === "index.html") payload = payload.toString().replace(/<link\s+rel="(?:preconnect|dns-prefetch)"[^>]*>\s*/gi,"");
    res.setHeader("content-type",mime[path.extname(file)] || "text/plain");
    res.end(payload);
  } catch { res.writeHead(404).end(); }
});

const near = (a,b,info) => assert.ok(Math.abs(a-b) <= 2, JSON.stringify({a,b,info}));
const rectAtEnd = p => p.evaluate(async()=>{
  window.scrollTo({top:100000,behavior:"instant"});
  await new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r)));
  const scroll=document.scrollingElement, dock=document.querySelector("#rDiaryCompose");
  const final=document.querySelector("#well-workout").parentElement;
  const pane=final.querySelector(".r-wellness-pane:not([hidden]) button")||final.querySelector("#well-workout");
  const d=dock.getBoundingClientRect(), f=final.getBoundingClientRect(), b=pane.getBoundingClientRect();
  const vv=window.visualViewport;
  const under=document.elementFromPoint(b.x+b.width/2,b.y+b.height/2);
  return { gap:d.top-f.bottom, dockTop:d.top,dockBottom:d.bottom,dockHeight:d.height,
    lastBottom:f.bottom, hit:pane.contains(under), reachableAt:dock.contains(under)? "dock":under?.tagName,
    padding:parseFloat(getComputedStyle(document.querySelector("main")).paddingBottom),
    keyboard:dock.hasAttribute("data-dock-keyboard"), dockShown:getComputedStyle(dock).visibility==="visible",
    visibleEnd:vv.offsetTop+vv.height, scrollY:window.scrollY, maxScroll:scroll.scrollHeight-scroll.clientHeight,
    h:innerHeight,w:innerWidth,screenWidth:scroll.scrollWidth,
    keyboardGap:parseFloat(getComputedStyle(dock).getPropertyValue("--r-keyboard-gap")) };
});
let browser, origin;
async function setup({w,h,theme,standalone=false,version="new"}){
  const c=await browser.newContext({...devices["iPhone 13"],defaultBrowserType:undefined,viewport:{width:w,height:h},screen:{width:w,height:h},colorScheme:theme,serviceWorkers:"block",reducedMotion:"reduce"});
  const p=await c.newPage(); p.setDefaultTimeout(7500); p.errors=[];
  p.on("pageerror",e=>p.errors.push(String(e)));
  await c.route("**/*",async route=>{
    const u=new URL(route.request().url());
    if(u.origin!==origin) return route.abort();
    if(!standalone || !u.pathname.endsWith("/journal.css")) return route.continue();
    // Headless browsers cannot install iOS Home Screen PWAs. Simulate only the two CSS inputs
    // provided by standalone iPhone 13, keeping actual layout + scroll calculations intact.
    const response=await route.fetch();
    const sheet=(await response.text())
      .replace(/env\(safe-area-inset-bottom(?:,\s*0px)?\)/g,"34px")
      .replace("@media (display-mode:standalone)", "@media all");
    return route.fulfill({response,body:sheet});
  });
  await c.addInitScript(({w,h})=>{
    if(!localStorage.getItem("tarelka-v1")) localStorage.setItem("tarelka-v1","{}");
    const vv=new EventTarget();
    Object.assign(vv,{height:h,width:w,offsetTop:0,offsetLeft:0,scale:1});
    Object.defineProperty(window,"visualViewport",{value:vv,configurable:true});
    window.keyboardGeometry=(height,offsetTop=0)=>{
      Object.assign(vv,{height,offsetTop});
      vv.dispatchEvent(new Event("resize"));vv.dispatchEvent(new Event("scroll"));
    };
  },{w,h});
  await p.goto(origin+"/"+version+"/ration/ration-iphone/");
  await p.locator("#well-workout").waitFor();
  await p.locator('#meals button[data-meal="dinner"]').tap();
  return [p,c];
}

async function endCase(config){
  const {w,h,theme,standalone,version="new"}=config;
  const [p,c]=await setup(config);
  try {
    const collapsed=await rectAtEnd(p);
    assert.ok(collapsed.scrollY>0 && collapsed.hit, JSON.stringify(collapsed));
    near(collapsed.scrollY,collapsed.maxScroll,collapsed);
    await p.locator("#well-workout").tap();
    assert.equal(await p.locator("#well-workout").getAttribute("aria-expanded"),"true");
    const expanded=await rectAtEnd(p);
    assert.ok(expanded.scrollY>collapsed.scrollY && expanded.hit, JSON.stringify(expanded));
    near(expanded.scrollY,expanded.maxScroll,expanded);
    near(expanded.gap,collapsed.gap,expanded);
    if(version==="base" && h===844) {
      assert.ok(expanded.gap>=175,JSON.stringify(expanded));
    } else {
      assert.ok(expanded.gap>=12 && expanded.gap<=22,JSON.stringify(expanded));
      assert.ok(expanded.screenWidth<=w && expanded.dockBottom<=h,JSON.stringify(expanded));
      if(standalone) near(h-expanded.dockBottom,34,expanded);
      await p.getByRole("button",{name:"Добавить или изменить тренировку",exact:true}).tap();
      await p.locator("#ration-wellness[open]").waitFor();
    }
    assert.deepEqual(p.errors,[]);
    console.log("PASS max scroll",JSON.stringify({
      engine,version,theme,width:w,height:h,standalone:!!standalone,
      gapCollapsed:collapsed.gap,gapExpanded:expanded.gap,padding:expanded.padding,dockHeight:expanded.dockHeight
    }));
  } finally { await c.close(); }
}

async function keyboardCase(){
  const [p,c]=await setup({w:390,h:844,theme:"dark",standalone:true});
  try {
    await rectAtEnd(p);
    await p.locator("#well-workout").tap();
    const standard=await rectAtEnd(p);
    const dockInput=p.locator("#rComposeText");
    await dockInput.focus();
    await dockInput.fill("Тот же сыр, что вчера, 17 грамм");
    for(const [height,top] of [[535,0],[445,112],[602,25]]){
      await p.evaluate(([height,top])=>keyboardGeometry(height,top),[height,top]);
      await p.waitForFunction(()=>document.querySelector("#rDiaryCompose").hasAttribute("data-dock-keyboard"));
      const open=await rectAtEnd(p);
      assert.ok(open.keyboard && open.dockShown && open.hit,JSON.stringify(open));
      near(open.gap,standard.gap,open);
      near(open.visibleEnd-open.dockBottom,open.keyboardGap,open);
      near(open.scrollY,open.maxScroll,open);
    }
    await dockInput.evaluate(e=>e.blur());
    await p.evaluate(()=>keyboardGeometry(844));
    await p.waitForFunction(()=>!document.querySelector("#rDiaryCompose").hasAttribute("data-dock-keyboard"));
    await p.locator("#rComposeSend").tap();
    await p.locator("#askSheet[open]").waitFor();
    assert.equal(await p.locator('[data-ask-meal="dinner"]').getAttribute("aria-pressed"),"true");
    await p.locator("#askClose").tap();
    const field=p.locator('[data-inline-meal="dinner"]');
    await field.fill("Рис");
    await p.evaluate(()=>keyboardGeometry(484,55));
    await p.waitForFunction(()=>document.querySelector("#view-today").hasAttribute("data-inline-keyboard"));
    const inline=await rectAtEnd(p);
    assert.ok(!inline.dockShown && inline.hit,JSON.stringify(inline));
    near(inline.visibleEnd-inline.lastBottom,16,inline);
    await field.evaluate(e=>e.blur());
    await p.evaluate(()=>keyboardGeometry(844));
    await p.waitForFunction(()=>!document.querySelector("#view-today").hasAttribute("data-inline-keyboard"));
    const reset=await rectAtEnd(p);
    assert.ok(reset.dockShown && reset.hit,JSON.stringify(reset));
    near(reset.gap,standard.gap,reset);
    near(reset.padding,standard.padding,reset);
    assert.deepEqual(p.errors,[]);
    console.log("PASS composer keyboard in 3 viewport positions, send to selected dinner, inline keyboard and end-space restoration");
  } finally { await c.close(); }
}

(async()=>{
  await new Promise(r=>server.listen(0,"127.0.0.1",r));origin="http://127.0.0.1:"+server.address().port;
  browser=engine==="webkit" ? await webkit.launch({executablePath:process.env.WEBKIT_PATH})
    : await chromium.launch({executablePath:process.env.CHROMIUM_PATH,args:["--no-sandbox","--disable-dev-shm-usage"]});
  try {
    const matrix=[{w:390,h:844,theme:"dark",standalone:true},{w:390,h:844,theme:"light",standalone:true},
      {w:390,h:844,theme:"dark"},{w:390,h:844,theme:"light"},{w:320,h:568,theme:"light"},{w:844,h:390,theme:"dark"}];
    if(baseline) for(const entry of matrix.slice(0,4)) await endCase({...entry,version:"base"});
    for(const entry of matrix) await endCase(entry);
    await keyboardCase();
  } finally { await browser.close();server.close(); }
})().catch(e=>{console.error(e);server.close();process.exitCode=1;});
