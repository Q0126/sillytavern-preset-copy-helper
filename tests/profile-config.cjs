// NODE_PATH=/path/to/jsdom/node_modules node tests/profile-config.cjs
const {JSDOM}=require('jsdom');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const source=fs.readFileSync(path.join(__dirname,'../switch-profiles.js'),'utf8');
const plain=value=>JSON.parse(JSON.stringify(value));
const settle=()=>new Promise(resolve=>setTimeout(resolve,15));

async function main(){
    const dom=new JSDOM('<div id="host"></div>',{runScripts:'outside-only'}),w=dom.window,d=w.document;
    w.HTMLDialogElement.prototype.showModal=function(){this.open=true;};
    w.HTMLDialogElement.prototype.close=function(){this.open=false;this.dispatchEvent(new w.Event('close'));};
    let accept=true,confirmation='',downloaded;
    w.confirm=text=>{confirmation=text;return accept;};
    w.URL.createObjectURL=blob=>{downloaded=blob;return 'blob:config';};w.URL.revokeObjectURL=()=>{};
    w.HTMLAnchorElement.prototype.click=function(){assert.match(this.download,/角色方案\.json$/);};
    w.eval(source.replaceAll('export async function ','async function ').replaceAll('export function ','function ')+'\nwindow.api={captureSwitches,applySwitches,createSwitchProfiles,exportSwitchProfileConfig,parseSwitchProfileConfig,importSwitchProfileConfig};');
    const {captureSwitches,applySwitches,createSwitchProfiles,exportSwitchProfileConfig,parseSwitchProfileConfig,importSwitchProfileConfig}=w.api;
    function fixture(){
        const service={prompts:[
            {identifier:'main',name:'Main',content:'protected',system_prompt:true,marker:true},
            {identifier:'a',name:'重复名称',content:'完整正文\n中文与 <script> 标签',role:'system',system_prompt:false,injection_depth:3,extensions:{example:{keep:true}}},
            {identifier:'b',name:'重复名称',content:'different body',role:'assistant',system_prompt:false,injection_position:1},
            {identifier:'tail',name:'Tail',content:'tail',system_prompt:false},
        ],prompt_order:[{character_id:100001,order:[{identifier:'main',enabled:true},{identifier:'a',enabled:false},{identifier:'b',enabled:true},{identifier:'tail',enabled:false}]}]};
        let writes=0,fail=false;
        const manager={serviceSettings:service,activeCharacter:{id:100001},
            getPromptOrderForCharacter(){return service.prompt_order[0].order;},
            getPromptById(id){return service.prompts.find(prompt=>prompt.identifier===id);},
            isPromptToggleAllowed(prompt){return prompt.identifier!=='main';},
            async saveServiceSettings(){writes++;if(fail)throw Error('save failed');},render(){},
        };
        return {manager,service,get writes(){return writes;},set fail(value){fail=value;}};
    }
    const original=fixture(),profiles=[{name:'角色 A',states:captureSwitches(original.manager)},{name:'角色 B',states:[{identifier:'a',enabled:true},{identifier:'b',enabled:false},{identifier:'tail',enabled:true}]}];
    const data=exportSwitchProfileConfig(original.manager,profiles,'来源预设');
    assert.equal(data.profiles.length,2);assert.equal(data.prompts.length,3);
    assert.equal(data.prompts.find(prompt=>prompt.identifier==='a').enabled,undefined);
    assert.equal(data.profiles[0].states.find(state=>state.identifier==='a').enabled,false);
    assert.deepEqual(plain(parseSwitchProfileConfig('\uFEFF'+JSON.stringify(data))),plain(data));

    const target=fixture(),settings={switchProfiles:[{id:'existing',name:'角色 A',presetName:'目标预设',states:[]}]};
    target.service.prompts.splice(1,1);target.manager.getPromptById('b').content='current body must stay';
    target.service.prompts.push({identifier:'extra',name:'Target only',content:'keep',system_prompt:false});
    const order=target.service.prompt_order[0].order;
    order.splice(1,2,{identifier:'extra',enabled:true});
    const existingContent=target.manager.getPromptById('b');let saved=0;
    const result=await importSwitchProfileConfig(target.manager,settings,data,'目标预设',{saveProfiles(){saved++;}});
    assert.deepEqual(plain(result),{profiles:2,added:1,attached:2,retained:2});assert.equal(target.writes,1);assert.equal(saved,1);
    assert.deepEqual(plain(order.map(item=>item.identifier)),['main','extra','a','b','tail']);
    assert.deepEqual(plain(target.manager.getPromptById('a')),{marker:false,...plain(original.manager.getPromptById('a'))});
    assert.equal(target.manager.getPromptById('b'),existingContent);assert.equal(existingContent.content,'current body must stay');
    assert.equal(order.find(item=>item.identifier==='extra').enabled,true);assert.equal(order.find(item=>item.identifier==='tail').enabled,false);
    assert.deepEqual(plain(settings.switchProfiles.map(profile=>profile.name)),['角色 A','角色 A（导入1）','角色 B']);
    assert.equal(settings.switchProfiles[1].presetName,'目标预设');assert.equal(settings.switchProfiles[1].sourcePresetName,'来源预设');
    assert.equal(JSON.stringify(settings).includes('完整正文'),false);
    await applySwitches(target.manager,settings.switchProfiles[2].states);
    assert.equal(order.find(item=>item.identifier==='a').enabled,true);assert.equal(order.find(item=>item.identifier==='b').enabled,false);
    assert.equal(order.find(item=>item.identifier==='main').enabled,true);assert.equal(order.find(item=>item.identifier==='extra').enabled,true);
    const second=await importSwitchProfileConfig(target.manager,settings,data,'目标预设');assert.equal(second.added,0);assert.equal(second.attached,0);
    assert.equal(target.service.prompts.filter(prompt=>prompt.identifier==='a').length,1);assert.equal(settings.switchProfiles[3].name,'角色 A（导入2）');
    assert.equal(original.writes,0);

    // Complete validation runs before any write, including malformed references.
    for(const change of [
        value=>{value.version=999;},value=>{value.profiles=[];},
        value=>{value.profiles[0].states[0].enabled='false';},
        value=>{value.prompts.push(plain(value.prompts[0]));},
        value=>{value.order.push(plain(value.order[0]));},
        value=>{value.prompts.splice(0,1);},
        value=>{value.profiles[0].states.push(plain(value.profiles[0].states[0]));},
    ]){
        const bad=plain(data);change(bad);const before=JSON.stringify(target.service),count=settings.switchProfiles.length,writes=target.writes;
        await assert.rejects(importSwitchProfileConfig(target.manager,settings,bad,'目标预设'));
        assert.equal(JSON.stringify(target.service),before);assert.equal(settings.switchProfiles.length,count);assert.equal(target.writes,writes);
    }
    assert.throws(()=>parseSwitchProfileConfig('{bad json'));
    // A missing protected/system prompt cannot be fabricated from an import.
    const protectedData=plain(data);protectedData.prompts[0].system_prompt=true;
    const protectedTarget=fixture();protectedTarget.service.prompts.splice(1,1);
    await assert.rejects(importSwitchProfileConfig(protectedTarget.manager,{},protectedData,'Target'),/内置条目/);
    assert.equal(protectedTarget.writes,0);
    const stale=fixture();stale.service.prompts.splice(1,1);
    await assert.rejects(importSwitchProfileConfig(stale.manager,{},data,'Target',{assertCurrent(){throw Error('preset switched');}}),/preset switched/);
    assert.equal(stale.writes,0);
    const failed=fixture(),failedSettings={switchProfiles:[]};failed.service.prompts.splice(1,1);failed.service.prompt_order[0].order.splice(1,1);
    const beforeFailure=JSON.stringify(failed.service),promptsRef=failed.service.prompts,orderRef=failed.service.prompt_order[0].order,profilesRef=failedSettings.switchProfiles;failed.fail=true;
    await assert.rejects(importSwitchProfileConfig(failed.manager,failedSettings,data,'Target'),/save failed/);
    assert.equal(JSON.stringify(failed.service),beforeFailure);assert.equal(failed.service.prompts,promptsRef);assert.equal(failed.service.prompt_order[0].order,orderRef);assert.equal(failedSettings.switchProfiles,profilesRef);

    // Exercise the actual import/export controls, FileReader failures and guards.
    const ui=fixture(),uiSettings={switchProfiles:[]};let current='Target',controller,uiSaves=0;
    ui.service.prompts.splice(1,2);ui.service.prompt_order[0].order.splice(1,2);
    const catalog=[{name:'Target',prompts:plain(ui.service.prompts)}];
    const make=()=>createSwitchProfiles({context:{saveSettingsDebounced(){uiSaves++;}},settings:uiSettings,getManager:()=>ui.manager,getPresetName:()=>current,getPresetCatalog:()=>catalog,onRefresh(){}});
    controller=make();controller.mount(d.querySelector('#host'));
    const btn=text=>{const found=[...d.querySelectorAll('button')].find(node=>node.textContent===text);assert.ok(found,`button ${text}`);return found;};
    const click=async text=>{btn(text).click();await settle();};
    const upload=async content=>{
        const input=d.querySelector('input[type=file]');assert.ok(input);
        Object.defineProperty(input,'files',{configurable:true,value:[new w.File([content],'方案.json',{type:'application/json'})]});
        input.dispatchEvent(new w.Event('change'));await settle();await settle();
    };
    await click('角色方案');assert.ok(btn('导入配置'));assert.ok(btn('导出配置'));
    await upload('{invalid');assert.match(d.querySelector('[role=status]').textContent,/导入失败/);assert.equal(btn('导入配置').disabled,false);assert.equal(uiSettings.switchProfiles.length,0);
    accept=false;await upload(JSON.stringify(data));assert.match(d.querySelector('[role=status]').textContent,/已取消/);assert.equal(ui.writes,0);accept=true;
    await upload(JSON.stringify(data));assert.match(confirmation,/来源预设/);assert.equal(uiSettings.switchProfiles.length,2);assert.equal(ui.manager.getPromptById('a').content,original.manager.getPromptById('a').content);assert.equal(uiSaves,1);
    assert.match(d.querySelector('[role=status]').textContent,/补齐 2 个条目/);
    await click('导出配置');assert.ok(downloaded);assert.match(d.querySelector('[role=status]').textContent,/已导出 2 个方案/);
    const readBlob=blob=>new Promise((resolve,reject)=>{const reader=new w.FileReader();reader.onload=()=>resolve(JSON.parse(reader.result));reader.onerror=reject;reader.readAsText(blob);});
    const roundtrip=await readBlob(downloaded);assert.equal(roundtrip.type,'baishui-switch-profiles');assert.equal(roundtrip.profiles.length,2);
    // Newly restored entries are valid scope members after a settings reload.
    btn('关闭').click();controller.destroy();const host=d.createElement('div');host.id='host';d.body.append(host);
    uiSettings.switchProfiles=plain(uiSettings.switchProfiles);controller=make();controller.mount(host);await click('角色方案');
    d.querySelector('[aria-label="使用方案 角色 B"]').click();await settle();
    assert.equal(d.querySelector('.bs-switch-modal'),null);assert.equal(ui.service.prompt_order[0].order.find(item=>item.identifier==='a').enabled,true);
    await click('角色方案');current='Other';await upload(JSON.stringify(data));assert.equal(uiSettings.switchProfiles.length,2);assert.equal(ui.manager.getPromptById('a').content,original.manager.getPromptById('a').content);
    controller.destroy();w.close();
    console.log('PASS: config roundtrip, missing/disabled prompt recovery, detached positions, existing content and target ordering, same-name schemes, repeat imports, validation, protected prompts, rollback, real file controls, cancel/malformed files, imported scope persistence and stale preset guards.');
}
main().catch(error=>{console.error(error);process.exitCode=1;});
