// Extend the helper's target selector, leaving its ordinary import handlers in place.
export function createThemeImportMenu({ getThemes, getSelectedTheme, pickFiles }) {
    let observer, timer, cleanup;

    function stopWaiting() {
        observer?.disconnect();
        clearTimeout(timer);
    }

    function decorate(group, preferTheme) {
        const popup = group.closest('[role="dialog"]');
        const confirm = popup?.querySelector('button.popup-button-ok');
        const cancel = confirm?.nextElementSibling;
        const ordinary = Array.from(group.querySelectorAll('input[type="radio"]'));
        const global = ordinary.find(input => input.value === 'global');
        if (!global || !confirm || cancel?.tagName !== 'BUTTON') return;

        const worldbook = ordinary.find(input => input.value === 'worldbook')?.closest('label');
        const wasHidden = worldbook?.hidden;
        if (worldbook) {
            worldbook.hidden = true;
            worldbook.classList.add('bs-theme-script-worldbook-target');
        }
        const label = global.closest('label').cloneNode(true);
        const theme = label.querySelector('input');
        theme.value = 'baishui-theme';
        theme.checked = false;
        label.querySelector('span').textContent = '美化脚本库';

        const selection = document.createElement('select');
        selection.className = 'text_pole bs-theme-script-import-picker';
        selection.setAttribute('aria-label', '要绑定的美化');
        selection.hidden = true;
        const themes = getThemes();
        for (const [name, caption] of themes) selection.add(new Option(caption, name));
        const preferred = getSelectedTheme();
        if (themes.has(preferred)) selection.value = preferred;
        theme.disabled = !themes.size;
        group.append(label, selection);

        let previous;
        function selectTheme() {
            previous = ordinary.find(input => input.checked) ?? previous ?? global;
            for (const input of ordinary) input.checked = false;
            theme.checked = true;
            selection.hidden = false;
        }

        function onChange(event) {
            if (event.target === theme) {
                selectTheme();
            } else if (ordinary.includes(event.target)) {
                theme.checked = false;
                selection.hidden = true;
            }
        }

        function onConfirm(event) {
            if (!theme.checked) return;
            event.preventDefault();
            event.stopImmediatePropagation();
            if (!getThemes().has(selection.value)) {
                window.toastr?.error?.('这套美化已不存在，请重新选择');
                return;
            }
            cancel.click();
            pickFiles(selection.value);
        }

        group.addEventListener('change', onChange);
        confirm.addEventListener('click', onConfirm, true);
        if (preferTheme && !theme.disabled) selectTheme();
        cleanup = () => {
            group.removeEventListener('change', onChange);
            confirm.removeEventListener('click', onConfirm, true);
            if (theme.checked && previous) previous.checked = true;
            if (worldbook) {
                worldbook.hidden = wasHidden;
                worldbook.classList.remove('bs-theme-script-worldbook-target');
            }
            label.remove();
            selection.remove();
        };
    }

    function start(preferTheme) {
        stopWaiting();
        cleanup?.();
        cleanup = undefined;
        const selector = '.TH-popup [role="dialog"] [role="radiogroup"]';
        const previous = new Set(document.querySelectorAll(selector));
        observer = new MutationObserver(() => {
            const group = Array.from(document.querySelectorAll(selector)).find(candidate =>
                !previous.has(candidate) && candidate.querySelector('input[type="radio"][value="global"]') &&
                candidate.querySelector('input[type="radio"][value="preset"]'));
            if (!group) return;
            stopWaiting();
            decorate(group, preferTheme);
        });
        observer.observe(document.body, { childList: true, subtree: true });
        timer = setTimeout(stopWaiting, 2000);
    }

    function destroy() {
        stopWaiting();
        cleanup?.();
        cleanup = undefined;
    }

    return { start, destroy };
}
