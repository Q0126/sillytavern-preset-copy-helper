// Install jsdom in your test environment, then run: node tests/preset-tools.cjs
// DOM integration tests use mocks of the documented/native ST module interfaces.
const { JSDOM } = require('jsdom');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const switches=fs.readFileSync(path.join(__dirname,'../switch-profiles.js'),'utf8').replaceAll('export async function ','async function ').replaceAll('export function ','function ');
const nativeSearch=fs.readFileSync(path.join(__dirname,'../prompt-search.js'),'utf8').replaceAll('export function ','function ');
const source = fs.readFileSync(path.join(__dirname,'../preset-tools.js'),'utf8');
const tick = () => new Promise(resolve => setTimeout(resolve,0));
async function main() {
    const dom = new JSDOM(`<div id="preset-row" class="flex-container"><select id="settings_preset_openai"><option value="0">A</option><option value="1">B</option><option value="2">C</option></select><button id="native-save">保存</button></div><div id="completion_prompt_manager"><ul id="completion_prompt_manager_list"><section hidden><li data-pm-identifier="a">重复</li></section><li data-pm-identifier="b">重复</li><li data-pm-identifier="main">Main</li></ul></div>`, {runScripts:'outside-only'});
    const w = dom.window, d = w.document;
    d.body.insertAdjacentHTML('beforeend','<div class="range-block"><div class="range-block-title">温度</div><div class="range-block-range"><input id="temp_openai" type="range" min="0" max="2" step="0.01"></div><div class="range-block-counter"><input id="temp_counter_openai" type="number"></div></div>');
    w.structuredClone = structuredClone;
    w.HTMLDialogElement.prototype.showModal=function(){this.open=true};
    w.HTMLDialogElement.prototype.close=function(){this.open=false;this.dispatchEvent(new w.Event('close'))};
    w.confirm=()=>true;
    const model={temp_openai:.7,preset_settings_openai:'A',prompts:[{identifier:'a',name:'重复',content:'only hidden needle',system_prompt:false},{identifier:'b',name:'重复',content:'other',system_prompt:false},{identifier:'main',name:'Main Prompt',content:'system',system_prompt:true}],prompt_order:[{character_id:100001,order:[{identifier:'a',enabled:false},{identifier:'b',enabled:true},{identifier:'main',enabled:true}]}]};
    let failSettings=false, edited, saved=0;
    d.querySelector('#temp_openai').addEventListener('input',event=>{model.temp_openai=Number(event.target.value);d.querySelector('#temp_counter_openai').value=model.temp_openai.toFixed(2);});
    const pm={serviceSettings:model,activeCharacter:{id:100001},getPromptOrderForCharacter(c){return model.prompt_order.find(p=>p.character_id===c.id)?.order ?? []},getPromptById(id){return model.prompts.find(p=>p.identifier===id)},isPromptDeletionAllowed(p){return p?.system_prompt===false},isPromptEditAllowed(){return true},isPromptToggleAllowed(p){return p.identifier!=='main'},async saveServiceSettings(){if(failSettings)throw Error('save failed');saved++},render(){},loadPromptIntoEditForm(p){edited=p.identifier},showPopup(){}};
    const presets=[{temperature:.7,prompts:[{content:'AAA'}]},{temperature:1.2,prompts:[{content:'BBB'}]},{temperature:.3,prompts:[]}], preset_names={A:0,B:1,C:2};
    const select=d.querySelector('select');
    const manager={getAllPresets(){return [...select.options].map(o=>o.text)},getPresetList(){return {presets,preset_names,settings:model}},getCompletionPresetByName(name){return presets[preset_names[name]]},getSelectedPresetName(){return select.selectedOptions[0]?.text},async selectPreset(value){select.value=value;model.preset_settings_openai=this.getSelectedPresetName();model.temp_openai=presets[preset_names[model.preset_settings_openai]].temperature}};
    w.openaiModule={oai_settings:model,promptManager:pm};w.presetModule={getPresetManager:()=>manager};
    const calls=[];let failDelete=false,failSave=false;
    w.fetch=async(url,opts)=>{const data=JSON.parse(opts.body);calls.push({url,...data});const fail=url.endsWith('/delete')?failDelete:failSave;return {ok:!fail,status:fail?500:200,json:async()=>({name:data.name})}};
    w.eval(fs.readFileSync(path.join(__dirname,'../preset-defaults.js'),'utf8').replaceAll('export function ','function ')+'\n'+fs.readFileSync(path.join(__dirname,'../preset-slider-guard.js'),'utf8').replaceAll('export function ','function ')+'\n'+switches+'\n'+nativeSearch+'\n'+source.replace(/^import .* from ['\"]\.\/[^'\"]+['\"];\n?/gm,'').replaceAll('export function ','function ').replace("import('../../../openai.js')",'Promise.resolve(window.openaiModule)').replace("import('../../../preset-manager.js')",'Promise.resolve(window.presetModule)')+'\nwindow.exports={createPresetTools,currentPrompts,renamePlan,groupPresets};');
    const settings={search:true,switchProfiles:[{id:'saved-scheme',presetName:'A',name:'Existing role',states:[{identifier:'a',enabled:false},{identifier:'b',enabled:true}]}]};let tool;
    tool=w.exports.createPresetTools({context:{getRequestHeaders:()=>({'Content-Type':'application/json'}),saveSettingsDebounced(){}},settings,onRefresh:()=>tool?.refresh()});
    await tick();tool.refresh();
    const event=(node,type)=>node.dispatchEvent(new w.Event(type,{bubbles:true}));
    const input=(node,value)=>{node.value=value;event(node,'input')};
    const btn=(text,scope=d)=>{const b=[...scope.querySelectorAll('button')].find(n=>n.textContent===text);assert.ok(b,`button ${text}`);return b};
    const draft=name=>[...d.querySelectorAll('.bs-preset-row > input')].find(n=>n.getAttribute('aria-label')===`新名称：${name}`);
    const check=name=>{const n=[...d.querySelectorAll('.bs-preset-name input')].find(n=>n.getAttribute('aria-label')===`选择 ${name}`);assert.ok(n,name);n.checked=true;event(n,'change')};
    const status=()=>d.querySelector('.bs-preset-modal [role=status]').textContent;
    const run=async text=>{btn(text).click();await tick();await tick()};
    assert.equal(d.querySelector('.bs-pc-search #bs-preset-launch'),null);
    assert.equal(d.querySelector('#preset-row').nextElementSibling.classList.contains('bs-preset-switcher'),true);
    assert.equal(d.querySelector('.bs-pc-search .bs-pc-switcher'),null);
    assert.equal(select.classList.contains('bs-preset-native-hidden'),true);
    const openPicker=async()=>{d.querySelector('#bs-preset-launch').click();await tick();};
    await openPicker();assert.equal(d.querySelectorAll('.bs-preset-option').length,3);assert.equal(calls.length,0);
    const pickerSearch=d.querySelector('[aria-label="搜索预设"]');input(pickerSearch,'B');assert.equal(d.querySelectorAll('.bs-preset-option').length,1);
    d.querySelector('.bs-preset-option').click();await tick();assert.equal(model.preset_settings_openai,'B');assert.equal(d.querySelector('.bs-preset-picker'),null);assert.equal(d.querySelector('#temp_counter_openai').value,'1.20');assert.equal(d.querySelector('.bs-preset-default').textContent,'默认 1.20');
    await openPicker();[...d.querySelectorAll('.bs-preset-option')].find(n=>n.querySelector('.bs-preset-option-name').textContent==='A').click();await tick();assert.equal(model.preset_settings_openai,'A');assert.equal(calls.length,0);assert.equal(d.querySelector('#temp_counter_openai').value,'0.70');assert.equal(d.querySelector('.bs-preset-default').textContent,'默认 0.70');assert.equal(d.querySelector('#temp_openai').hasAttribute('inert'),true);
    // Prefix groups are display-only, stable under filtering and collapsible.
    const names=['【Puppy】Alpha','[Puppy]Beta','爱神-Gemini v1','爱神-Gemini v2','我爱你,宝宝','我爱你宝宝','v1.0','Default','孤独'];
    const grouped=w.exports.groupPresets(names.map(name=>({name})));
    assert.deepEqual(JSON.parse(JSON.stringify(grouped.map(g=>[g.name,g.items.map(i=>i.name)]))),[
        ['Puppy',names.slice(0,2)],['爱神',names.slice(2,4)],['我爱你',names.slice(4,6)],['未分组',names.slice(6)]
    ]);
    const additions=names.map((name,i)=>{const option=d.createElement('option');option.value=String(i+10);option.text=name;select.append(option);return option;});
    const savedModel=JSON.stringify(model),writeCount=calls.length;
    await openPicker();assert.equal(d.querySelectorAll('.bs-preset-group').length,4);
    const puppy=[...d.querySelectorAll('.bs-preset-group')].find(g=>g.dataset.group==='puppy');puppy.open=false;puppy.dispatchEvent(new w.Event('toggle'));
    const groupedFilter=d.querySelector('[aria-label="搜索预设"]');input(groupedFilter,'Beta');assert.equal(d.querySelectorAll('.bs-preset-group').length,1);assert.equal(d.querySelector('.bs-preset-group').open,true);assert.match(d.querySelector('.bs-preset-option').textContent,/Beta/);
    input(groupedFilter,'');assert.equal(d.querySelector('[data-group="puppy"]').open,false);assert.equal(d.querySelector('.bs-preset-group:last-child summary .bs-preset-group-title').textContent,'未分组');assert.equal(d.querySelector('[aria-pressed="true"] .bs-preset-option-name').textContent,'A');
    await run('分组管理');assert.equal(d.querySelectorAll('.bs-preset-group-member').length,12);
    const createGroup=name=>{const field=d.querySelector('[aria-label="新分组名称"]');field.value=name;field.form.dispatchEvent(new w.Event('submit',{bubbles:true,cancelable:true}));};
    createGroup('<img src=x onerror=bad()>');assert.equal(d.querySelector('.bs-preset-group img'),null);assert.equal(d.querySelector('.bs-preset-group-title').textContent,'<img src=x onerror=bad()>');await run('移除分组');
    createGroup('常用');const customKey=settings.presetGrouping.groups[0].key;assert.equal(d.querySelector('[aria-label="目标分组"]').value,customKey);assert.match(d.querySelector('.bs-preset-group-empty').textContent,/暂无预设/);
    input(groupedFilter,'Beta');const member=d.querySelector('[aria-label="分组选择 [Puppy]Beta"]');member.checked=true;event(member,'change');await run('移入此组');assert.equal(settings.presetGrouping.assignments.find(a=>a.presetName==='[Puppy]Beta').groupKey,customKey);
    input(groupedFilter,'');await run('完成分组');assert.equal(d.querySelector(`[data-group="${customKey}"] .bs-preset-option-name`).textContent,'Beta');assert.equal(model.preset_settings_openai,'A');
    await run('关闭');await openPicker();assert.equal(d.querySelector(`[data-group="${customKey}"] .bs-preset-option-name`).textContent,'Beta');await run('分组管理');await run('移除分组');assert.equal(settings.presetGrouping.groups.length,0);assert.ok(d.querySelector('[data-group="__ungrouped__"] [aria-label="分组选择 [Puppy]Beta"]'));
    const target=d.querySelector('[aria-label="目标分组"]');target.value='puppy';await run('移除分组');assert.equal(d.querySelector('[data-group="puppy"]'),null);assert.ok(settings.presetGrouping.removedAuto.includes('puppy'));
    createGroup('保留分组');const retainedKey=settings.presetGrouping.groups[0].key;const moveA=d.querySelector('[aria-label="分组选择 A"]');moveA.checked=true;event(moveA,'change');await run('移入此组');
    await run('批量管理');assert.equal(d.querySelector('.bs-preset-group'),null);assert.equal(d.querySelector('.bs-preset-group-controls').hidden,true);await run('关闭');additions.forEach(option=>option.remove());
    assert.equal(JSON.stringify(model),savedModel);assert.equal(calls.length,writeCount);
    // A/B appearance is a sibling of the independently rerendered role button.
    const appearance=d.querySelector('.bs-preset-appearance-launch');assert.equal(appearance.previousElementSibling.className,'bs-preset-role-host');assert.equal(d.querySelectorAll('.bs-preset-appearance-launch').length,1);
    appearance.click();assert.equal(d.querySelector('.bs-appearance-choice[data-layout="a"]').getAttribute('aria-pressed'),'true');d.querySelector('.bs-appearance-choice[data-layout="b"]').click();assert.equal(settings.presetAppearance,'b');await run('关闭');
    additions.forEach(option=>select.append(option));await openPicker();assert.equal(d.querySelector('.bs-preset-picker').dataset.presetLayout,'b');assert.ok(d.querySelector('.bs-preset-category'));assert.equal(d.querySelector('.bs-preset-group'),null);
    const byGroup=[...d.querySelectorAll('.bs-preset-category')].find(node=>node.dataset.group==='爱神');assert.ok(byGroup);byGroup.click();assert.equal(d.querySelectorAll('.bs-preset-option').length,2);assert.match(d.querySelector('.bs-preset-pane-heading').textContent,/爱神/);
    const sideSearch=d.querySelector('[aria-label="搜索预设"]');input(sideSearch,'Beta');assert.equal(d.querySelectorAll('.bs-preset-option').length,1);assert.equal(d.querySelector('.bs-preset-option-name').textContent,'Beta');assert.equal(model.preset_settings_openai,'A');await run('关闭');
    appearance.click();d.querySelector('.bs-appearance-choice[data-layout="a"]').click();await run('关闭');additions.forEach(option=>option.remove());tool.refresh();assert.equal(d.querySelectorAll('.bs-preset-appearance-launch').length,1);assert.equal(d.querySelector('.bs-preset-role-host').textContent,'角色方案');
    const search=d.querySelector('[aria-label="搜索当前预设条目"]');assert.equal(search.type,'text');assert.equal(d.querySelectorAll('.bs-pc-search-clear').length,1);
    // Search is limited to the current preset's ordered entries, including
    // folded ones; saved presets, unrelated DOM and unlisted prompts stay out.
    assert.equal(search.placeholder,'搜索本预设条目名称 / 内容');
    input(search,'BBB');assert.match(d.querySelector('.bs-pc-count').textContent,/找到 0 \/ 3/);
    const external=d.createElement('div');external.id='WorldInfo';external.textContent='worldbook-only-needle';d.body.append(external);input(search,'worldbook-only-needle');assert.match(d.querySelector('.bs-pc-count').textContent,/找到 0 \/ 3/);external.remove();
    model.prompts.push({identifier:'unlisted',name:'unlisted-only-needle',content:'not in active order'});input(search,'unlisted-only-needle');assert.match(d.querySelector('.bs-pc-count').textContent,/找到 0 \/ 3/);model.prompts.pop();
    const originalA=d.querySelector('[data-pm-identifier="a"]');
    originalA.innerHTML='<span class="completion_prompt_manager_prompt_name" data-pm-name="重复">重复</span><span class="prompt-manager-edit-action fa-solid fa-pencil"></span><span class="prompt-manager-toggle-action fa-solid fa-toggle-off"></span><span class="prompt_manager_prompt_tokens">114</span>';
    const originalEdit=originalA.querySelector('.prompt-manager-edit-action');originalEdit.addEventListener('click',()=>{edited='a'});
    input(search,'HIDDEN needle');assert.match(d.querySelector('.bs-pc-count').textContent,/找到 1 \/ 3/);
    assert.equal(d.querySelector('#completion_prompt_manager_list [data-pm-identifier="a"]'),originalA);assert.equal(originalA.classList.contains('bs-pc-hidden'),false);assert.equal(originalA.parentElement.classList.contains('bs-pc-search-reveal'),false);assert.equal(originalA.parentElement.hidden,true);
    originalEdit.click();assert.equal(edited,'a');assert.equal(d.querySelector('.bs-pc-results'),null);
    assert.equal(d.querySelectorAll('.bs-pc-result-toggle').length,0);
    d.querySelector('#completion_prompt_manager_list').innerHTML='<section hidden><li data-pm-identifier="a">重复</li></section>';tool.refresh();assert.equal(d.querySelector('#completion_prompt_manager_list section').hidden,true);assert.ok(d.querySelector('.bs-pc-search-results [data-pm-identifier="a"]'));
    // Missing / virtual rows use the native classes and actions, never custom controls.
    const beforePrompts=JSON.stringify(model.prompts),beforeIds=model.prompt_order[0].order.map(p=>p.identifier).join(',');
    d.querySelector('.bs-pc-search-results').scrollTop=72;input(search,'other');assert.equal(d.querySelector('.bs-pc-search-results').scrollTop,0);let fallback=d.querySelector('[data-bs-pc-fallback]');assert.ok(fallback.classList.contains('completion_prompt_manager_prompt'));fallback.querySelector('.prompt-manager-edit-action').click();assert.equal(edited,'b');
    fallback.querySelector('.prompt-manager-toggle-action').click();await tick();await tick();assert.equal(model.prompt_order[0].order[1].enabled,false);
    d.querySelector('[data-bs-pc-fallback] .prompt-manager-toggle-action').click();await tick();await tick();assert.equal(model.prompt_order[0].order[1].enabled,true);
    failSettings=true;d.querySelector('[data-bs-pc-fallback] .prompt-manager-toggle-action').click();await tick();await tick();assert.equal(model.prompt_order[0].order[1].enabled,true);failSettings=false;
    assert.equal(JSON.stringify(model.prompts),beforePrompts);assert.equal(model.prompt_order[0].order.map(p=>p.identifier).join(','),beforeIds);
    input(search,'system');assert.equal(d.querySelector('[data-bs-pc-fallback] .prompt-manager-toggle-action'),null);input(search,'HIDDEN needle');
    input(search,'missing');assert.match(d.querySelector('.bs-pc-count').textContent,/找到 0/);btn('×').click();assert.equal(d.querySelector('#completion_prompt_manager_list').classList.contains('bs-pc-search-list-hidden'),false);
    d.querySelector('#bs-preset-launch').click();await tick();await run('批量管理');input(draft('A'),'Alpha');input(draft('B'),'Beta');await run('保存改名');assert.match(status(),/已改名 2/);assert.equal(settings.presetOriginalDefaults.find(item=>item.name==='Alpha').values.temperature,.7);assert.equal(settings.presetOriginalDefaults.find(item=>item.name==='Beta').values.temperature,1.2);assert.equal(settings.presetOriginalDefaults.some(item=>item.name==='A'||item.name==='B'),false);
    assert.deepEqual(calls.filter(c=>c.url.endsWith('/save')).map(c=>c.preset.prompts[0].content),['AAA','BBB']);assert.equal(model.preset_settings_openai,'Alpha');assert.equal(settings.presetGrouping.assignments.find(a=>a.presetName==='Alpha').groupKey,retainedKey);assert.equal(settings.presetGrouping.assignments.some(a=>a.presetName==='A'),false);assert.equal(settings.switchProfiles[0].presetName,'Alpha');assert.equal(model.prompts[0].content,'only hidden needle');
    const count=calls.length;input(draft('Alpha'),'C');await run('保存改名');assert.equal(calls.length,count);assert.match(status(),/重复|原名称/);
    const writesBeforeRename=saved;await run('当前条目');input(draft('重复'),'Renamed');await run('保存改名');assert.equal(model.prompts[0].name,'Renamed');assert.equal(saved,writesBeforeRename+1);
    check('Main Prompt');await run('删除已选');assert.equal(model.prompts.length,3);assert.match(status(),/内置/);
    await run('取消选择');check('Renamed');await run('删除已选');assert.equal(model.prompts.length,2);assert.equal(model.prompt_order[0].order.some(p=>p.identifier==='a'),false);
    failSettings=true;check('重复');await run('删除已选');assert.equal(status(),'save failed');assert.equal(model.prompts.length,2);assert.equal(model.prompt_order[0].order.length,2);failSettings=false;
    await run('整份预设');failDelete=true;check('Beta');await run('删除已选');assert.match(status(),/500/);assert.ok(preset_names.Beta!==undefined);assert.equal(select.options.length,3);
    input(draft('Beta'),'Gamma');await run('保存改名');assert.ok(preset_names.Gamma!==undefined);assert.ok(preset_names.Beta!==undefined);assert.match(status(),/已完成 0/);
    failDelete=false;await run('取消选择');check('Gamma');await run('删除已选');assert.equal(preset_names.Gamma,undefined);
    failSave=true;input(draft('Beta'),'Delta');await run('保存改名');assert.equal(preset_names.Delta,undefined);assert.ok(preset_names.Beta!==undefined);
    failSave=false;
    // A rejected confirmation changes neither server files nor local state.
    const beforeCancel=calls.length;w.confirm=()=>false;await run('取消选择');check('C');await run('删除已选');assert.equal(calls.length,beforeCancel);w.confirm=()=>true;
    // Prefix/suffix are previewed before saving, and apply only to checked rows.
    await run('取消选择');check('C');input(d.querySelector('[placeholder="统一前缀"]'),'pre-');input(d.querySelector('[placeholder="统一后缀"]'),'-post');await run('应用到已选名称');assert.equal(draft('C').value,'pre-C-post');assert.equal(draft('Alpha').value,'Alpha');
    await run('取消选择');check('Alpha');await run('删除已选');assert.equal(preset_names.Alpha,undefined);assert.equal(settings.presetGrouping.assignments.some(a=>a.presetName==='Alpha'),false);assert.equal(settings.presetOriginalDefaults.some(item=>item.name==='Alpha'),false);assert.equal(settings.switchProfiles.length,0);assert.ok(model.preset_settings_openai);assert.notEqual(model.preset_settings_openai,'Alpha');
    await run('全选搜索结果');const beforeAll=calls.length;await run('删除已选');assert.equal(calls.length,beforeAll);assert.match(status(),/保留/);
    await run('当前条目');const oldName=model.prompts[0].name;input(draft(oldName),'Should not change');pm.activeCharacter={id:100002};await run('保存改名');assert.equal(model.prompts[0].name,oldName);assert.match(status(),/切换/);pm.activeCharacter={id:100001};
    btn('关闭').click();input(search,'system');tool.destroy();assert.equal(d.querySelectorAll('.bs-pc-search').length,0);assert.equal(select.classList.contains('bs-preset-native-hidden'),false);assert.equal(d.querySelector('#bs-preset-launch'),null);assert.equal(d.querySelector('.bs-preset-switcher'),null);assert.equal(d.querySelector('#completion_prompt_manager_list').classList.contains('bs-pc-search-list-hidden'),false);
    dom.window.close();
    console.log('PASS: model-based folded search, rerender, no-results/clear, edit, batch file rename, own-content preservation, duplicate protection, entry rename/delete, built-in protection, rollback, server errors, partial rename, active-preset guard, cleanup.');
}
main().catch(error=>{console.error(error);process.exitCode=1});
