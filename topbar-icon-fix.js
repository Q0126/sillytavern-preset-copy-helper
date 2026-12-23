// Runtime top-bar missing icon repair for SillyTavern 1.18.0+.
// Dynamically patches blank top-bar icons without rewriting #customCSS or saved theme JSON.

const STYLE_ID = 'bs-topbar-fix-style';
const ATTR = 'data-bs-topbar-fix';
const TOPBAR = '#top-settings-holder';
const ICON_SELECTOR = '#top-settings-holder .drawer-icon';
const HIGH_SPEC_ICON = '#top-settings-holder#top-settings-holder .drawer-icon';

const SLOT_BRIDGES = [
    {
        match: el => el.id === 'leftNavDrawerIcon' || !!el.closest('#ai-config-button'),
        legacy: ['#leftNavDrawerIcon', '#ai-config-button', '.fa-sliders', '.fa-sliders-h', '.fa-wand-magic-sparkles'],
    },
    {
        match: el => el.id === 'API-status-top' || !!el.closest('#sys-settings-button'),
        legacy: ['#API-status-top', '#sys-settings-button', '.fa-plug', '.fa-plug-circle-exclamation', '.fa-plug-circle-check', '.fa-plug-circle-xmark'],
    },
    {
        match: el => !!el.closest('#advanced-formatting-button'),
        legacy: ['#advanced-formatting-button', '.fa-font', '.fa-text-height'],
    },
    {
        match: el => el.id === 'WIDrawerIcon' || !!el.closest('#WI-SP-button'),
        legacy: ['#WIDrawerIcon', '#WI-SP-button', '.fa-book-atlas', '.fa-book-open', '.fa-book-bookmark', '.fa-book'],
    },
    {
        match: el => !!el.closest('#user-settings-button'),
        legacy: ['#user-settings-button', '.fa-user', '.fa-user-cog', '.fa-user-gear', '.fa-gear', '.fa-cog'],
    },
    {
        match: el => !!el.closest('#backgrounds-button, #backgrounds-drawer-toggle, #logo_block') || el.classList.contains('fa-panorama'),
        legacy: ['#backgrounds-drawer-toggle', '#backgrounds-button', '#logo_block', '.fa-image', '.fa-images', '.fa-panorama'],
    },
    {
        match: el => !!el.closest('#extensions-settings-button'),
        legacy: ['#extensions-settings-button', '.fa-cubes', '.fa-cube', '.fa-puzzle-piece'],
    },
    {
        match: el => el.id === 'table_drawer_icon' || el.classList.contains('fa-bars-progress') || el.classList.contains('fa-table'),
        legacy: ['#table_drawer_icon', '.fa-bars-progress', '.fa-table', '.fa-table-cells'],
    },
    {
        match: el => !!el.closest('#persona-management-button'),
        legacy: ['#persona-management-button', '.fa-face-smile', '.fa-smile', '.fa-user-astronaut', '.fa-id-badge'],
    },
    {
        match: el => el.id === 'rightNavDrawerIcon' || !!el.closest('#rightNavHolder, #unimportantYes'),
        legacy: ['#rightNavDrawerIcon', '#rightNavHolder', '.fa-address-card', '.fa-users', '.fa-user-group'],
    },
];

