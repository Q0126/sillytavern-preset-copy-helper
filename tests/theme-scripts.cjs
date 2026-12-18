const { JSDOM } = require('jsdom');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');

async function main() {
    const dom = new JSDOM(`
        <select id="themes"><option>A</option><option>B</option><option>C</option></select>
        <div id="tavern_helper"><div id="script-library">
            <div><div><button id="native-create" class="menu_button"><i class="fa-solid fa-scroll"></i>+ 脚本</button><button id="native-import" class="menu_button"><i class="fa-solid fa-file-import"></i>导入</button></div></div>
            <div><div><input id="global-toggle" type="checkbox" checked></div></div>
            <div><div data-container-type="global"></div></div>
            <div><div data-container-type="character"></div></div>
            <div><div data-container-type="preset"></div></div>
            <div id="worldbook-divider"></div>
            <div id="worldbook"><div class="font-bold">世界书脚本</div><select class="text_pole"></select></div>
            <div><div data-container-type="worldbook"></div></div>
        </div></div>
    `, { url: 'https://tavern.test/', runScripts: 'outside-only' });
    const { window } = dom;
    const { document } = window;
    const context = { powerUserSettings: { theme: 'A' } };
    const existing = { type: 'script', id: 'existing', name: 'Existing global', enabled: true, content: 'global', data: { a: 1 } };
    const nativeFolder = { type: 'folder', id: 'native', name: 'A', enabled: true, scripts: [] };
    let trees = [existing, nativeFolder];
    let writes = 0;
    const select = document.querySelector('#themes');
    const jqHandlers = new Map();
    window.jQuery = node => {
        assert.equal(node, select);
        return {
            on(name, fn) { jqHandlers.set(name, fn); },
            off(name, fn) { if (jqHandlers.get(name) === fn) jqHandlers.delete(name); },
        };
    };
    window.TavernHelper = {
        getScriptTrees(option) {
            assert.equal(option.type, 'global');
            return structuredClone(trees);
        },
        replaceScriptTrees(next, option) {
            assert.equal(option.type, 'global');
            trees = structuredClone(next);
            writes++;
        },
    };
    const module = new vm.SourceTextModule(fs.readFileSync(require.resolve('../theme-scripts.js'), 'utf8'), {
        context: dom.getInternalVMContext(),
    });
    await module.link(specifier => {
        assert.match(specifier, /^\.\/theme-script-import\.js\?v=/);
        return new vm.SourceTextModule(fs.readFileSync(require.resolve('../theme-script-import.js'), 'utf8'), {
            context: dom.getInternalVMContext(),
        });
    });
    await module.evaluate();
    const settings = {};
    const nativeImports = [];
    const nativeImport = document.querySelector('#native-import');
    nativeImport.onclick = () => {
        const overlay = document.createElement('div');
        overlay.className = 'TH-popup';
        overlay.innerHTML = '<div role="dialog"><div role="radiogroup"></div><button class="popup-button-ok">确认</button><button>取消</button></div>';
        const group = overlay.querySelector('[role="radiogroup"]');
        for (const [value, title] of [['global', '全局脚本库'], ['character', '角色脚本库'], ['preset', '预设脚本库'], ['worldbook', '世界书脚本库']]) {
            group.insertAdjacentHTML('beforeend', `<label><input type="radio" value="${value}" ${value === 'global' ? 'checked' : ''}><span>${title}</span></label>`);
        }
        let target = 'global';
        group.addEventListener('change', event => {
            if (event.target.value === 'baishui-theme' || event.target.tagName === 'SELECT') return;
            target = event.target.value;
            for (const input of group.querySelectorAll('input[type="radio"]')) input.checked = input === event.target;
        });
        const confirm = overlay.querySelector('.popup-button-ok');
        confirm.onclick = () => {
            nativeImports.push(target);
            overlay.remove();
        };
        confirm.nextElementSibling.onclick = () => overlay.remove();
        document.body.append(overlay);
    };
    const nativeCreate = document.querySelector('#native-create');
    nativeCreate.onclick = nativeImport.onclick;
    const openNativePrompt = async (control = nativeImport) => {
        control.click();
        await new Promise(resolve => setTimeout(resolve, 0));
        const overlay = document.querySelector('.TH-popup');
        assert.ok(overlay.querySelector('[value="baishui-theme"]'));
        assert.ok(overlay.querySelector('[value="worldbook"]').closest('label').hidden);
        return overlay;
    };
    const mount = () => {
        const controller = module.namespace.createThemeScripts({ context, settings });
        controller.refresh();
        return controller;
    };
    let controller = mount();
    const section = document.querySelector('.bs-theme-scripts');
    assert.equal(section.previousElementSibling.querySelector('[data-container-type]').dataset.containerType, 'preset');
    assert.ok(section.nextElementSibling.classList.contains('bs-theme-script-worldbook'));
    assert.ok(document.querySelector('#worldbook').classList.contains('bs-theme-script-worldbook'));
    assert.equal(writes, 0);
    assert.equal(section.querySelector('select'), null);
    assert.equal(section.textContent.includes('绑定到美化'), false);
    assert.equal(section.querySelector('button[aria-label="导入"]'), null);
    const control = text => [...section.querySelectorAll('button')].find(item => item.getAttribute('aria-label') === text);
    const switchTheme = async (name, mode) => {
        select.value = name;
        context.powerUserSettings.theme = name;
        if (mode === 'jquery') jqHandlers.get('change.bsThemeScripts')();
        else if (mode === 'native') select.dispatchEvent(new window.Event('change', { bubbles: true }));
        else controller.refresh();
        await Promise.resolve();
    };
    const enabledScripts = () => trees.flatMap(tree => !tree.enabled ? []
        : tree.type === 'folder' ? tree.scripts.filter(script => script.enabled) : [tree]).map(script => script.name);
    const setEnabled = (name, enabled) => {
        const toggle = control(`启用 ${name}`);
        assert.equal(toggle.getAttribute('role'), 'switch');
        if (toggle.getAttribute('aria-checked') !== String(enabled)) toggle.click();
    };
    const inputs = section.querySelector('form');
    function fillEditor(name, content) {
        inputs.querySelector('input').value = name;
        inputs.querySelector('textarea').value = content;
        inputs.dispatchEvent(new window.Event('submit', { cancelable: true, bubbles: true }));
    }
    const files = section.querySelector('input[type="file"]');
    const importFiles = async (...selected) => {
        Object.defineProperty(files, 'files', { value: selected, configurable: true });
        await files.onchange();
    };

    let popup = await openNativePrompt(nativeCreate);
    popup.querySelector('[value="baishui-theme"]').click();
    popup.querySelector('.popup-button-ok').click();
    fillEditor('Theme A', '/* A */');
    assert.deepEqual(enabledScripts(), ['Existing global']);
    setEnabled('Theme A', true);
    assert.equal(trees.length, 3);
    assert.deepEqual(enabledScripts(), ['Existing global', 'Theme A']);

    popup = await openNativePrompt();
    assert.ok(popup.querySelector('[value="global"]').checked);
    const themeRadio = popup.querySelector('[value="baishui-theme"]');
    themeRadio.click();
    const themePicker = popup.querySelector('select[aria-label="要绑定的美化"]');
    assert.equal(themePicker.hidden, false);
    assert.equal(themePicker.value, 'A');
    themePicker.value = 'B';
    popup.querySelector('.popup-button-ok').click();
    assert.deepEqual(nativeImports, []);
    const data = { volume: 42 };
    await importFiles({ name: 'export.json', text: async () => JSON.stringify({
        type: 'folder',
        scripts: [
            { type: 'script', id: 'existing', name: 'Theme B', enabled: true, content: '/* B */', buttons: [{ name: 'Play' }], data },
            { type: 'script', name: 'Theme B2', enabled: true, content: '/* B2 */' },
        ],
    }) });
    assert.deepEqual(enabledScripts(), ['Existing global', 'Theme A']);
    assert.ok(control('启用 Theme A'));
    assert.equal(control('启用 Theme B'), undefined);
    popup = await openNativePrompt();
    popup.querySelector('[value="baishui-theme"]').click();
    popup.querySelector('[value="preset"]').click();
    assert.equal(popup.querySelector('select').hidden, true);
    popup.querySelector('.popup-button-ok').click();
    assert.deepEqual(nativeImports, ['preset']);
    const themeB = trees[3].scripts[0];
    assert.notEqual(themeB.id, 'existing');
    assert.deepEqual(themeB.data, data);
    assert.deepEqual(themeB.button.buttons, [{ name: 'Play', visible: true }]);
    await switchTheme('B', 'jquery');
    setEnabled('Theme B', true);
    assert.deepEqual(enabledScripts(), ['Existing global', 'Theme B']);
    const groupToggle = section.querySelector('#bs-theme-scripts-enabled');
    groupToggle.click();
    assert.deepEqual(enabledScripts(), ['Existing global']);
    assert.deepEqual(Array.from(settings.pausedThemeScripts), ['B']);
    assert.equal(control('启用 Theme B').getAttribute('aria-checked'), 'true');
    groupToggle.click();
    assert.deepEqual(enabledScripts(), ['Existing global', 'Theme B']);
    const previousWrites = writes;
    await switchTheme('B', 'native');
    assert.equal(writes, previousWrites);
    await switchTheme('A', 'native');
    assert.deepEqual(enabledScripts(), ['Existing global', 'Theme A']);
    await switchTheme('C', 'settings');
    assert.deepEqual(enabledScripts(), ['Existing global']);
    await switchTheme('B', 'native');

    control('查看作者备注').click();
    assert.equal(section.querySelector('.bs-theme-script-details').textContent, '未填写作者备注');
    control('更多操作').click();
    assert.ok(control('导出脚本'));
    control('编辑脚本').click();
    fillEditor('Theme B (edited)', '/* updated */');
    assert.equal(trees[3].scripts[0].id, themeB.id);
    assert.deepEqual(trees[3].scripts[0].data, data);
    assert.deepEqual(enabledScripts(), ['Existing global', 'Theme B (edited)']);
    const previousTrees = structuredClone(trees);
    popup = await openNativePrompt();
    popup.querySelector('[value="baishui-theme"]').click();
    assert.equal(popup.querySelector('select').value, 'B');
    popup.querySelector('.popup-button-ok').click();
    await importFiles({ name: 'invalid.json', text: async () => '{"type":"folder","scripts":[{}]}' });
    assert.deepEqual(trees, previousTrees);
    assert.match(section.querySelector('[role="status"]').textContent, /invalid.json/);

    window.confirm = () => false;
    control('移除脚本').click();
    assert.deepEqual(trees, previousTrees);
    window.confirm = () => true;
    control('移除脚本').click();
    assert.deepEqual(enabledScripts(), ['Existing global']);
    [...select.options].find(option => option.value === 'A').remove();
    await new Promise(resolve => setTimeout(resolve, 0));
    assert.equal(section.querySelector('select'), null);

    assert.deepEqual(trees.slice(0, 2), [existing, nativeFolder]);
    select.add(new window.Option('A'));
    await switchTheme('A', 'settings');
    assert.deepEqual(enabledScripts(), ['Existing global', 'Theme A']);
    controller.destroy();
    assert.deepEqual(enabledScripts(), ['Existing global']);
    assert.equal(document.querySelector('.bs-theme-scripts'), null);
    assert.equal(jqHandlers.size, 0);
    assert.equal(document.querySelector('#worldbook').classList.contains('bs-theme-script-worldbook'), false);
    controller = mount();
    assert.deepEqual(enabledScripts(), ['Existing global', 'Theme A']);
    controller.destroy();
    window.close();
    console.log('PASS: theme bindings via native and jQuery paths, unchanged ordinary scripts, native import target routing, group and script switches, file validation, edits, and cleanup.');
}
main().catch(error => { console.error(error); process.exitCode = 1; });
