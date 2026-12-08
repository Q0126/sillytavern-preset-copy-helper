function el(tag, props = {}, text) {
    const node=Object.assign(document.createElement(tag),props);
    if(text!==undefined) node.textContent=text;
    return node;
}
function button(text, action) {
    const node=el('button',{type:'button',className:'menu_button'},text);
    node.addEventListener('click',action);return node;
}
function orderFor(manager) {
    if(!manager?.activeCharacter || typeof manager.getPromptOrderForCharacter!=='function') throw new Error('预设条目尚未加载，请稍后重试。');
    return manager.getPromptOrderForCharacter(manager.activeCharacter);
}
export function captureSwitches(manager) {
    const states=orderFor(manager).filter(item=>{
        const prompt=manager.getPromptById?.(item.identifier);
        return prompt && manager.isPromptToggleAllowed?.(prompt)!==false;
    }).map(item=>({identifier:item.identifier,enabled:item.enabled===true}));
    if(!states.length) throw new Error('当前没有可保存的条目开关。');
    return states;
}
export async function applySwitches(manager, states) {
    if(!Array.isArray(states) || !states.length) throw new Error('此方案没有开关记录，请重新保存。');
    const order=orderFor(manager), saved=new Map(states.map(item=>[item.identifier,item.enabled===true]));
    const changes=[], matched=new Set();
    let added=0;
    for(const item of order) {
        const prompt=manager.getPromptById?.(item.identifier);
        if(!prompt || manager.isPromptToggleAllowed?.(prompt)===false) continue;
        if(!saved.has(item.identifier)) { added++; continue; }
        matched.add(item.identifier);
        if(item.enabled!==saved.get(item.identifier)) changes.push({item,before:item.enabled,after:saved.get(item.identifier)});
    }
    if(!matched.size) throw new Error('方案里的条目已不存在，请重新保存方案。');
    const result={changed:changes.length,missing:states.filter(item=>!matched.has(item.identifier)).length,added};
    if(!changes.length) return result;
    const counts=manager.tokenHandler?.getCounts?.();
    for(const change of changes) {change.item.enabled=change.after;if(counts)counts[change.item.identifier]=null;}
    try { await manager.saveServiceSettings(); }
    catch(error) { for(const change of changes) change.item.enabled=change.before; manager.render(false); throw error; }
    manager.render(false);
    return result;
}

// Shared built-ins occur in unrelated presets; they cannot prove ownership.
const switchBuiltins=new Set(['main','nsfw','jailbreak','enhanceDefinitions','charDescription','charPersonality','scenario','personaDescription','worldInfoBefore','worldInfoAfter','chatHistory','dialogueExamples']);
const switchConfigType='baishui-switch-profiles';
const copyConfig=value=>JSON.parse(JSON.stringify(value));
const configRecord=value=>value!==null&&typeof value==='object'&&!Array.isArray(value);
const configId=value=>typeof value==='string'&&value.length>0&&value.length<=500&&!['__proto__','prototype','constructor'].includes(value);

// Backups carry prompt definitions; regular stored profiles remain lightweight.
export function parseSwitchProfileConfig(value) {
    const data=typeof value==='string'?JSON.parse(value.replace(/^\uFEFF/u,'')):copyConfig(value);
    if(!configRecord(data)||data.type!==switchConfigType||data.version!==1)throw new Error('不是支持的角色方案配置文件。');
    if(typeof data.presetName!=='string'||!data.presetName.trim()||!Array.isArray(data.profiles)||!data.profiles.length||data.profiles.length>1000||!Array.isArray(data.prompts)||data.prompts.length>10000||!Array.isArray(data.order)||data.order.length>10000)throw new Error('配置格式不完整。');
    const promptIds=new Set(),orderIds=new Set();
    for(const prompt of data.prompts) {
        if(!configRecord(prompt)||!configId(prompt.identifier)||promptIds.has(prompt.identifier)||typeof prompt.name!=='string'||(prompt.content!==undefined&&typeof prompt.content!=='string'))throw new Error('配置包含无效或重复的条目。');
        promptIds.add(prompt.identifier);
    }
    for(const item of data.order) {
        if(!configRecord(item)||!configId(item.identifier)||orderIds.has(item.identifier)||typeof item.enabled!=='boolean')throw new Error('配置包含无效或重复的条目顺序。');
        orderIds.add(item.identifier);
    }
    for(const profile of data.profiles) {
        if(!configRecord(profile)||typeof profile.name!=='string'||!profile.name.trim()||profile.name.length>500||!Array.isArray(profile.states)||!profile.states.length||profile.states.length>10000)throw new Error('配置包含无效的方案。');
        const ids=new Set();
        for(const state of profile.states) {
            if(!configRecord(state)||!configId(state.identifier)||typeof state.enabled!=='boolean'||ids.has(state.identifier)||!promptIds.has(state.identifier)||!orderIds.has(state.identifier))throw new Error('配置缺少方案引用的条目正文或顺序，无法补齐。');
            ids.add(state.identifier);
        }
    }
    return data;
}

