const COMMAND = 'bs-chat-nav';
const MESSAGE = `/${COMMAND}`;
const LABEL = '聊天导航';
const LOAD_BATCH_SIZE = 24;
let legacyDispatch = null, legacyRegistered = false;
const yieldToBrowser = () => new Promise(resolve => setTimeout(resolve, 16));
const getNativeMessageLoader = async () => (await import('../../../../script.js')).showMoreMessages;
const node = (tag, props = {}, text) => {
    const result = Object.assign(document.createElement(tag), props);
    if (text !== undefined) result.textContent = text;
    return result;
};
const action = (text, callback) => {
    const result = node('button', { type:'button', className:'menu_button' }, text);
    result.addEventListener('click', callback);
    return result;
};
const normalize = value => String(value ?? '').normalize('NFKC').toLocaleLowerCase();

// Floor numbers use the original chat IDs and include both endpoints.
export function chatSearchRange(length, start = '', end = '') {
    const last=length-1;
    if(last<0)return {start:0,end:-1};
    const parse=(value,fallback,label)=>{
        if(String(value).trim()==='')return fallback;
        const number=Number(value);
        if(!Number.isInteger(number)||number<0||number>last)throw new Error(`${label}请输入 0–${last} 之间的整数。`);
        return number;
    };
    const first=parse(start,0,'起始楼层'),final=parse(end,last,'结束楼层');
    if(first>final)throw new Error('起始楼层不能大于结束楼层。');
    return {start:first,end:final};
}

// Search the loaded chat model, including older messages not mounted in #chat.
export function searchChat(chat, query, scope = {}) {
    const terms = normalize(query).trim().split(/\s+/u).filter(Boolean);
    if (!terms.length) return [];
    const {start:first,end:last}=chatSearchRange(chat.length,scope.start??'',scope.end??'');
    const matches = [];
    for (let floor = first; floor <= last; floor++) {
        const message = chat[floor];
        const text = String(message?.mes ?? ''), haystack = normalize(text);
        if (!terms.every(term => haystack.includes(term))) continue;
        const at = haystack.indexOf(terms[0]);
        const start = Math.max(0, at - 45);
        matches.push({ floor, name:String(message?.name ?? (message?.is_user ? '用户' : '角色')), snippet:(start ? '…' : '') + text.slice(start, start + 180) + (text.length > start + 180 ? '…' : '') });
    }
    return matches;
}

