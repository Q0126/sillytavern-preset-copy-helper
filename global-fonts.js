const COMMAND='bs-global-font', MESSAGE='/'+COMMAND, LABEL='全局字体';
const DB='baishuishu-font-library', STORE='fonts', CATALOG='catalog', STYLE_ID='bs-global-font-style';
const MAX_FILE=40*1024*1024, MAX_TEXT=8*1024*1024;
export const FONT_LIBRARIES=[
    {name:'ZeoSeven Fonts',description:'热门中文 · 在线预览',url:'https://fonts.zeoseven.com/browse/hotlist/'},
    {name:'Google Fonts',description:'多语言 · 网页字体',url:'https://fonts.google.com/?lang=zh_Hans'},
    {name:'100font',description:'中文手写 · 字体合集',url:'https://www.100font.com/thread-1.htm'},
    {name:'玩字网',description:'开源字体 · 官方下载',url:'https://www.wnzi.com/'},
];
const GENERIC=new Set(['serif','sans-serif','monospace','cursive','fantasy','system-ui','ui-serif','ui-sans-serif','ui-monospace','emoji','math','fangsong']);
const el=(tag,props={},text)=>{const n=Object.assign(document.createElement(tag),props);if(text!==undefined)n.textContent=text;return n;};
const action=(text,fn)=>{const b=el('button',{type:'button',className:'menu_button'},text);b.addEventListener('click',fn);return b;};
const id=()=>globalThis.crypto?.randomUUID?.()??('f'+Date.now().toString(36)+Math.random().toString(36).slice(2));
const quote=s=>'"'+String(s).replace(/["\\]/g,'\\$&').replace(/[\u0000-\u001f\u007f]/g,' ')+'"';
const unquote=s=>String(s??'').trim().replace(/^(['"])([\s\S]*)\1$/,'$2').trim();
const familyName=s=>{const name=unquote(s);return name&&name.length<=160&&!/[{};\r\n<>]/.test(name)?name:'';};
const fontName=f=>f.name.replace(/\.[^.]+$/,'');
const familyStack=s=>String(s??'').split(/,(?=(?:[^"']*["'][^"']*["'])*[^"']*$)/).map(familyName).filter(Boolean).slice(0,8);
const toStack=names=>names.map(n=>GENERIC.has(n.toLowerCase())?n.toLowerCase():quote(n)).join(',');
const isFontData=s=>/^data:(?:font\/[\w.+-]+|application\/(?:font-[\w.+-]+|x-font-[\w.+-]+|vnd\.ms-fontobject|octet-stream|woff2?));(?:[^,]*;)?base64,[a-z0-9+/=\s]+$/i.test(s);
function urlOf(value,base){
    const s=unquote(value);
    if(isFontData(s))return s.replace(/\s/g,'');
    try {const u=base?new URL(s,base):new URL(s);return /^https?:$/.test(u.protocol)&&!u.username&&!u.password?u.href:'';}catch{return '';}
}
function sourceOf(value,base){
    const sources=[];
    const rx=/\b(url|local)\(\s*(?:"([^"]*)"|'([^']*)'|([^)]*))\s*\)/gi;
    for(const m of String(value??'').matchAll(rx)){
        const v=m[2]??m[3]??m[4];
        if(m[1].toLowerCase()==='url'){const u=urlOf(v,base);if(u)sources.push('url('+quote(u)+')');}
        else {const n=familyName(v);if(n)sources.push('local('+quote(n)+')');}
    }
    if(!sources.length){const u=urlOf(value,base);if(u)sources.push('url('+quote(u)+')');}
    return sources.join(', ');
}
// Parse only font declarations. Never execute imported CSS selectors, scripts or arbitrary rules.
function declarations(text){
    const out={};let part='', q='', depth=0;
    const add=()=>{const i=part.indexOf(':');if(i>0){const k=part.slice(0,i).trim().toLowerCase();if(/^[a-z-]+$/.test(k))out[k]=part.slice(i+1).trim().replace(/\s*!important\s*$/i,'');}part='';};
    for(let i=0;i<text.length;i++){const c=text[i];if(q){part+=c;if(c==='\\'&&i+1<text.length)part+=text[++i];else if(c===q)q='';continue;}if(c==='"'||c==="'"){q=c;part+=c;}else if(c==='('){depth++;part+=c;}else if(c===')'){depth=Math.max(0,depth-1);part+=c;}else if(c===';'&&!depth)add();else part+=c;}
    add();return out;
}
function faceDescriptors(d){
    const result={};
    for(const [css,js] of [['font-style','style'],['font-weight','weight'],['font-stretch','stretch'],['unicode-range','unicodeRange']]){
        if(d[css]&&d[css].length<=2000&&!/[{};<>]/.test(d[css]))result[js]=d[css];
    }
    return result;
}
export function parseFontCSS(text,base){
    const clean=String(text).replace(/\/\*[\s\S]*?\*\//g,'');
    const groups=new Map(), stacks=[];
    const rest=clean.replace(/@font-face\s*\{([^{}]*)\}/gi,(_whole,body)=>{
        const d=declarations(body),name=familyName(d['font-family']),source=sourceOf(d.src,base);
        if(name&&source){if(!groups.has(name))groups.set(name,[]);groups.get(name).push({source,descriptors:faceDescriptors(d)});}
        return '';
    });
    for(const m of rest.matchAll(/(?:^|[;{])\s*font-family\s*:\s*([^;{}]+)(?=[;}]|$)/gi)){
        const stack=familyStack(m[1].replace(/\s*!important\s*$/i,''));if(stack.length)stacks.push(stack);
    }
    const records=[...groups].map(([name,faces])=>({name,faces}));
    // Prefer real imported faces; a plain font-family declaration may refer to an installed font.
    if(!records.length&&stacks.length&&!/@font-face\s*\{/i.test(clean)){const stack=stacks.find(s=>s.some(n=>!GENERIC.has(n.toLowerCase())))??stacks[0];records.push({name:stack[0],stack});}
    const imports=[];
    for(const m of clean.matchAll(/@import\s+(?:url\(\s*(?:"([^"]+)"|'([^']+)'|([^)]*))\s*\)|"([^"]+)"|'([^']+)')/gi)){
        const u=urlOf(m[1]??m[2]??m[3]??m[4]??m[5],base);if(u&&/^https?:/.test(u))imports.push(u);
    }
    return {records,imports};
}
async function parseCSSWithImports(text,base,seen=new Set()){
    const parsed=parseFontCSS(text,base), records=[...parsed.records];
    for(const url of parsed.imports){
        if(seen.has(url)||seen.size>=5)continue;
        seen.add(url);
        const response=await fetch(url,{credentials:'omit',signal:AbortSignal.timeout?.(15000)});
        if(!response.ok)throw new Error('字体样式读取失败：HTTP '+response.status);
        const css=await response.text();if(css.length>MAX_TEXT)throw new Error('字体样式文件过大');
        records.push(...await parseCSSWithImports(css,response.url||url,seen));
    }
    // Combine subsetted faces of the same family; drop bare family fallbacks if faces exist.
    const merged=new Map();
    for(const rec of records){const existing=merged.get(rec.name);if(!existing||!existing.faces)merged.set(rec.name,rec);else if(rec.faces)existing.faces.push(...rec.faces);}
    return [...merged.values()];
}
async function fromJSON(value,name){
    const found=[], texts=[], visited=new Set();
    function walk(v,depth=0){
        if(depth>12||found.length>100||texts.length>100||v==null)return;
        if(typeof v==='string'){
            if(/@font-face\s*\{|font-family\s*:|@import\s/i.test(v))texts.push(v);
            else if(isFontData(v))found.push({name,faces:[{source:sourceOf(v),descriptors:{}}]});
            return;
        }
        if(typeof v!=='object'||visited.has(v))return;visited.add(v);
        if(!Array.isArray(v)){
            const family=v.fontFamily??v['font-family']??v.family??v.font_name??v.fontName;
            const src=v.src??v.url??v.fontUrl??v.font_url??v.dataUrl??v.data;
            const n=familyName(family??v.name??name),source=typeof src==='string'?sourceOf(src):'';
            if(n&&source)found.push({name:n,faces:[{source,descriptors:faceDescriptors(v)}]});
            else if(!src&&typeof family==='string'&&familyStack(family).length)found.push({name:familyStack(family)[0],stack:familyStack(family)});
            for(const [k,x] of Object.entries(v))if(!(['src','url','fontUrl','font_url','dataUrl','data'].includes(k)&&source))walk(x,depth+1);
        }else for(const x of v)walk(x,depth+1);
    }
    walk(value);
    for(const css of texts)found.push(...await parseCSSWithImports(css));
    const map=new Map();
    for(const rec of found){const old=map.get(rec.name);if(!old||(!old.faces&&rec.faces))map.set(rec.name,rec);else if(old.faces&&rec.faces)old.faces.push(...rec.faces);}
    return [...map.values()];
}
function readFile(file,mode){
    if(typeof file[mode]==='function')return file[mode]();
    return new Promise((resolve,reject)=>{const reader=new FileReader();reader.onload=()=>resolve(reader.result);reader.onerror=()=>reject(reader.error);if(mode==='text')reader.readAsText(file);else reader.readAsArrayBuffer(file);});
}
export async function readFontFile(file){
    if(!file||file.size>MAX_FILE)throw new Error('文件过大（最大 40 MB）');
    const name=fontName(file),ext=file.name.split('.').pop().toLowerCase();
    let records=[];
    if(/^(ttf|otf|woff2?|ttc|otc)$/.test(ext)){
        const bytes=await readFile(file,'arrayBuffer'),sig=new Uint8Array(bytes,0,Math.min(4,bytes.byteLength)),magic=String.fromCharCode(...sig);
        if(!['OTTO','wOFF','wOF2','ttcf','true','typ1','\x00\x01\x00\x00'].includes(magic))throw new Error('字体文件无法识别');
        records=[{name,bytes}];
    }else {
        if(file.size>MAX_TEXT)throw new Error('字体描述文件过大');
        const text=await readFile(file,'text');
        if(ext==='json'||ext==='josn'||/^\s*[\[{]/.test(text)){try{records=await fromJSON(JSON.parse(text),name);}catch(error){if(ext==='json'||ext==='josn')throw error;records=await parseCSSWithImports(text);}}
        else records=await parseCSSWithImports(text);
    }
    if(!records.length)throw new Error('未找到可用字体。若样式引用本地相对路径，请直接导入字体文件。');
    const output=[];
    for(const record of records.slice(0,100)){
        let key=id();
        if(globalThis.crypto?.subtle){
            const payload=record.bytes??new TextEncoder().encode(JSON.stringify(record));
            const digest=await crypto.subtle.digest('SHA-256',payload);
            key='f'+Array.from(new Uint8Array(digest),b=>b.toString(16).padStart(2,'0')).join('');
        }
        output.push({...record,id:key,fileName:file.name,created:Date.now()});
    }
    return output;
}
// Only import on an explicit click, using the same font-only parser and catalog as local files.
export async function readOnlineFont(input){
    const text=String(input??'').trim();
    if(!text)throw new Error('请粘贴字体 CSS 或链接');
    if(text.length>MAX_TEXT)throw new Error('字体描述过大');
    if(/^https?:\/\/[^\s]+$/i.test(text)){
        const url=new URL(text);
        if(url.protocol!=='https:'||url.username||url.password)throw new Error('请使用 HTTPS 字体链接');
        if(/\.(?:ttf|otf|woff2?|ttc|otc)$/i.test(url.pathname)){
            const name=familyName(decodeURIComponent(url.pathname.split('/').pop()).replace(/\.[^.]+$/,''))||'在线字体';
            return readFontFile(new File([JSON.stringify({fontFamily:name,url:url.href})],'在线字体.json'));
        }
        if(!/\.css$/i.test(url.pathname)&&!(url.hostname==='fonts.googleapis.com'&&/^\/css2?$/.test(url.pathname)))throw new Error('这是网页地址，请在字体详情中复制 CSS 引入代码或字体下载链接');
        return readFontFile(new File(['@import url('+quote(url.href)+');'],'在线字体.css'));
    }
    if(!/@font-face\s*\{|@import\s/i.test(text))throw new Error('请粘贴字体的 CSS 引入代码，或下载字体后导入');
    return readFontFile(new File([text],'在线字体.css'));
}
export function createFontStore(indexedDB=globalThis.indexedDB){
    let dbPromise;
    const db=()=>dbPromise??=(new Promise((resolve,reject)=>{
        if(!indexedDB){reject(new Error('浏览器不支持本地字体存储'));return;}
        const req=indexedDB.open(DB,1);req.onupgradeneeded=()=>{const database=req.result;if(!database.objectStoreNames.contains(STORE))database.createObjectStore(STORE,{keyPath:'id'});if(!database.objectStoreNames.contains(CATALOG))database.createObjectStore(CATALOG,{keyPath:'id'});};
        req.onsuccess=()=>{req.result.onversionchange=()=>req.result.close();resolve(req.result);};req.onerror=()=>reject(req.error);req.onblocked=()=>reject(new Error('字体库正在被其他页面占用'));
    })).catch(error=>{dbPromise=null;throw error;});
    async function request(mode,op){
        const database=await db();
        return new Promise((resolve,reject)=>{
            const tx=database.transaction(STORE,mode);let value;
            const req=op(tx.objectStore(STORE));if(req)req.onsuccess=()=>{value=req.result;};
            tx.oncomplete=()=>resolve(value);tx.onerror=()=>reject(tx.error);tx.onabort=()=>reject(tx.error??new Error('字体存储操作取消'));
        });
    }
    // Metadata lives in its own store so opening the picker never clones font bytes.
    async function list(){
        const database=await db();
        return new Promise((resolve,reject)=>{
            const tx=database.transaction(CATALOG,'readonly'),req=tx.objectStore(CATALOG).getAll();
            tx.oncomplete=()=>resolve(req.result.sort((a,b)=>b.created-a.created||a.name.localeCompare(b.name)));tx.onerror=()=>reject(tx.error);tx.onabort=()=>reject(tx.error);
        });
    }
    async function mutate(fn){
        const database=await db();
        return new Promise((resolve,reject)=>{
            const tx=database.transaction([STORE,CATALOG],'readwrite');
            try{fn(tx.objectStore(STORE),tx.objectStore(CATALOG));}catch(error){tx.abort();reject(error);return;}
            tx.oncomplete=()=>resolve();tx.onerror=()=>reject(tx.error);tx.onabort=()=>reject(tx.error??new Error('字体存储操作取消'));
        });
    }
    async function rename(key,value){
        const name=String(value??'').trim();
        if(!name||name.length>80||/[\u0000-\u001f\u007f]/.test(name))throw new Error('请输入 1–80 个字符的字体名称');
        if(name==='默认字体')throw new Error('请使用其他字体名称');
        const database=await db();
        return new Promise((resolve,reject)=>{
            // Rename only the small catalog entry; do not read or rewrite the font data.
            const tx=database.transaction(CATALOG,'readwrite'),catalog=tx.objectStore(CATALOG),req=catalog.get(key);
            let failure;
            req.onsuccess=()=>{if(!req.result){failure=new Error('该字体已被删除');tx.abort();return;}catalog.put({...req.result,name});};
            tx.oncomplete=()=>resolve();tx.onerror=()=>reject(tx.error);tx.onabort=()=>reject(failure??tx.error??new Error('重命名已取消'));
        });
    }
    return {list,rename,get:key=>request('readonly',s=>s.get(key)),close(){dbPromise?.then(database=>database.close()).catch(()=>{});dbPromise=null;},putAll:records=>mutate((fonts,catalog)=>{
        // Reimporting identical content must not reset a custom display name or rewrite large font data.
        for(const r of records){const req=catalog.get(r.id);req.onsuccess=()=>{if(req.result)return;fonts.put(r);const {id,name,fileName,created}=r;catalog.put({id,name,fileName,created});};}
    }),remove:key=>mutate((fonts,catalog)=>{fonts.delete(key);catalog.delete(key);})};
}
// Exclude the icon element and descendants, code, SVG, and explicit icon fonts.
// One stylesheet applies to existing/new messages without DOM traversal or a MutationObserver.
const skip=':is(.fa,.fas,.far,.fab,.fal,.fat,.fad,.fa-solid,.fa-regular,.fa-brands,.fa-light,.fa-duotone,.fa-sharp,[class^="fa-"],[class*=" fa-"],.material-icons,.material-symbols-outlined,.material-symbols-rounded,.material-symbols-sharp,[class*="iconfont"],[class*="material-icons"],[class*="material-symbols"],[class*="icomoon"],[class*="emoji"],[class*="icon-"],[class$="-icon"],[style*="Font Awesome" i],[style*="Material Icons" i],svg,math,iframe,pre,code,kbd,samp)';
export function fontRule(stack){
    return 'html[data-bs-global-font]{--bs-global-font:'+stack+';--mainFontFamily:var(--bs-global-font)!important;}\n'
        +'html[data-bs-global-font]:not(#bs-font-specificity) body,html[data-bs-global-font]:not(#bs-font-specificity) body :not('+skip+','+skip+' *){font-family:var(--bs-global-font)!important;}';
}
export function createGlobalFonts({context,settings,storage=createFontStore(),fontSet=document.fonts,Face=globalThis.FontFace}){
    let destroyed=false,dialog=null,style=null,activeFaces=[],activeId='',generation=0,installed=false,installing=null,retry=null,tries=0,qrApi=null,command=null,launch=null,pendingSet=null,registered=false,ownedGlobal=false;
    let started=false,initError='',initialLoad=Promise.resolve();
    const warn=e=>globalThis.toastr?.warning?.(e.message??String(e),LABEL);
    function clear(){style?.remove();style=null;document.documentElement.removeAttribute('data-bs-global-font');for(const face of activeFaces)fontSet?.delete(face);activeFaces=[];activeId='';}
    async function apply(key,{save=true}={}){
        const run=++generation;
        if(!key){clear();if(save){settings.globalFontId='';context.saveSettingsDebounced?.();}return;}
        const record=await storage.get(key);
        if(destroyed||run!==generation)return;
        if(!record)throw new Error('本地找不到这款字体，请重新导入');
        const faces=[],alias='BSFont_'+String(record.id).replace(/[^a-z0-9]/gi,'');
        let stack;
        try{
            if(record.bytes||record.faces?.length){
                if(!Face||!fontSet)throw new Error('当前浏览器无法加载自定义字体');
                if(record.bytes){const face=new Face(alias,record.bytes);faces.push(face);await face.load();}
                else for(const spec of record.faces){const face=new Face(alias,spec.source,spec.descriptors);faces.push(face);}
                if(destroyed||run!==generation)return;
                faces.forEach(face=>fontSet.add(face));
                if(!record.bytes){
                    // Load just the sample's matching Unicode subsets, not every CJK subset.
                    let timeout;try{await Promise.race([fontSet.load('16px '+alias,'新年快乐 ABC 123'),new Promise((_,reject)=>{timeout=setTimeout(()=>reject(new Error('字体加载超时，请检查网络')),20000);})]);}finally{clearTimeout(timeout);}
                }
                stack=quote(alias)+',system-ui,sans-serif';
            }else if(record.stack?.length){stack=toStack(record.stack.map(familyName).filter(Boolean));if(!stack)throw new Error('无有效字体名称');}
            else throw new Error('字体内容无效');
            if(destroyed||run!==generation){faces.forEach(face=>fontSet?.delete(face));return;}
            clear();
            style=el('style',{id:STYLE_ID,textContent:fontRule(stack)});
            document.head.append(style);
            document.documentElement.setAttribute('data-bs-global-font','');
            activeFaces=faces;activeId=key;
            if(save){settings.globalFontId=key;context.saveSettingsDebounced?.();}
        }catch(error){faces.forEach(face=>fontSet?.delete(face));throw error;}
    }
    function register(){
        if(registered)return true;
        const parser=context.SlashCommandParser,Command=context.SlashCommand;
        if(!parser?.addCommandObject||!Command?.fromProps)return false;
        if(parser.commands?.[COMMAND])throw new Error('全局字体命令已被占用');
        command=Command.fromProps({name:COMMAND,callback:async()=>{if(!destroyed)open();return '';},helpString:'打开白水水全局字体'});
        parser.addCommandObject(command);registered=true;return true;
    }
    function getOwned(api){const set=settings.globalFontQrSet&&api?.getSetByName?.(settings.globalFontQrSet);return set?.qrList?.some(q=>q.message?.trim()===MESSAGE)?set:null;}
    async function install(){
        const api=globalThis.quickReplyApi;if(destroyed||installed||!api||!register())return;
        qrApi=api;
        let set=getOwned(api);
        if(!set){
            if(pendingSet&&api.getSetByName(pendingSet.name)!==pendingSet)pendingSet=null;
            if(!pendingSet){const base='白水水·全局字体';let name=base,n=2;while(api.getSetByName(name))name=base+' ('+(n++)+')';pendingSet=await api.createSet(name,{disableSend:false,injectInput:false,placeBeforeInput:false});}
            set=pendingSet;
            if(!set.qrList.some(q=>q.message?.trim()===MESSAGE))api.createQuickReply(set.name,LABEL,{message:MESSAGE,title:LABEL,showLabel:true});
            await set.save();settings.globalFontQrSet=set.name;context.saveSettingsDebounced?.();pendingSet=null;
        }
        if(destroyed)return;
        if(!api.listGlobalSets().includes(set.name)){api.addGlobalSet(set.name,true);ownedGlobal=true;}else ownedGlobal=true;
        installed=true;
    }
    function refresh(){
        if(destroyed)return;
        if(!started){started=true;if(settings.globalFontId)initialLoad=apply(settings.globalFontId,{save:false}).catch(e=>{initError=e.message;console.warn('[白水水字体]',e);});}
        const host=document.querySelector('#bs-pc-settings-content');
        if(host&&!launch?.isConnected){launch=action('全局字体',open);launch.classList.add('bs-font-settings');host.append(launch);}
        if(installed||installing||retry)return;
        installing=install().catch(e=>console.warn('[白水水字体 QR]',e)).finally(()=>{installing=null;if(!destroyed&&!installed&&tries++<30)retry=setTimeout(()=>{retry=null;refresh();},1000);});
    }
    function close(){if(dialog){const d=dialog;dialog=null;d.close?.();d.remove();}}
    async function open(){
        if(destroyed)return;
        if(dialog?.isConnected)return;
        const popup=el('dialog',{className:'bs-theme-modal bs-font-modal',ariaLabel:LABEL});dialog=popup;
        const head=el('div',{className:'bs-theme-header'});head.append(el('strong',{},LABEL),action('关闭',close));
        const content=el('div',{className:'bs-font-content'});
        const picker=el('input',{type:'file',multiple:true,hidden:true});
        const buttons=el('div',{className:'bs-font-actions'});
        const select=el('select',{className:'text_pole',ariaLabel:'选择字体'});
        const selection=el('div',{className:'bs-font-selection'});
        const renameRow=el('div',{className:'bs-font-rename-row',hidden:true});
        const renameInput=el('input',{type:'text',className:'text_pole',maxLength:80,ariaLabel:'新的字体名称',placeholder:'输入新的名称'});
        let renameKey='';
        function cancelRename(){renameKey='';renameRow.hidden=true;renameInput.value='';}
        const rename=action('重命名',()=>{
            if(!select.value)return;
            renameKey=select.value;renameInput.value=select.selectedOptions[0]?.textContent||'';
            renameRow.hidden=false;renameInput.focus();renameInput.select();
        });
        const saveName=action('保存',()=>task(async()=>{
            const key=renameKey;if(!key)return;
            await storage.rename(key,renameInput.value);
            if(!isOpen())return;
            cancelRename();await render();status.textContent='已重命名字体';
        }));
        const cancelName=action('取消',cancelRename);
        renameInput.addEventListener('keydown',e=>{if(e.key==='Enter'){e.preventDefault();saveName.click();}else if(e.key==='Escape'){e.preventDefault();e.stopPropagation();cancelRename();}});
        selection.append(select,rename);renameRow.append(renameInput,saveName,cancelName);
        const preview=el('div',{className:'bs-font-preview'},'新年快乐，愿岁岁平安。\nAa Bb Cc 123');
        const status=el('div',{className:'bs-theme-status',role:'status'},'');
        const importer=action('导入字体',()=>picker.click()),remove=action('删除字体',async()=>{
            const key=select.value;if(!key)return;
            if(!globalThis.confirm('删除选中的字体？'))return;
            await task(async()=>{await storage.remove(key);cancelRename();if(activeId===key||settings.globalFontId===key)await apply('');await render();status.textContent='已删除字体';});
        }),restore=action('恢复默认',async()=>await task(async()=>{await apply('');cancelRename();await render();status.textContent='已恢复主题字体';}));
        const isOpen=()=>dialog===popup&&popup.isConnected;
        let busy=false;
        const library=el('section',{className:'bs-font-library'});
        const libraryTitle=el('strong',{},'字体库');
        const links=el('div',{className:'bs-font-library-links'});
        for(const site of FONT_LIBRARIES){
            const link=el('a',{href:site.url,target:'_blank',rel:'noopener noreferrer',className:'bs-font-library-link'});
            link.append(el('span',{},site.name),el('small',{},site.description));links.append(link);
        }
        const online=el('details',{className:'bs-font-online'});
        online.append(el('summary',{},'在线导入'));
        const source=el('textarea',{className:'text_pole',rows:3,ariaLabel:'字体链接或 CSS',placeholder:'粘贴字体链接或 CSS 引入代码'});
        const onlineImport=action('导入在线字体',()=>task(async()=>{
            status.textContent='正在读取在线字体…';
            const records=await readOnlineFont(source.value);
            if(destroyed)return;
            await storage.putAll(records);
            if(!isOpen())return;
            await render();source.value='';status.textContent='已导入 '+records.length+' 款字体，请选择使用。';
        }));
        online.append(source,onlineImport);
        library.append(libraryTitle,links,online);
        const controls=[select,importer,remove,restore,source,onlineImport,rename,renameInput,saveName,cancelName];
        async function task(fn){
            if(busy)return;busy=true;controls.forEach(x=>x.disabled=true);
            try{await fn();}catch(error){if(isOpen())status.textContent=error.message??String(error);}
            finally{busy=false;if(isOpen()){controls.forEach(x=>x.disabled=false);remove.disabled=!select.value;restore.disabled=!activeId;rename.disabled=!select.value;}}
        }
        async function render(){
            const entries=await storage.list();if(!isOpen())return;
            select.replaceChildren(el('option',{value:''},'默认字体'));
            for(const record of entries)select.append(el('option',{value:record.id},record.name));
            select.value=activeId||'';remove.disabled=!select.value;restore.disabled=!activeId;rename.disabled=!select.value;
        }
        picker.addEventListener('change',()=>{const files=[...picker.files];picker.value='';if(!files.length)return;task(async()=>{
            status.textContent='正在导入…';let count=0,errors=[];
            for(const file of files){try{const records=await readFontFile(file);await storage.putAll(records);count+=records.length;}catch(e){errors.push(file.name+'：'+e.message);}}
            if(!isOpen())return;await render();status.textContent=(count?'已导入 '+count+' 款字体，请选择使用。':'')+(errors.length?' '+errors.join('；'):'');
        });});
        select.addEventListener('change',()=>{cancelRename();const key=select.value;task(async()=>{status.textContent='正在切换…';try{await apply(key);status.textContent=key?'字体已应用':'已恢复主题字体';}catch(e){select.value=activeId;throw e;}await render();});});
        buttons.append(importer,remove,restore);content.append(selection,renameRow,preview,buttons,picker,status,library);popup.append(head,content);
        popup.addEventListener('close',()=>{if(dialog===popup)dialog=null;popup.remove();});
        document.body.append(popup);popup.showModal();
        await task(async()=>{await initialLoad;if(!isOpen())return;await render();status.textContent=initError||'';});
    }
    function destroy(){
        destroyed=true;++generation;clearTimeout(retry);close();clear();launch?.remove();storage.close?.();
        const set=getOwned(qrApi);if(set&&ownedGlobal)qrApi.removeGlobalSet(set.name);
        const parser=context.SlashCommandParser;if(command&&parser?.commands?.[COMMAND]===command)delete parser.commands[COMMAND];
    }
    return {refresh,open,destroy,apply};
}
