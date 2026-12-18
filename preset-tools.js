import { createNativePromptSearch } from './prompt-search.js?v=1.14.2';
import { createSwitchProfiles } from './switch-profiles.js?v=1.14.2';
import { createPresetSliderGuard } from './preset-slider-guard.js?v=1.14.2';
import { createPresetDefaults } from './preset-defaults.js?v=1.14.2';
const LIST = '[id$="prompt_manager_list"]';
const norm = value => String(value ?? '').normalize('NFKC').toLocaleLowerCase();
const termsFor = query => norm(query).trim().split(/\s+/u).filter(Boolean);
const matches = (text, terms) => terms.every(term => norm(text).includes(term));
const clone = value => structuredClone(value);
function el(tag, props = {}, text) {
    const node = Object.assign(document.createElement(tag), props);
    if (text !== undefined) node.textContent = text;
    return node;
}
function button(text, action) {
    const node = el('button', { type:'button', className:'menu_button' }, text);
    node.addEventListener('click', action);
    return node;
}

// Read the prompt model, not only mounted DOM rows: folding/virtualization extensions
// can wrap, hide, recycle or temporarily remove those rows.
export function currentPrompts(pm, fallback = {}) {
    const service = pm?.serviceSettings ?? fallback;
    const prompts = Array.isArray(service.prompts) ? service.prompts.filter(Boolean) : [];
    let order;
    if (pm?.activeCharacter && typeof pm.getPromptOrderForCharacter === 'function') {
        order = pm.getPromptOrderForCharacter(pm.activeCharacter);
    } else {
        order = service.prompt_order?.find(item => String(item.character_id) === '100001')?.order;
    }
    const byId = new Map(prompts.map(p => [String(p.identifier), p]));
    return Array.isArray(order) ? order.filter(item => byId.has(String(item.identifier)))
        .map(item => ({ ...byId.get(String(item.identifier)), enabled:item.enabled })) : prompts;
}

