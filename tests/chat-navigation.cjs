const {JSDOM}=require('jsdom');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const tick=()=>new Promise(resolve=>setTimeout(resolve,0));
const settle=async()=>{await tick();await tick();};
async function main(){
    const dom=new JSDOM('<div id="bs-pc-settings-content"></div><div id="chat"><div class="mes" mesid="119">last mounted message</div></div><textarea id="send_textarea">unsent draft</textarea>',{runScripts:'outside-only'});
    const w=dom.window,d=w.document;
    w.HTMLDialogElement.prototype.showModal=function(){this.open=true;};
    w.HTMLDialogElement.prototype.close=function(){this.open=false;this.dispatchEvent(new w.Event('close'));};
    const warnings=[];w.console.warn=(...args)=>warnings.push(args);
    const source=fs.readFileSync(path.join(__dirname,'../chat-navigation.js'),'utf8');
    w.eval(source.replaceAll('export function ','function ')+'\nwindow.api={createChatNavigation,searchChat};');
    const chat=Array.from({length:120},(_,i)=>({mes:`needle shared ${i} <img src=x onerror=bad()>`,name:i%2?'Character':'User',is_user:!(i%2)}));
    chat[2].mes='FULLWIDTH ＡＢＣ 中文旧消息';
    const chatBox=d.querySelector('#chat'),scrolls=[];
    Object.defineProperties(chatBox,{scrollHeight:{value:1600},clientHeight:{value:200}});
    chatBox.scrollTo=options=>{scrolls.push(options);chatBox.scrollTop=Math.min(options.top,1400);};
    const original=JSON.stringify(chat),commands={'chat-jump':{}},events=new Map(),jumps=[];
    let chatId='chat-A',saves=0;
    const context={chat,getCurrentChatId:()=>chatId,saveSettingsDebounced:()=>{saves++;},SlashCommandParser:{commands,addCommandObject(command){assert.equal(commands[command.name],undefined);commands[command.name]=command;}},SlashCommand:{fromProps:props=>props},eventTypes:{CHAT_CHANGED:'chat',APP_READY:'ready'},eventSource:{on(type,fn){events.set(type,fn);},removeListener(type,fn){assert.equal(events.get(type),fn);events.delete(type);}},async executeSlashCommandsWithOptions(command){jumps.push(command);return {};}};
    w.SillyTavern={getContext:()=>context};
    const sets=new Map([['白水水·聊天导航',{name:'白水水·聊天导航',qrList:[{message:'/echo keep',label:'user-owned'}]}]]),active=new Set();
    let creates=0,adds=0,failCreate=false,failPersist=false;
    w.quickReplyApi={getSetByName:name=>sets.get(name),listGlobalSets:()=>[...active],async createSet(name,options){creates++;if(failCreate)throw Error('server save failed');assert.deepEqual({...options},{disableSend:false,injectInput:false,placeBeforeInput:false});const set={name,qrList:[],async save(){if(failPersist)throw Error('persist failed');}};sets.set(name,set);return set;},createQuickReply(name,label,options){sets.get(name).qrList.push({label,...options});},addGlobalSet(name){adds++;active.add(name);},removeGlobalSet:name=>active.delete(name)};
    const settings={chatNavigation:true};
    const tool=w.api.createChatNavigation({context,settings});tool.refresh();await settle();
    assert.equal(creates,1);assert.equal(settings.chatNavigationSet,'白水水·聊天导航 (2)');assert.equal(sets.get(settings.chatNavigationSet).qrList.length,1);assert.equal(sets.get(settings.chatNavigationSet).qrList[0].message,'/bs-chat-nav');assert.equal(sets.get('白水水·聊天导航').qrList[0].message,'/echo keep');assert.equal(adds,1);assert.equal(saves,1);
    for(let i=0;i<10;i++)tool.refresh();await settle();assert.equal(creates,1);assert.equal(adds,1);assert.equal(d.querySelectorAll('.bs-chat-nav-settings').length,1);
    const matches=w.api.searchChat(chat,'abc 中文');assert.equal(matches.length,1);assert.equal(matches[0].floor,2);assert.equal(w.api.searchChat(chat,'').length,0);
    const click=text=>{const button=[...d.querySelectorAll('button')].find(el=>el.textContent===text);assert.ok(button,text);button.click();};
    const popup=()=>d.querySelector('.bs-chat-nav-modal');
    await commands['bs-chat-nav'].callback();assert.ok(popup());assert.equal(d.querySelector('.bs-chat-nav-menu').children.length,4);assert.match(popup().textContent,/0–119/);
    click('一键回顶');await settle();assert.equal(jumps.at(-1),'/chat-jump 0');assert.equal(popup(),null);
    tool.open();const beforeBottom=jumps.length;click('一键回底');await settle();assert.equal(jumps.length,beforeBottom);assert.equal(chatBox.scrollTop,1400);assert.equal(scrolls.at(-1).top,1600);assert.equal(popup(),null);
    tool.open();click('跳转指定楼层');const input=d.querySelector('[type=number]'),form=input.form;input.value='2';form.dispatchEvent(new w.Event('submit',{bubbles:true,cancelable:true}));await settle();assert.equal(jumps.at(-1),'/chat-jump 2');
    tool.open();click('跳转指定楼层');const invalid=d.querySelector('[type=number]');const before=jumps.length;for(const value of ['','-1','120','1.5']){invalid.value=value;invalid.form.dispatchEvent(new w.Event('submit',{bubbles:true,cancelable:true}));}await settle();assert.equal(jumps.length,before);
    click('搜索聊天记录');const search=d.querySelector('[type=search]');search.value='needle';search.dispatchEvent(new w.Event('input'));await new Promise(resolve=>setTimeout(resolve,200));assert.equal(d.querySelectorAll('.bs-chat-nav-result').length,50);assert.equal(d.querySelector('.bs-chat-nav-result-meta .bs-chat-nav-floor').textContent,'#0');assert.equal(d.querySelector('.bs-chat-nav-result-meta .bs-chat-nav-speaker').textContent,'User');assert.ok(d.querySelector('.bs-chat-nav-result > .bs-chat-nav-snippet'));assert.equal(d.querySelector('.bs-chat-nav-snippet').textContent.includes('\n'),false);assert.match(d.querySelector('[role=status]').textContent,/119/);assert.equal(d.querySelector('.bs-chat-nav-results img'),null);click('显示更多结果');assert.equal(d.querySelectorAll('.bs-chat-nav-result').length,100);
    search.value='abc 中文';search.dispatchEvent(new w.Event('input'));await new Promise(resolve=>setTimeout(resolve,200));assert.equal(d.querySelectorAll('.bs-chat-nav-result').length,1);assert.match(d.querySelector('.bs-chat-nav-result').textContent,/#2/);d.querySelector('.bs-chat-nav-result').click();await settle();assert.equal(jumps.at(-1),'/chat-jump 2');assert.equal(popup(),null);
    assert.equal(d.querySelector('[mesid="2"]'),null,'search/jump uses host, never fabricates old DOM');
    tool.open();chatId='chat-B';click('一键回顶');await settle();assert.match(d.querySelector('[role=status]').textContent,/聊天已切换/);assert.ok(popup());events.get('chat')();assert.equal(popup(),null);
    tool.open();const staleScrolls=scrolls.length;chatId='chat-C';click('一键回底');await settle();assert.match(d.querySelector('[role=status]').textContent,/聊天已切换/);assert.equal(scrolls.length,staleScrolls);click('关闭');
    tool.open();delete commands['chat-jump'];click('一键回顶');await settle();assert.match(d.querySelector('[role=status]').textContent,/不支持/);click('关闭');
    // Explicit manual bottom works even when auto-scroll/native chat-jump is unavailable.
    w.matchMedia=()=>({matches:true});tool.open();click('一键回底');await settle();assert.equal(scrolls.at(-1).behavior,'instant');assert.equal(popup(),null);
    delete chatBox.scrollTo;chatBox.scrollTop=0;tool.open();click('一键回底');await settle();assert.equal(chatBox.scrollTop,1600);
    commands['chat-jump']={};
    settings.chatNavigation=false;tool.refresh();assert.equal(active.size,0);tool.open();assert.equal(popup(),null);settings.chatNavigation=true;tool.refresh();await settle();assert.equal(active.size,1);assert.equal(creates,1);
    tool.open();click('搜索聊天记录');d.querySelector('[type=search]').dispatchEvent(new w.Event('input'));tool.destroy();await new Promise(resolve=>setTimeout(resolve,200));assert.equal(popup(),null);assert.equal(events.size,0);assert.equal(commands['bs-chat-nav'],undefined);assert.equal(active.size,0);assert.equal(d.querySelector('.bs-chat-nav-settings'),null);
    const again=w.api.createChatNavigation({context,settings});again.refresh();await settle();assert.equal(creates,1);assert.equal(active.size,1);again.destroy();
    // QR can become available after app initialization; temporary failure doesn't
    // duplicate the command, overwrite user sets, or poison the remembered name.
    const api=w.quickReplyApi;delete w.quickReplyApi;const laterSettings={};const later=w.api.createChatNavigation({context,settings:laterSettings});later.refresh();await settle();assert.equal(commands['bs-chat-nav'],undefined);w.quickReplyApi=api;failCreate=true;events.get('ready')();await settle();assert.equal(laterSettings.chatNavigationSet,undefined);failCreate=false;later.refresh();await settle();assert.equal(active.size,1);later.destroy();
    const partial=w.api.createChatNavigation({context,settings:{}});failPersist=true;partial.refresh();await settle();const afterFailure=creates;failPersist=false;partial.refresh();await settle();assert.equal(creates,afterFailure);assert.equal(active.size,1);partial.destroy();assert.equal(warnings.length,2);
    assert.equal(JSON.stringify(chat),original);assert.equal(d.querySelector('#send_textarea').value,'unsent draft');assert.equal(sets.get('白水水·聊天导航').qrList[0].message,'/echo keep');dom.window.close();
    console.log('PASS: one persisted QR/menu, collision protection, no duplicates, full-model search and pagination/XSS safety, zero-based floor validation, native lazy-loading jumps, chat changes/errors, late QR, retry and lifecycle cleanup; chat/draft remain unchanged.');
}
main().catch(error=>{console.error(error);process.exitCode=1;});
