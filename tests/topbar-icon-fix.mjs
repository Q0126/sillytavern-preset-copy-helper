import assert from 'node:assert/strict';
import fs from 'node:fs';

const { chromium: playwright } = await import(process.env.PLAYWRIGHT_MODULE || 'playwright');
const { default: chromium } = await import(process.env.CHROMIUM_MODULE || '@sparticuz/chromium');
const source = fs.readFileSync(new URL('../topbar-icon-fix.js', import.meta.url), 'utf8');

const html = `<!doctype html><meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<style>
  .drawer { display: inline-flex; }
  .drawer-icon { display: inline-block; width: 28px; height: 30px; }
  .drawer-icon::before { content: "A"; }
</style>
<style id="custom-style">
  #top-settings-holder .drawer-icon::before { content: none !important; }
  #top-settings-holder .fa-images.closedIcon { background-image: url('/closed.svg'); }
  #top-settings-holder .fa-images.openIcon { background-image: url('/open.svg'); }
  #top-settings-holder .fa-cubes { background-image: url('/missing.svg'); }
  #top-settings-holder .fa-users { background-image: url('/missing.svg'); visibility: hidden; }
  #top-settings-holder .fa-user-cog { opacity: 0; background-image: url('/missing.svg'); }
  #WI-SP-button { display: none; }
  #top-settings-holder .fa-book { background-image: url('/closed.svg'); }
  #top-settings-holder .fa-sliders::before { display: none !important; }
  #top-settings-holder .fa-sliders-h { background-image: url('/closed.svg'); }
  #top-settings-holder .fa-font { background-image: url('/closed.svg'); }
  @media (min-width: 2000px) {
    #top-settings-holder .fa-address-card { background-image: url('/closed.svg'); }
  }
  .other-area .fa-bookmark { background-image: url('/closed.svg'); }
</style>
<select id="themes"><option>Old CSS</option><option>Another theme</option></select>
<div id="top-settings-holder">
  <div class="drawer" id="backgrounds-button"><button class="drawer-icon fa-panorama closedIcon" id="bridge" aria-expanded="false"></button></div>
  <div class="drawer" id="extensions-settings-button"><button class="drawer-icon fa-cubes" id="broken"></button></div>
  <div class="drawer"><button class="drawer-icon fa-users" id="hidden-icon"></button></div>
  <div class="drawer"><button class="drawer-icon fa-user-cog" id="transparent-icon"></button></div>
  <div class="drawer" id="WI-SP-button"><button class="drawer-icon fa-book-atlas" id="hidden-parent"></button></div>
  <div class="drawer" id="ai-config-button"><button class="drawer-icon fa-sliders" id="hidden-glyph"></button></div>
  <div class="drawer"><button class="drawer-icon fa-font" id="working"></button></div>
  <div class="drawer" id="rightNavHolder"><button class="drawer-icon fa-user-group" id="other-viewport"></button></div>
  <div class="drawer"><button class="drawer-icon fa-toolbox" id="no-artwork"></button></div>
</div>
<div id="bs-pc-settings-content"></div>
<script type="module">
  import { createTopbarIconFix } from '/topbar-icon-fix.js';
  window.settings = { topbarIconFix: false };
  window.repair = createTopbarIconFix({ settings });
  repair.refresh();
  document.querySelector('#top-settings-holder').addEventListener('click', event => {
    const icon = event.target.closest('#bridge');
    if (!icon) return;
    const opened = icon.classList.toggle('openIcon');
    icon.classList.toggle('closedIcon', !opened);
    icon.setAttribute('aria-expanded', opened);
  });
</script>`;