const FALLBACK_GLYPHS = {
    'fa-sliders': '"\\f1de"',
    'fa-sliders-h': '"\\f1de"',
    'fa-plug': '"\\f1e6"',
    'fa-plug-circle-exclamation': '"\\e55d"',
    'fa-plug-circle-check': '"\\e55c"',
    'fa-plug-circle-xmark': '"\\e560"',
    'fa-font': '"\\f031"',
    'fa-text-height': '"\\f034"',
    'fa-book-atlas': '"\\f558"',
    'fa-book': '"\\f02d"',
    'fa-book-open': '"\\f518"',
    'fa-book-bookmark': '"\\e0bb"',
    'fa-user-cog': '"\\f4fe"',
    'fa-user-gear': '"\\f4fe"',
    'fa-user': '"\\f007"',
    'fa-gear': '"\\f013"',
    'fa-cog': '"\\f013"',
    'fa-panorama': '"\\e209"',
    'fa-image': '"\\f03e"',
    'fa-images': '"\\f302"',
    'fa-photo-film': '"\\f87c"',
    'fa-cubes': '"\\f1b3"',
    'fa-cube': '"\\f1b2"',
    'fa-puzzle-piece': '"\\f12e"',
    'fa-toolbox': '"\\f552"',
    'fa-wand-magic-sparkles': '"\\e2ca"',
    'fa-face-smile': '"\\f118"',
    'fa-smile': '"\\f118"',
    'fa-user-astronaut': '"\\f4fb"',
    'fa-id-badge': '"\\f2c1"',
    'fa-address-card': '"\\f2bb"',
    'fa-users': '"\\f0c0"',
    'fa-user-group': '"\\f500"',
    'fa-bars-progress': '"\\f828"',
    'fa-table': '"\\f0ce"',
    'fa-table-cells': '"\\f00a"',
    'fa-database': '"\\f1c0"',
    'fa-comments': '"\\f086"',
    'fa-folder-open': '"\\f07c"',
    'fa-box-archive': '"\\f187"',
    'fa-screwdriver-wrench': '"\\f7d9"',
    'fa-code': '"\\f121"',
    'fa-scroll': '"\\f70e"',
    'fa-bolt': '"\\f0e7"',
};

const FALLBACK_CSS = `
${HIGH_SPEC_ICON}[${ATTR}="bridge"] {
    background-image: var(--bs-topbar-bridge-img) !important;
    background-size: contain !important;
    background-position: center !important;
    background-repeat: no-repeat !important;
    display: block !important;
    visibility: visible !important;
    opacity: 1 !important;
    min-width: 20px;
    min-height: 20px;
}
${HIGH_SPEC_ICON}[${ATTR}="bridge"]::before,
${HIGH_SPEC_ICON}[${ATTR}="bridge"]::after {
    content: none !important;
    display: none !important;
}
${HIGH_SPEC_ICON}[${ATTR}="glyph"] {
    background-image: none !important;
    display: flex !important;
    align-items: center !important;
    justify-content: center !important;
    visibility: visible !important;
    opacity: 1 !important;
    font-size: var(--bs-topbar-size, 20px) !important;
    color: var(--bs-topbar-color, var(--SmartThemeBodyColor, currentColor)) !important;
    min-width: 20px;
    min-height: 20px;
}
${HIGH_SPEC_ICON}[${ATTR}="glyph"]::before {
    content: var(--bs-topbar-glyph, "\\f013") !important;
    font-family: var(--bs-topbar-font-family, "Font Awesome 6 Free", "Font Awesome 5 Free", FontAwesome) !important;
    font-weight: var(--bs-topbar-font-weight, 900) !important;
    font-style: normal !important;
    font-size: inherit !important;
    line-height: 1 !important;
    display: inline-block !important;
    visibility: visible !important;
    opacity: 1 !important;
    color: inherit !important;
}
`;

function extractUrls(value) {
    if (!value || value === 'none') return [];
    return [...String(value).matchAll(/url\(\s*["']?([^"')]+)["']?\s*\)/gi)]
        .map(m => m[1]?.trim())
        .filter(Boolean);
}

function normalizeCssContentString(raw) {
    const trimmed = String(raw ?? '').trim();
    if (!trimmed || ['none', 'normal', '""', "''"].includes(trimmed)) return null;
    if ((trimmed.startsWith('"') && trimmed.endsWith('"')) || (trimmed.startsWith("'") && trimmed.endsWith("'"))) {
        return trimmed;
    }
    return JSON.stringify(trimmed);
}