export function renamePlan(items, selected, drafts, allowDuplicates = false) {
    const canonical = name => norm(name).normalize('NFD').replace(/\p{M}/gu, '');
    const occupied = new Set(items.filter(item => !selected.has(item.id)).map(item => canonical(item.name)));
    const plan = [];
    for (const item of items.filter(item => selected.has(item.id))) {
        const name = String(drafts.get(item.id) ?? item.name).trim();
        if (!name) throw new Error('名称不能为空。');
        if (!allowDuplicates && (/[<>:"/\\|?*\u0000-\u001f]/u.test(name) || /[. ]$/u.test(name))) throw new Error(`名称含有不支持的字符：${name}`);
        const key = canonical(name);
        if (!allowDuplicates && occupied.has(key)) throw new Error(`名称重复：${name}。请换一个名称。`);
        occupied.add(key);
        if (!allowDuplicates && name !== item.name && canonical(name) === canonical(item.name)) throw new Error('请先改成一个不同的临时名称，再调整大小写或全半角。');
        if (name !== item.name) plan.push({ ...item, newName:name });
    }
    // Renaming files runs sequentially; reject swaps/chains to avoid overwriting a source.
    for (const item of plan) if (!allowDuplicates && items.some(other => other.id !== item.id && canonical(other.name) === canonical(item.newName))) {
        throw new Error(`“${item.newName}”仍是另一项的原名称，请分两次改名。`);
    }
    return plan;
}

// Group names for display only; never rename or reorder the saved presets.
export function groupPresets(items) {
    const groups = new Map(), assigned = new Map();
    const useful = value => /\p{L}/u.test(value) && !/^v?\d+(?:[.\s_-]\d*)*$/iu.test(value);
    const clean = value => value.trim().replace(/[\s_.:：/\-—–]+$/u, '');
    const add = (item, prefix) => {
        const key = norm(prefix);
        if (!groups.has(key)) groups.set(key, { key, name:prefix, items:[] });
        assigned.set(item, key);
    };
    const rest = [];
    for (const item of items) {
        const name = item.name.trim();
        const tag = name.match(/^(?:【([^】]+)】|\[([^\]]+)\]|（([^）]+)）|\(([^)]+)\))/u);
        const split = name.match(/^(.+?)[\s_:：/\-—–]+(?=\S)/u);
        const prefix = tag ? tag.slice(1).find(Boolean)?.trim() : clean(split?.[1] ?? '');
        if (prefix && prefix.length <= 80 && useful(prefix)) add(item, prefix);
        else rest.push(item);
    }
    // Compressed prefix tree: repeated unmarked prefixes need at least two
    // letters, and version numbers must not become part of the group label.
    const root = { children:new Map(), items:[], prefix:'' };
    for (const item of rest) {
        let node = root;
        for (const char of norm(item.name.trim())) {
            if (!node.children.has(char)) node.children.set(char, { children:new Map(), items:[], prefix:node.prefix+char });
            node = node.children.get(char); node.items.push(item);
        }
    }
    const visit = node => {
        if (node.items.length < 2) return;
        let prefix = clean(node.prefix.replace(/v?\d[\d.]*$/iu, ''));
        if ((node.children.size !== 1 || [...node.children.values()][0].items.length !== node.items.length) && (prefix.match(/\p{L}/gu)?.length ?? 0) >= 2 && useful(prefix)) {
            // Retain the spelling/case of the first preset.
            prefix = clean(node.items[0].name.trim().slice(0, prefix.length));
            for (const item of node.items) add(item, prefix);
        } else for (const child of node.children.values()) visit(child);
    };
    for (const child of root.children.values()) visit(child);
    const result = [], ordered = new Map();
    const ungrouped = { key:'__ungrouped__', name:'未分组', items:[] };
    for (const item of items) {
        const key = assigned.get(item);
        if (key === undefined) { ungrouped.items.push(item); continue; }
        if (!ordered.has(key)) { ordered.set(key, groups.get(key)); result.push(groups.get(key)); }
        ordered.get(key).items.push(item);
    }
    if (ungrouped.items.length) result.push(ungrouped);
    return result;
}

// Keep manual placement separate from preset files; names remain untouched.
export function createPresetGrouping({ settings, onSave }) {
    const read = () => {
        const source = settings.presetGrouping ?? {};
        return {
            groups:Array.isArray(source.groups) ? source.groups.filter(g => typeof g?.key === 'string' && g.key.startsWith('custom:') && typeof g.name === 'string') : [],
            assignments:Array.isArray(source.assignments) ? source.assignments.filter(a => typeof a?.presetName === 'string' && typeof a.groupKey === 'string') : [],
            removedAuto:Array.isArray(source.removedAuto) ? source.removedAuto.filter(key => typeof key === 'string') : [],
        };
    };
    const write = state => { settings.presetGrouping = state; onSave(); };
    function list(items) {
        const state = read(), natural = groupPresets(items), result = new Map();
        const removed = new Set(state.removedAuto), assignments = new Map(state.assignments.map(a => [a.presetName,a]));
        const customNames = new Map(state.groups.map(group => [norm(group.name),group.key]));
        for (const group of state.groups) result.set(group.key, { ...group, custom:true, items:[] });
        for (const group of natural) if (group.key !== '__ungrouped__' && !removed.has(group.key) && !customNames.has(norm(group.name))) result.set(group.key, { ...group, items:[] });
        const ungrouped = { key:'__ungrouped__', name:'未分组', items:[] };
        const inferred = new Map(natural.flatMap(group => group.items.map(item => [item.name,group.key])));
        for (const item of items) {
            const assigned = assignments.get(item.name);
            let key = assigned?.groupKey ?? inferred.get(item.name);
            // An imported prefix can match a custom group created earlier. Route
            // it to that folder instead of presenting two identical group names.
            if (key !== '__ungrouped__' && !key.startsWith('custom:')) key = customNames.get(norm(assigned?.groupName ?? key)) ?? key;
            // Preserve a manually chosen automatic group even if its original
            // prefix-matched presets were subsequently renamed or removed.
            if (assigned && !result.has(key) && !key.startsWith('custom:') && key !== ungrouped.key && !removed.has(key) && assigned.groupName) {
                result.set(key, { key, name:assigned.groupName, items:[] });
            }
            (result.get(key) ?? ungrouped).items.push(item);
        }
        return [...result.values(), ...(ungrouped.items.length ? [ungrouped] : [])];
    }
    function create(name, items) {
        name = String(name ?? '').trim();
        if (!name || name.length > 80) throw new Error('请输入 1–80 个字的分组名称。');
        if (norm(name) === norm('未分组') || list(items).some(group => norm(group.name) === norm(name))) throw new Error('已有同名分组，请换一个名称。');
        const state = read(), group = { key:`custom:${globalThis.crypto?.randomUUID?.() ?? `${Date.now()}-${Math.random()}`}`, name };
        write({ ...state, groups:[...state.groups,group] });
        return group.key;
    }
    function move(presetNames, groupKey, items) {
        const group = groupKey === '__ungrouped__' ? { key:groupKey, name:'未分组' } : list(items).find(g => g.key === groupKey);
        if (!group) throw new Error('目标分组已移除，请重新选择。');
        const available = new Set(items.map(item => item.name)), names = new Set(presetNames);
        if (!names.size) throw new Error('请先勾选要移动的预设。');
        if ([...names].some(name => !available.has(name))) throw new Error('预设列表已变化，请重新选择。');
        const state = read();
        write({ ...state, assignments:[...state.assignments.filter(a => !names.has(a.presetName)), ...[...names].map(presetName => ({ presetName, groupKey, groupName:group.name }))] });
    }
    function remove(groupKey, items) {
        const group = list(items).find(g => g.key === groupKey);
        if (!group || groupKey === '__ungrouped__') throw new Error('请选择要移除的分组。');
        const state = read(), names = new Set(group.items.map(item => item.name));
        const autoKeys = new Set(group.custom ? [] : [groupKey]);
        if (group.custom) {
            for (const natural of groupPresets(items)) if (natural.key !== '__ungrouped__' && norm(natural.name) === norm(group.name)) autoKeys.add(natural.key);
            for (const assigned of state.assignments) if (!assigned.groupKey.startsWith('custom:') && assigned.groupKey !== '__ungrouped__' && norm(assigned.groupName ?? assigned.groupKey) === norm(group.name)) autoKeys.add(assigned.groupKey);
        }
        const assignments = state.assignments.map(a => names.has(a.presetName) || a.groupKey === groupKey || autoKeys.has(a.groupKey) ? { presetName:a.presetName, groupKey:'__ungrouped__', groupName:'未分组' } : a);
        for (const name of names) if (!assignments.some(a => a.presetName === name)) assignments.push({ presetName:name, groupKey:'__ungrouped__', groupName:'未分组' });
        write({ groups:state.groups.filter(g => g.key !== groupKey), assignments, removedAuto:[...new Set([...state.removedAuto,...autoKeys])] });
    }
    function renamePreset(oldName, newName) {
        if (!oldName || !newName || oldName === newName) return;
        const state = read();
        if (state.assignments.some(a => a.presetName === oldName)) write({ ...state, assignments:state.assignments.map(a => a.presetName === oldName ? { ...a, presetName:newName } : a) });
    }
    function deletePreset(name) {
        const state = read();
        if (state.assignments.some(a => a.presetName === name)) write({ ...state, assignments:state.assignments.filter(a => a.presetName !== name) });
    }
    return { list, create, move, remove, renamePreset, deletePreset };
}

export function createPresetTools({ context, settings, onRefresh }) {
    let openai, presetModule, destroyed = false, query = '', modal, busy = false;
    let appearanceDialog=null, refreshPresetView=null;
    const bars = new Map();
    let nativeSelect=null,presetLaunch=null,switchHost=null,selectObserver=null;
    const pm = () => openai?.promptManager;
    const fallback = () => openai?.oai_settings ?? context.chatCompletionSettings ?? {};
    const presetGrouping=createPresetGrouping({settings,onSave:()=>context.saveSettingsDebounced?.()});
    const originalDefaults=createPresetDefaults({settings,onSave:()=>context.saveSettingsDebounced?.()});
    const ready = Promise.all([
        import('../../../openai.js').then(module => { openai = module; }),
        import('../../../preset-manager.js').then(module => { presetModule = module; }),
    ].map(promise => promise.catch(error => console.warn('[白水预设工具]', error))))
        .then(() => { if (!destroyed) { capturePresetDefaults();onRefresh(); } });
    const notify = message => globalThis.toastr?.error?.(message);
    function getManager() { return presetModule?.getPresetManager?.('openai'); }
    // A manager may retain an old select after another extension replaces the UI.
    // The live selected option owns scope; never prefer a cached manager label.
    function currentPresetName() {
        const select=document.querySelector('select#settings_preset_openai');
        return select ? (select.selectedOptions?.[0]?.textContent ?? '') : (fallback().preset_settings_openai ?? '');
    }
    const waitForPreset=async()=>{await openai?.getPresetApplicationPromise?.();};
    function savedPreset(name){
        const manager=getManager(),preset=manager?.getCompletionPresetByName?.(name);if(preset)return preset;
        const list=manager?.getPresetList?.(),index=Array.isArray(list?.preset_names)?list.preset_names.indexOf(name):list?.preset_names?.[name];return list?.presets?.[index];
    }
    function capturePresetDefaults(){
        // Capture the entire saved catalog, including presets not selected yet.
        // Never snapshot oai_settings: it may contain unsaved manual edits.
        const list=getManager()?.getPresetList?.(),names=new Set([...(document.querySelector('select#settings_preset_openai')?.options??[])].map(option=>option.text));
        for(const name of Array.isArray(list?.preset_names)?list.preset_names:Object.keys(list?.preset_names??{}))names.add(name);
        originalDefaults.capture([...names].filter(name=>!originalDefaults.get(name)).map(name=>({name,preset:savedPreset(name)})));
    }
    function presetCatalog(){
        const manager=getManager();
        const names=[...(document.querySelector('select#settings_preset_openai')?.options??[])].map(option=>option.text);
        const list=manager?.getPresetList?.();
        return names.map(name=>{
            const index=Array.isArray(list?.preset_names) ? list.preset_names.indexOf(name) : list?.preset_names?.[name];
            const preset=manager?.getCompletionPresetByName?.(name) ?? list?.presets?.[index];
            return {name,prompts:preset?.prompts};
        }).filter(item=>Array.isArray(item.prompts));
    }
    const switchProfiles=createSwitchProfiles({context,settings,getManager:pm,getPresetName:currentPresetName,waitForPreset,getPresetCatalog:presetCatalog,onRefresh});
    const sliders=createPresetSliderGuard({enabled:()=>settings.search,getSettings:fallback,getBindings:()=>openai?.settingsToUpdate,getPreset:()=>originalDefaults.get(currentPresetName())});
    const defaultSubscriptions=[];
    for(const [event,handler] of [
        ['PRESET_RENAMED',data=>{if(data?.apiId==='openai'){originalDefaults.rename(data.oldName,data.newName);presetGrouping.renamePreset(data.oldName,data.newName);onRefresh();}}],
        ['PRESET_DELETED',data=>{if(data?.apiId==='openai'){originalDefaults.remove(data.name);presetGrouping.deletePreset(data.name);onRefresh();}}],
    ]){
        const type=context.eventTypes?.[event]??context.event_types?.[event];
        if(type&&context.eventSource?.on){context.eventSource.on(type,handler);defaultSubscriptions.push([type,handler]);}
    }
    let jqueryDocument=null;
    function bindPresetChanges() {
        if(!jqueryDocument&&window.jQuery?.fn?.on) {
            jqueryDocument=window.jQuery(document);
            jqueryDocument.on('change.bsPcPresetTools','#settings_preset_openai',onNativeChange);
        }
    }
    const nativeSearch=createNativePromptSearch({getManager:pm,onRefresh,getPresetName:currentPresetName,getGroupState:()=>fallback().extensions?.baibaiToolkit?.presetPromptGroups??savedPreset(currentPresetName())?.extensions?.baibaiToolkit?.presetPromptGroups});
    let searchPreset=currentPresetName();
    function clearPresetSearch(){query='';nativeSearch.destroy();for(const state of bars.values()){state.input.value='';state.lastScroll=0;state.clearButton.hidden=true;state.count.hidden=true;}}
    function syncSearchPreset(){const name=currentPresetName();if(name!==searchPreset){searchPreset=name;clearPresetSearch();}}
    const beforePresetEvent=context.eventTypes?.OAI_PRESET_CHANGED_BEFORE??context.event_types?.OAI_PRESET_CHANGED_BEFORE;
    if(beforePresetEvent)context.eventSource?.on?.(beforePresetEvent,clearPresetSearch);
    function entries() { return currentPrompts(pm(), fallback()); }
    function mountPresetPicker() {
        const select=document.querySelector('select#settings_preset_openai');
        if(select!==nativeSelect || (select && (!presetLaunch?.isConnected || !switchHost?.isConnected))) {
            selectObserver?.disconnect();nativeSelect?.classList.remove('bs-preset-native-hidden');
            presetLaunch?.remove();switchHost?.remove();nativeSelect=select;
            if(select) {
                presetLaunch=button('',()=>showManager().catch(error=>notify(error.message)));
                presetLaunch.id='bs-preset-launch';presetLaunch.classList.add('bs-preset-launch');
                presetLaunch.setAttribute('aria-haspopup','dialog');presetLaunch.setAttribute('aria-label','选择或批量管理预设');
                select.after(presetLaunch);
                switchHost=el('div',{className:'bs-pc-switcher bs-preset-switcher'});
                const anchor=select.parentElement===document.body ? presetLaunch : select.parentElement;
                anchor.after(switchHost);const roleHost=el('div',{className:'bs-preset-role-host'});
                const appearance=button('预设外观',showAppearance);
                appearance.classList.add('bs-preset-appearance-launch');appearance.setAttribute('aria-haspopup','dialog');
                switchHost.append(roleHost,appearance);switchProfiles.mount(roleHost);
                selectObserver=new MutationObserver(onRefresh);selectObserver.observe(select,{childList:true,subtree:true,characterData:true});
            }
        }
        if(!nativeSelect)return;
        const enabled=!!settings.search;
        nativeSelect.classList.toggle('bs-preset-native-hidden',enabled);
        presetLaunch.hidden=!enabled;switchHost.hidden=!enabled;
        const name=nativeSelect.selectedOptions?.[0]?.textContent || '选择预设';
        if(presetLaunch.dataset.name!==name) {
            presetLaunch.dataset.name=name;
            presetLaunch.replaceChildren(el('span',{className:'bs-preset-launch-name'},name));
        }
        presetLaunch.title=name+' · 选择 / 批量管理';
    }
    function onNativeChange(event) {
        if(event.target?.id!=='settings_preset_openai')return;
        capturePresetDefaults();
        syncSearchPreset();
        switchProfiles.refresh();onRefresh();
        void waitForPreset().then(()=>{if(!destroyed){switchProfiles.refresh();onRefresh();}}).catch(error=>notify(error.message));
    }
    document.addEventListener('change',onNativeChange);
    let searchIndex=new Map();
    function prepareSearchData(list,state){
        const prompts=entries();
        const data=prompts.length?prompts:[...list.querySelectorAll('[data-pm-identifier]')].map(row=>({identifier:row.dataset.pmIdentifier,name:row.querySelector('[data-pm-name]')?.dataset.pmName??row.textContent,content:''}));
        const next=new Map();
        state.data=data.map(prompt=>{
            const id=String(prompt.identifier),name=prompt.name??'',content=prompt.content??'';
            let indexed=searchIndex.get(id);
            if(!indexed||indexed.name!==name||indexed.content!==content)indexed={name,content,text:norm(`${name}\n${content}`)};
            next.set(id,indexed);return {prompt,text:indexed.text};
        });
        searchIndex=next;
    }
    function updateSearch(list,state){
        const changed=state.lastQuery!==query,terms=settings.search?termsFor(query):[];
        state.lastQuery=query;state.bar.hidden=!settings.search;
        if(state.input.value!==query)state.input.value=query;
        state.clearButton.hidden=!query;state.count.hidden=!terms.length;
        const data=state.data??[],found=terms.length?data.filter(item=>terms.every(term=>item.text.includes(term))).map(item=>item.prompt):[];
        nativeSearch.filter(list,found,!!terms.length,state.results,changed);
        // Never rewrite scrollTop during a background refresh / token update.
        if(changed){state.lastScroll=0;if(terms.length&&state.results.scrollTop!==0)state.results.scrollTop=0;}
        const message=terms.length?`找到 ${found.length} / ${data.length} 条${found.length?'':'，试试其他关键词'}`:`${data.length} 条`;
        if(state.count.textContent!==message)state.count.textContent=message;
    }
    function refresh() {
        capturePresetDefaults();sliders.refresh();
        syncSearchPreset();bindPresetChanges();mountPresetPicker();
        const liveLists=[...document.querySelectorAll(LIST)];
        for(const [list,state] of bars)if(!list.isConnected){
            const replacement=liveLists.find(next=>next.id===list.id&&!bars.has(next));
            if(replacement){bars.delete(list);bars.set(replacement,state);nativeSearch.rebind(list,replacement);}
            // Some native renders remove the list, await token/template work,
            // then insert it in a later frame. Keep the owned panel in that gap.
            else if(!liveLists.length)continue;
            else {nativeSearch.restore(list);state.bar.remove();bars.delete(list);}
        }
        for(const list of liveLists){
            let state=bars.get(list);
            if(!state){
                const bar=el('div',{className:'bs-pc-search'}),row=el('div',{className:'bs-pc-search-row'});
                const input=el('input',{type:'text',inputMode:'search',enterKeyHint:'search',className:'text_pole',value:query,placeholder:'搜索本预设条目名称 / 内容',autocomplete:'off'});
                input.setAttribute('aria-label','搜索当前预设条目');
                const clear=()=>{query='';for(const [current,view] of bars)updateSearch(current,view);input.focus({preventScroll:true});};
                const clearButton=button('×',clear);clearButton.className='bs-pc-search-clear';clearButton.title='清除搜索';clearButton.setAttribute('aria-label','清除搜索');
                const count=el('small',{role:'status',className:'bs-pc-count'}),results=el('ul',{className:'text_pole bs-pc-search-results',hidden:true});
                row.append(input,clearButton);bar.append(row,count,results);
                state={bar,input,clearButton,count,results,lastScroll:0};bars.set(list,state);
                results.addEventListener('scroll',()=>{if(results.isConnected)state.lastScroll=results.scrollTop;},{passive:true});
                input.addEventListener('input',()=>{query=input.value;for(const [current,view] of bars)updateSearch(current,view);});
                input.addEventListener('keydown',event=>{if(event.key==='Escape'){event.stopPropagation();clear();}});
            }
            const anchor=nativeSearch.anchor(list),detached=!state.bar.isConnected;
            if(state.bar.parentElement!==anchor.parentElement)anchor.before(state.bar);
            prepareSearchData(list,state);updateSearch(list,state);
            // Only a genuinely detached/reinserted panel needs a one-off restore.
            if(detached&&state.lastScroll&&state.results.scrollTop!==state.lastScroll)state.results.scrollTop=state.lastScroll;
        }
        switchProfiles.refresh();
    }
    async function post(path, body) {
        if (typeof context.getRequestHeaders !== 'function') throw new Error('当前酒馆未提供保存接口，请更新酒馆后重试。');
        const response = await fetch(path, { method:'POST', headers:context.getRequestHeaders(), body:JSON.stringify(body) });
        if (!response.ok) throw new Error(`服务器保存失败（${response.status}），已停止后续操作。`);
        return response;
    }
    // Server first; failed requests must never remove the local item or its option.
    async function changeSaved(item, newName) {
        const manager = getManager();
        if (!manager?.getCompletionPresetByName) throw new Error('当前酒馆不支持预设管理。');
        const { presets, preset_names, settings:apiSettings } = manager.getPresetList();
        if (Array.isArray(preset_names)) throw new Error('此入口仅管理 Chat Completion 预设。');
        const index = preset_names[item.name], data = manager.getCompletionPresetByName(item.name);
        if (index === undefined || !data) throw new Error(`预设已发生变化，请重新打开：${item.name}`);
        const select = document.querySelector('#settings_preset_openai');
        const option = [...(select?.options ?? [])].find(option => option.text === item.name);
        const wasCurrent = currentPresetName() === item.name;
        if (newName) {
            if (Object.keys(preset_names).some(name => norm(name) === norm(newName) && name !== item.name)) throw new Error(`名称已存在：${newName}`);
            const response = await post('/api/presets/save', { name:newName, preset:clone(data), apiId:'openai' });
            const saved = await response.json();
            const actual = saved.name;
            if (!actual || actual !== newName) throw new Error(`服务器调整了名称，请刷新后检查：${actual || newName}`);
            // Register the successful copy even if deleting the old file later fails.
            presets.push(clone(data)); preset_names[actual] = presets.length-1;
            if (select) select.append(el('option', { value:String(preset_names[actual]) }, actual));
        }
        await post('/api/presets/delete', { name:item.name, apiId:'openai' });
        delete preset_names[item.name];option?.remove();
        if(newName){switchProfiles.renamePreset(item.name,newName);originalDefaults.rename(item.name,newName);presetGrouping.renamePreset(item.name,newName);}
        else {switchProfiles.deletePreset(item.name);originalDefaults.remove(item.name);presetGrouping.deletePreset(item.name);}
        if (wasCurrent) {
            const next = newName || Object.keys(preset_names)[0];
            if (newName) {
                select.value = String(preset_names[next]);
                // Renaming must preserve unsaved working prompt contents and switches.
                apiSettings.preset_settings_openai = next;
                if (openai?.oai_settings) openai.oai_settings.preset_settings_openai = next;
            } else if (next && select) {
                if (manager.selectPreset) await manager.selectPreset(String(preset_names[next]));
                else if (window.jQuery) window.jQuery(select).val(String(preset_names[next])).trigger('change');
                else { select.value=String(preset_names[next]); select.dispatchEvent(new Event('change',{bubbles:true})); }
            }
        }
        context.saveSettingsDebounced?.();
    }
    async function changeEntries(plan, deleting, snapshot) {
        const manager = pm(), service = manager?.serviceSettings;
        if (!service || service.prompts !== snapshot.prompts || service.prompt_order !== snapshot.order || manager.activeCharacter !== snapshot.character) {
            throw new Error('当前预设或角色已切换，请重新打开批量管理。');
        }
        const beforePrompts = clone(service.prompts), beforeOrder = clone(service.prompt_order);
        for (const item of plan) {
            const prompt = manager.getPromptById(item.id);
            if (!prompt || prompt.name !== item.name) throw new Error('条目已发生变化，请重新打开批量管理。');
            if (deleting && manager.isPromptDeletionAllowed?.(prompt) !== true) throw new Error('内置条目不能删除。');
            if (!deleting && manager.isPromptEditAllowed?.(prompt) === false) throw new Error('此条目不允许编辑。');
        }
        if (deleting) {
            const ids = new Set(plan.map(item => item.id));
            service.prompts.splice(0,service.prompts.length,...service.prompts.filter(p => !ids.has(p.identifier)));
            for (const order of service.prompt_order ?? []) order.order = order.order.filter(p => !ids.has(p.identifier));
        } else for (const item of plan) manager.getPromptById(item.id).name = item.newName;
        try { await manager.saveServiceSettings(); }
        catch (error) {
            service.prompts.splice(0,service.prompts.length,...beforePrompts);
            if (Array.isArray(service.prompt_order)) service.prompt_order.splice(0,service.prompt_order.length,...beforeOrder);
            manager.render(false); throw error;
        }
        manager.render(false); onRefresh();
    }
    const presetLayout = () => settings.presetAppearance === 'b' ? 'b' : 'a';
    function showAppearance() {
        if(destroyed)return;
        if(appearanceDialog?.open){appearanceDialog.focus();return;}
        const dialog=el('dialog',{className:'bs-theme-modal bs-preset-appearance-modal',ariaLabel:'预设外观'});
        appearanceDialog=dialog;
        const header=el('div',{className:'bs-theme-header'});header.append(el('strong',{},'预设外观'),button('关闭',()=>dialog.close()));
        const note=el('p',{className:'bs-appearance-intro'},'选择预设列表的布局');
        const options=el('div',{className:'bs-appearance-options'}),status=el('p',{className:'bs-appearance-status',role:'status'});
        for(const [value,name,description] of [['a','A · 紧凑清单','分组折叠，预设紧凑排列'],['b','B · 侧栏分类','左侧选分组，右侧看预设']]) {
            const choice=button('',()=>{
                settings.presetAppearance=value;context.saveSettingsDebounced?.();
                for(const row of options.children)row.setAttribute('aria-pressed',String(row.dataset.layout===value));
                status.textContent=`已使用${name}`;refreshPresetView?.();
            });
            choice.className='bs-appearance-choice';choice.dataset.layout=value;choice.setAttribute('aria-pressed',String(presetLayout()===value));
            const mini=el('span',{className:`bs-appearance-mini bs-appearance-mini-${value}`,ariaHidden:'true'});
            mini.innerHTML=value==='a'?'<i></i><b></b><b></b><i></i><b></b>':'<i></i><span><b></b><b></b><b></b></span>';
            choice.append(mini,el('strong',{},name),el('small',{},description));options.append(choice);
        }
        dialog.append(header,note,options,status);
        dialog.addEventListener('close',()=>{dialog.remove();if(appearanceDialog===dialog)appearanceDialog=null;});
        document.body.append(dialog);dialog.showModal();
    }
    async function showManager() {
        await ready;
        if (destroyed || modal?.open) return;
        const manager = getManager();
        if (!manager || !pm()) throw new Error('预设尚未加载，请打开 AI 回复配置后重试。');
        let snapshot;
        const dialog = el('dialog', { className:'bs-theme-modal bs-preset-modal bs-preset-picker' }); modal=dialog;
        const header = el('div', { className:'bs-theme-header' });
        const close = button('关闭', () => { if (!busy) dialog.close(); });
        const heading=el('div',{className:'bs-preset-heading'}),titleLine=el('div',{className:'bs-preset-title-line'}),total=el('small',{className:'bs-preset-total'});titleLine.append(el('strong',{},'预设'),total);heading.append(titleLine,el('small',{},'选择要使用的预设'));
        header.append(heading,close);
        const tabs = el('div', { className:'bs-preset-actions' });
        const filter = el('input', { className:'text_pole', type:'search', placeholder:'搜索预设名称' });filter.setAttribute('aria-label','搜索预设');
        const pickerTools=el('div',{className:'bs-preset-picker-tools'});
        let editing=false, grouping=false;
        const batchButton=button('批量管理',()=>{editing=!editing;grouping=false;manage.open=false;load('saved');});
        const groupButton=button('分组管理',()=>{grouping=!grouping;editing=false;manage.open=false;load('saved');});
        pickerTools.append(filter);
        const pickerModes=el('div',{className:'bs-preset-picker-modes'});
        pickerModes.append(groupButton,batchButton);
        const manage=el('details',{className:'bs-preset-manager-menu'});manage.append(el('summary',{},'管理'),pickerModes);header.insertBefore(manage,close);
        const groupControls=el('div',{className:'bs-preset-group-controls'});
        const newGroupForm=el('form',{className:'bs-preset-group-create'});
        const newGroupName=el('input',{className:'text_pole',placeholder:'新分组名称',maxLength:80,ariaLabel:'新分组名称'});
        const createGroup=el('button',{type:'submit',className:'menu_button'},'新建分组');
        newGroupForm.append(newGroupName,createGroup);
        const groupTarget=el('select',{className:'text_pole',ariaLabel:'目标分组'});
        const removeGroup=button('移除分组',()=>{
            if(busy)return;
            try{ensureCatalog();presetGrouping.remove(groupTarget.value,items);selected.clear();render();status.textContent='已移除分组，预设已保留在「未分组」。';}
            catch(error){status.textContent=error.message;}
        });
        const targetRow=el('div',{className:'bs-preset-group-target'});targetRow.append(groupTarget,removeGroup);
        const selectionTools=el('div',{className:'bs-preset-group-selection'});
        const moveGroup=button('移入此组',()=>{
            if(busy)return;
            try{ensureCatalog();const count=selected.size;presetGrouping.move([...selected],groupTarget.value,items);selected.clear();render();status.textContent=`已移动 ${count} 份预设。`;}
            catch(error){status.textContent=error.message;}
        });
        selectionTools.append(button('全选搜索结果',()=>{visible().forEach(item=>selected.add(item.id));render();}),button('取消选择',()=>{selected.clear();render();}),moveGroup);
        groupControls.append(newGroupForm,targetRow,selectionTools);
        groupTarget.addEventListener('change',()=>{removeGroup.disabled=groupTarget.value==='__ungrouped__';});
        newGroupForm.addEventListener('submit',event=>{
            event.preventDefault();if(busy)return;
            try{ensureCatalog();const key=presetGrouping.create(newGroupName.value,items);newGroupName.value='';render();groupTarget.value=key;removeGroup.disabled=false;status.textContent='已新建分组，勾选预设后点「移入此组」。';}
            catch(error){status.textContent=error.message;}
        });
        const controls = el('div', { className:'bs-preset-actions' });
        const prefix = el('input', { className:'text_pole', placeholder:'统一前缀', 'ariaLabel':'统一前缀' });
        const suffix = el('input', { className:'text_pole', placeholder:'统一后缀', 'ariaLabel':'统一后缀' });
        const names = el('div', { className:'bs-preset-actions' });
        const status = el('div', { className:'bs-theme-status', role:'status' });
        const list = el('div', { className:'bs-theme-scroll bs-preset-list' });
        const library=el('div',{className:'bs-preset-library'});
        const categories=el('nav',{className:'bs-preset-categories',ariaLabel:'预设分组'});library.append(categories,list);
        const current=el('div',{className:'bs-preset-current'});current.append(el('span',{},'当前使用'),el('strong',{},currentPresetName()));
        let activeGroup=null;
        const footer = el('div', { className:'bs-preset-actions' });
        let mode='saved', items=[], selected=new Set(), drafts=new Map();
        const groupOpen=new Map(),groupAnimations=new Map();
        const stopGroupAnimations=()=>{for(const [section,entry] of groupAnimations){section.open=entry.opening;entry.animation.cancel();section.style.height='';section.style.overflow='';}groupAnimations.clear();};
        const toggleGroup=(section,summary)=>{
            const previous=groupAnimations.get(section),opening=previous?!previous.opening:!section.open;
            if(!filter.value.trim())groupOpen.set(section.dataset.group,opening);
            section.dataset.expanded=String(opening);summary.setAttribute('aria-expanded',String(opening));
            const from=section.getBoundingClientRect().height;
            previous?.animation.cancel();groupAnimations.delete(section);
            section.style.height='';section.style.overflow='';
            if(!section.animate||window.matchMedia?.('(prefers-reduced-motion: reduce)').matches){section.open=opening;return;}
            section.open=true;
            const to=opening?section.getBoundingClientRect().height:summary.getBoundingClientRect().height;
            section.style.overflow='hidden';
            const animation=section.animate([{height:`${from}px`},{height:`${to}px`}],{duration:220,easing:'cubic-bezier(.2,.7,.2,1)',fill:'both'});
            const entry={animation,opening};groupAnimations.set(section,entry);
            animation.finished.then(()=>{
                if(groupAnimations.get(section)!==entry)return;
                section.open=opening;section.style.height='';section.style.overflow='';groupAnimations.delete(section);animation.cancel();
            }).catch(()=>{});
        };
        const visible = () => items.filter(item => matches(`${item.name}\n${item.content ?? ''}`, termsFor(filter.value)));
        const ensureCatalog = () => {
            const current=manager.getAllPresets();
            if(current.length!==items.length || items.some(item=>!current.includes(item.name))) {load('saved');throw new Error('预设列表已变化，请重新勾选。');}
        };
        const render = () => {
            stopGroupAnimations();list.replaceChildren();categories.replaceChildren();
            dialog.dataset.presetLayout=presetLayout();dialog.classList.toggle('bs-preset-editing',editing);total.textContent=String(items.length);total.hidden=editing||grouping;
            const sidebar=presetLayout()==='b'&&!editing&&!grouping;
            categories.hidden=!sidebar;current.hidden=editing||grouping;
            const allGroups=presetGrouping.list(items),shown=visible();
            const containers=new Map();
            let displayed=shown;
            if(sidebar) {
                if(!allGroups.some(group=>group.key===activeGroup))activeGroup=allGroups.find(group=>group.items.some(item=>item.name===currentPresetName()))?.key??allGroups[0]?.key;
                for(const group of allGroups) {
                    const count=group.items.filter(item=>shown.some(row=>row.id===item.id)).length;
                    if(!count&&filter.value.trim())continue;
                    const category=button('',()=>{activeGroup=group.key;filter.value='';render();});
                    category.className='bs-preset-category';category.dataset.group=group.key;category.setAttribute('aria-pressed',String(!filter.value.trim()&&group.key===activeGroup));
                    category.append(el('span',{},group.name),el('small',{},`${count} 份`));categories.append(category);
                }
                const chosen=allGroups.find(group=>group.key===activeGroup);
                displayed=filter.value.trim()?shown:shown.filter(item=>chosen?.items.some(row=>row.id===item.id));
                const pane=el('div',{className:'bs-preset-pane-heading'});pane.append(el('strong',{},filter.value.trim()?'搜索结果':chosen?.name??'预设'),el('small',{},`${displayed.length} 份`));list.append(pane);
                for(const item of displayed)containers.set(item.id,list);
                if(!displayed.length)list.append(el('p',{className:'bs-preset-group-empty'},filter.value.trim()?'没有匹配的预设':'这个分组还没有预设'));
            } else if(!editing) {
                const shownIds=new Set(shown.map(item=>item.id));
                for(const group of allGroups) {
                    const members=group.items.filter(item=>shownIds.has(item.id));
                    if(!members.length && (filter.value.trim() || !group.custom))continue;
                    const section=el('details',{className:'bs-preset-group'});
                    section.dataset.group=group.key;
                    section.open=!!filter.value.trim() || (groupOpen.get(group.key) ?? true);
                    section.dataset.expanded=String(section.open);
                    const summary=el('summary');summary.setAttribute('aria-expanded',String(section.open));
                    const arrow=el('span',{className:'bs-preset-fold-icon',ariaHidden:'true'});arrow.innerHTML='<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2"><path d="m8 4 8 8-8 8"/></svg>';
                    summary.append(arrow);summary.addEventListener('click',event=>{event.preventDefault();toggleGroup(section,summary);});
                    summary.append(el('span',{className:'bs-preset-group-title'},group.name),el('small',{className:'bs-preset-group-count'},String(members.length)));
                    section.append(summary);
                    section.addEventListener('toggle',()=>{if(!section.isConnected||groupAnimations.has(section))return;section.dataset.expanded=String(section.open);summary.setAttribute('aria-expanded',String(section.open));if(!filter.value.trim())groupOpen.set(group.key,section.open);});
                    if(!members.length)section.append(el('p',{className:'bs-preset-group-empty'},'暂无预设，可在分组管理中添加'));
                    list.append(section);
                    for(const item of members)containers.set(item.id,section);
                }
            }
            for (const item of displayed) {
                if(grouping) {
                    const row=el('label',{className:'bs-preset-group-member'});
                    const check=el('input',{type:'checkbox',checked:selected.has(item.id)});check.setAttribute('aria-label',`分组选择 ${item.name}`);
                    check.addEventListener('change',()=>{check.checked?selected.add(item.id):selected.delete(item.id);updateCount();});
                    row.append(check,el('span',{},item.name));containers.get(item.id).append(row);continue;
                }
                if(!editing) {
                    const option=button('',async()=>{
                        if(busy)return;
                        if(currentPresetName()===item.name){dialog.close();return;}
                        setBusy(true);
                        try {
                            const nativeOption=[...(nativeSelect?.options??[])].find(option=>option.text===item.name);
                            if(!nativeOption)throw new Error('预设列表已变化，请重新打开。');
                            if(typeof manager.selectPreset==='function')await manager.selectPreset(nativeOption.value);
                            else if(window.jQuery)window.jQuery(nativeSelect).val(nativeOption.value).trigger('change');
                            else {nativeSelect.value=nativeOption.value;nativeSelect.dispatchEvent(new Event('change',{bubbles:true}));}
                            dialog.close();
                        }catch(error){status.hidden=false;status.textContent=error.message;}
                        finally{setBusy(false);onRefresh();}
                    });
                    option.className='bs-preset-option';
                    const active=currentPresetName()===item.name;
                    option.setAttribute('aria-pressed',String(active));option.setAttribute('aria-label',`使用预设 ${item.name}`);option.title=item.name;
                    const displayName=item.name.replace(/^(?:\[[^\]]+\]|【[^】]+】)\s*/u,'')||item.name;
                    const label=el('span',{className:'bs-preset-option-label'});label.append(el('span',{className:'bs-preset-option-name'},displayName));
                    if(sidebar&&filter.value.trim())label.append(el('small',{className:'bs-preset-result-group'},allGroups.find(group=>group.items.some(row=>row.id===item.id))?.name??''));
                    const indicator=el('small',{className:'bs-preset-option-state'},active?'✓':'›');indicator.setAttribute('aria-hidden','true');
                    option.append(label,indicator);
                    containers.get(item.id).append(option);continue;
                }
                const row = el('div', { className:'bs-preset-row' });
                const check = el('input', { type:'checkbox', checked:selected.has(item.id), disabled:busy });
                check.setAttribute('aria-label', `选择 ${item.name}`);
                const text = el('label', { className:'bs-preset-name' });
                text.append(check, el('span', {}, item.name));
                const draft = el('input', { className:'text_pole', value:drafts.get(item.id) ?? item.name, disabled:busy });
                draft.setAttribute('aria-label', `新名称：${item.name}`);
                check.onchange=()=>{ check.checked ? selected.add(item.id) : selected.delete(item.id); updateCount(); };
                draft.oninput=()=>{ drafts.set(item.id,draft.value); selected.add(item.id); check.checked=true; updateCount(); };
                row.append(text,draft); list.append(row);
            }
            if (!list.childElementCount) list.append(el('p', {}, '没有匹配的项目'));
            if(grouping) {
                const previous=groupTarget.value;
                groupTarget.replaceChildren();
                for(const group of presetGrouping.list(items).filter(g=>g.key!=='__ungrouped__')) groupTarget.append(el('option',{value:group.key},`${group.name}${group.custom?' · 自定义':''}`));
                groupTarget.append(el('option',{value:'__ungrouped__'},'未分组'));
                if([...groupTarget.options].some(option=>option.value===previous))groupTarget.value=previous;
                removeGroup.disabled=groupTarget.value==='__ungrouped__';
            }
            updateCount();
        };
        const updateCount = () => { status.hidden=!(editing||grouping);if(grouping){status.textContent=`已选 ${selected.size} / ${items.length} 份预设`;return;} if(!editing){status.textContent=`${visible().length} / ${items.length} 份预设`;return;} status.textContent=`${mode==='saved'?'整份 Chat Completion 预设':'当前预设条目'} · 已选 ${selected.size} / ${items.length} 项`; };
        const load = nextMode => {
            mode=nextMode; selected.clear(); drafts.clear(); filter.value='';
            groupControls.hidden=!grouping;manage.hidden=editing||grouping;
            if(grouping)header.insertBefore(groupButton,close);else pickerModes.prepend(groupButton);
            if(editing)header.insertBefore(batchButton,close);else pickerModes.append(batchButton);
            groupButton.textContent=grouping?'完成分组':'分组管理';batchButton.textContent=editing?'完成管理':'批量管理';
            groupButton.setAttribute('aria-pressed',String(grouping));batchButton.setAttribute('aria-pressed',String(editing));
            dialog.classList.toggle('bs-preset-grouping',grouping);
            heading.querySelector('strong').textContent=grouping?'预设分组':'预设';
            heading.querySelector('small').textContent=grouping?'勾选预设，移入指定分组':'选择要使用的预设';
            tabs.hidden=controls.hidden=names.hidden=footer.hidden=!editing;note.hidden=!(editing||grouping);
            filter.placeholder=grouping?'搜索要分组的预设':editing?'搜索名称 / 条目内容':'搜索预设名称';
            if (mode==='entries') {
                const service=pm().serviceSettings;
                snapshot={prompts:service.prompts,order:service.prompt_order,character:pm().activeCharacter};
            }
            items = mode==='saved' ? manager.getAllPresets().map(name=>({id:name,name})) : entries().map(p=>({ ...p,id:p.identifier }));
            for (const tab of tabs.children) tab.setAttribute('aria-pressed',String(tab.dataset.mode===mode));
            note.textContent=grouping ? '移除分组会保留预设并移入「未分组」，不会删除预设。' : mode==='saved' ? '勾选后可逐项填写新名称，或统一加前后缀。改名保留预设内容；删除前会显示确认。' : '只修改当前使用的条目。内置条目禁止删除；如需覆盖已保存的整份预设，完成后再点酒馆原来的保存按钮。';
            render();
        };
        const setBusy = value => {
            busy=value;
            dialog.querySelectorAll('button,input,select').forEach(node=>{node.disabled=value;});
        };
        const run = async deleting => {
            if (busy) return;
            let plan;
            try {
                plan=deleting ? items.filter(item=>selected.has(item.id)) : renamePlan(items,selected,drafts,mode==='entries');
                if (!plan.length) { status.textContent='请先勾选项目并填写要修改的名称。'; return; }
                if (mode==='saved' && deleting && plan.length>=items.length) throw new Error('请至少保留一份预设。');
                if (mode==='entries' && deleting) {
                    const blocked=plan.filter(item=>pm().isPromptDeletionAllowed?.(pm().getPromptById(item.id))!==true);
                    if (blocked.length) throw new Error(`内置条目不能删除，请取消勾选：${blocked.map(p=>p.name).join('、')}`);
                }
                const summary=plan.map(item=>deleting ? item.name : `${item.name} → ${item.newName}`).join('\n');
                const content=el('div',{},`${deleting?'确认删除':'确认改名'} ${plan.length} 项？\n\n${summary}`);
                content.style.whiteSpace='pre-wrap';
                // Use a native ST popup when available, so confirmation is visible over
                // this dialog on mobile; fall back to the browser's confirm dialog.
                const confirmed = context.Popup?.show?.confirm ? await context.Popup.show.confirm('批量操作确认',content) : window.confirm(content.textContent);
                if (!confirmed || destroyed) return;
                setBusy(true);
                if (mode==='entries') { await changeEntries(plan,deleting,snapshot); load(mode); status.textContent=`已${deleting?'删除':'改名'} ${plan.length} 项。`; }
                else {
                    let done=0;
                    try { for (const item of plan) { if (destroyed) throw new Error('操作已停止。'); await changeSaved(item,deleting?null:item.newName); done++; } }
                    catch (error) { load(mode); throw new Error(`已完成 ${done} 项。${error.message} 其余项目未继续处理。`); }
                    load(mode); status.textContent=`已${deleting?'删除':'改名'} ${done} 项。`;
                }
            } catch (error) { status.textContent=error.message; }
            finally { setBusy(false); onRefresh(); }
        };
        for (const [value,label] of [['saved','整份预设'],['entries','当前条目']]) {
            const tab=button(label,()=>load(value));tab.dataset.mode=value;tabs.append(tab);
        }
        controls.append(button('全选搜索结果',()=>{visible().forEach(item=>selected.add(item.id));render();}),button('取消选择',()=>{selected.clear();render();}));
        names.append(prefix,suffix,button('应用到已选名称',()=>{for(const item of items.filter(item=>selected.has(item.id))) drafts.set(item.id,prefix.value+item.name+suffix.value);render();}));
        footer.append(button('保存改名',()=>run(false)),button('删除已选',()=>run(true)));
        const note=el('div',{className:'bs-theme-note'});
        filter.addEventListener('input',render);
        footer.classList.add('bs-preset-picker-footer');
        dialog.append(header,pickerTools,groupControls,tabs,controls,names,status,library,footer,note,current);
        dialog.addEventListener('cancel',event=>{if(busy)event.preventDefault();});
        dialog.addEventListener('close',()=>{stopGroupAnimations();dialog.remove();if(modal===dialog){modal=null;refreshPresetView=null;}});
        refreshPresetView=render;
        document.body.append(dialog);load('saved');dialog.showModal();
    }
    function destroy() {
        destroyed=true;appearanceDialog?.close();appearanceDialog?.remove();appearanceDialog=null;refreshPresetView=null;nativeSearch.destroy();switchProfiles.destroy();sliders.destroy();
        for(const [type,handler] of defaultSubscriptions)context.eventSource?.removeListener?.(type,handler);
        if(beforePresetEvent)context.eventSource?.removeListener?.(beforePresetEvent,clearPresetSearch);
        selectObserver?.disconnect();nativeSelect?.classList.remove('bs-preset-native-hidden');presetLaunch?.remove();switchHost?.remove();document.removeEventListener('change',onNativeChange);jqueryDocument?.off('change.bsPcPresetTools','#settings_preset_openai',onNativeChange);
        for(const state of bars.values())state.bar.remove();
        bars.clear();modal?.close();modal?.remove();modal=null;
    }
    return { refresh, destroy };
}