const browser = await playwright.launch({ executablePath: await chromium.executablePath(), args: chromium.args, headless: true });
try {
    const page = await browser.newPage({ viewport: { width: 390, height: 740 }, isMobile: true, hasTouch: true });
    const errors = [];
    page.on('pageerror', error => errors.push(error.message));
    await page.route('https://st.test/**', route => {
        const file = new URL(route.request().url()).pathname;
        if (file === '/topbar-icon-fix.js') return route.fulfill({ contentType: 'application/javascript', body: source });
        if (file === '/missing.svg') return route.fulfill({ status: 404, body: '' });
        if (file.endsWith('.svg')) return route.fulfill({ contentType: 'image/svg+xml', body: '<svg xmlns="http://www.w3.org/2000/svg" width="24" height="24"><rect width="24" height="24"/></svg>' });
        return route.fulfill({ contentType: 'text/html', body: html });
    });
    await page.goto('https://st.test/');
    await page.waitForFunction(() => window.repair);
    const patched = () => page.locator('[data-bs-topbar-fix]').evaluateAll(nodes => nodes.map(node => node.id).sort());
    const manual = page.getByRole('button', { name: '一键修复顶栏图标', exact: true });
    assert.deepEqual(await patched(), []);
    await manual.click();
    await page.waitForFunction(() => document.querySelector('#broken').dataset.bsTopbarFix === 'glyph');
    assert.equal(await page.evaluate(() => matchMedia('(min-width: 2000px)').matches), false);
    assert.deepEqual(await patched(), ['bridge', 'broken']);
    assert.equal(await page.locator('#bridge').evaluate(node => getComputedStyle(node).backgroundImage), 'url("https://st.test/closed.svg")');
    const beforeCss = await page.locator('#custom-style').textContent();

    // An ordinary extension refresh and repeated manual clicks must not
    // clear the repair just because automatic repair is disabled.
    await page.evaluate(() => { repair.refresh(); repair.refresh(); });
    await manual.click();
    await page.locator('#bridge').click();
    await page.waitForFunction(() => getComputedStyle(document.getElementById('bridge')).backgroundImage.includes('/open.svg'));
    await page.locator('#bridge').click();
    await page.waitForFunction(() => getComputedStyle(document.getElementById('bridge')).backgroundImage.includes('/closed.svg'));
    assert.deepEqual(await patched(), ['bridge', 'broken']);

    // An old theme may only have supplied artwork for the closed state.
    await page.locator('#custom-style').evaluate(node => {
        node.textContent = node.textContent.replace(
            "#top-settings-holder .fa-images.openIcon { background-image: url('/open.svg'); }", '',
        );
    });
    await page.locator('#bridge').click();
    await page.waitForFunction(() => document.getElementById('bridge').classList.contains('openIcon')
        && getComputedStyle(document.getElementById('bridge')).backgroundImage.includes('/closed.svg'));
    await page.locator('#custom-style').evaluate(node => {
        node.textContent += '#top-settings-holder .fa-panorama.openIcon { opacity: 0; }';
    });
    await page.waitForFunction(() => !document.getElementById('bridge').hasAttribute('data-bs-topbar-fix'));
    await page.locator('#bridge').click();
    await page.waitForFunction(() => document.getElementById('bridge').dataset.bsTopbarFix === 'bridge');
    await page.locator('#custom-style').evaluate((node, css) => { node.textContent = css; }, beforeCss);

    // Themes sometimes replace the button when opening a drawer.
    await page.evaluate(() => {
        const icon = document.getElementById('bridge');
        const replacement = icon.cloneNode(false);
        replacement.removeAttribute('data-bs-topbar-fix');
        replacement.removeAttribute('style');
        icon.replaceWith(replacement);
    });
    await page.waitForFunction(() => document.getElementById('bridge').dataset.bsTopbarFix === 'bridge');
    await page.evaluate(() => { document.getElementById('backgrounds-button').hidden = true; });
    await page.waitForFunction(() => !document.getElementById('bridge').hasAttribute('data-bs-topbar-fix'));
    await page.evaluate(() => { document.getElementById('backgrounds-button').hidden = false; });
    await page.waitForFunction(() => document.getElementById('bridge').dataset.bsTopbarFix === 'bridge');
    assert.equal(await page.locator('#custom-style').textContent(), beforeCss);
    assert.equal(await page.evaluate(() => settings.topbarIconFix), false);

    // Manual mode is for the theme selected when it was requested.
    await page.locator('#themes').selectOption('Another theme');
    await page.waitForFunction(() => !document.querySelector('[data-bs-topbar-fix]'));
    const auto = page.getByRole('checkbox', { name: '自动修复美化顶栏缺失图标' });
    await auto.check();
    await page.waitForFunction(() => document.querySelectorAll('[data-bs-topbar-fix]').length === 2);
    await auto.uncheck();
    assert.deepEqual(await patched(), []);
    await manual.click();
    await page.waitForFunction(() => document.querySelectorAll('[data-bs-topbar-fix]').length === 2);
    await page.evaluate(() => repair.destroy());
    assert.deepEqual(await patched(), []);
    assert.equal(await page.locator('#bs-topbar-fix-style').count(), 0);
    assert.deepEqual(errors, []);
    console.log('PASS: top-bar repair persists across refresh, repeated taps and replacement; hidden slots stay hidden, failed images recover, theme CSS is unchanged.');
} finally {
    await browser.close();
}
