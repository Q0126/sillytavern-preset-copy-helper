const { JSDOM } = require('jsdom');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');

async function main() {
    const dom = new JSDOM(`
        <select id="themes"><option>A</option><option>B</option><option>C</option></select>
        <div id="tavern_helper"><div id="script-library">
            <div><div><input id="global-toggle" type="checkbox" checked></div></div>
            <div><div data-container-type="global"></div></div>
            <div><div data-container-type="character"></div></div>
            <div><div data-container-type="preset"></div></div>
            <div id="worldbook"></div>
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
    await module.link(assert.fail);
    await module.evaluate();
    const mount = () => {
        const controller = module.namespace.createThemeScripts({ context });
        controller.refresh();
        return controller;
    };
    let controller = mount();
    const section = document.querySelector('.bs-theme-scripts');
    assert.equal(section.previousElementSibling.querySelector('[data-container-type]').dataset.containerType, 'preset');
    assert.equal(section.nextElementSibling.id, 'worldbook');
    assert.equal(writes, 0);
    const picker = section.querySelector('select');
    const byText = text => [...section.querySelectorAll('button')].find(button => button.textContent === text);
    const choose = value => {
        picker.value = value;
        picker.dispatchEvent(new window.Event('change', { bubbles: true }));
    };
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
        const checkbox = section.querySelector(`[aria-label="启用 ${name}"]`);
        checkbox.checked = enabled;
        checkbox.dispatchEvent(new window.Event('change', { bubbles: true }));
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

    byText('新建脚本').click();
    fillEditor('Theme A', '/* A */');
    assert.deepEqual(enabledScripts(), ['Existing global']);
    setEnabled('Theme A', true);
    assert.equal(trees.length, 3);
    assert.deepEqual(enabledScripts(), ['Existing global', 'Theme A']);

    choose('B');
    const data = { volume: 42 };
    await importFiles({ name: 'export.json', text: async () => JSON.stringify({
        type: 'folder',
        scripts: [
            { type: 'script', id: 'existing', name: 'Theme B', enabled: true, content: '/* B */', buttons: [{ name: 'Play' }], data },
            { type: 'script', name: 'Theme B2', enabled: true, content: '/* B2 */' },
        ],
    }) });
    assert.deepEqual(enabledScripts(), ['Existing global', 'Theme A']);
    const themeB = trees[3].scripts[0];
    assert.notEqual(themeB.id, 'existing');
    assert.deepEqual(themeB.data, data);
    assert.deepEqual(themeB.button.buttons, [{ name: 'Play', visible: true }]);
    setEnabled('Theme B', true);
    assert.deepEqual(enabledScripts(), ['Existing global', 'Theme A']);
    await switchTheme('B', 'jquery');
    assert.deepEqual(enabledScripts(), ['Existing global', 'Theme B']);
    const previousWrites = writes;
    await switchTheme('B', 'native');
    assert.equal(writes, previousWrites);
    await switchTheme('A', 'native');
    assert.deepEqual(enabledScripts(), ['Existing global', 'Theme A']);
    await switchTheme('C', 'settings');
    assert.deepEqual(enabledScripts(), ['Existing global']);
    await switchTheme('B', 'native');

    byText('编辑').click();
    fillEditor('Theme B (edited)', '/* updated */');
    assert.equal(trees[3].scripts[0].id, themeB.id);
    assert.deepEqual(trees[3].scripts[0].data, data);
    assert.deepEqual(enabledScripts(), ['Existing global', 'Theme B (edited)']);
    const previousTrees = structuredClone(trees);
    await importFiles({ name: 'invalid.json', text: async () => '{"type":"folder","scripts":[{}]}' });
    assert.deepEqual(trees, previousTrees);
    assert.match(section.querySelector('[role="status"]').textContent, /invalid.json/);

    window.confirm = () => false;
    byText('移除').click();
    assert.deepEqual(trees, previousTrees);
    window.confirm = () => true;
    byText('移除').click();
    assert.deepEqual(enabledScripts(), ['Existing global']);
    [...select.options].find(option => option.value === 'A').remove();
    await new Promise(resolve => setTimeout(resolve, 0));
    assert.match([...picker.options].find(option => option.value === 'A').textContent, /美化已不存在/);

    assert.deepEqual(trees.slice(0, 2), [existing, nativeFolder]);
    select.add(new window.Option('A'));
    await switchTheme('A', 'settings');
    assert.deepEqual(enabledScripts(), ['Existing global', 'Theme A']);
    controller.destroy();
    assert.deepEqual(enabledScripts(), ['Existing global']);
    assert.equal(document.querySelector('.bs-theme-scripts'), null);
    assert.equal(jqHandlers.size, 0);
    controller = mount();
    assert.deepEqual(enabledScripts(), ['Existing global', 'Theme A']);
    controller.destroy();
    window.close();
    console.log('PASS: theme bindings via native and jQuery paths, unchanged ordinary scripts, safe imports, edits, deletion, persistence and disable/enable.');
}
main().catch(error => { console.error(error); process.exitCode = 1; });
