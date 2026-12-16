const {JSDOM}=require('jsdom');
const fs=require('node:fs');
const path=require('node:path');
const assert=require('node:assert/strict');
const dom=new JSDOM('',{runScripts:'outside-only'}),w=dom.window;
const source=fs.readFileSync(path.join(__dirname,'../preset-tools.js'),'utf8').replace(/^import .*$/gm,'').replaceAll('export function ','function ');
w.eval(source+'\nwindow.makeGrouping=createPresetGrouping;');
const settings={},items=['[MoM]One','[MoM]Two','【AKO】Alpha','Default'].map((name,i)=>({id:name,name,content:'body-'+i})),before=JSON.stringify(items);
let saves=0;const model=w.makeGrouping({settings,onSave:()=>saves++});
const find=(key,rows=items)=>model.list(rows).find(group=>group.key===key);
const names=group=>Array.from(group.items,item=>item.name);
assert.equal(settings.presetGrouping,undefined);assert.deepEqual(names(find('mom')),['[MoM]One','[MoM]Two']);
const custom=model.create('  常用  ',items);assert.equal(find(custom).name,'常用');assert.equal(find(custom).custom,true);assert.equal(find(custom).items.length,0);assert.equal(model.list(items)[0].key,custom);
for(const name of ['','未分组','常用','ＭｏＭ','x'.repeat(81)])assert.throws(()=>model.create(name,items));
model.move(['[MoM]One','Default'],custom,items);assert.deepEqual(names(find(custom)),['[MoM]One','Default']);assert.deepEqual(names(find('mom')),['[MoM]Two']);assert.equal(find('__ungrouped__'),undefined);
const serialized=JSON.stringify(settings);const restoredSettings=JSON.parse(serialized),restored=w.makeGrouping({settings:restoredSettings,onSave(){}});assert.deepEqual(Array.from(restored.list(items).find(g=>g.key===custom).items,i=>i.name),['[MoM]One','Default']);
const changed=items.map(item=>item.name==='[MoM]One'?{...item,name:'Renamed'}:item);model.renamePreset('[MoM]One','Renamed');assert.deepEqual(names(find(custom,changed)),['Renamed','Default']);
model.remove(custom,changed);assert.equal(find(custom,changed),undefined);assert.deepEqual(names(find('__ungrouped__',changed)),['Renamed','Default']);
// Removing an automatic group suppresses that prefix, including new matching files.
model.remove('mom',items);assert.equal(find('mom'),undefined);assert.deepEqual(names(find('__ungrouped__')),['[MoM]One','[MoM]Two','Default']);
const extra=[...items,{name:'[MoM]New',id:'new'}];assert.equal(find('mom',extra),undefined);assert.ok(names(find('__ungrouped__',extra)).includes('[MoM]New'));
// An auto group selected manually survives loss of its original matching file.
model.move(['Default'],'ako',items);model.deletePreset('【AKO】Alpha');const remaining=items.filter(i=>i.name!=='【AKO】Alpha');assert.deepEqual(names(find('ako',remaining)),['Default']);
const newCustom=model.create('MoM',extra);model.move(['[MoM]New'],newCustom,extra);assert.deepEqual(names(find(newCustom,extra)),['[MoM]New']);model.deletePreset('[MoM]New');assert.equal(settings.presetGrouping.assignments.some(a=>a.presetName==='[MoM]New'),false);
const uuid=w.crypto.randomUUID;w.crypto.randomUUID=undefined;const fallback=model.create('HTTP group',items);assert.ok(fallback.startsWith('custom:'));w.crypto.randomUUID=uuid;
const writeCount=saves;assert.throws(()=>model.move(['missing'],newCustom,items));assert.throws(()=>model.move([],newCustom,items));assert.throws(()=>model.move(['Default'],'missing',items));assert.throws(()=>model.remove('__ungrouped__',items));assert.equal(saves,writeCount);
const all=model.list(extra).flatMap(group=>Array.from(group.items,i=>i.name));assert.equal(all.length,extra.length);assert.equal(new Set(all).size,extra.length);assert.equal(JSON.stringify(items),before);
const malformed=w.makeGrouping({settings:{presetGrouping:{groups:[null,{}, {key:'wrong',name:'Bad'}],assignments:[{},null],removedAuto:null}},onSave(){}});assert.equal(malformed.list(items).flatMap(g=>Array.from(g.items)).length,items.length);
// Importing the same prefix after a custom group exists must not create a
// second identically named folder. Explicit "ungrouped" placement stays put.
const collisionSettings={},collision=w.makeGrouping({settings:collisionSettings,onSave(){}});
const simple=[{id:'plain',name:'Plain',content:'keep'},{id:'kept',name:'Kept'}];
const family=collision.create('Family',simple);collision.move(['Plain'],family,simple);collision.move(['Kept'],'__ungrouped__',simple);
collision.renamePreset('Kept','[Family]Kept');
const imported=[...simple.map(item=>item.name==='Kept'?{...item,name:'[Family]Kept'}:item),{id:'one',name:'[Family]One'},{id:'two',name:'【family】Two'}];
const noWrites=JSON.stringify(collisionSettings);
let folders=collision.list(imported);assert.equal(folders.filter(g=>g.name.toLowerCase()==='family').length,1);assert.deepEqual(names(folders.find(g=>g.key===family)),['Plain','[Family]One','【family】Two']);assert.equal(JSON.stringify(collisionSettings),noWrites);
const reloaded=w.makeGrouping({settings:JSON.parse(JSON.stringify(collisionSettings)),onSave(){}});assert.deepEqual(names(reloaded.list(imported).find(g=>g.key===family)),['Plain','[Family]One','【family】Two']);
collision.remove(family,imported);folders=collision.list(imported);assert.equal(folders.filter(g=>g.name.toLowerCase()==='family').length,0);assert.deepEqual(names(folders.find(g=>g.key==='__ungrouped__')),imported.map(i=>i.name));assert.equal(collision.list([...imported,{name:'[Family]Later'}]).some(g=>g.key==='family'),false);
const legacy=w.makeGrouping({settings:{presetGrouping:{groups:[{key:'custom:family',name:'Family'}],assignments:[{presetName:'Plain',groupKey:'family',groupName:'Family'}]}},onSave(){}});assert.deepEqual(names(legacy.list(simple).find(g=>g.key==='custom:family')),['Plain']);
dom.window.close();console.log('PASS: custom/automatic groups, validated names, manual placement, serialization, rename/delete migration, empty groups, removal to ungrouped, hidden prefixes, stale targets, no duplicates and unchanged preset files.');
