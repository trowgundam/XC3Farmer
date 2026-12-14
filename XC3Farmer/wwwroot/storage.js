window.xc3Storage = {
    read(key) { return localStorage.getItem(key); },
    write(key, json) { localStorage.setItem(key, json); },
    download(name, json) {
        const url = URL.createObjectURL(new Blob([json], { type: 'application/json' }));
        const link = document.createElement('a');
        link.href = url;
        link.download = name;
        document.body.appendChild(link);
        link.click();
        link.remove();
        setTimeout(() => URL.revokeObjectURL(url), 1000);
    }
};

window.xc3UI = {
    focusControl(id) {
        document.getElementById(id)?.focus({ preventScroll: true });
    },
    resetScroll(element) {
        element.scrollTop = 0;
    },
    focusMaterial(id) {
        document.querySelector(`.material-row[data-item-id="${id}"] .material-name`)?.focus({ preventScroll: true });
    },
    focusRecipe() {
        if (matchMedia('(max-width: 780px)').matches) {
            const recipe = document.querySelector('.recipe-panel');
            recipe?.scrollIntoView({ block: 'start' });
            recipe?.querySelector('.rank-current')?.focus({ preventScroll: true });
        }
    },
    openRankPicker(id, triggerId, value) {
        const menu = document.getElementById(id);
        const trigger = document.getElementById(triggerId);
        if (!menu || !trigger) return;
        if (menu.matches(':popover-open')) {
            menu.hidePopover();
            return;
        }
        if (!menu.dataset.keysBound) {
            menu.dataset.keysBound = 'true';
            menu.addEventListener('toggle', event => {
                trigger.setAttribute('aria-expanded', String(event.newState === 'open'));
            });
            menu.addEventListener('keydown', event => {
                if (event.key === 'Escape') {
                    event.preventDefault();
                    menu.hidePopover();
                    trigger.focus({ preventScroll: true });
                    return;
                }
                const options = [...menu.querySelectorAll('.rank-option')];
                const index = options.indexOf(document.activeElement);
                const moves = { ArrowLeft: -1, ArrowRight: 1, ArrowUp: -5, ArrowDown: 5 };
                let next;
                if (event.key in moves) next = index < 0 ? 0 : Math.max(0, Math.min(9, index + moves[event.key]));
                else if (event.key === 'Home') next = 0;
                else if (event.key === 'End') next = 9;
                else return;
                event.preventDefault();
                options[next].focus();
            });
        }
        menu.showPopover();
        const anchor = trigger.getBoundingClientRect();
        const bounds = menu.getBoundingClientRect();
        menu.style.left = `${Math.max(12, Math.min(anchor.left + (anchor.width - bounds.width) / 2, innerWidth - bounds.width - 12))}px`;
        menu.style.top = `${anchor.bottom + bounds.height + 8 <= innerHeight
            ? anchor.bottom + 6 : Math.max(12, anchor.top - bounds.height - 6)}px`;
        menu.querySelector(`[data-rank="${value}"]`)?.focus({ preventScroll: true });
    },
    closeRankPicker(id, triggerId) {
        const menu = document.getElementById(id);
        if (menu?.matches(':popover-open')) menu.hidePopover();
        document.getElementById(triggerId)?.focus({ preventScroll: true });
    },
    focusGem() {
        const gem = document.querySelector('.gem-row.selected');
        gem?.scrollIntoView({ block: 'center' });
        gem?.querySelector('button')?.focus({ preventScroll: true });
    }
};