export function exportSwitchProfileConfig(manager,profiles,presetName) {
    if(!profiles.length)throw new Error('当前没有可导出的角色方案。');
    const ids=new Set(profiles.flatMap(profile=>profile.states.map(item=>item.identifier)));
    const prompts=[...ids].map(id=>{
        const prompt=manager.getPromptById?.(id);
        if(!prompt)throw new Error(`条目「${id}」已经缺失，无法导出它的正文；请先恢复条目或更新方案。`);
        return copyConfig(prompt);
    });
    return parseSwitchProfileConfig({type:switchConfigType,version:1,presetName,exportedAt:new Date().toISOString(),profiles:profiles.map(profile=>({name:profile.name,states:copyConfig(profile.states)})),prompts,order:copyConfig(orderFor(manager))});
}

export async function importSwitchProfileConfig(manager,settings,value,presetName,{assertCurrent=()=>{},saveProfiles=()=>{}}={}) {
    const data=parseSwitchProfileConfig(value),order=orderFor(manager),service=manager.serviceSettings;
    if(!Array.isArray(service?.prompts))throw new Error('当前酒馆没有提供可写入的预设条目，请更新酒馆后重试。');
    const prompts=service.prompts,byId=new Map(prompts.filter(Boolean).map(prompt=>[prompt.identifier,prompt]));
    if(byId.size!==prompts.length||new Set(order.map(item=>item.identifier)).size!==order.length)throw new Error('当前预设包含重复或无效的条目标识，请先修复预设。');
    const required=new Set(data.profiles.flatMap(profile=>profile.states.map(item=>item.identifier)));
    const additions=data.prompts.filter(prompt=>required.has(prompt.identifier)&&!byId.has(prompt.identifier));
    if(additions.some(prompt=>switchBuiltins.has(prompt.identifier)||prompt.system_prompt===true||prompt.marker===true))throw new Error('当前预设缺少内置条目，请先让酒馆完成预设加载；不会用配置文件重建内置项。');
    const attached=new Set(order.map(item=>item.identifier));
    const restoring=data.order.filter(item=>required.has(item.identifier)&&!attached.has(item.identifier));
    const before=new Map(),after=new Map();
    // Place restored entries beside the closest surviving source anchors, while
    // preserving the target's existing entries, states and relative order.
    let previous=null,pending=[];
    const restoringIds=new Set(restoring.map(item=>item.identifier));
    const group=(map,id,items)=>map.set(id,[...(map.get(id)??[]),...items]);
    for(const item of data.order) {
        if(attached.has(item.identifier)) {
            if(pending.length){group(before,item.identifier,pending);pending=[];}
            previous=item.identifier;
        } else if(restoringIds.has(item.identifier))pending.push(copyConfig(item));
    }
    if(pending.length)group(after,previous,pending);
    const nextOrder=[];
    for(const item of order)nextOrder.push(...(before.get(item.identifier)??[]),item,...(after.get(item.identifier)??[]));
    nextOrder.push(...(after.get(null)??[]));
    const existingProfiles=Array.isArray(settings.switchProfiles)?settings.switchProfiles:[];
    const names=new Set(existingProfiles.filter(profile=>profile.presetName===presetName).map(profile=>profile.name));
    const imported=data.profiles.map(profile=>{
        const base=profile.name.trim();let name=base,index=1;
        while(names.has(name))name=`${base}（导入${index++}）`;
        names.add(name);
        return {id:globalThis.crypto?.randomUUID?.()??`${Date.now()}-${Math.random()}`,name,presetName,sourcePresetName:data.presetName,bindingVersion:2,confirmedPresetName:presetName,configVersion:1,states:copyConfig(profile.states)};
    });
    const oldPrompts=prompts.slice(),oldOrder=order.slice(),oldProfiles=settings.switchProfiles;
    assertCurrent();
    try {
        for(const prompt of additions)prompts.push({system_prompt:false,marker:false,...copyConfig(prompt)});
        order.splice(0,order.length,...nextOrder);
        if(additions.length||restoring.length)await manager.saveServiceSettings();
        settings.switchProfiles=[...existingProfiles,...imported];
        await saveProfiles();
    } catch(error) {
        prompts.splice(0,prompts.length,...oldPrompts);order.splice(0,order.length,...oldOrder);
        // A switch during an awaited save must not roll back another preset.
        if(settings.switchProfiles?.some(profile=>imported.includes(profile)))settings.switchProfiles=oldProfiles;
        manager.render(false);throw error;
    }
    const counts=manager.tokenHandler?.getCounts?.();
    if(counts)for(const item of [...additions,...restoring])counts[item.identifier]=null;
    manager.render(false);
    return {profiles:imported.length,added:additions.length,attached:restoring.length,retained:required.size-additions.length};
}