function isTransparentColor(color) {
    if (!color || color === 'transparent') return true;
    const match = color.match(/rgba?\(([^)]+)\)/i);
    if (!match) return false;
    const parts = match[1].split(/[,\s/]+/).map(s => s.trim()).filter(Boolean);
    return parts.length >= 4 && parseFloat(parts[3]) === 0;
}

function hasVisiblePseudoGlyph(pseudo) {
    const content = pseudo.content;
    if (!content || ['none', 'normal', '""', "''"].includes(content)) return false;
    if (content.includes('url(')) return false;
    if (pseudo.display === 'none' || pseudo.visibility === 'hidden') return false;
    if (parseFloat(pseudo.opacity) === 0 || parseFloat(pseudo.fontSize) === 0) return false;
    if (isTransparentColor(pseudo.color)) return false;
    return content.replace(/^["']|["']$/g, '').length > 0;
}

function hasMask(style) {
    const mask = style.maskImage || style.webkitMaskImage || '';
    return Boolean(mask && mask !== 'none');
}

export function createTopbarIconFix({ settings, onSave = () => {} }) {
    if (typeof settings.topbarIconFix !== 'boolean') settings.topbarIconFix = true;
    let disposed = false, editorButton = null, settingsToggle = null, settingsBox = null;
    let styleNode = null, scanTimer = 0, topbarObserver = null, styleObserver = null;
    const imageState = new Map();
    let glyphCache = null;

    const enabled = () => !disposed && settings.topbarIconFix !== false;

    function ensureStyle() {
        if (!styleNode?.isConnected) {
            styleNode = document.getElementById(STYLE_ID) ?? document.createElement('style');
            styleNode.id = STYLE_ID;
            styleNode.textContent = FALLBACK_CSS;
            document.head.append(styleNode);
        }
    }

    function clearIconPatch(icon) {
        icon.removeAttribute(ATTR);
        for (const prop of ['--bs-topbar-bridge-img', '--bs-topbar-glyph', '--bs-topbar-size', '--bs-topbar-color', '--bs-topbar-font-family', '--bs-topbar-font-weight']) {
            icon.style.removeProperty(prop);
        }
    }

    function clearAllPatches() {
        document.querySelectorAll(`${ICON_SELECTOR}[${ATTR}]`).forEach(clearIconPatch);
        styleNode?.remove();
        styleNode = null;
    }

    function buildGlyphMap() {
        if (glyphCache) return glyphCache;
        const map = new Map();
        for (const sheet of document.styleSheets) {
            let rules;
            try { rules = sheet.cssRules; } catch { continue; }
            if (!rules) continue;
            for (const rule of rules) {
                if (!rule.selectorText || !rule.style || !rule.selectorText.includes('.fa-')) continue;
                const raw = normalizeCssContentString(rule.style.getPropertyValue('--fa'))
                    ?? normalizeCssContentString(rule.style.content);
                if (!raw) continue;
                for (const m of rule.selectorText.matchAll(/\.(fa-[a-z0-9-]+)(?::+before)?\b/gi)) {
                    if (!map.has(m[1])) map.set(m[1], raw);
                }
            }
        }
        if (map.size) glyphCache = map;
        return map;
    }

    function resolveNativeGlyph(icon, computedStyle) {
        const inlineFa = normalizeCssContentString(computedStyle.getPropertyValue('--fa'));
        if (inlineFa) return inlineFa;
        const map = buildGlyphMap();
        const faClasses = [...icon.classList].filter(c => c.startsWith('fa-') && !['fa-solid', 'fa-regular', 'fa-light', 'fa-thin', 'fa-duotone', 'fa-brands', 'fa-fw'].includes(c));
        for (const cls of faClasses) {
            const found = map.get(cls) ?? FALLBACK_GLYPHS[cls];
            if (found) return found;
        }
        return '"\\f013"';
    }

    function probeImage(url) {
        if (/^data:/i.test(url)) return 'ok';
        const state = imageState.get(url);
        if (state) return state;
        imageState.set(url, 'loading');
        const img = new Image();
        img.referrerPolicy = 'no-referrer';
        img.onload = () => {
            imageState.set(url, img.naturalWidth > 0 ? 'ok' : 'error');
            scheduleScan();
        };
        img.onerror = () => {
            imageState.set(url, 'error');
            scheduleScan();
        };
        img.src = url;
        return 'loading';
    }

    function collectUrlsFromElement(el) {
        if (!el) return [];
        const s = getComputedStyle(el), b = getComputedStyle(el, '::before'), a = getComputedStyle(el, '::after');
        return [
            ...extractUrls(s.backgroundImage),
            ...extractUrls(b.backgroundImage),
            ...extractUrls(a.backgroundImage),
            ...extractUrls(b.content),
            ...extractUrls(a.content),
        ];
    }

    function buildParentUrlCounts(icons) {
        const counts = new Map();
        const seenNodes = new Set();
        for (const icon of icons) {
            for (const parent of [icon.closest('.drawer-toggle'), icon.closest('.drawer')]) {
                if (!parent || seenNodes.has(parent)) continue;
                seenNodes.add(parent);
                for (const url of new Set(collectUrlsFromElement(parent))) {
                    counts.set(url, (counts.get(url) ?? 0) + 1);
                }
            }
        }
        return counts;
    }

    function hasVisibleChildGraphic(icon, iconStyle) {
        if ([...icon.childNodes].some(n => n.nodeType === 3 && n.textContent.trim().length > 0)) {
            if (iconStyle.visibility !== 'hidden' && parseFloat(iconStyle.opacity) > 0 && parseFloat(iconStyle.fontSize) > 0 && !isTransparentColor(iconStyle.color)) {
                return true;
            }
        }
        for (const child of icon.children) {
            const cs = getComputedStyle(child);
            if (cs.display === 'none' || cs.visibility === 'hidden' || parseFloat(cs.opacity) === 0) continue;
            if (['SVG', 'IMG', 'CANVAS'].includes(child.tagName)) return true;
            const before = getComputedStyle(child, '::before');
            if (hasVisiblePseudoGlyph(before) || extractUrls(cs.backgroundImage).length) return true;
        }
        return false;
    }

    function isIconVisiblyRendered(icon, parentUrlCounts) {
        const drawer = icon.closest('.drawer');
        if (drawer && getComputedStyle(drawer).display === 'none') return true;
        const style = getComputedStyle(icon);
        if (style.display === 'none') return true;
        const before = getComputedStyle(icon, '::before');
        const after = getComputedStyle(icon, '::after');

        if (hasMask(style) || hasMask(before) || hasMask(after)) return true;
        if (hasVisibleChildGraphic(icon, style)) return true;

        const ownUrls = collectUrlsFromElement(icon);
        const parentUrls = [icon.closest('.drawer-toggle'), drawer]
            .flatMap(node => {
                if (!node) return [];
                const ns = getComputedStyle(node);
                if (hasMask(ns)) return ['data:mask'];
                return collectUrlsFromElement(node).filter(u => (parentUrlCounts.get(u) ?? 0) <= 2);
            });

        const allUrls = [...ownUrls, ...parentUrls];
        if (allUrls.length) {
            const statuses = allUrls.map(probeImage);
            if (statuses.some(s => s === 'ok' || s === 'loading')) return true;
        }

        if (hasVisiblePseudoGlyph(before) || hasVisiblePseudoGlyph(after)) return true;
        return false;
    }

    function currentThemeCSS() {
        return document.querySelector('#customCSS')?.value
            || document.querySelector('#custom-style')?.textContent
            || '';
    }

    function findBridgeImageForIcon(icon, cssText) {
        if (!cssText) return null;
        const slot = SLOT_BRIDGES.find(item => item.match(icon));
        if (!slot) return null;
        const clean = cssText.replace(/\/\*[\s\S]*?\*\//g, '');
        const ruleRegex = /([^{}]+)\{([^{}]*)\}/g;
        let match;
        while ((match = ruleRegex.exec(clean)) !== null) {
            const selector = match[1], body = match[2];
            if (!/background(?:-image)?\s*:/i.test(body)) continue;
            if (!slot.legacy.some(token => selector.includes(token))) continue;
            const urls = extractUrls(body).filter(url => imageState.get(url) !== 'error');
            if (urls.length) return `url(${JSON.stringify(urls[0])})`;
        }
        return null;
    }

    function repairNow({ manual = false } = {}) {
        if (disposed) return { fixed: 0, bridged: 0, fallback: 0 };
        if (!manual && !enabled()) {
            clearAllPatches();
            return { fixed: 0, bridged: 0, fallback: 0 };
        }
        const icons = [...document.querySelectorAll(ICON_SELECTOR)];
        if (!icons.length) return { fixed: 0, bridged: 0, fallback: 0 };

        icons.forEach(clearIconPatch);
        const parentUrlCounts = buildParentUrlCounts(icons);
        const cssText = currentThemeCSS();
        let bridged = 0, fallback = 0;

        for (const icon of icons) {
            if (isIconVisiblyRendered(icon, parentUrlCounts)) continue;
            const rawStyle = getComputedStyle(icon);
            const bridgeUrl = findBridgeImageForIcon(icon, cssText);
            if (bridgeUrl) {
                icon.style.setProperty('--bs-topbar-bridge-img', bridgeUrl);
                icon.setAttribute(ATTR, 'bridge');
                bridged++;
            } else {
                const rawSize = parseFloat(rawStyle.fontSize);
                const size = Number.isFinite(rawSize) && rawSize >= 12 ? `${rawSize}px` : '20px';
                const isBrands = icon.classList.contains('fa-brands') || icon.classList.contains('fab');
                const isRegular = icon.classList.contains('fa-regular') || icon.classList.contains('far');
                icon.style.setProperty('--bs-topbar-size', size);
                if (!isTransparentColor(rawStyle.color)) {
                    icon.style.setProperty('--bs-topbar-color', rawStyle.color);
                }
                if (isBrands) {
                    icon.style.setProperty('--bs-topbar-font-family', '"Font Awesome 6 Brands", "Font Awesome 5 Brands", FontAwesome');
                    icon.style.setProperty('--bs-topbar-font-weight', '400');
                } else if (isRegular) {
                    icon.style.setProperty('--bs-topbar-font-weight', '400');
                }
                icon.style.setProperty('--bs-topbar-glyph', resolveNativeGlyph(icon, rawStyle));
                icon.setAttribute(ATTR, 'glyph');
                fallback++;
            }
        }

        const fixed = bridged + fallback;
        if (fixed > 0) ensureStyle();
        else { styleNode?.remove(); styleNode = null; }

        if (manual) {
            const toast = globalThis.toastr;
            if (fixed > 0) {
                const parts = [
                    bridged ? `${bridged} 个补齐原美化贴图` : '',
                    fallback ? `${fallback} 个恢复原生图标` : '',
                ].filter(Boolean).join('，');
                toast?.success?.(`已修复 ${fixed} 个缺失顶栏图标（${parts}）`, '白水水');
            } else {
                toast?.info?.('当前顶栏图标均正常显示，无需修复', '白水水');
            }
        }
        return { fixed, bridged, fallback };
    }

    function scheduleScan(delay = 80) {
        if (disposed || !enabled()) return;
        clearTimeout(scanTimer);
        scanTimer = setTimeout(() => repairNow({ manual: false }), delay);
    }

    function observeTargets() {
        const topbar = document.querySelector(TOPBAR);
        if (topbar && !topbarObserver) {
            topbarObserver = new MutationObserver(() => scheduleScan(60));
            topbarObserver.observe(topbar, { childList: true, subtree: true });
        }
        const customStyle = document.getElementById('custom-style');
        if (customStyle && !styleObserver) {
            styleObserver = new MutationObserver(() => scheduleScan(100));
            styleObserver.observe(customStyle, { childList: true, characterData: true, subtree: true });
        }
    }

    function mountSettings() {
        const host = document.querySelector('#bs-pc-settings-content');
        if (!host) return;
        if (!settingsToggle?.isConnected) {
            const line = document.createElement('label');
            line.className = 'checkbox_label';
            const input = Object.assign(document.createElement('input'), {
                type: 'checkbox',
                checked: settings.topbarIconFix !== false,
            });
            input.onchange = () => {
                settings.topbarIconFix = input.checked;
                onSave();
                refresh();
            };
            const span = document.createElement('span');
            span.textContent = '自动修复美化顶栏缺失图标';
            line.append(input, span);
            const navSettings = host.querySelector('.bs-chat-nav-settings');
            if (navSettings) host.insertBefore(line, navSettings);
            else host.append(line);
            settingsToggle = line;
        } else {
            const input = settingsToggle.querySelector('input');
            if (input) input.checked = settings.topbarIconFix !== false;
        }
        if (!settingsBox?.isConnected) {
            const box = document.createElement('div');
            box.className = 'bs-topbar-fix-settings';
            const btn = Object.assign(document.createElement('button'), {
                type: 'button',
                className: 'menu_button',
                textContent: '一键修复顶栏图标',
            });
            btn.onclick = () => repairNow({ manual: true });
            const hint = document.createElement('small');
            hint.textContent = '仅补全空白顶栏按钮（优先复用原美化贴图，无贴图回退原生图标），不改写原主题 CSS。';
            box.append(btn, hint);
            host.append(box);
            settingsBox = box;
        }
    }

    function mountButton(row, show = true) {
        if (!row) return;
        if (!editorButton?.isConnected || editorButton.parentElement !== row) {
            editorButton?.remove();
            editorButton = Object.assign(document.createElement('button'), {
                id: 'bs-topbar-fix-launch',
                type: 'button',
                className: 'menu_button',
                textContent: '修复顶栏图标',
                title: '一键检测并补全 1.18.0+ 缺失的顶部导航栏图标（不改动原 CSS）',
            });
            editorButton.onclick = () => repairNow({ manual: true });
            row.append(editorButton);
        }
        editorButton.hidden = !show;
    }

    function onThemeChange(event) {
        if (event.target?.id === 'themes' || event.target?.id === 'customCSS') scheduleScan(120);
    }

    const jq = window.jQuery;
    if (jq?.fn?.on) {
        jq(document).on('change.bsTopbarFix', '#themes', onThemeChange);
        jq(document).on('input.bsTopbarFix', '#customCSS', onThemeChange);
    } else {
        document.addEventListener('change', onThemeChange);
        document.addEventListener('input', onThemeChange);
    }

    function refresh() {
        if (disposed) return;
        mountSettings();
        observeTargets();
        if (!enabled()) {
            clearTimeout(scanTimer);
            clearAllPatches();
            return;
        }
        scheduleScan(60);
    }

    return {
        refresh,
        repairNow,
        mountButton,
        destroy() {
            disposed = true;
            clearTimeout(scanTimer);
            topbarObserver?.disconnect(); topbarObserver = null;
            styleObserver?.disconnect(); styleObserver = null;
            if (jq?.fn?.on) jq(document).off('.bsTopbarFix');
            else {
                document.removeEventListener('change', onThemeChange);
                document.removeEventListener('input', onThemeChange);
            }
            editorButton?.remove(); editorButton = null;
            settingsToggle?.remove(); settingsToggle = null;
            settingsBox?.remove(); settingsBox = null;
            clearAllPatches();
        },
    };
}
