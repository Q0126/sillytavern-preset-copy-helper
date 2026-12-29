// Runtime top-bar missing icon repair for SillyTavern 1.18.0+.
// Dynamically patches blank top-bar icons without rewriting #customCSS or saved theme JSON.

const STYLE_ID = 'bs-topbar-fix-style';
const ATTR = 'data-bs-topbar-fix';
const TOPBAR = '#top-settings-holder';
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
    min-width: 20px;
    min-height: 20px;
}
${HIGH_SPEC_ICON}[${ATTR}="glyph"]::before {
    content: var(--bs-topbar-glyph) !important;
    font-family: var(--bs-topbar-font-family, "Font Awesome 6 Free", "Font Awesome 5 Free", FontAwesome) !important;
    font-weight: var(--bs-topbar-font-weight, 900) !important;
    font-style: normal !important;
    font-size: var(--bs-topbar-size, 20px) !important;
    line-height: 1 !important;
    display: inline-block !important;
    color: var(--bs-topbar-color, var(--SmartThemeBodyColor, currentColor)) !important;
}
`;

function extractUrls(value) {
    return [...String(value ?? '').matchAll(/url\(\s*(?:"([^"]*)"|'([^']*)'|([^)]*))\s*\)/gi)]
        .map(match => (match[1] ?? match[2] ?? match[3]).trim())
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

function isHidden(style) {
    return style.display === 'none'
        || ['hidden', 'collapse'].includes(style.visibility)
        || Number.parseFloat(style.opacity) === 0
        || style.contentVisibility === 'hidden'
        || /^inset\(50%(?:\s|\))/.test(style.clipPath)
        || style.transform?.startsWith('matrix(0, 0, 0, 0,');
}

function hasMask(style) {
    const mask = style.maskImage || style.webkitMaskImage || '';
    return Boolean(mask && mask !== 'none');
}

export function createTopbarIconFix({ settings, onSave = () => {} }) {
    if (typeof settings.topbarIconFix !== 'boolean') settings.topbarIconFix = true;
    let disposed = false, editorButton = null, settingsToggle = null, settingsBox = null;
    let styleNode = null, scanFrame = 0, manualTheme = null;
    let topbar = null, customStyle = null, scanObserver = null, replaceObserver = null;
    let autoWasEnabled = settings.topbarIconFix !== false;
    const imageState = new Map(), patchedIcons = new Map();
    let glyphCache = null;

    const themeName = () => document.getElementById('themes')?.value ?? '';
    let selectedTheme = themeName();
    const enabled = () => !disposed && (settings.topbarIconFix !== false || manualTheme === selectedTheme);
    const emptyResult = () => ({ fixed: 0, bridged: 0, fallback: 0 });

    function ensureStyle() {
        if (!styleNode?.isConnected) {
            styleNode = document.createElement('style');
            styleNode.id = STYLE_ID;
            styleNode.textContent = FALLBACK_CSS;
            document.head.append(styleNode);
        }
    }

    function clearIconPatch(icon) {
        const patch = patchedIcons.get(icon);
        if (!patch) return;
        icon.removeAttribute(ATTR);
        for (const prop of Object.keys(patch.props)) icon.style.removeProperty(prop);
        patchedIcons.delete(icon);
    }

    function applyIconPatch(icon, type, props) {
        const previous = patchedIcons.get(icon);
        if (previous?.type === type && JSON.stringify(previous.props) === JSON.stringify(props)
            && icon.getAttribute(ATTR) === type
            && Object.entries(props).every(([prop, value]) => icon.style.getPropertyValue(prop) === value)) return;
        clearIconPatch(icon);
        for (const [prop, value] of Object.entries(props)) icon.style.setProperty(prop, value);
        icon.setAttribute(ATTR, type);
        patchedIcons.set(icon, { type, props });
    }

    function clearAllPatches() {
        for (const icon of patchedIcons.keys()) clearIconPatch(icon);
        styleNode?.remove();
        styleNode = null;
        scanObserver?.takeRecords();
    }

    function syncTheme() {
        const current = themeName();
        if (selectedTheme === current) return false;
        selectedTheme = current;
        manualTheme = null;
        clearAllPatches();
        return true;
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
        return null;
    }

    function probeImage(url) {
        const state = imageState.get(url);
        if (state) return state;
        imageState.set(url, 'loading');
        const img = new Image();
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

    function readVisuals(el) {
        const styles = [getComputedStyle(el), getComputedStyle(el, '::before'), getComputedStyle(el, '::after')];
        const visibleStyles = styles.filter(style => !isHidden(style));
        const urls = visibleStyles.flatMap(style => [...extractUrls(style.backgroundImage), ...extractUrls(style.content)]);
        return { styles, urls, masked: visibleStyles.some(hasMask) };
    }

    function parentsForIcon(icon) {
        return [...new Set([icon.closest('.drawer-toggle'), icon.closest('.drawer')])].filter(node => node && node !== icon);
    }

    function hasVisibleChildGraphic(icon, iconStyle) {
        if (parseFloat(iconStyle.fontSize) > 0 && !isTransparentColor(iconStyle.color)
            && [...icon.childNodes].some(node => node.nodeType === 3 && node.textContent.trim())) return true;
        return [...icon.children].some(child => {
            if (isHidden(getComputedStyle(child))) return false;
            if (['svg', 'img', 'canvas'].includes(child.localName)) return true;
            const other = readVisuals(child);
            return other.masked || other.urls.length || other.styles.slice(1).some(hasVisiblePseudoGlyph);
        });
    }

    function activeRules(sheet) {
        if (!sheet || sheet.disabled) return [];
        let rules;
        try { rules = sheet.cssRules; } catch { return []; }
        const walk = list => [...(list ?? [])].flatMap(rule => {
            switch (rule.constructor.name) {
                case 'CSSStyleRule':
                    return [rule];
                case 'CSSMediaRule':
                    return window.matchMedia(rule.media.mediaText).matches ? walk(rule.cssRules) : [];
                case 'CSSSupportsRule':
                    return CSS.supports(rule.conditionText) ? walk(rule.cssRules) : [];
                case 'CSSLayerBlockRule':
                    return walk(rule.cssRules);
                case 'CSSImportRule':
                    if (rule.supportsText && !CSS.supports(rule.supportsText)) return [];
                    return window.matchMedia(rule.media.mediaText || 'all').matches ? activeRules(rule.styleSheet) : [];
                default:
                    // Container and scope rules can't be evaluated from a
                    // selector alone. Leave them to the native cascade.
                    return [];
            }
        });
        return walk(rules);
    }

    function matches(el, selector) {
        try { return el.matches(selector); } catch { return false; }
    }

    function hidesArtwork(style) {
        const content = style.getPropertyValue('content').trim();
        return isHidden(style) || parseFloat(style.fontSize) === 0
            || (style.color && isTransparentColor(style.color))
            || ['none', '""', "''"].includes(content)
            || style.backgroundImage === 'none'
            || parseFloat(style.width) === 0 || parseFloat(style.height) === 0;
    }

    function themeIconRules() {
        return activeRules(customStyle?.sheet).flatMap(rule => rule.selectorText
            // Complex selector lists are left to the browser's own cascade.
            .split(/,(?![^()]*\))/)
            .map(selector => ({
                selector: selector.trim().replace(/::?(?:before|after)$/i, ''),
                style: rule.style,
            })));
    }

    function slotTokenPattern(tokens) {
        return new RegExp('(?:' + tokens.map(token => token.replace('.', '\\.')).join('|') + ')(?![\\w-])', 'g');
    }

    function findLegacyImage(icon, parents, rules) {
        const slot = SLOT_BRIDGES.find(item => item.match(icon));
        if (!slot) return '';
        const slotPattern = slotTokenPattern(slot.legacy);
        const drawerState = /\.(?:closedIcon|openIcon)(?![\w-])/g;
        let candidate = '', otherState = '';
        for (const { selector, style } of rules) {
            const mentionedSlots = selector.match(slotPattern) ?? [];
            const targets = [icon, ...parents];
            if (!mentionedSlots.length && !selector.match(drawerState)) continue;
            if (targets.some(node => matches(node, selector))) {
                // A slot-specific rule that hides the icon artwork is intentional.
                if (hidesArtwork(style)) return '';
                continue;
            }
            const urls = [...extractUrls(style.backgroundImage), ...extractUrls(style.content)];
            if (!mentionedSlots.length || !urls.length || isHidden(style)
                || parseFloat(style.width) === 0 || parseFloat(style.height) === 0) continue;
            // Only bridge explicit top-bar rules or unique drawer IDs. Generic
            // Font Awesome rules may describe icons elsewhere in the interface.
            if (!/(?:#top-settings-holder|#top-bar|\.drawer(?:-icon|-toggle)?)(?![\w-])/.test(selector)
                && !mentionedSlots.some(token => token.startsWith('#'))) continue;
            if (selector.includes('(') || /[+~]/.test(selector)) continue;
            // An alias that is already in use belongs to that live button.
            try { if (topbar.querySelector(selector)) continue; } catch { continue; }
            for (const token of mentionedSlots) {
                const selectors = token.startsWith('#') ? ['.drawer-icon', '.drawer-toggle', '.drawer'] : ['.drawer-icon'];
                for (const current of selectors) {
                    const projected = selector.replace(slotTokenPattern([token]), current);
                    if (matches(icon, projected)) candidate = urls[0];
                    // Some themes only declared artwork for their closed drawer.
                    // Reuse the known slot image when only that native state differs.
                    else if (matches(icon, projected.replace(drawerState, ''))) otherState = urls[0];
                }
            }
        }
        return candidate || otherState;
    }

    function iconNeedsRepair(icon, parentVisuals, parentCounts, themeRules) {
        for (let node = icon; node; node = node.parentElement) {
            const style = getComputedStyle(node);
            if (node.hidden || isHidden(style)) return null;
            if ((style.overflowX === 'hidden' || style.overflowX === 'clip') && node.getBoundingClientRect().width < 1) return null;
            if ((style.overflowY === 'hidden' || style.overflowY === 'clip') && node.getBoundingClientRect().height < 1) return null;
        }

        const visuals = readVisuals(icon);
        const [style, ...pseudos] = visuals.styles;
        const parents = parentsForIcon(icon);
        if (visuals.masked || hasVisibleChildGraphic(icon, style)
            || parents.some(parent => parentVisuals.get(parent).masked)
            || pseudos.some(hasVisiblePseudoGlyph)) return null;

        const activeUrls = [...visuals.urls, ...parents.flatMap(parent => parentVisuals.get(parent).urls
            .filter(url => parentCounts.get(url) <= 2))];
        if (activeUrls.some(url => probeImage(url) !== 'error')) return null;
        // No guessing for blank slots: only a broken image or a legacy
        // top-bar image rule shows that the theme meant to place artwork.
        const bridge = findLegacyImage(icon, parents, themeRules);
        if (bridge && probeImage(bridge) !== 'error') {
            return { type: 'bridge', props: { '--bs-topbar-bridge-img': `url(${JSON.stringify(bridge)})` } };
        }
        // A drawer background can be decorative. Its failure alone is not
        // evidence that a blank slot should gain a new glyph.
        if (!visuals.urls.length && !bridge) return null;
        const [before] = pseudos;
        if (['hidden', 'collapse'].includes(before.visibility) || parseFloat(before.opacity) === 0) return null;

        const glyph = resolveNativeGlyph(icon, style);
        if (!glyph) return null;
        const rawSize = parseFloat(style.fontSize);
        const props = {
            '--bs-topbar-glyph': glyph,
            '--bs-topbar-size': rawSize >= 12 ? `${rawSize}px` : '20px',
        };
        if (!isTransparentColor(style.color)) props['--bs-topbar-color'] = style.color;
        if (icon.matches('.fa-brands,.fab')) {
            props['--bs-topbar-font-family'] = '"Font Awesome 6 Brands", "Font Awesome 5 Brands", FontAwesome';
            props['--bs-topbar-font-weight'] = '400';
        } else if (icon.matches('.fa-regular,.far')) {
            props['--bs-topbar-font-weight'] = '400';
        }
        return { type: 'glyph', props };
    }

    function repairNow({ manual = false } = {}) {
        if (disposed) return emptyResult();
        syncTheme();
        if (manual) manualTheme = selectedTheme;
        if (!enabled()) return emptyResult();
        observeTargets();
        const icons = topbar
            ? [...topbar.querySelectorAll('.drawer-icon')].filter(icon => !icon.closest('.drawer-content'))
            : [];
        const repairs = new Map();
        // Read the theme with the repair sheet temporarily disabled. Reapply
        // within this same turn so a second click does not remove the patch.
        const repairSheet = styleNode?.sheet;
        if (repairSheet) repairSheet.disabled = true;
        try {
            const parentVisuals = new Map(), counts = new Map();
            for (const node of new Set(icons.flatMap(parentsForIcon))) {
                const visuals = readVisuals(node);
                parentVisuals.set(node, visuals);
                for (const url of new Set(visuals.urls)) counts.set(url, (counts.get(url) ?? 0) + 1);
            }
            const themeRules = themeIconRules();
            for (const icon of icons) {
                const patch = iconNeedsRepair(icon, parentVisuals, counts, themeRules);
                if (patch) repairs.set(icon, patch);
            }
        } finally {
            if (repairSheet) repairSheet.disabled = false;
        }

        for (const icon of patchedIcons.keys()) {
            if (!repairs.has(icon)) clearIconPatch(icon);
        }
        if (repairs.size) ensureStyle();
        let bridged = 0, fallback = 0;
        for (const [icon, patch] of repairs) {
            applyIconPatch(icon, patch.type, patch.props);
            if (patch.type === 'bridge') bridged++;
            else fallback++;
        }
        scanObserver?.takeRecords();

        if (manual) {
            const toast = globalThis.toastr;
            if (repairs.size) toast?.success?.(`已修复 ${repairs.size} 个顶栏贴图或图标`, '白水水');
            else toast?.info?.('未发现可修复的顶栏贴图问题，保留主题的隐藏设置', '白水水');
        }
        return { fixed: repairs.size, bridged, fallback };
    }

    function scheduleScan() {
        if (disposed) return;
        syncTheme();
        if (!enabled() || scanFrame) return;
        scanFrame = requestAnimationFrame(() => {
            scanFrame = 0;
            repairNow();
        });
    }

    const stateEvents = ['click', 'focusin', 'focusout', 'pointerover', 'pointerout', 'transitionend'];

    function onTopbarState(event) {
        if (event.target.closest?.('.drawer-icon, .drawer-toggle') && !event.target.closest('.drawer-content')) scheduleScan();
    }

    function observeTargets() {
        const nextTopbar = document.querySelector(TOPBAR);
        const nextStyle = document.getElementById('custom-style');
        if (nextTopbar === topbar && nextStyle === customStyle && scanObserver) return false;
        scanObserver?.disconnect();
        for (const event of stateEvents) topbar?.removeEventListener(event, onTopbarState);
        topbar = nextTopbar;
        customStyle = nextStyle;
        scanObserver = new MutationObserver(records => {
            if (records.some(record => !record.target.closest?.('.drawer-content'))) scheduleScan();
        });
        const attributeFilter = ['class', 'style', 'hidden', 'aria-expanded', 'open'];
        if (topbar) {
            scanObserver.observe(topbar, { childList: true, subtree: true, attributes: true, attributeFilter });
            for (let parent = topbar.parentElement; parent; parent = parent.parentElement) {
                scanObserver.observe(parent, { attributes: true, attributeFilter });
            }
            for (const event of stateEvents) topbar.addEventListener(event, onTopbarState);
        }
        if (customStyle) scanObserver.observe(customStyle, { childList: true, characterData: true, subtree: true });
        return true;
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
                manualTheme = null;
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
            hint.textContent = '修复当前美化的旧版或失效贴图。保留原有隐藏按钮，不改写主题 CSS。';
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
                title: '修复顶栏旧版或失效贴图，保留主题隐藏设置',
            });
            editorButton.onclick = () => repairNow({ manual: true });
            row.append(editorButton);
        }
        editorButton.hidden = !show;
    }

    function onThemeChange(event) {
        if (event.target?.id === 'themes' || event.target?.id === 'customCSS') scheduleScan();
    }

    const jq = window.jQuery;
    window.addEventListener('resize', scheduleScan);
    if (jq?.fn?.on) {
        jq(document).on('change.bsTopbarFix', '#themes', onThemeChange);
        jq(document).on('input.bsTopbarFix', '#customCSS', onThemeChange);
    } else {
        document.addEventListener('change', onThemeChange);
        document.addEventListener('input', onThemeChange);
    }

    function refresh() {
        if (disposed) return;
        const themeChanged = syncTheme();
        mountSettings();
        const changed = observeTargets();
        if (!replaceObserver) {
            replaceObserver = new MutationObserver(() => {
                if ((!topbar?.isConnected || !customStyle?.isConnected) && observeTargets()) scheduleScan();
            });
            replaceObserver.observe(document.body, { childList: true, subtree: true });
        }
        const autoEnabled = settings.topbarIconFix !== false;
        if (autoWasEnabled && !autoEnabled) manualTheme = null;
        const autoChanged = autoEnabled !== autoWasEnabled;
        autoWasEnabled = autoEnabled;
        if (!enabled()) {
            if (scanFrame) cancelAnimationFrame(scanFrame);
            scanFrame = 0;
            clearAllPatches();
        } else if (changed || autoChanged || themeChanged) {
            scheduleScan();
        }
    }

    return {
        refresh,
        repairNow,
        mountButton,
        destroy() {
            disposed = true;
            if (scanFrame) cancelAnimationFrame(scanFrame);
            scanObserver?.disconnect();
            replaceObserver?.disconnect();
            for (const event of stateEvents) topbar?.removeEventListener(event, onTopbarState);
            window.removeEventListener('resize', scheduleScan);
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