function downloadSwitchConfig(data,name) {
    const url=URL.createObjectURL(new Blob([JSON.stringify(data,null,2)],{type:'application/json'}));
    const link=el('a',{href:url,download:`${name.replace(/[<>:"/\\|?*\u0000-\u001f]/gu,'_')}-角色方案.json`});
    document.body.append(link);link.click();link.remove();setTimeout(()=>URL.revokeObjectURL(url),1000);
}
function readSwitchConfigFile(file) {
    if(file.size>20*1024*1024)throw new Error('配置文件超过 20 MB，请分别导出方案后再导入。');
    return new Promise((resolve,reject)=>{
        const reader=new FileReader();reader.onload=()=>{try{resolve(parseSwitchProfileConfig(String(reader.result)));}catch(error){reject(error);}};
        reader.onerror=()=>reject(new Error('读取配置文件失败。'));reader.readAsText(file);
    });
}
function switchIds(states) {return new Set((states??[]).map(item=>String(item.identifier)).filter(id=>!switchBuiltins.has(id)));}
function switchCatalog(catalog) {return (catalog??[]).filter(item=>typeof item.name==='string'&&Array.isArray(item.prompts)).map(item=>({name:item.name,ids:switchIds(item.prompts)}));}
function switchFit(profile,scope) {
    const ids=switchIds(profile.states);if(!ids.size)return 1;
    return [...ids].filter(id=>scope.ids.has(id)).length/ids.size;
}
export function repairSwitchProfileBindings(profiles,catalog) {
    const scopes=switchCatalog(catalog);let changed=false;
    if(!scopes.length)return false;
    for(const profile of profiles) {
        if(profile.bindingVersion===2)continue;
        const ids=switchIds(profile.states);
        const ranked=scopes.map(scope=>({scope,fit:switchFit(profile,scope)})).sort((a,b)=>b.fit-a.fit);
        const best=ranked[0],next=ranked[1]?.fit??0;
        // Only repair a legacy label when the stored IDs identify one clear owner.
        if(ids.size&&best.fit>=.8&&next<.5&&(best.fit===1||ids.size>=3)) {
            if(profile.presetName!==best.scope.name) {profile.previousPresetName=profile.presetName;profile.presetName=best.scope.name;changed=true;}
        }
        const declared=scopes.find(scope=>scope.name===profile.presetName);
        if(declared&&switchFit(profile,declared)>=.5){profile.bindingVersion=2;changed=true;}
    }
    return changed;
}

