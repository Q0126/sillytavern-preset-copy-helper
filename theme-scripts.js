const GLOBAL = { type: 'global' };
const FOLDER_PREFIX = 'baishui-theme-scripts-';
const GLOBAL_LIST = '#tavern_helper [data-container-type="global"]';
const PRESET_LIST = '#tavern_helper [data-container-type="preset"]';
const THEME_SELECT = 'select#themes';

function newId() {
    return crypto.randomUUID?.() ?? Array.from(crypto.getRandomValues(new Uint8Array(16)),
        value => value.toString(16).padStart(2, '0')).join('');
}

function isThemeFolder(tree) {
    return tree.type === 'folder' && tree.id?.startsWith(FOLDER_PREFIX);
}

function makeElement(tag, props = {}, text) {
    const node = Object.assign(document.createElement(tag), props);
    if (text !== undefined) node.textContent = text;
    return node;
}

function button(text, onclick) {
    return makeElement('button', { type: 'button', className: 'menu_button', onclick }, text);
}

function importScript(script, filename) {
    if (!script || (script.type !== undefined && script.type !== 'script') ||
        typeof script.content !== 'string' || !script.content.trim()) {
        throw new Error('文件里没有可导入的酒馆助手脚本');
    }
    const buttons = script.button?.buttons ?? script.buttons ?? [];
    if (!Array.isArray(buttons) || buttons.some(item => typeof item?.name !== 'string')) {
        throw new Error('脚本的按钮配置有误');
    }
    return {
        type: 'script',
        id: newId(),
        enabled: false,
        name: (typeof script.name === 'string' && script.name.trim()) || filename,
        content: script.content,
        info: typeof script.info === 'string' ? script.info : '',
        button: {
            enabled: script.button?.enabled !== false,
            buttons: buttons.map(({ name, visible }) => ({ name, visible: visible !== false })),
        },
        data: script.data && typeof script.data === 'object' && !Array.isArray(script.data) ? script.data : {},
        export_with: { data: script.export_with?.data !== false, button: script.export_with?.button !== false },
    };
}

async function readImport(file) {
    const raw = await file.text();
    const filename = file.name.replace(/\.(json|js)$/i, '');
    if (/\.js$/i.test(file.name)) return [importScript({ content: raw }, filename)];
    const parsed = JSON.parse(raw.replace(/^\uFEFF/, ''));
    if (parsed?.type === 'folder' && Array.isArray(parsed.scripts) && parsed.scripts.length) {
        return parsed.scripts.map(script => importScript(script, filename));
    }
    return [importScript(parsed, filename)];
}