export function createChatNavigation({ context, settings, getMessageLoader = getNativeMessageLoader }) {
    let destroyed = false, dialog = null, debounceTimer, retryTimer, registered = false;
    let installing = null, installed = false, qrApi = null, commandObject = null;
    let launch, hint, pendingSet = null, retryCount = 0, savedSearchScope=null;
    const live = () => window.SillyTavern?.getContext?.() ?? context;
    const enabled = () => !destroyed && settings.chatNavigation !== false;
    const report = error => globalThis.toastr?.warning?.(error.message ?? String(error), LABEL);
    const close = () => { clearTimeout(debounceTimer); dialog?.close(); };
    function register() {
        if (registered) return true;
        const parser = context.SlashCommandParser, Command = context.SlashCommand;
        if (parser?.addCommandObject && Command?.fromProps) {
            if (parser.commands?.[COMMAND]) throw new Error(`命令 /${COMMAND} 已被占用，请检查重复安装的插件。`);
            commandObject = Command.fromProps({ name:COMMAND, callback:async () => { if (enabled()) open(); return ''; }, helpString:'打开白水水聊天导航：回顶、回底、搜索聊天记录、指定楼层。' });
            parser.addCommandObject(commandObject);
        } else if (typeof context.registerSlashCommand === 'function') {
            legacyDispatch = () => { if (enabled()) open(); };
            if (!legacyRegistered) {
                context.registerSlashCommand(COMMAND, async () => { legacyDispatch?.(); return ''; }, [], '打开白水水聊天导航');
                legacyRegistered = true;
            }
        } else return false;
        registered = true;
        return true;
    }
    function ownedSet(api) {
        const name = settings.chatNavigationSet;
        const set = name && api?.getSetByName?.(name);
        return set?.qrList?.some(qr => qr.message?.trim() === MESSAGE) ? set : null;
    }
    async function installQr() {
        const api = globalThis.quickReplyApi;
        if (!enabled() || installed || !api || !register()) return;
        qrApi = api;
        let set = ownedSet(api);
        if (!set) {
            if (pendingSet && api.getSetByName(pendingSet.name) !== pendingSet) pendingSet = null;
            if (!pendingSet) {
                const base = '白水水·聊天导航';
                let name = base, suffix = 2;
                while (api.getSetByName(name)) name = `${base} (${suffix++})`;
                pendingSet = await api.createSet(name, { disableSend:false, injectInput:false, placeBeforeInput:false });
            }
            set = pendingSet;
            if (!set.qrList.some(qr => qr.message?.trim() === MESSAGE)) {
                api.createQuickReply(set.name, LABEL, { message:MESSAGE, title:'回到顶部 / 回到底部 / 搜索聊天记录 / 跳转楼层', showLabel:true });
            }
            // Retry the same in-progress set if saving fails; don't create another QR.
            await set.save();
            settings.chatNavigationSet = set.name;
            context.saveSettingsDebounced?.();
            pendingSet = null;
        }
        if (!enabled()) return;
        if (!api.listGlobalSets().includes(set.name)) api.addGlobalSet(set.name, true);
        installed = true;
        if (hint) hint.textContent = 'QR 中的「聊天导航」提供四个功能；未显示时请在快速回复设置中启用 QR。';
    }
    function mountSettings() {
        const host = document.querySelector('#bs-pc-settings-content');
        if (!host || launch?.isConnected) return;
        const line = node('div', { className:'bs-chat-nav-settings' });
        launch = action('打开聊天导航', open);
        hint = node('small', {}, 'QR 就绪后会添加一个「聊天导航」按钮，也可以从这里打开。');
        line.append(launch, hint); host.append(line);
    }
    function refresh() {
        if (destroyed) return;
        mountSettings();
        if (launch) launch.disabled = !enabled();
        if (!enabled()) {
            close(); clearTimeout(retryTimer); retryTimer = null;
            const set = ownedSet(qrApi);
            if (set && installed) qrApi.removeGlobalSet(set.name);
            installed = false;
            return;
        }
        if (installed || installing) return;
        installing = installQr().catch(error => {
            console.warn('[白水聊天导航]', error);
            if (hint) hint.textContent = `QR 安装未完成：${error.message}。可先从这里打开聊天导航。`;
        }).finally(() => {
            installing = null;
            // QR initializes after third-party extensions on some ST versions.
            if (enabled() && !installed && !retryTimer && retryCount++ < 30) retryTimer = setTimeout(() => { retryTimer = null; refresh(); }, 1000);
        });
    }
    function currentChat(snapshot) {
        const current = live();
        if (!enabled() || current.chat !== snapshot.chat || current.getCurrentChatId?.() !== snapshot.id) throw new Error('聊天已切换，请重新打开聊天导航。');
        return current;
    }
    function chatContainer() {
        const container = document.getElementById('chat');
        if (!container) throw new Error('聊天区域尚未就绪，请稍后重试。');
        return container;
    }
    function scrollToEdge(container, bottom) {
        const top = bottom ? container.scrollHeight : 0;
        if (typeof container.scrollTo === 'function') container.scrollTo({ top, behavior:'instant' });
        else container.scrollTop = top;
    }
    function firstMountedFloor(container) {
        const message = container.querySelector(':scope > .mes[mesid]');
        const floor = Number(message?.getAttribute('mesid'));
        if (!Number.isInteger(floor) || floor < 0) throw new Error('聊天消息尚未显示，请稍后重试。');
        return floor;
    }
    async function loadThroughFloor(floor, container, snapshot, isOpen, status) {
        let firstFloor = firstMountedFloor(container);
        if (firstFloor <= floor) return;

        const showMoreMessages = await getMessageLoader().catch(() => null);
        if (!isOpen()) return;
        if (typeof showMoreMessages !== 'function') throw new Error('当前酒馆不支持分批加载旧消息，请更新酒馆后重试。');
        // The native /chat-jump mounts the entire gap in one synchronous render.
        // Keep native message markup and events, but yield between small batches.
        while (firstFloor > floor) {
            status.textContent = `正在分批加载旧消息，还有 ${firstFloor - floor} 楼…`;
            await yieldToBrowser();
            if (!isOpen()) return;
            currentChat(snapshot);
            if (chatContainer() !== container) throw new Error('聊天界面已刷新，请重试。');
            firstFloor = firstMountedFloor(container);
            if (firstFloor <= floor) break;
            await showMoreMessages(Math.min(LOAD_BATCH_SIZE, firstFloor - floor));
            if (!isOpen()) return;
            currentChat(snapshot);
            const nextFloor = firstMountedFloor(container);
            if (nextFloor >= firstFloor) throw new Error('旧消息加载未继续，请关闭后重试。');
            firstFloor = nextFloor;
        }
    }
    async function jumpToMountedFloor(floor, current) {
        if (typeof current.executeSlashCommandsWithOptions !== 'function') throw new Error('当前酒馆缺少楼层跳转接口，请更新酒馆。');
        if (current.SlashCommandParser?.commands && !current.SlashCommandParser.commands['chat-jump']) throw new Error('当前酒馆不支持 /chat-jump，请更新酒馆后使用跳转。');
        const result = await current.executeSlashCommandsWithOptions(`/chat-jump ${floor}`, { handleParserErrors:false });
        if (result?.isError || result?.isAborted) throw new Error('楼层跳转未完成，请重试。');
    }
    function open() {
        if (!enabled()) return;
        if (dialog?.open) { dialog.focus(); return; }
        const current = live();
        if (!Array.isArray(current.chat) || !current.chat.length) { report(new Error('请先打开一段聊天。')); return; }
        const snapshot = { chat:current.chat, id:current.getCurrentChatId?.() };
        const popup = node('dialog', { className:'bs-theme-modal bs-chat-nav-modal', ariaLabel:LABEL });
        dialog = popup;
        const header = node('div', { className:'bs-theme-header' });
        header.append(node('strong', {}, LABEL), action('关闭', close));
        const menu = node('div', { className:'bs-chat-nav-menu' });
        const panel = node('div', { className:'bs-chat-nav-panel' });
        const status = node('div', { className:'bs-theme-status', role:'status' });
        const range = () => `楼层从 0 开始，当前范围 0–${snapshot.chat.length - 1}`;
        status.textContent = range();
        let pending = false, generation = 0;
        const isOpen = () => dialog === popup && popup.open;
        const navigate = async (floor, edge = null) => {
            if (pending) return;
            pending = true; status.textContent = '正在定位楼层…';
            const controls = popup.querySelectorAll('.bs-chat-nav-menu button, .bs-chat-nav-panel button, .bs-chat-nav-panel input');
            controls.forEach(el => { el.disabled = true; });
            try {
                const current = currentChat(snapshot);
                const target = edge === 'bottom' ? current.chat.length - 1 : floor;
                if (!Number.isInteger(target) || target < 0 || target >= current.chat.length) throw new Error('请输入范围内的整数楼层。');
                const container = chatContainer();
                if (edge !== 'bottom') {
                    popup.classList.add('bs-chat-nav-loading');
                    await loadThroughFloor(target, container, snapshot, isOpen, status);
                    if (!isOpen()) return;
                    currentChat(snapshot);
                    if (chatContainer() !== container) throw new Error('聊天界面已刷新，请重试。');
                }
                if (edge) {
                    popup.close();
                    // Restore dialog focus before applying the final scroll position.
                    try { scrollToEdge(container, edge === 'bottom'); }
                    catch (error) { report(error); }
                } else {
                    await jumpToMountedFloor(target, currentChat(snapshot));
                    if (isOpen()) popup.close();
                }
            } catch (error) {
                if (isOpen()) status.textContent = error.message;
            } finally {
                pending = false;
                popup.classList.remove('bs-chat-nav-loading');
                controls.forEach(el => { el.disabled = false; });
            }
        };
        const selectMode = (mode, control) => {
            generation++; clearTimeout(debounceTimer); panel.replaceChildren(); status.textContent = range();
            for (const button of menu.children) button.setAttribute('aria-pressed', String(button === control));
            if (mode === 'jump') {
                const form = node('form', { className:'bs-chat-nav-jump' });
                const input = node('input', { className:'text_pole', type:'number', min:'0', max:String(snapshot.chat.length - 1), step:'1', required:true, placeholder:'输入楼层号', ariaLabel:'楼层号（从0开始）' });
                const submit = node('button', { type:'submit', className:'menu_button' }, '跳转');
                form.addEventListener('submit', event => { event.preventDefault(); if (input.value.trim() && form.reportValidity()) navigate(Number(input.value)); });
                form.append(input, submit); panel.append(form); input.focus();
            } else {
                const input = node('input', { className:'text_pole', type:'search', placeholder:'搜索当前聊天，多个词用空格分开', ariaLabel:'搜索聊天记录' });
                const results = node('div', { className:'bs-chat-nav-results' });
                const scope=node('div',{className:'bs-chat-nav-scope',ariaLabel:'搜索楼层范围'});
                const scopeValues=savedSearchScope?.chat===snapshot.chat&&savedSearchScope.id===snapshot.id?savedSearchScope:{start:'',end:''};
                const start=node('input',{className:'text_pole',type:'number',inputMode:'numeric',min:'0',step:'1',value:scopeValues.start,placeholder:'0',ariaLabel:'起始楼层'});
                const end=node('input',{className:'text_pole',type:'number',inputMode:'numeric',min:'0',step:'1',value:scopeValues.end,placeholder:'最新',ariaLabel:'结束楼层'});
                const startLabel=node('label'),endLabel=node('label');startLabel.append(node('span',{},'起始楼层'),start);endLabel.append(node('span',{},'结束楼层'),end);
                const reset=action('全部楼层',()=>{start.value='';end.value='';clearTimeout(debounceTimer);saveScope();render();});
                scope.append(startLabel,node('span',{className:'bs-chat-nav-scope-divider',ariaHidden:'true'},'–'),endLabel,reset);
                panel.append(input,scope,results);
                const saveScope=()=>{savedSearchScope={chat:snapshot.chat,id:snapshot.id,start:start.value,end:end.value};};
                const render = () => {
                    const run = ++generation;
                    results.replaceChildren(); results.scrollTop = 0;
                    start.max=end.max=String(snapshot.chat.length-1);
                    let bounds;
                    if(start.validity.badInput||end.validity.badInput){status.textContent='请输入有效的整数楼层。';scope.setAttribute('aria-invalid','true');return;}
                    try {bounds=chatSearchRange(snapshot.chat.length,start.value,end.value);}
                    catch(error){status.textContent=error.message;scope.setAttribute('aria-invalid','true');return;}
                    scope.removeAttribute('aria-invalid');
                    const found = searchChat(snapshot.chat,input.value,bounds);
                    let count = 0;
                    const label=`#${bounds.start}–#${bounds.end}`;
                    status.textContent = input.value.trim() ? `${label} · 找到 ${found.length} 条消息` : `范围 ${label}，输入关键词开始查找。`;
                    const more = () => {
                        if (run !== generation || !popup.isConnected) return;
                        results.querySelector('.bs-chat-nav-more')?.remove();
                        for (const result of found.slice(count, count + 50)) {
                            const row = action('', () => navigate(result.floor));
                            row.className = 'bs-chat-nav-result';
                            row.setAttribute('aria-label',`定位到第 ${result.floor} 楼 · ${result.name}`);
                            const meta=node('span',{className:'bs-chat-nav-result-meta'});
                            meta.append(node('span',{className:'bs-chat-nav-floor'},`#${result.floor}`),node('strong',{className:'bs-chat-nav-speaker'},result.name),node('small',{className:'bs-chat-nav-locate'},'定位'));
                            row.append(meta,node('span',{className:'bs-chat-nav-snippet'},result.snippet.replace(/\s+/gu,' ').trim()));
                            results.append(row);
                        }
                        count += 50;
                        if (count < found.length) { const button = action('显示更多结果', more); button.classList.add('bs-chat-nav-more'); results.append(button); }
                    };
                    more();
                    if (input.value.trim() && !found.length) results.append(node('p', {}, '没有匹配的聊天记录'));
                };
                const schedule=()=>{clearTimeout(debounceTimer);generation++;saveScope();debounceTimer=setTimeout(render,180);};
                input.addEventListener('input',schedule);
                for(const field of [start,end])field.addEventListener('input',schedule);
                render(); input.focus();
            }
        };
        menu.append(action('一键回顶', () => navigate(0, 'top')), action('一键回底', () => navigate(null, 'bottom')));
        for (const [mode, text] of [['search','搜索聊天记录'], ['jump','跳转指定楼层']]) {
            const button = action(text, () => selectMode(mode, button)); button.setAttribute('aria-pressed','false'); menu.append(button);
        }
        popup.append(header, menu, status, panel);
        popup.addEventListener('close', () => {
            generation++;
            popup.remove();
            if (dialog === popup) {
                clearTimeout(debounceTimer);
                dialog = null;
            }
        });
        document.body.append(popup); popup.showModal();
    }
    const changed = context.eventTypes?.CHAT_CHANGED ?? context.event_types?.CHAT_CHANGED;
    const ready = context.eventTypes?.APP_READY ?? context.event_types?.APP_READY;
    const chatChanged=()=>{savedSearchScope=null;close();};
    if (changed) context.eventSource?.on?.(changed, chatChanged);
    if (ready) context.eventSource?.on?.(ready, refresh);
    function destroy() {
        destroyed = true; savedSearchScope=null;clearTimeout(retryTimer); close();
        if (changed) context.eventSource?.removeListener?.(changed, chatChanged);
        if (ready) context.eventSource?.removeListener?.(ready, refresh);
        const set = ownedSet(qrApi);
        if (set && installed) qrApi.removeGlobalSet(set.name);
        const parser = context.SlashCommandParser;
        if (commandObject && parser?.commands?.[COMMAND] === commandObject) delete parser.commands[COMMAND];
        if (!commandObject && registered) legacyDispatch = null;
        launch?.parentElement?.remove();
    }
    return { refresh, open, destroy };
}
