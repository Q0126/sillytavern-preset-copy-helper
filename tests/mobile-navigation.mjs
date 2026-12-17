// Optional browser smoke test; install playwright and @sparticuz/chromium outside the extension.
const {chromium:playwright}=await import(process.env.PLAYWRIGHT_MODULE || 'playwright');
const {default:chromium}=await import(process.env.CHROMIUM_MODULE || '@sparticuz/chromium');
import fs from 'node:fs';
import assert from 'node:assert/strict';
import {fileURLToPath} from 'node:url';
import os from 'node:os';
import path from 'node:path';
const root=fileURLToPath(new URL('../',import.meta.url));
const browser=await playwright.launch({executablePath:await chromium.executablePath(),args:chromium.args,headless:true});
const page=await browser.newPage({viewport:{width:390,height:844},isMobile:true,hasTouch:true});
const errors=[];page.on('pageerror',e=>errors.push(e.message));
await page.route('https://st.test/**',async route=>{
 const url=new URL(route.request().url());
 if(url.pathname==='/script.js')return route.fulfill({contentType:'application/javascript',body:`
 export async function showMoreMessages(count) {
     const chat = document.querySelector('#chat');
     const first = Number(chat.firstElementChild.getAttribute('mesid'));
     window.batchSizes.push(count);
     const batch = document.createDocumentFragment();
     for (let floor = first - count; floor < first; floor++) {
         const message = document.createElement('div');
         message.className = 'mes';
         message.setAttribute('mesid', floor);
         message.textContent = '楼层 ' + floor;
         batch.append(message);
     }
     chat.prepend(batch);
 }
 `});
 if(url.pathname==='/scripts/openai.js')return route.fulfill({contentType:'application/javascript',body:'export const promptManager=window.fixture.pm;export const oai_settings=window.fixture.model;'});
 if(url.pathname==='/scripts/preset-manager.js')return route.fulfill({contentType:'application/javascript',body:'export const getPresetManager=()=>window.fixture.manager;'});
 if(url.pathname.startsWith('/scripts/extensions/third-party/bs/')){const name=url.pathname.split('/').at(-1);return route.fulfill({contentType:name.endsWith('.css')?'text/css':'application/javascript',body:fs.readFileSync(`${root}/${name}`,'utf8')});}
 return route.fulfill({contentType:'text/html',body:`<!doctype html><html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><link rel="stylesheet" href="/scripts/extensions/third-party/bs/style.css"><style>body{margin:0;font:16px sans-serif;background:#eee;--SmartThemeBlurTintColor:#fff;--SmartThemeBodyColor:#222;--SmartThemeChatTintColor:#fafafa;--SmartThemeBorderColor:#aaa5;--SmartThemeQuoteColor:#675ad0}#chat{height:50vh;overflow:auto}.mes{padding:20px}.menu_button{border-radius:8px;width:min-content;white-space:normal;word-break:break-all}button{cursor:pointer}#bs-pc-settings-content{padding:10px}</style></head><body><div id="preset-row"><select id="settings_preset_openai"></select></div><div id="bs-pc-settings-content"></div><div id="chat"></div><script type="module">
 import {createPresetTools} from '/scripts/extensions/third-party/bs/preset-tools.js?v=1.13.2';
 import {createChatNavigation} from '/scripts/extensions/third-party/bs/chat-navigation.js?v=1.13.2';
 const names=JSON.parse(localStorage.getItem('bs-test-catalog')||'null')||['Default','v1.0','哥哥','小冰块❄️3.86正式版','我爱你,宝宝','我爱你宝宝','打工喵 特别版v_1.3','爱神-Gemini v1.3','爱神-Gemini v1.4','【Puppy】小狗之神-4ac-冬日微醺-重制版v2.4','【Puppy】另一个预设'];
 const select=document.querySelector('select');names.forEach((name,i)=>select.add(new Option(name,String(i))));
 const model={prompts:[],prompt_order:[],preset_settings_openai:'Default'};
 const pm={serviceSettings:model,getPromptById(){}};
 const manager={getAllPresets:()=>names,getPresetList:()=>({presets:[],preset_names:{}}),async selectPreset(value){select.value=value;model.preset_settings_openai=select.selectedOptions[0].text;}};
 const toolSettings=JSON.parse(localStorage.getItem('bs-test-settings')||'{"search":true}');
 window.fixture={pm,model,manager,names,toolSettings};
 const chat=Array.from({length:120},(_,i)=>({mes:'第'+i+'楼，这是测试聊天记录内容，搜索关键词：needle。'.repeat(15),name:i%2?'角色':'用户'}));
 const commands={}; const context={chat,chatCompletionSettings:model,saveSettingsDebounced(){localStorage.setItem('bs-test-settings',JSON.stringify(toolSettings));},getCurrentChatId:()=>'test',SlashCommand:{fromProps:x=>x},SlashCommandParser:{commands,addCommandObject:x=>commands[x.name]=x},executeSlashCommandsWithOptions:async()=>({})};
 window.SillyTavern={getContext:()=>context};window.tools=createPresetTools({context,settings:toolSettings,onRefresh:()=>window.tools?.refresh()});window.nav=createChatNavigation({context,settings:{}});window.nav.refresh();await new Promise(r=>setTimeout(r,50));window.tools.refresh();window.ready=true;
 </script></body></html>`});
});
await page.goto('https://st.test/');await page.waitForFunction(()=>window.ready);
const launchStyle=await page.getByRole('button',{name:'打开聊天导航',exact:true}).evaluate(el=>({whiteSpace:getComputedStyle(el).whiteSpace,width:el.getBoundingClientRect().width,height:el.getBoundingClientRect().height}));assert.equal(launchStyle.whiteSpace,'nowrap');assert.ok(launchStyle.width>launchStyle.height*2);
await page.locator('#bs-preset-launch').click();await page.locator('.bs-preset-group').first().waitFor();
assert.equal(await page.locator('.bs-preset-group').count(),5);
await page.emulateMedia({reducedMotion:'reduce'});assert.equal(await page.locator('.bs-preset-group summary').first().evaluate(el=>getComputedStyle(el.querySelector('.bs-preset-fold-icon')).transitionDuration),'0s');const reducedGroup=page.locator('.bs-preset-group').first();await reducedGroup.locator('summary').click();assert.equal(await reducedGroup.evaluate(el=>el.getAnimations().length),0);assert.equal(await reducedGroup.evaluate(el=>el.open),false);await reducedGroup.locator('summary').click();assert.equal(await reducedGroup.evaluate(el=>el.open),true);await page.emulateMedia({reducedMotion:'no-preference'});
assert.equal(await page.locator('.bs-preset-group').last().locator('summary .bs-preset-group-title').textContent(),'未分组');
const puppy=page.locator('[data-group="puppy"]');assert.ok((await puppy.locator('.bs-preset-fold-icon').boundingBox()).width>=18);await puppy.locator('summary').click();assert.equal(await puppy.evaluate(el=>el.getAnimations().length),1);await puppy.locator('summary').click();assert.equal(await puppy.getAttribute('data-expanded'),'true');await puppy.locator('summary').click();await page.waitForFunction(()=>!document.querySelector('[data-group="puppy"]').open);assert.equal(await puppy.locator('.bs-preset-option').first().isVisible(),false);
await page.getByRole('searchbox',{name:'搜索预设',exact:true}).fill('另一个');await page.locator('.bs-preset-picker').getByText('另一个预设',{exact:true}).waitFor({state:'visible'});
await page.getByRole('searchbox',{name:'搜索预设',exact:true}).fill('');assert.equal(await puppy.locator('.bs-preset-option').first().isVisible(),false);
await page.screenshot({path:path.join(os.tmpdir(),'bs-presets-mobile.png')});
await page.locator('.bs-preset-manager-menu > summary').click();await page.getByRole('button',{name:'分组管理',exact:true}).click();
await page.getByRole('textbox',{name:'新分组名称',exact:true}).fill('常用预设');
await page.getByRole('button',{name:'新建分组',exact:true}).click();
await page.getByRole('searchbox',{name:'搜索预设',exact:true}).fill('Default');
await page.getByRole('checkbox',{name:'分组选择 Default',exact:true}).check();
await page.getByRole('button',{name:'移入此组',exact:true}).click();
await page.getByRole('searchbox',{name:'搜索预设',exact:true}).fill('');
await page.screenshot({path:path.join(os.tmpdir(),'bs-custom-groups-mobile.png')});
for(const size of [{width:320,height:640},{width:360,height:400}]) {
 await page.setViewportSize(size);
 const fit=await page.locator('.bs-preset-picker').evaluate(el=>{const box=el.getBoundingClientRect();return {x:box.x,right:box.right,y:box.y,bottom:box.bottom,width:el.clientWidth,scroll:el.scrollWidth};});
 assert.ok(fit.x>=0&&fit.right<=size.width&&fit.y>=0&&fit.bottom<=size.height,JSON.stringify(fit));assert.ok(fit.scroll<=fit.width+1,JSON.stringify(fit));
 await page.getByRole('button',{name:'新建分组',exact:true}).scrollIntoViewIfNeeded();assert.equal(await page.getByRole('button',{name:'新建分组',exact:true}).isVisible(),true);
}
await page.setViewportSize({width:390,height:844});
await page.evaluate(()=>{const body=document.body;body.style.setProperty('--SmartThemeBlurTintColor','#242631');body.style.setProperty('--SmartThemeBodyColor','#eeeeee');body.style.setProperty('--SmartThemeChatTintColor','#1d202c');body.style.setProperty('--SmartThemeBorderColor','#ffffff30');body.style.color='#eeeeee';});
await page.screenshot({path:path.join(os.tmpdir(),'bs-custom-groups-dark.png')});
await page.evaluate(()=>{for(const name of ['--SmartThemeBlurTintColor','--SmartThemeBodyColor','--SmartThemeChatTintColor','--SmartThemeBorderColor'])document.body.style.removeProperty(name);document.body.style.removeProperty('color');});

