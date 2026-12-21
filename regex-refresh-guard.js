// Keep the native regex manager in charge of real changes and its private
// unsaved-change bookkeeping. Only a provable no-op may bypass its command.
const COMMAND = 'regex-preset';

function displayState(engine) {
    const scripts = engine.getRegexScripts({ allowedOnly: true })
        .filter(script => !script.disabled && script.markdownOnly);
    // A macro can change with the API/model even when the script is identical.
    // Do not claim that such a script is already reflected in the rendered chat.
    if (scripts.some(script => /\{\{/.test(JSON.stringify(script)))) return null;
    return JSON.stringify(scripts);
}

function presetIsApplied(engine, preset) {
    const fields = { GLOBAL: 'global', PRESET: 'preset', SCOPED: 'scoped' };
    for (const [name, type] of Object.entries(engine.SCRIPT_TYPES)) {
        if (!(name in fields)) return false; // Unknown future scope: use native code.
        const items = preset[fields[name]];
        if (!Array.isArray(items)) continue; // Core leaves absent scopes untouched.
        const scripts = engine.getScriptsByType(type);
        if (!Array.isArray(scripts) || scripts.some(script => !script.id)) return false;
        const ids = items.map(item => item.id);
        if (ids.some(id => !id) || new Set(ids).size !== ids.length) return false;
        if (scripts.some(script => !!script.disabled !== !ids.includes(script.id))) return false;
        // Core also orders disabled scripts (index -1) before enabled ones.
        const sorted = scripts.map((script, index) => ({ script, index }))
            .sort((a, b) => ids.indexOf(a.script.id) - ids.indexOf(b.script.id) || a.index - b.index);
        if (sorted.some((item, index) => item.script !== scripts[index])) return false;
    }
    return true;
}

export function createRegexRefreshGuard({ context, settings = {},
    loadEngine = () => import('../../regex/engine.js') }) {
    const doc = document;
    let alive = true, engine, loading, commandPatch, toastPatch, rendered, pending;
    let restoreTimer, restoreFrame, restoreVersion = 0;
    const subscriptions = [];
    const live = () => window.SillyTavern?.getContext?.() ?? context;
    const enabled = () => alive && settings.regexRefresh !== false;
    const store = () => live().extensionSettings ?? live().extension_settings ?? {};
    const scope = () => {
        const ctx = live(), id = ctx.getCurrentChatId?.() ?? ctx.chatId;
        return id == null || id === '' ? null : JSON.stringify([ctx.characterId, ctx.groupId, id]);
    };
    const usable = () => enabled() && engine && !store().disabledExtensions?.includes('regex');
    function snapshot() {
        const key = scope();
        return usable() && key ? { key, signature: displayState(engine) } : null;
    }
    function isRendered() {
        const now = snapshot();
        return !pending && now && now.signature !== null && rendered?.key === now.key &&
            rendered.signature === now.signature;
    }
    function remember() {
        try { rendered = snapshot(); } catch { rendered = null; }
    }
    function cancelRestore() {
        restoreVersion++;
        clearTimeout(restoreTimer);
        if (restoreFrame) cancelAnimationFrame(restoreFrame);
        restoreFrame = null;
        // A reload already in flight still needs its CHAT_CHANGED bookkeeping.
        if (pending) pending.view = null;
    }
    function captureView() {
        const chat = doc.getElementById('chat');
        if (!chat) return null;
        const rect = chat.getBoundingClientRect();
        const anchor = [...chat.querySelectorAll('.mes[mesid]')].find(node =>
            node.getBoundingClientRect().bottom > rect.top);
        return { top: chat.scrollTop, bottom: chat.scrollHeight - chat.clientHeight - chat.scrollTop,
            id: anchor?.getAttribute('mesid'), offset: anchor ? anchor.getBoundingClientRect().top - rect.top : 0 };
    }
    function restoreView(view, key) {
        if (!view || !enabled() || scope() !== key) return;
        const version = restoreVersion;
        const apply = () => {
            if (version !== restoreVersion || !enabled() || scope() !== key) return;
            const chat = doc.getElementById('chat');
            if (!chat) return;
            const anchor = [...chat.querySelectorAll('.mes[mesid]')]
                .find(node => node.getAttribute('mesid') === view.id);
            const top = view.bottom < 4 ? chat.scrollHeight - chat.clientHeight : anchor
                ? chat.scrollTop + anchor.getBoundingClientRect().top - chat.getBoundingClientRect().top - view.offset
                : view.top;
            const previous = chat.style.scrollBehavior;
            chat.style.scrollBehavior = 'auto';
            chat.scrollTop = Math.max(0, top);
            chat.style.scrollBehavior = previous;
        };
        apply();
        restoreFrame = requestAnimationFrame(apply);
        // printMessages schedules its own delayed scroll to the bottom.
        restoreTimer = setTimeout(apply, 300);
    }
    function chatChanged() {
        if (!enabled()) return;
        const reload = pending;
        pending = null;
        remember();
        if (reload?.key === scope()) restoreView(reload.view, reload.key);
    }
    function startReload() {
        cancelRestore();
        pending = { key: scope(), view: captureView() };
        return pending;
    }
    function failedReload(reload) {
        if (pending === reload) pending = null;
        rendered = null; // Never skip the next explicit reload after an error.
    }
    function patchCommand() {
        const command = live().SlashCommandParser?.commands?.[COMMAND];
        if (!command || typeof command.callback !== 'function') return;
        if (commandPatch?.command === command && command.callback === commandPatch.wrapper) return;
        // Do not wrap ourselves again if another extension has wrapped us.
        if (commandPatch?.command === command) return;
        const original = command.callback;
        const token = { active: true };
        const wrapper = async function (args, name) {
            if (!token.active || !usable() || !String(name ?? '').trim()) return original.call(this, args, name);
            try {
                const target = String(name).trim(), select = doc.getElementById('regex_presets');
                const presets = store().regex_presets;
                const preset = Array.isArray(presets) ? presets.find(item => item.id === target ||
                    item.name?.localeCompare(target, undefined, { sensitivity: 'accent' }) === 0) : null;
                if (!preset) return original.call(this, args, name);
                // Reapplying the selected, unchanged preset is the common API
                // profile case. Distinct presets still run the native manager,
                // even if their display output happens to match: this preserves
                // its selected/unsaved state and the editor's row event handlers.
                if (preset && select?.value === preset.id && preset.isSelected &&
                    presetIsApplied(engine, preset) && isRendered()) return preset.id;
            } catch (error) {
                console.warn('[白水水] 正则状态无法确认，使用原生重载。', error);
            }
            const reload = startReload();
            try {
                // Preserve await=false: Connection Manager uses it to avoid a
                // CHAT_CHANGED/profile selection deadlock. Restore via that event.
                return await original.call(this, args, name);
            } catch (error) { failedReload(reload); throw error; }
        };
        command.callback = wrapper;
        commandPatch = { command, original, wrapper, token };
    }
    function patchToast() {
        const toast = window.toastr;
        if (!toast || typeof toast.info !== 'function' || toastPatch) return;
        const original = toast.info;
        const token = { active: true };
        const wrapper = function (message, title, options, ...rest) {
            if (!token.active || !usable() || typeof options?.onclick !== 'function' ||
                options.onclick !== live().reloadCurrentChat || !/regex|正则/i.test(`${message} ${title}`)) {
                return original.call(this, message, title, options, ...rest);
            }
            const click = options.onclick;
            const guarded = async function (...args) {
                if (!token.active || !usable()) return click.apply(this, args);
                try { if (isRendered()) return; } catch { /* Native fallback. */ }
                const reload = startReload();
                try {
                    const result = await click.apply(this, args);
                    if (pending === reload) { pending = null; remember(); restoreView(reload.view, reload.key); }
                    return result;
                } catch (error) { failedReload(reload); throw error; }
            };
            return original.call(this, message, title, { ...options, onclick: guarded }, ...rest);
        };
        toast.info = wrapper;
        toastPatch = { toast, original, wrapper, token };
    }
    function unpatch() {
        if (commandPatch) commandPatch.token.active = false;
        if (toastPatch) toastPatch.token.active = false;
        if (commandPatch && commandPatch.command.callback === commandPatch.wrapper) commandPatch.command.callback = commandPatch.original;
        if (toastPatch && toastPatch.toast.info === toastPatch.wrapper) toastPatch.toast.info = toastPatch.original;
        commandPatch = toastPatch = null;
        cancelRestore(); pending = rendered = null;
    }
    async function refresh() {
        if (!enabled()) { unpatch(); return; }
        if (store().disabledExtensions?.includes('regex')) { unpatch(); return; }
        // Missing command/old versions keep all native behavior, with no import.
        if (!live().SlashCommandParser?.commands?.[COMMAND]) return;
        if (!engine) {
            if (loading) return loading;
            loading = Promise.resolve().then(loadEngine).then(module => {
                if (typeof module.getRegexScripts !== 'function' || typeof module.getScriptsByType !== 'function' ||
                    !module.SCRIPT_TYPES) throw new Error('Unsupported regex engine');
                engine = module;
            }).catch(error => console.warn('[白水水] 此版本暂不支持正则重载优化，保留原生行为。', error))
                .finally(() => { loading = null; });
            await loading;
        }
        if (!usable()) return;
        if (!commandPatch) remember();
        patchCommand(); patchToast();
    }
    const events = context.eventTypes ?? context.event_types ?? {};
    for (const [name, handler] of [['CHAT_CHANGED', chatChanged], ['APP_READY', refresh], ['SETTINGS_UPDATED', refresh]]) {
        if (!events[name] || !context.eventSource?.on) continue;
        context.eventSource.on(events[name], handler);
        subscriptions.push([events[name], handler]);
    }
    const interrupt = event => {
        if (event.target instanceof Element && event.target.closest('#chat')) cancelRestore();
    };
    for (const name of ['pointerdown', 'wheel', 'touchstart', 'keydown']) doc.addEventListener(name, interrupt, { capture: true, passive: true });
    void refresh();
    return {
        refresh,
        destroy() {
            alive = false; unpatch();
            for (const [type, handler] of subscriptions) context.eventSource?.removeListener?.(type, handler);
            for (const name of ['pointerdown', 'wheel', 'touchstart', 'keydown']) doc.removeEventListener(name, interrupt, true);
        },
    };
}