export function createThemeScripts({ context }) {
    let nativeSelect, optionObserver, section, selectedTheme, lastView;
    let queued = false, disposed = false;
    let globalToggle;
    const title = makeElement('strong', {}, '美化脚本');
    const picker = makeElement('select', { className: 'text_pole', ariaLabel: '绑定的美化' });
    const list = makeElement('div', { className: 'bs-theme-script-list' });
    const status = makeElement('small', { role: 'status', className: 'bs-theme-script-status' });
    const files = makeElement('input', { type: 'file', accept: '.json,.js', multiple: true, hidden: true });
    const editor = makeElement('form', { className: 'bs-theme-script-editor', hidden: true });
    const editorTitle = makeElement('strong');
    const nameInput = makeElement('input', { type: 'text', className: 'text_pole', required: true, placeholder: '脚本名称', ariaLabel: '脚本名称' });
    const codeInput = makeElement('textarea', { className: 'text_pole', required: true, rows: 6, placeholder: 'JavaScript', ariaLabel: '脚本代码', spellcheck: false });
    let editing;
    editor.append(editorTitle, nameInput, codeInput);
    const editActions = makeElement('div', { className: 'bs-theme-script-actions' });
    editActions.append(makeElement('button', { type: 'submit', className: 'menu_button' }, '保存脚本'), button('取消', closeEditor));
    editor.append(editActions);
    const add = button('新建脚本', () => openEditor());
    const importButton = button('导入脚本', () => files.click());

    function helper() {
        const api = window.TavernHelper;
        return typeof api?.getScriptTrees === 'function' && typeof api?.replaceScriptTrees === 'function' ? api : null;
    }

    function currentTheme() {
        return nativeSelect?.value || context.powerUserSettings?.theme || '';
    }

    function applyTheme(trees, theme) {
        return trees.map(tree => {
            if (!isThemeFolder(tree) || tree.enabled === (tree.name === theme)) return tree;
            return { ...tree, enabled: tree.name === theme };
        });
    }

    function changeScripts(theme, update) {
        const api = helper();
        if (!api) throw new Error('请先开启酒馆助手');
        const trees = api.getScriptTrees(GLOBAL);
        const previous = trees.find(tree => isThemeFolder(tree) && tree.name === theme);
        const scripts = update(previous?.scripts ?? []);
        let next = trees;
        if (previous) {
            next = scripts.length
                ? trees.map(tree => tree === previous ? { ...tree, scripts } : tree)
                : trees.filter(tree => tree !== previous);
        } else if (scripts.length) {
            next = [...trees, { type: 'folder', id: FOLDER_PREFIX + newId(), name: theme, enabled: false, scripts }];
        }
        api.replaceScriptTrees(applyTheme(next, currentTheme()), GLOBAL);
        refresh();
    }

    function showError(error) {
        status.textContent = error.message || String(error);
    }

    function openEditor(script) {
        status.textContent = '';
        editing = { theme: selectedTheme, id: script?.id };
        editorTitle.textContent = `${script ? '编辑' : '新建'}脚本 · ${selectedTheme}`;
        nameInput.value = script?.name ?? '';
        codeInput.value = script?.content ?? '';
        editor.hidden = false;
        nameInput.focus();
    }

    function closeEditor() {
        editing = null;
        editor.hidden = true;
    }

    editor.onsubmit = event => {
        event.preventDefault();
        if (!editing || disposed) return;
        const { id, theme } = editing;
        const name = nameInput.value.trim();
        const content = codeInput.value;
        if (!name || !content.trim()) {
            status.textContent = '请填写脚本名称和代码';
            return;
        }
        try {
            changeScripts(theme, scripts => {
                if (!id) return [...scripts, importScript({ name, content }, name)];
                if (!scripts.some(script => script.id === id)) throw new Error('脚本已被移除');
                return scripts.map(script => script.id === id ? { ...script, name, content } : script);
            });
            closeEditor();
            status.textContent = id ? '脚本已保存' : '脚本已新建，打开开关即可让它跟随美化运行';
        } catch (error) {
            showError(error);
        }
    };

    files.onchange = async () => {
        const theme = selectedTheme;
        const selected = Array.from(files.files);
        files.value = '';
        if (!theme || !selected.length) return;
        importButton.disabled = true;
        try {
            const imported = await Promise.all(selected.map(async file => {
                try {
                    return await readImport(file);
                } catch (error) {
                    throw new Error(`${file.name}：${error.message}`);
                }
            }));
            if (disposed) return;
            const scripts = imported.flat();
            changeScripts(theme, existing => [...existing, ...scripts]);
            status.textContent = `已导入 ${scripts.length} 个脚本到「${theme}」，打开各自开关后才会运行`;
        } catch (error) {
            if (!disposed) showError(error);
        } finally {
            importButton.disabled = false;
        }
    };

    function render(trees, active) {
        const names = new Map(Array.from(nativeSelect?.options ?? [])
            .filter(option => option.value && !option.disabled)
            .map(option => [option.value, option.textContent || option.value]));
        if (active && !names.has(active)) names.set(active, active);
        for (const tree of trees) {
            if (isThemeFolder(tree) && !names.has(tree.name)) names.set(tree.name, `${tree.name}（美化已不存在）`);
        }
        if (!names.has(selectedTheme)) selectedTheme = names.has(active) ? active : names.keys().next().value;
        const folder = trees.find(tree => isThemeFolder(tree) && tree.name === selectedTheme);
        const scripts = folder?.scripts ?? [];
        const globalEnabled = globalToggle?.checked !== false;
        const view = JSON.stringify([Array.from(names), active, selectedTheme, globalEnabled,
            scripts.map(({ id, name, enabled }) => [id, name, enabled])]);
        if (view === lastView) return;
        lastView = view;
        picker.replaceChildren(...Array.from(names, ([value, label]) =>
            makeElement('option', { value }, value === active ? `${label}（当前使用）` : label)));
        picker.disabled = !selectedTheme;
        picker.value = selectedTheme ?? '';
        add.disabled = !selectedTheme;
        importButton.disabled = !selectedTheme;
        list.replaceChildren();
        if (!scripts.length) {
            list.append(makeElement('small', {}, selectedTheme ? '这套美化还没有绑定脚本' : '请先在用户设置中保存或导入一套美化'));
            return;
        }
        const theme = selectedTheme;
        for (const script of scripts) {
            const row = makeElement('div', { className: 'bs-theme-script-row' });
            const label = makeElement('label', { className: 'bs-theme-script-toggle' });
            const enabled = makeElement('input', { type: 'checkbox', checked: script.enabled });
            enabled.setAttribute('aria-label', `启用 ${script.name}`);
            enabled.onchange = () => {
                try {
                    changeScripts(theme, items => items.map(item => item.id === script.id ? { ...item, enabled: enabled.checked } : item));
                    status.textContent = enabled.checked && !globalEnabled ? '已启用，打开酒馆助手的全局脚本总开关后即可运行' : '';
                } catch (error) {
                    enabled.checked = script.enabled;
                    showError(error);
                }
            };
            label.append(enabled, makeElement('span', {}, script.name));
            const edit = button('编辑', () => {
                try {
                    const latest = helper()?.getScriptTrees(GLOBAL).find(tree => isThemeFolder(tree) && tree.name === theme)
                        ?.scripts.find(item => item.id === script.id);
                    if (!latest) throw new Error('脚本已被移除');
                    openEditor(latest);
                } catch (error) {
                    showError(error);
                }
            });
            const remove = button('移除', () => {
                if (!window.confirm(`从「${theme}」移除脚本「${script.name}」？`)) return;
                try {
                    changeScripts(theme, items => items.filter(item => item.id !== script.id));
                    if (editing?.id === script.id) closeEditor();
                    status.textContent = '已移除脚本';
                } catch (error) {
                    showError(error);
                }
            });
            row.append(label, edit, remove);
            list.append(row);
        }
    }

    picker.onchange = () => {
        selectedTheme = picker.value;
        closeEditor();
        status.textContent = '';
        refresh();
    };

    function queueRefresh() {
        if (queued || disposed) return;
        queued = true;
        queueMicrotask(() => {
            queued = false;
            refresh();
        });
    }

    function unbind() {
        nativeSelect?.removeEventListener('change', queueRefresh);
        if (nativeSelect) window.jQuery?.(nativeSelect).off('change.bsThemeScripts', queueRefresh);
        optionObserver?.disconnect();
        globalToggle?.removeEventListener('change', queueRefresh);
    }

    function refresh() {
        if (disposed) return;
        const nextSelect = document.querySelector(THEME_SELECT);
        const globalList = document.querySelector(GLOBAL_LIST);
        const presetList = document.querySelector(PRESET_LIST);
        const nextToggle = globalList?.parentElement?.previousElementSibling?.querySelector('input[type="checkbox"]');
        if (nextSelect !== nativeSelect || nextToggle !== globalToggle) {
            unbind();
            nativeSelect = nextSelect;
            globalToggle = nextToggle;
            globalToggle?.addEventListener('change', queueRefresh);
            if (nativeSelect) {
                nativeSelect.addEventListener('change', queueRefresh);
                window.jQuery?.(nativeSelect).on('change.bsThemeScripts', queueRefresh);
                optionObserver = new MutationObserver(queueRefresh);
                optionObserver.observe(nativeSelect, { childList: true, subtree: true });
            }
        }
        const api = helper();
        if (!api || !globalList || !presetList) {
            section?.remove();
            document.body.classList.remove('bs-theme-scripts-mounted');
            return;
        }
        if (!section) {
            section = makeElement('section', { className: 'bs-theme-scripts', ariaLabel: '美化脚本' });
            const actions = makeElement('div', { className: 'bs-theme-script-actions' });
            actions.append(picker, add, importButton);
            section.append(title, actions, list, editor, files, status);
        }
        const anchor = presetList.parentElement;
        if (section.previousElementSibling !== anchor) anchor.after(section);
        document.body.classList.add('bs-theme-scripts-mounted');
        try {
            const active = currentTheme();
            const trees = api.getScriptTrees(GLOBAL);
            const next = active || nativeSelect?.options.length ? applyTheme(trees, active) : trees;
            if (next.some((tree, index) => tree !== trees[index])) api.replaceScriptTrees(next, GLOBAL);
            render(next, active);
        } catch (error) {
            showError(error);
        }
    }

    function destroy() {
        disposed = true;
        unbind();
        section?.remove();
        document.body.classList.remove('bs-theme-scripts-mounted');
        try {
            const api = helper();
            if (!api) return;
            const trees = api.getScriptTrees(GLOBAL);
            const next = applyTheme(trees, null);
            if (next.some((tree, index) => tree !== trees[index])) api.replaceScriptTrees(next, GLOBAL);
        } catch (error) {
            console.warn('[白水水] 停用美化脚本失败', error);
        }
    }

    return { refresh, destroy };
}
