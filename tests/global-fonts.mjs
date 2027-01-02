// Real Chromium test with native IndexedDB, FontFace, QR stubs, and a mobile viewport.
// Set PLAYWRIGHT_MODULE, CHROMIUM_EXECUTABLE or TEST_FONT to override local paths.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {fileURLToPath} from 'node:url';
const {chromium}=await import(process.env.PLAYWRIGHT_MODULE||'playwright');
const root=fileURLToPath(new URL('../',import.meta.url));
const binary=fs.readFileSync(process.env.TEST_FONT||'/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf');
const browser=await chromium.launch({executablePath:process.env.CHROMIUM_EXECUTABLE||'/usr/bin/chromium',args:['--no-sandbox'],headless:true});
const page=await browser.newPage({viewport:{width:360,height:640},isMobile:true,hasTouch:true});
const errors=[],requests=[];page.on('pageerror',e=>errors.push(e.message));page.on('request',r=>requests.push(r.url()));
const html=`<!doctype html><html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><link rel="stylesheet" href="/style.css"><style>body{font-family:Arial;background:#232323;color:white}#chat .mes_text{font-family:serif!important}.fa-solid{font-family:"Icon Test"!important}code{font-family:monospace}</style></head><body><div id="bs-pc-settings-content"></div><div id="chat"><div class="mes_text">正文 <span class="nested">正文</span><i class="fa-solid">icon</i><code>code</code></div></div><textarea>未发送内容</textarea><script type="module">
import {createGlobalFonts,createFontStore,parseFontCSS,readFontFile} from '/global-fonts.js';
const settings=JSON.parse(localStorage.getItem('settings')||'{}'),commands={},sets=new Map(),active=new Set();
const ctx={saveSettingsDebounced(){localStorage.setItem('settings',JSON.stringify(settings));},SlashCommandParser:{commands,addCommandObject(c){commands[c.name]=c;}},SlashCommand:{fromProps:c=>c}};
window.quickReplyApi={getSetByName:n=>sets.get(n),listGlobalSets:()=>[...active],async createSet(n){const s={name:n,qrList:[],async save(){}};sets.set(n,s);return s;},createQuickReply(n,label,o){sets.get(n).qrList.push({label,...o});},addGlobalSet(n){active.add(n);},removeGlobalSet(n){active.delete(n);}};
window.test={settings,commands,sets,active,parseFontCSS,readFontFile,storage:createFontStore(),ctx};
window.test.manager=createGlobalFonts({context:ctx,settings});
window.test.manager.refresh();
</script></body></html>`;
await page.route('https://font.test/**',async route=>{
 const path=new URL(route.request().url()).pathname;
 if(path==='/global-fonts.js'||path==='/style.css')return route.fulfill({contentType:path.endsWith('.js')?'application/javascript':'text/css',body:fs.readFileSync(root+path,'utf8')});
 if(path==='/font.ttf')return route.fulfill({contentType:'font/ttf',body:binary});
 if(path==='/missing.css')return route.fulfill({status:404,body:'missing'});
 if(path==='/font.css')return route.fulfill({contentType:'text/css',body:'@font-face {font-family: Remote; src: url(/font.ttf) format("truetype");}'});
 return route.fulfill({contentType:'text/html',body:html});
});
try{
 await page.goto('https://font.test/');await page.waitForFunction(()=>window.test?.active.size===1);
 assert.equal(await page.evaluate(()=>[...test.sets.values()][0].qrList[0].label),'全局字体');
 await page.evaluate(()=>{for(let i=0;i<100;i++)test.manager.refresh();});assert.equal(await page.evaluate(()=>test.sets.size),1);
 await page.evaluate(()=>test.commands['bs-global-font'].callback());
 const dialog=page.locator('.bs-font-modal');await dialog.waitFor();
 const links=await dialog.locator('.bs-font-library-link').evaluateAll(nodes=>nodes.map(n=>({href:n.href,target:n.target,rel:n.rel})));
 assert.equal(links.length,4);assert.ok(links.every(l=>l.href.startsWith('https://')&&l.target==='_blank'&&l.rel.includes('noopener')));
 assert.equal(links[0].href,'https://fonts.zeoseven.com/browse/hotlist/');
 assert.equal(requests.filter(u=>!u.startsWith('https://font.test/')).length,0);
 assert.equal(await dialog.locator('.bs-font-online').evaluate(n=>n.open),false);
 const select=dialog.getByRole('combobox'),picker=dialog.locator('input[type=file]');
 await picker.setInputFiles([{name:'本地字体.ttf',mimeType:'font/ttf',buffer:binary},{name:'网页字体.css',mimeType:'text/css',buffer:Buffer.from('@font-face {font-family:"网页字体";src:url("https://font.test/font.ttf") format("truetype");} body{background: red !important;}')},{name:'配置字体.json',mimeType:'application/json',buffer:Buffer.from(JSON.stringify({fontFamily:'配置字体',url:'https://font.test/font.ttf'}))},{name:'导入字体.css',mimeType:'text/css',buffer:Buffer.from('@import url("https://font.test/font.css");')}]);
 await page.waitForFunction(()=>document.querySelector('.bs-font-content select')?.options.length===5);
 await select.selectOption({label:'本地字体'});await page.waitForFunction(()=>document.querySelector('.bs-font-content .bs-theme-status')?.textContent==='字体已应用');
 const loaded=await page.evaluate(()=>({chat:getComputedStyle(document.querySelector('.mes_text')).fontFamily,icon:getComputedStyle(document.querySelector('.fa-solid')).fontFamily,code:getComputedStyle(document.querySelector('code')).fontFamily,textarea:getComputedStyle(document.querySelector('textarea')).fontFamily,styles:document.querySelectorAll('#bs-global-font-style').length,faces:[...document.fonts].filter(f=>f.family.startsWith('BSFont_')).map(f=>f.status)}));
 assert.match(loaded.chat,/BSFont_/);assert.equal(loaded.chat,loaded.textarea);assert.equal(loaded.icon,'"Icon Test"');assert.equal(loaded.code,'monospace');assert.equal(loaded.styles,1);assert.deepEqual(loaded.faces,['loaded']);
 await picker.setInputFiles({name:'本地字体.ttf',mimeType:'font/ttf',buffer:binary});
 await page.waitForFunction(()=>document.querySelector('.bs-font-content .bs-theme-status')?.textContent.includes('已导入'));
 assert.equal(await select.locator('option').count(),5);
 const meta=await page.evaluate(()=>test.storage.list());assert.ok(meta.every(x=>!('bytes'in x)&&!('faces'in x)));
 await select.selectOption({label:'网页字体'});await page.waitForFunction(()=>document.querySelector('.bs-font-content .bs-theme-status')?.textContent==='字体已应用');
 assert.equal(await page.evaluate(()=>getComputedStyle(document.body).backgroundColor),'rgb(35, 35, 35)');
 await select.selectOption({label:'配置字体'});await page.waitForFunction(()=>document.querySelector('.bs-font-content .bs-theme-status')?.textContent==='字体已应用');
 await select.selectOption({label:'Remote'});await page.waitForFunction(()=>document.querySelector('.bs-font-content .bs-theme-status')?.textContent==='字体已应用');
 assert.equal(await page.evaluate(()=>[...document.fonts].filter(f=>f.family.startsWith('BSFont_')).length),1);
 // A fresh page restores only the selected font; no upload or chat mutation.
 await page.reload();await page.waitForFunction(()=>document.querySelector('#bs-global-font-style'));
 assert.match(await page.locator('.mes_text').evaluate(n=>getComputedStyle(n).fontFamily),/BSFont_/);
 await page.getByRole('button',{name:'全局字体',exact:true}).click();await page.waitForFunction(()=>document.querySelector('.bs-font-content select')?.options.length===5);
 assert.equal(await page.locator('.bs-font-content select').evaluate(n=>n.selectedOptions[0].textContent),'Remote');
 await page.setViewportSize({width:320,height:400});const box=await dialog.boundingBox();assert.ok(box.x>=0&&box.y>=0&&box.x+box.width<=321&&box.y+box.height<=401,JSON.stringify(box));
 await dialog.getByRole('button',{name:'恢复默认'}).click();await page.waitForFunction(()=>!document.querySelector('#bs-global-font-style'));assert.equal(await page.locator('.mes_text').evaluate(n=>getComputedStyle(n).fontFamily),'serif');
 await page.locator('.bs-font-content select').selectOption({label:'本地字体'});await page.waitForFunction(()=>document.querySelector('.bs-font-content .bs-theme-status')?.textContent==='字体已应用');
 page.once('dialog',d=>d.accept());await dialog.getByRole('button',{name:'删除字体'}).click();await page.waitForFunction(()=>document.querySelector('.bs-font-content select')?.options.length===4);assert.equal(await page.evaluate(()=>document.querySelector('#bs-global-font-style')),null);
 await picker.setInputFiles({name:'bad.ttf',mimeType:'font/ttf',buffer:Buffer.from('bad')});await page.waitForFunction(()=>document.querySelector('.bs-font-content .bs-theme-status')?.textContent.includes('无法识别'));
 // Online import: CSS URL, CSS snippet, font binary URL, errors, no eager external requests.
 await dialog.locator('.bs-font-online summary').click();
 const online=dialog.getByRole('textbox',{name:'字体链接或 CSS'}),add=dialog.getByRole('button',{name:'导入在线字体'});
 const importOnline=async(value,message)=>{await online.fill(value);await add.click();await page.waitForFunction(m=>document.querySelector('.bs-font-content .bs-theme-status')?.textContent.includes(m),message);};
 await importOnline('https://font.test/font.css','已导入');
 assert.equal(await select.locator('option').count(),4); // same Remote font deduplicated
 await importOnline('@font-face{font-family:Online;src:url(https://font.test/font.ttf);}','已导入');
 assert.equal(await select.locator('option').count(),5);
 await importOnline('https://font.test/font.ttf','已导入');
 assert.equal(await select.locator('option').count(),6);
 await select.selectOption({label:'font'});await page.waitForFunction(()=>document.querySelector('.bs-font-content .bs-theme-status')?.textContent==='字体已应用');
 await importOnline('https://fonts.zeoseven.com/browse/hotlist/','网页地址');
 await importOnline('https://font.test/missing.css','HTTP 404');
 assert.equal(await select.locator('option').count(),6);
 assert.equal(await select.evaluate(n=>n.selectedOptions[0].textContent),'font');
 // Rename updates only catalog: preserve current font, identifier, original bytes and theme.
 const beforeRename=await page.evaluate(async()=>{window.beforeFontStyle=document.querySelector('#bs-global-font-style');const id=test.settings.globalFontId;return {id,name:(await test.storage.get(id)).name,styles:[...document.fonts].map(f=>f.family)};});
 const rename=dialog.getByRole('button',{name:'重命名',exact:true}),newName=dialog.getByRole('textbox',{name:'新的字体名称'}),save=dialog.getByRole('button',{name:'保存',exact:true});
 await rename.click();assert.equal(await newName.inputValue(),'font');await newName.fill('  ');await save.click();
 await page.waitForFunction(()=>document.querySelector('.bs-font-content .bs-theme-status')?.textContent.includes('1–80'));
 await newName.fill('不保存');await dialog.getByRole('button',{name:'取消',exact:true}).click();assert.equal(await select.evaluate(n=>n.selectedOptions[0].textContent),'font');
 await rename.click();await newName.fill('我的手写体');await newName.press('Enter');await page.waitForFunction(()=>document.querySelector('.bs-font-content .bs-theme-status')?.textContent==='已重命名字体');
 assert.equal(await select.evaluate(n=>n.selectedOptions[0].textContent),'我的手写体');
 assert.deepEqual(await page.evaluate(async()=>{const id=test.settings.globalFontId;return {id,name:(await test.storage.get(id)).name,styles:[...document.fonts].map(f=>f.family)};}),beforeRename);
 assert.equal(await page.evaluate(()=>window.beforeFontStyle===document.querySelector('#bs-global-font-style')),true);
 await importOnline('https://font.test/font.ttf','已导入');assert.equal(await select.evaluate(n=>n.selectedOptions[0].textContent),'我的手写体');
 await page.reload();await page.waitForFunction(()=>document.querySelector('#bs-global-font-style'));
 await page.getByRole('button',{name:'全局字体',exact:true}).click();await page.waitForFunction(()=>document.querySelector('.bs-font-content select')?.options.length===6);
 assert.equal(await select.evaluate(n=>n.selectedOptions[0].textContent),'我的手写体');
 await rename.click();assert.equal(await newName.inputValue(),'我的手写体');await newName.press('Escape');assert.equal(await dialog.locator('.bs-font-rename-row').isVisible(),false);
 
 assert.equal(requests.filter(u=>!u.startsWith('https://font.test/')).length,0);
 const onlineBox=await dialog.boundingBox();assert.ok(onlineBox.x>=0&&onlineBox.y>=0&&onlineBox.x+onlineBox.width<=321&&onlineBox.y+onlineBox.height<=401,JSON.stringify(onlineBox));
 await dialog.getByRole('button',{name:'关闭'}).click();
 const perf=await page.evaluate(async()=>{const frag=document.createDocumentFragment();for(let i=0;i<2000;i++){const n=document.createElement('p');n.textContent='长聊天 '+i;frag.append(n);}document.querySelector('#chat').append(frag);let writes=0;const observer=new MutationObserver(r=>writes+=r.length);observer.observe(document.querySelector('#chat'),{subtree:true,childList:true,attributes:true,characterData:true});const key=(await test.storage.list()).find(x=>x.name==='配置字体').id;const t=performance.now();await test.manager.apply(key);getComputedStyle(document.querySelector('#chat p:last-child')).fontFamily;const duration=performance.now()-t;observer.disconnect();return {writes,duration};});
 assert.equal(perf.writes,0);assert.ok(perf.duration<3000,JSON.stringify(perf));
 assert.equal(await page.locator('textarea').inputValue(),'未发送内容');
 await page.evaluate(()=>test.manager.destroy());assert.equal(await page.evaluate(()=>document.querySelector('#bs-global-font-style')),null);assert.equal(await page.evaluate(()=>[...document.fonts].filter(f=>f.family.startsWith('BSFont_')).length),0);assert.equal(await page.evaluate(()=>test.active.size),0);
 assert.deepEqual(errors,[]);
 console.log('PASS: rename persistence, cancellation, preserved font & reimport, font library links, online URL/CSS import and errors, QR, native IndexedDB persistence, TTF/CSS/JSON/@import, font switching, icon/code protection, invalid input, removal/reset, mobile layout, lifecycle; 2000-message style change:',perf);
}finally{await browser.close();}
