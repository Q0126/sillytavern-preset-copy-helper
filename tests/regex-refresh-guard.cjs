// NODE_PATH=../test-deps/node_modules node tests/regex-refresh-guard.cjs
const { JSDOM } = require('jsdom');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const source = fs.readFileSync(path.join(__dirname, '../regex-refresh-guard.js'), 'utf8');
const plain = value => JSON.parse(JSON.stringify(value));
const tick = () => new Promise(resolve => setTimeout(resolve, 20));

async function fixture(options = {}) {
    const dom = new JSDOM(`<select id="regex_presets"><option value="a">A</option><option value="b">B</option></select>
        <div id="chat"><div class="mes" mesid="0"><div class="mes_text">original<iframe></iframe></div></div></div>
        <textarea id="send_textarea">unsent draft</textarea>`, { runScripts: 'outside-only', pretendToBeVisual: true });
    const w = dom.window, d = w.document, subscriptions = new Map(), chatElement = d.getElementById('chat');
    const display = { id: 'display', scriptName: 'Display', findRegex: '/old/g', replaceString: 'new',
        disabled: false, markdownOnly: true, placement: [1, 2], minDepth: null, maxDepth: null };
    const request = { id: 'request', scriptName: 'Request', findRegex: '/prompt/g', replaceString: '',
        disabled: false, markdownOnly: false, promptOnly: true, placement: [2] };
    const lists = { 0: [display, request], 2: [], 1: [] };
    const presets = [
        { id: 'a', name: 'A', isSelected: true, global: [{ id: 'display' }, { id: 'request' }], preset: [], scoped: [] },
        { id: 'b', name: 'B', isSelected: false, global: [{ id: 'display' }, { id: 'request' }], preset: [], scoped: [] },
    ];
    const settings = { regexRefresh: true }, stats = { native: 0, renders: 0, writes: 0, imports: 0, args: [], toasts: [] };
    let chatId = 'chat-a', savedManagerId = 'a', reject = false, delayed = false;
    const extensionSettings = { regex_presets: presets, disabledExtensions: [] };
    const eventSource = {
        on(type, handler) { if (!subscriptions.has(type)) subscriptions.set(type, new Set()); subscriptions.get(type).add(handler); },
        removeListener(type, handler) { subscriptions.get(type)?.delete(handler); },
        async emit(type) { for (const fn of subscriptions.get(type) ?? []) await fn(); },
    };
    const engine = {
        SCRIPT_TYPES: { GLOBAL: 0, PRESET: 2, SCOPED: 1 },
        getScriptsByType(type) { return lists[type]; },
        getRegexScripts() { return [0, 2, 1].flatMap(type => lists[type]); },
    };
    async function reload() {
        stats.renders++;
        if (reject) throw new Error('native error');
        chatElement.querySelector('.mes_text').innerHTML = `render-${stats.renders}<iframe></iframe>`;
        chatElement.scrollTop = 999;
        await eventSource.emit('chat');
    }
    // Native manager fixture: real changes update its private selection/editor
    // state, save each scope, then rebuild messages (like core applyPreset).
    const original = async function (args, name) {
        stats.native++; stats.args.push(args);
        if (!String(name ?? '').trim()) return d.getElementById('regex_presets').value;
        const preset = presets.find(item => item.id === name || item.name.toLowerCase() === String(name).toLowerCase());
        if (!preset) return '';
        if (reject) throw new Error('native error');
        for (const [type, field] of [[0, 'global'], [2, 'preset'], [1, 'scoped']]) {
            if (!Array.isArray(preset[field])) continue;
            const ids = preset[field].map(item => item.id);
            for (const script of lists[type]) script.disabled = !ids.includes(script.id);
            lists[type].sort((a, b) => ids.indexOf(a.id) - ids.indexOf(b.id));
            stats.writes++;
        }
        savedManagerId = preset.id;
        presets.forEach(item => { item.isSelected = item === preset; });
        d.getElementById('regex_presets').value = preset.id;
        if (delayed || args?.await === 'false') setTimeout(() => { void reload(); }, 5);
        else await reload();
        return preset.id;
    };
    const command = { callback: original };
    const context = { extensionSettings, SlashCommandParser: { commands: { 'regex-preset': command } },
        eventTypes: { CHAT_CHANGED: 'chat', APP_READY: 'ready', SETTINGS_UPDATED: 'settings' },
        eventSource, reloadCurrentChat: reload, getCurrentChatId: () => chatId,
        characterId: 'char-a', groupId: null };
    w.SillyTavern = { getContext: () => context };
    const originalToast = function (...args) { stats.toasts.push(args); return args; };
    w.toastr = { info: originalToast };
    Object.defineProperties(chatElement, { scrollHeight: { value: 1000 }, clientHeight: { value: 200 } });
    chatElement.getBoundingClientRect = () => ({ top: 0, bottom: 200 });
    chatElement.querySelector('.mes').getBoundingClientRect = () => ({ top: 100 - chatElement.scrollTop, bottom: 1000 - chatElement.scrollTop });
    chatElement.scrollTop = 123;
    w.eval(source.replace('export function ', 'function ') + '\nwindow.createGuard = createRegexRefreshGuard;');
    const guard = w.createGuard({ context, settings, loadEngine: async () => {
        stats.imports++;
        if (options.unsupported) throw new Error('unsupported');
        return engine;
    } });
    await tick();
    return { dom, w, d, engine, lists, display, request, presets, settings, stats, context, command, original,
        guard, originalToast, subscriptions, chatElement,
        get managerId() { return savedManagerId; },
        setChat(id) { chatId = id; }, setReject(value) { reject = value; }, setDelayed(value) { delayed = value; },
        toast() {
            const options = { onclick: reload, timeOut: 5000 };
            const result = w.toastr.info('Reload the chat for regex to take effect', 'Preset contains regex scripts', options);
            assert.equal(options.onclick, reload, 'Caller options must not be mutated');
            return result[2].onclick;
        },
        close() { guard.destroy(); dom.window.close(); },
    };
}