await page.getByRole('button',{name:'完成分组',exact:true}).click();
const manual=page.locator('.bs-preset-group').filter({has:page.locator('summary .bs-preset-group-title',{hasText:'常用预设'})});
assert.equal(await manual.locator('.bs-preset-option').count(),1);
await page.getByRole('button',{name:'关闭',exact:true}).click();
await page.evaluate(()=>{const name='[常用预设]导入版';window.fixture.names.push(name);document.querySelector('#settings_preset_openai').add(new Option(name,'99'));localStorage.setItem('bs-test-catalog',JSON.stringify(window.fixture.names));window.tools.refresh();});
await page.locator('#bs-preset-launch').click();assert.equal(await manual.count(),1);assert.equal(await manual.locator('.bs-preset-option').count(),2);
await page.reload();await page.waitForFunction(()=>window.ready);await page.locator('#bs-preset-launch').click();assert.equal(await manual.count(),1);assert.equal(await manual.locator('.bs-preset-option').count(),2);
console.log('PASS: new matching prefix joins the existing custom folder and survives page reload.');
await page.locator('.bs-preset-manager-menu > summary').click();await page.getByRole('button',{name:'分组管理',exact:true}).click();await page.getByRole('button',{name:'移除分组',exact:true}).click();
assert.equal(await manual.count(),0);await page.getByRole('button',{name:'完成分组',exact:true}).click();

