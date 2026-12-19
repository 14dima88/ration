/*
  node tests/recipes-mobile.cjs
  Set RATION_TEST_ROOT for a checked-out app, or RECIPE_BASE_URL for an already served integrated candidate.
  RECIPE_BRIDGE=1 instruments a base v72 UI with a single entry button and the documented adapter.
  For integrated app use RECIPE_ENTRY for CSS selector (optional RECIPE_ENTRY_PRE for parent button).
*/
const fs=require("node:fs"),path=require("node:path"),http=require("node:http"),assert=require("node:assert/strict");
const pw=require("playwright"), engine=process.env.ENGINE||"chromium";
const app=process.env.RATION_TEST_ROOT||path.resolve(__dirname,"../ration-iphone"), own=path.resolve(__dirname,"../ration-iphone");
const prefix="/ration/ration-iphone/", bridge=process.env.RECIPE_BRIDGE==="1";
const injection='<link rel="stylesheet" href="recipes.css"><script src="recipes.js"></script><script>RationRecipes.install({products,read:()=>store.recipes?.list||[],save:list=>write("recipes",{list}),add:({day,meal,entry})=>{if(!ready||loadFailed||!okDate(day)||!okMeal(meal))return false;addEntries(day,[{...entry,id:newId(),meal}]);openMeal(meal);render();return true;}});const bridgeBtn=document.createElement("button");bridgeBtn.id="rcBridge";bridgeBtn.textContent="Рецепты";bridgeBtn.onclick=()=>RationRecipes.open({day:sel,meal:"lunch"});document.body.prepend(bridgeBtn);</script>';
const local=http.createServer((req,res)=>{try{
 const pathname=new URL(req.url,"http://localhost").pathname;
 const name=pathname.endsWith("/")?"index.html":path.basename(pathname);
 const loc=bridge&&["recipes.js","recipes.css"].includes(name)?own:app;
 let contents=fs.readFileSync(path.join(loc,name));
 if(name==="index.html"&&bridge)contents=contents.toString().replace("</body>",injection+"</body>");
 const type=({html:"text/html; charset=utf-8",js:"application/javascript",css:"text/css",png:"image/png",webmanifest:"application/manifest+json"})[name.split(".").pop()];
 res.writeHead(200,{"content-type":type||"application/octet-stream"});res.end(contents);
}catch{res.writeHead(404);res.end();}});
async function run(){
 await new Promise(r=>local.listen(0,"127.0.0.1",r));
 const launch={headless:true};if(engine==="chromium"){launch.args=["--no-sandbox"];if(process.env.CHROMIUM_PATH)launch.executablePath=process.env.CHROMIUM_PATH;}else if(process.env.WEBKIT_PATH)launch.executablePath=process.env.WEBKIT_PATH;
 const browser=await pw[engine].launch(launch);
 try{for(const cfg of [{w:390,h:844,theme:"light"},{w:390,h:844,theme:"dark"},{w:320,h:568,theme:"light"},{w:844,h:390,theme:"dark"}]){
  const context=await browser.newContext({viewport:{width:cfg.w,height:cfg.h},isMobile:true,hasTouch:true,colorScheme:cfg.theme,reducedMotion:"reduce",serviceWorkers:"block"}),p=await context.newPage(),errors=[];
  p.on("pageerror",e=>errors.push(String(e)));p.on("dialog",d=>d.accept());
  const url=process.env.RECIPE_BASE_URL||"http://127.0.0.1:"+local.address().port+prefix;
  await p.goto(url);const modal=p.locator("#rationRecipesDlg"),b=t=>modal.getByRole("button",{name:t,exact:true}),f=t=>modal.getByLabel(t,{exact:true});
  async function launchRecipes(){
    if(process.env.RECIPE_ENTRY_PRE)await p.locator(process.env.RECIPE_ENTRY_PRE).first().click();
    if(bridge||process.env.RECIPE_ENTRY)await p.locator(process.env.RECIPE_ENTRY||"#rcBridge").first().click();
    else await p.getByRole("button",{name:/^Рецепты$/}).first().click();
    await modal.waitFor({state:"visible"});
  }
  const state=()=>p.evaluate(()=>JSON.parse(localStorage.getItem("tarelka-v1")||"{}"));
  const diary=async()=>Object.entries(await state()).filter(([k])=>k.startsWith("d-")).flatMap(([day,v])=>v.items.map(x=>({...x,day:day.slice(2)})));
  const prior=await diary();await launchRecipes();
  // No hidden writes and the entire sheet fits in the logical viewport.
  const fits=()=>modal.evaluate(e=>{const box=e.getBoundingClientRect();return e.scrollWidth<=e.clientWidth+1&&box.left>=-1&&box.right<=innerWidth+1&&box.height<=innerHeight+1;});
  assert.equal(await fits(),true);
  await b("＋ Новый рецепт").click();await b("Сохранить рецепт").click();assert.match(await modal.locator(".rc-status").innerText(),/название/);
  const title='Проверочный рис <дом>';
  await f("Название блюда").fill(title);await f("Вес готового блюда без посуды, г").fill("250");await b("＋ Добавить ингредиент").click();
  await f("Найти в каталоге").fill("рис белый");await modal.getByRole("button",{name:/Рис белый, сухой/}).first().click();await f("Вес в рецепте, г").fill("100");await b("Готово").click();
  await b("＋ Добавить ингредиент").click();await f("Название ингредиента").fill("Масло");await f("Ккал").fill("880");await f("Белки, г").fill("0");await f("Жиры, г").fill("100");await f("Углеводы, г").fill("0");
  await f("Вес в рецепте, г").fill("-1");await b("Готово").click();assert.match(await modal.locator(".rc-status").innerText(),/Вес/);
  await f("Вес в рецепте, г").fill("10,0");await b("Готово").click();
  await f("Вес готового блюда без посуды, г").fill("");await b("Сохранить рецепт").click();assert.match(await modal.locator(".rc-status").innerText(),/готовое блюдо/);
  await f("Вес готового блюда без посуды, г").fill("250");await b("Сохранить рецепт").click();assert.equal(await modal.getByRole("heading",{name:title}).count(),1);
  assert.deepEqual(await diary(),prior);assert.equal((await state()).recipes.list.length,1);
  assert.match(await modal.locator(".rc-summary").first().innerText(),/175 ккал/);
  await f("Вес порции, г").fill("12abc");assert.equal(await b("Записать порцию").isDisabled(),true);
  await f("Вес порции, г").fill("125");assert.match(await modal.locator(".rc-summary").last().innerText(),/219 ккал/);
  await modal.getByText("Состав · 2",{exact:true}).click();
  await modal.locator(".rc-primary").evaluate(e=>{e.click();e.click();e.click();});assert.equal(await modal.isVisible(),false);
  const written=(await diary()).filter(x=>x.name===title);assert.equal(written.length,1);const actual=written[0];assert.deepEqual([actual.g,actual.kcal,actual.p,actual.f,actual.c],[125,219,3.5,5.5,39]);
  if(bridge)assert.equal(actual.meal,"lunch");
  // Saved recipes feed agent/catalog with full precision and survive reload.
  assert.equal(await p.evaluate(()=>RationRecipes.products().length),1);await p.reload();await launchRecipes();
  await modal.getByRole("button",{name:new RegExp(title)}).click();await b("Изменить рецепт").click();await f("Вид блюда").selectOption("raw");assert.equal(await f("Вес готового блюда без посуды, г").isVisible(),false);
  await f("Название блюда").fill("Салат");await b("Сохранить рецепт").click();assert.match(await modal.locator(".rc-summary").first().innerText(),/398 ккал/);
  assert.equal(await fits(),true);assert.deepEqual((await diary()).filter(x=>x.name===title),written);
  await b("Удалить рецепт").click();assert.equal((await state()).recipes.list.length,0);assert.deepEqual((await diary()).filter(x=>x.name===title),written);
  assert.equal(errors.length,0,errors.join("\n"));console.log("PASS",engine,cfg.w,cfg.h,cfg.theme);await context.close();
 }}
 finally{await browser.close();}
}
run().catch(e=>{console.error(e);process.exitCode=1;}).finally(()=>local.close());