async function main() {
    {
        const f = await fixture(), iframe = f.d.querySelector('iframe'), row = f.d.querySelector('.mes');
        const before = JSON.stringify(f.lists), presets = JSON.stringify(f.presets);
        for (let i = 0; i < 3; i++) assert.equal(await f.command.callback({ await: 'false' }, 'A'), 'a');
        assert.equal(f.stats.native, 0); assert.equal(f.stats.renders, 0); assert.equal(f.stats.writes, 0);
        assert.equal(f.d.querySelector('iframe'), iframe); assert.equal(f.d.querySelector('.mes'), row);
        assert.equal(f.chatElement.scrollTop, 123); assert.equal(f.d.querySelector('textarea').value, 'unsent draft');
        assert.equal(JSON.stringify(f.lists), before); assert.equal(JSON.stringify(f.presets), presets);
        await f.toast()(); assert.equal(f.stats.renders, 0, 'An already effective reload hint is also a no-op');
        assert.equal(await f.command.callback({}, ''), 'a'); assert.equal(await f.command.callback({}, 'missing'), '');
        assert.equal(f.stats.renders, 0); f.close();
    }
    {
        const f = await fixture();
        const staleHint = f.toast();
        // API preset changed script contents before /regex-preset was called.
        // Comparing only current scripts to the target would incorrectly skip.
        f.display.replaceString = 'changed in the API preset';
        await f.command.callback({}, 'a');
        assert.equal(f.stats.renders, 1, 'Pending display changes must render');
        assert.equal(f.chatElement.scrollTop, 123, 'Necessary reload preserves the reading anchor');
        await staleHint(); assert.equal(f.stats.renders, 1, 'The previous hint must not trigger a second reload');
        await f.command.callback({}, 'a'); assert.equal(f.stats.renders, 1);
        assert.equal(f.d.querySelector('textarea').value, 'unsent draft'); f.close();
    }
    {
        const f = await fixture();
        await f.command.callback({}, 'b');
        assert.equal(f.managerId, 'b', 'A distinct preset must update the native private manager state');
        assert.equal(f.stats.renders, 1); assert.equal(f.presets[1].isSelected, true);
        await f.command.callback({}, 'b'); assert.equal(f.stats.renders, 1);
        // Generation-only changes must still be saved through core, including
        // its editor and unsaved-change state; never silently mutate script data.
        f.presets[1].global = [{ id: 'display' }];
        await f.command.callback({}, 'b');
        assert.equal(f.request.disabled, true); assert.equal(f.stats.renders, 2);
        assert.ok(f.stats.writes > 0); f.close();
    }
    {
        const f = await fixture();
        f.display.replaceString = '{{model}}';
        await f.command.callback({}, 'a'); await f.command.callback({}, 'a');
        assert.equal(f.stats.renders, 2, 'Macros cannot be proven unchanged across API/model changes');
        f.close();
    }
    {
        const f = await fixture(), reload = f.toast();
        f.display.findRegex = '/different/g';
        await reload(); assert.equal(f.stats.renders, 1);
        await reload(); assert.equal(f.stats.renders, 1);
        assert.equal(f.chatElement.scrollTop, 123);
        f.close();
    }
    {
        const f = await fixture();
        f.display.findRegex = '/changed/g'; f.setReject(true);
        await assert.rejects(f.command.callback({}, 'a'), /native error/);
        f.setReject(false);
        await f.command.callback({}, 'a'); assert.equal(f.stats.renders, 1, 'Failure must not mark rules as rendered');
        f.close();
    }
    {
        const f = await fixture();
        f.display.replaceString = 'async';
        assert.equal(await f.command.callback({ await: 'false' }, 'a'), 'a');
        assert.equal(f.stats.args.at(-1).await, 'false', 'Do not introduce a profile/CHAT_CHANGED deadlock');
        await tick(); assert.equal(f.stats.renders, 1);
        await f.command.callback({}, 'a'); assert.equal(f.stats.renders, 1); f.close();
    }
    {
        const f = await fixture();
        f.display.replaceString = 'async';
        await f.command.callback({ await: 'false' }, 'a');
        f.setChat('another-chat');
        await tick();
        assert.equal(f.chatElement.scrollTop, 999, 'Never restore the previous chat position into another chat');
        f.close();
    }
    {
        const f = await fixture();
        f.display.replaceString = 'async';
        await f.command.callback({ await: 'false' }, 'a');
        await tick(); f.chatElement.scrollTop = 456;
        f.chatElement.dispatchEvent(new f.w.Event('wheel', { bubbles: true }));
        await new Promise(resolve => setTimeout(resolve, 330));
        assert.equal(f.chatElement.scrollTop, 456, 'User interaction cancels delayed restoration'); f.close();
    }
    {
        const f = await fixture(), oldHint = f.toast();
        const unrelated = () => {};
        assert.equal(f.w.toastr.info('Other message', '', { onclick: unrelated })[2].onclick, unrelated);
        f.settings.regexRefresh = false; await f.guard.refresh();
        assert.equal(f.command.callback, f.original); assert.equal(f.w.toastr.info, f.originalToast);
        await oldHint(); assert.equal(f.stats.renders, 1, 'Hints created before disabling return to native behavior');
        f.settings.regexRefresh = true; await f.guard.refresh();
        await f.command.callback({}, 'a'); assert.equal(f.stats.renders, 1);
        f.close();
        assert.equal(f.command.callback, f.original); assert.equal(f.w.toastr.info, f.originalToast);
        assert.ok([...f.subscriptions.values()].every(set => set.size === 0));
    }
    {
        const f = await fixture();
        const inner = f.command.callback;
        let outerCalls = 0;
        const outer = (...args) => { outerCalls++; return inner(...args); };
        f.command.callback = outer;
        f.settings.regexRefresh = false; await f.guard.refresh();
        assert.equal(f.command.callback, outer, 'Disabling must preserve later third-party wrappers');
        f.settings.regexRefresh = true; await f.guard.refresh();
        await f.command.callback({}, 'a'); assert.equal(f.stats.native, 0);
        f.guard.destroy(); await f.command.callback({}, 'a');
        assert.equal(f.stats.native, 1, 'Old inner wrappers become inert after disable/destroy');
        assert.ok(outerCalls > 0);
        f.dom.window.close();
    }
    {
        const f = await fixture({ unsupported: true });
        assert.equal(f.command.callback, f.original); assert.equal(f.w.toastr.info, f.originalToast);
        await f.command.callback({}, 'a'); assert.equal(f.stats.renders, 1); f.close();
    }
    console.log('PASS: repeated API regex applies and redundant hints preserve nodes/iframes/drafts; pending display changes, native manager state, generation-only changes, macros, errors, await=false, scroll cancellation, feature toggles and third-party wrappers retain correct behavior.');
}
main().catch(error => { console.error(error); process.exitCode = 1; });