// Only identifiers and boolean switches are stored. Prompt contents and ordering
// stay in the shared preset; each preset has its own independent named schemes.
export function createSwitchProfiles({context,settings,getManager,getPresetName,waitForPreset=async()=>{},getPresetCatalog=()=>[],onRefresh}) {
    if(!Array.isArray(settings.switchProfiles)) settings.switchProfiles=[];
    let destroyed=false,busy=false,dialog=null,message='';
    const hosts=new Set();
    let displayedPreset=getPresetName();
    async function ensurePreset(name) {
        if(destroyed||getPresetName()!==name)throw new Error('当前预设已切换，请重新打开角色方案。');
        await waitForPreset();
        if(destroyed||getPresetName()!==name)throw new Error('当前预设已切换，请重新打开角色方案。');
    }
    let catalog=[],catalogScopes=new Map(),renderDialog=null;
    const compatible=(profile,name=profile.presetName)=>{
        const scope=catalogScopes.get(name);
        return !scope||switchFit(profile,scope)>=.5;
    };
    const confirmed=profile=>profile.confirmedPresetName===profile.presetName;
    const visible=profile=>confirmed(profile)||compatible(profile);
    const profiles=()=>settings.switchProfiles.filter(profile=>profile.presetName===getPresetName()&&visible(profile));
    function checkBindings(){
        catalog=getPresetCatalog()??[];catalogScopes=new Map(switchCatalog(catalog).map(item=>[item.name,item]));
        // Explicitly imported entries belong to this target even before the user
        // writes their working edits back to the preset file. Only IDs are kept.
        for(const profile of settings.switchProfiles)if(profile.configVersion===1&&confirmed(profile)){
            const scope=catalogScopes.get(profile.presetName);if(scope)for(const id of switchIds(profile.states))scope.ids.add(id);
        }
        if(repairSwitchProfileBindings(settings.switchProfiles,catalog)){save();renderDialog?.();}
    }
    function captureCurrent(name){
        const states=captureSwitches(getManager());
        if(!compatible({presetName:name,states}))throw new Error('当前条目与已保存的预设不一致，请等待加载完成；若仍有提示，请先保存或重新选择预设。');
        return states;
    }
    const save=()=>context.saveSettingsDebounced?.();
    const currentMatches=profile=>{
        try {
            const states=captureSwitches(getManager());
            const saved=new Map(profile.states.map(item=>[item.identifier,item.enabled]));
            return states.length===saved.size && states.every(item=>saved.has(item.identifier)&&saved.get(item.identifier)===item.enabled);
        } catch {return false;}
    };
    const report=error=>{message=error.message;refresh();};
    const confirm=async text=>context.Popup?.show?.confirm ? context.Popup.show.confirm(text,null) : window.confirm(text);
    async function apply(profile) {
        if(busy||destroyed) return false;
        if(profile.presetName!==getPresetName()) {report(new Error('当前预设已切换，请选择当前预设的方案。'));return false;}
        busy=true;message=`正在切换到「${profile.name}」…`;refresh();
        try {
            await ensurePreset(profile.presetName);checkBindings();
            if(profile.presetName!==getPresetName()||!visible(profile))throw new Error('这个旧方案不属于当前预设，请在“⋯”中调整归属。');
            const current=captureCurrent(profile.presetName),savedIds=switchIds(profile.states),currentIds=switchIds(current);
            if(savedIds.size&&![...savedIds].some(id=>currentIds.has(id)))throw new Error('原方案条目已无法匹配。请先调好当前开关，再点“⋯ → 更新为当前开关”。');
            const result=await applySwitches(getManager(),profile.states);
            if(getPresetName()!==profile.presetName)return false;
            message=`已切换「${profile.name}」`;
            if(result.added||result.missing) message+=` · ${result.added} 个新增条目保持原开关，${result.missing} 个旧条目已失效，可重新保存方案`;
            return result.added===0&&result.missing===0;
        } catch(error) { if(getPresetName()===profile.presetName)message=`切换失败：${error.message}`;return false; }
        finally {busy=false;if(!destroyed){refresh();onRefresh();}}
    }
    function mount(host) {hosts.add(host);refresh();}
    function refresh() {
        const selectedPreset=getPresetName();
        if(displayedPreset!==selectedPreset) {
            displayedPreset=selectedPreset;message='';dialog?.close();
        }
        for(const host of hosts) {
            if(!host.isConnected) {hosts.delete(host);continue;}
            const count=profiles().length;
            const fingerprint=JSON.stringify([busy,getPresetName(),count]);
            if(host.dataset.switchFingerprint===fingerprint)continue;
            host.dataset.switchFingerprint=fingerprint;host.replaceChildren();
            const launch=button('角色方案',()=>showDialog().catch(error=>{report(error);globalThis.toastr?.error?.(error.message);}));
            launch.title=`管理当前预设的 ${count} 个角色方案`;launch.disabled=busy;
            launch.setAttribute('aria-haspopup','dialog');host.append(launch);
        }
        if(dialog?.open) {
            dialog.querySelectorAll('button,input,select').forEach(node=>{node.disabled=busy;});
            const status=dialog.querySelector('[role=status]');if(status){status.textContent=message;status.hidden=!message;}
            const available=new Map(profiles().map(profile=>[profile.id,profile]));
            for(const choose of dialog.querySelectorAll('[data-bs-switch-id]')) {
                const profile=available.get(choose.dataset.bsSwitchId);
                const active=profile&&currentMatches(profile);choose.setAttribute('aria-pressed',String(!!active));
                choose.querySelector('.bs-switch-state').textContent=active?'当前开关':'使用';
            }
        }
    }
    async function showDialog() {
        if(destroyed||dialog?.open) return;
        const presetName=getPresetName();
        if(!presetName || !getManager()) throw new Error('请先选择一份 Chat Completion 预设。');
        await ensurePreset(presetName);
        if(dialog?.open||destroyed)return;
        checkBindings();captureSwitches(getManager());
        const modal=el('dialog',{className:'bs-theme-modal bs-preset-modal bs-switch-modal'});dialog=modal;
        const header=el('div',{className:'bs-theme-header'});
        header.append(el('strong',{},'角色条目方案'),button('关闭',()=>{if(!busy)modal.close();}));
        const label=el('div',{className:'bs-theme-status bs-switch-preset-label',title:presetName},`当前预设：${presetName}`);
        const actions=el('form',{id:'bs-switch-create',className:'bs-preset-actions bs-switch-create',hidden:true});
        const name=el('input',{type:'text',className:'text_pole'});name.setAttribute('aria-label','方案名称');
        const nameLabel=el('label',{},'方案名称');nameLabel.append(name);
        const search=el('input',{type:'text',className:'text_pole bs-switch-search',placeholder:'搜索已存方案'});search.setAttribute('aria-label','搜索角色方案');
        const setCreating=open=>{actions.hidden=!open;create.setAttribute('aria-expanded',String(open));(open?name:create).focus();};
        const create=button('新建方案',()=>setCreating(actions.hidden));create.setAttribute('aria-expanded','false');create.setAttribute('aria-controls',actions.id);
        const toolbar=el('div',{className:'bs-switch-toolbar'});toolbar.append(search,create);
        const transfers=el('div',{className:'bs-switch-transfers'});
        const importFile=el('input',{type:'file',accept:'.json,application/json',hidden:true});
        importFile.setAttribute('aria-label','选择角色方案配置文件');
        const exportConfig=async selected=>{
            if(busy)return;
            busy=true;refresh();
            try {
                assertCurrent();await ensurePreset(presetName);checkBindings();captureCurrent(presetName);
                const data=exportSwitchProfileConfig(getManager(),selected??profiles(),presetName);
                downloadSwitchConfig(data,selected?.[0]?.name??presetName);
                message=`已导出 ${data.profiles.length} 个方案，包含 ${data.prompts.length} 个条目的正文与开关。`;
            }catch(error){message=`导出失败：${error.message}`;}
            finally {busy=false;refresh();}
        };
        transfers.append(button('导入配置',()=>{if(!busy)importFile.click();}),button('导出配置',()=>exportConfig()),importFile);
        importFile.addEventListener('change',async()=>{
            const file=importFile.files?.[0];importFile.value='';if(!file||busy)return;
            busy=true;message='正在读取配置…';refresh();
            try {
                const data=await readSwitchConfigFile(file);
                assertCurrent();await ensurePreset(presetName);checkBindings();captureCurrent(presetName);
                const manager=getManager(),service=manager.serviceSettings,character=manager.activeCharacter;
                const promptArray=service?.prompts,promptOrder=orderFor(manager);
                const assertTarget=()=>{
                    assertCurrent();
                    if(destroyed||manager!==getManager()||manager.serviceSettings!==service||manager.activeCharacter!==character||service?.prompts!==promptArray||orderFor(manager)!==promptOrder)throw new Error('当前条目已切换，请重新打开角色方案。');
                };
                const ids=new Set(data.profiles.flatMap(profile=>profile.states.map(item=>item.identifier)));
                const missing=data.prompts.filter(prompt=>ids.has(prompt.identifier)&&!manager.getPromptById?.(prompt.identifier)).length;
                const source=data.presetName===presetName?'':`\n来源预设：${data.presetName}`;
                if(!await confirm(`向当前预设「${presetName}」导入 ${data.profiles.length} 个角色方案，并补齐 ${missing} 个缺失条目？${source}\n已有条目的正文和开关保留，同名方案另存。配置文件含提示词正文。`)){message='已取消导入。';return;}
                assertTarget();await ensurePreset(presetName);assertTarget();
                const result=await importSwitchProfileConfig(manager,settings,data,presetName,{assertCurrent:assertTarget,saveProfiles:save});
                checkBindings();search.value='';render();
                message=`已导入 ${result.profiles} 个方案，补齐 ${result.added} 个条目、恢复 ${result.attached} 个列表位置。点击方案名称使用开关。`;
            }catch(error){message=`导入失败：${error.message}`;}
            finally {busy=false;if(!destroyed){refresh();onRefresh();}}
        });
        const list=el('div',{className:'bs-theme-scroll'});
        const status=el('div',{className:'bs-theme-status',role:'status'});
        const assertCurrent=()=>{if(presetName!==getPresetName())throw new Error('当前预设已切换，请重新打开角色方案。');};
        const assignOwner=(profile,target)=>{
            if(busy||destroyed||presetName!==getPresetName())return;
            if(!catalog.some(item=>item.name===target)){report(new Error('目标预设已不存在，请重新打开角色方案。'));return;}
            if(profile.presetName!==target)profile.previousPresetName=profile.presetName;
            profile.presetName=target;profile.confirmedPresetName=target;profile.bindingVersion=2;
            save();search.value='';message=`已确认「${profile.name}」归属到「${target}」`;
            if(target!==presetName)message+='，切换到该预设后可查看。';
            render();refresh();
        };
        const render=()=>{
            list.replaceChildren();
            const query=search.value.normalize('NFKC').toLocaleLowerCase().trim();
            for(const profile of profiles().filter(profile=>profile.name.normalize('NFKC').toLocaleLowerCase().includes(query))) {
                const row=el('div',{className:'bs-switch-row'});
                const choose=button('',async()=>{
                    try {assertCurrent();if(await apply(profile))modal.close();}catch(error){report(error);}
                });
                choose.className='bs-switch-choose';choose.dataset.bsSwitchId=profile.id;choose.setAttribute('aria-label',`使用方案 ${profile.name}`);
                const active=currentMatches(profile);choose.setAttribute('aria-pressed',String(active));
                choose.append(el('span',{className:'bs-switch-name'},profile.name),el('small',{className:'bs-switch-state'},active?'当前开关':'使用'));
                const main=el('div',{className:'bs-switch-main'});main.append(choose);row.append(main);
                const menu=el('details',{className:'bs-switch-menu'}),summary=el('summary',{title:'管理方案'},'⋯');summary.setAttribute('aria-label',`管理方案 ${profile.name}`);menu.append(summary);main.append(menu);
                const buttons=el('div',{className:'bs-switch-menu-panel'});
                buttons.append(button('导出此方案',()=>exportConfig([profile])));
                buttons.append(button('更新为当前开关',async()=>{
                    if(busy)return;
                    try {
                        assertCurrent();
                        if(!await confirm(`用当前的条目开关更新「${profile.name}」？`))return;
                        assertCurrent();await ensurePreset(presetName);
                        checkBindings();profile.states=captureCurrent(presetName);profile.bindingVersion=2;save();message=`已更新「${profile.name}」`;render();refresh();
                    }catch(error){report(error);}
                }));
                buttons.append(button('删除方案',async()=>{
                    if(busy)return;
                    if(!await confirm(`删除方案「${profile.name}」？预设条目不会被删除。`))return;
                    if(destroyed||presetName!==getPresetName())return;
                    settings.switchProfiles=settings.switchProfiles.filter(item=>item.id!==profile.id);save();message='方案已删除';render();refresh();
                }));
                const owner=el('select',{className:'text_pole'});owner.setAttribute('aria-label',`所属预设 ${profile.name}`);
                const owners=[...new Set([profile.presetName,...catalog.map(item=>item.name)])];
                for(const value of owners)owner.append(el('option',{value},value));owner.value=profile.presetName;
                buttons.append(el('small',{},'所属预设'),owner,button('保存归属',async()=>{
                    if(busy||!owner.value)return;
                    const target=owner.value;
                    if(target!==profile.presetName&&!await confirm(`把「${profile.name}」移到预设「${target}」？方案的开关记录会保留。`))return;
                    if(destroyed||presetName!==getPresetName())return;
                    assignOwner(profile,target);
                }));
                menu.append(buttons);list.append(row);
                const scope=catalogScopes.get(profile.presetName),ids=switchIds(profile.states);
                if(confirmed(profile)&&scope&&ids.size){
                    const matched=[...ids].filter(id=>scope.ids.has(id)).length;
                    if(matched<ids.size)row.append(el('small',{className:'bs-switch-match-note'},matched ? `${ids.size-matched} 个原条目无法匹配；使用时只切换仍匹配的条目，也可在“⋯”中更新方案。` : '原方案条目无法匹配。请调好当前开关，再点“⋯ → 更新为当前开关”。'));
                }
            }
            if(!list.childElementCount)list.append(el('p',{},search.value?'没有匹配的角色方案':'当前预设还没有角色方案。'));
            const unresolved=settings.switchProfiles.filter(profile=>profile.presetName===presetName&&!visible(profile));
            if(unresolved.length){
                const recovery=el('details',{className:'bs-switch-recovery'});recovery.append(el('summary',{},`待确认归属的旧方案（${unresolved.length}）`));
                for(const profile of unresolved){
                    const row=el('div',{className:'bs-switch-recover-row'}),owner=el('select',{className:'text_pole'});
                    owner.setAttribute('aria-label',`修复归属 ${profile.name}`);for(const item of catalog)owner.append(el('option',{value:item.name},item.name));owner.value=profile.presetName;
                    row.append(el('span',{},profile.name),owner,button('调整归属',()=>assignOwner(profile,owner.value)));recovery.append(row);
                }
                list.append(recovery);
            }
        };
        const saveProfile=async event=>{
            event.preventDefault();
            if(busy)return;
            try {
                assertCurrent();await ensurePreset(presetName);checkBindings();const text=name.value.trim();if(!text)throw new Error('请填写角色或方案名字。');
                if(settings.switchProfiles.some(profile=>profile.presetName===presetName&&profile.name===text))throw new Error('同名方案已存在，请点它旁边的“更新为当前开关”。');
                settings.switchProfiles.push({id:globalThis.crypto?.randomUUID?.()??`${Date.now()}-${Math.random()}`,presetName,bindingVersion:2,name:text,states:captureCurrent(presetName)});
                save();message=`已保存「${text}」`;name.value='';search.value='';setCreating(false);render();refresh();
            }catch(error){report(error);}
        };
        const submit=el('button',{type:'submit',className:'menu_button'},'保存方案');
        actions.append(nameLabel,submit,button('取消',()=>{name.value='';setCreating(false);}));actions.addEventListener('submit',saveProfile);
        const note=el('div',{className:'bs-theme-note'},'配置文件包含提示词正文；导入会补齐缺失条目，已有条目保持原内容。修改条目后，如需写回预设文件，请点酒馆原来的保存按钮。');
        renderDialog=render;search.addEventListener('input',render);
        modal.append(header,label,toolbar,transfers,actions,status,list,note);
        modal.addEventListener('cancel',event=>{if(busy)event.preventDefault();});
        modal.addEventListener('close',()=>{modal.remove();if(dialog===modal){dialog=null;renderDialog=null;}});
        document.body.append(modal);render();modal.showModal();refresh();
    }
    function renamePreset(oldName,newName) {for(const profile of settings.switchProfiles)if(profile.presetName===oldName){if(profile.confirmedPresetName===oldName)profile.confirmedPresetName=newName;profile.presetName=newName;}save();}
    function deletePreset(name) {settings.switchProfiles=settings.switchProfiles.filter(profile=>profile.presetName!==name);save();}
    function destroy() {destroyed=true;for(const host of hosts)host.remove();hosts.clear();dialog?.close();dialog?.remove();dialog=null;}
    return {mount,refresh,renamePreset,deletePreset,destroy};
}