await page.getByRole('button',{name:'关闭',exact:true}).click();
const roleBox=await page.locator('.bs-preset-role-host > button').boundingBox(),appearanceBox=await page.locator('.bs-preset-appearance-launch').boundingBox();assert.equal(roleBox.y,appearanceBox.y);assert.equal(roleBox.height,appearanceBox.height);
await page.getByRole('button',{name:'预设外观',exact:true}).click();assert.equal(await page.locator('.bs-appearance-choice[data-layout="a"]').getAttribute('aria-pressed'),'true');await page.locator('.bs-appearance-choice[data-layout="b"]').click();await page.getByRole('button',{name:'关闭',exact:true}).click();
await page.locator('#bs-preset-launch').click();assert.equal(await page.locator('.bs-preset-picker').getAttribute('data-preset-layout'),'b');assert.ok(await page.locator('.bs-preset-category').count());
await page.locator('.bs-preset-category[data-group="爱神"]').click();const titleStyle=await page.locator('.bs-preset-pane-heading > strong').evaluate(el=>({size:parseFloat(getComputedStyle(el).fontSize),weight:Number(getComputedStyle(el).fontWeight)}));assert.ok(titleStyle.size>=20&&titleStyle.weight>=700);assert.equal(await page.locator('.bs-preset-option').count(),2);await page.screenshot({path:path.join(os.tmpdir(),'bs-presets-sidebar-mobile.png')});
await page.getByRole('searchbox',{name:'搜索预设',exact:true}).fill('Default');assert.equal(await page.locator('.bs-preset-option').count(),1);
await page.reload();await page.waitForFunction(()=>window.ready);await page.locator('#bs-preset-launch').click();assert.equal(await page.locator('.bs-preset-picker').getAttribute('data-preset-layout'),'b');
await page.getByRole('button',{name:'关闭',exact:true}).click();await page.getByRole('button',{name:'预设外观',exact:true}).click();await page.locator('.bs-appearance-choice[data-layout="a"]').click();await page.getByRole('button',{name:'关闭',exact:true}).click();
await page.getByRole('button',{name:'打开聊天导航'}).click();
assert.equal(await page.locator('.bs-chat-nav-menu button').count(),4);assert.ok((await page.locator('.bs-chat-nav-modal').boundingBox()).height<300);
await page.screenshot({path:path.join(os.tmpdir(),'bs-navigation-mobile.png')});
await page.getByRole('button',{name:'搜索聊天记录',exact:true}).click();await page.getByRole('searchbox',{name:'搜索聊天记录',exact:true}).fill('needle');await page.getByRole('spinbutton',{name:'起始楼层',exact:true}).fill('10');await page.getByRole('spinbutton',{name:'结束楼层',exact:true}).fill('12');await page.waitForTimeout(220);assert.equal(await page.locator('.bs-chat-nav-result').count(),3);await page.getByRole('button',{name:'全部楼层',exact:true}).click();
for(const size of [{width:390,height:844},{width:360,height:640},{width:360,height:400}]){
 await page.setViewportSize(size);await page.getByRole('button',{name:'搜索聊天记录',exact:true}).click();await page.getByRole('searchbox',{name:'搜索聊天记录',exact:true}).fill('needle');await page.waitForTimeout(250);
 const geometry=await page.locator('.bs-chat-nav-modal').evaluate(el=>{const b=el.getBoundingClientRect();const r=el.querySelector('.bs-chat-nav-results');return {x:b.x,y:b.y,right:b.right,bottom:b.bottom,client:el.clientHeight,scroll:el.scrollHeight,results:r.clientHeight,overflow:r.scrollHeight>r.clientHeight};});
 assert.ok(geometry.x>=0&&geometry.y>=0&&geometry.right<=size.width&&geometry.bottom<=size.height,JSON.stringify({size,geometry}));assert.ok(geometry.scroll<=geometry.client+1,JSON.stringify(geometry));assert.ok(geometry.overflow&&geometry.results>40,JSON.stringify(geometry));
 const row=await page.locator('.bs-chat-nav-result').first().evaluate(el=>{const meta=el.querySelector('.bs-chat-nav-result-meta').getBoundingClientRect(),body=el.querySelector('.bs-chat-nav-snippet'),text=body.getBoundingClientRect();return {metaBottom:meta.bottom,textTop:text.top,height:text.height,lineHeight:parseFloat(getComputedStyle(body).lineHeight),floor:el.querySelector('.bs-chat-nav-floor').textContent};});assert.ok(row.textTop>row.metaBottom);assert.ok(row.height<=row.lineHeight*3+1);assert.equal(row.floor,'#0');
 await page.screenshot({path:path.join(os.tmpdir(),`bs-chat-search-${size.width}-${size.height}.png`)});
 console.log('PASS mobile layout',size,geometry);
}
// A last reply taller than the viewport must reach its end, not its first line.
await page.setViewportSize({width:390,height:844});
await page.getByRole('button',{name:'关闭',exact:true}).click();
await page.evaluate(()=>{const host=document.querySelector('#chat');host.replaceChildren();for(const height of [160,1500]){const message=document.createElement('div');message.className='mes';message.style.height=height+'px';message.textContent='long message';host.append(message);}host.scrollTop=0;window.nav.open();});
await page.getByRole('button',{name:'一键回底',exact:true}).click();
await page.locator('.bs-chat-nav-modal').waitFor({state:'detached'});
await page.waitForFunction(()=>{const host=document.querySelector('#chat');return Math.abs(host.scrollTop+host.clientHeight-host.scrollHeight)<2;});
console.log('PASS: manual bottom reaches the end of a long final reply.');
await page.evaluate(()=>{
 const chat=window.SillyTavern.getContext().chat,host=document.querySelector('#chat');
 while(chat.length<1200)chat.push({mes:'older chat fixture'});
 host.replaceChildren();
 for(let floor=1190;floor<1200;floor++){
     const message=document.createElement('div');
     message.className='mes';
     message.setAttribute('mesid',floor);
     message.textContent='楼层 '+floor;
     host.append(message);
 }
 host.style.scrollBehavior='smooth';
 window.batchSizes=[];
 window.nav.open();
});
await page.getByRole('button',{name:'一键回顶',exact:true}).click();
await page.waitForFunction(()=>window.batchSizes.length>0);
await page.getByRole('button',{name:'关闭',exact:true}).click();
await page.locator('.bs-chat-nav-modal').waitFor({state:'detached'});
const cancelled=await page.evaluate(()=>window.batchSizes.length);
await page.evaluate(()=>window.nav.open());
await page.getByRole('button',{name:'一键回底',exact:true}).click();
assert.deepEqual(await page.locator('#chat').evaluate(el=>({
 batches:window.batchSizes.length,
 atBottom:Math.abs(el.scrollTop+el.clientHeight-el.scrollHeight)<2,
})),{batches:cancelled,atBottom:true});
await page.evaluate(()=>window.nav.open());
await page.getByRole('button',{name:'一键回顶',exact:true}).click();
await page.locator('.bs-chat-nav-modal').waitFor({state:'detached'});
const top=await page.locator('#chat').evaluate(el=>({
 first:el.firstElementChild.getAttribute('mesid'),scrollTop:el.scrollTop,
 loaded:window.batchSizes.reduce((sum,n)=>sum+n,0),maxBatch:Math.max(...window.batchSizes),
}));
assert.equal(top.first,'0');
assert.equal(top.scrollTop,0);
assert.equal(top.loaded,1190);
assert.ok(top.maxBatch<=24);
console.log('PASS: narrow mobile long-chat top loads native batches, closes mid-load and reaches both ends without a smooth scroll.');
assert.deepEqual(errors,[]);await page.evaluate(()=>{window.nav.destroy();window.tools.destroy();});await browser.close();
