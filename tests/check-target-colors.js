// Run in a fresh test browser session on the app being verified.
// Checks target ownership colors, picker options, and changes through the UI.
(async () => {
    const names = ['None', 'I', 'II', 'III', 'IV', 'V', 'VI', 'VII', 'VIII', 'IX', 'X'];
    const waitFor = async find => {
        for (let attempt = 0; attempt < 400; attempt++) {
            const value = find();
            if (value) return value;
            await new Promise(resolve => setTimeout(resolve, 25));
        }
        throw new Error('The rank picker did not finish updating.');
    };
    const current = kind => [...document.querySelectorAll('.rank-current')]
        .find(button => button.getAttribute('aria-label').startsWith(`${kind} rank: Tailwind:`));
    const popupFor = button => document.getElementById(button.getAttribute('aria-controls'));
    const choose = async (kind, rank) => {
        const button = await waitFor(() => current(kind));
        button.click();
        const popup = await waitFor(() => popupFor(button)?.matches(':popover-open') && popupFor(button));
        popup.querySelector(`[data-rank="${rank}"]`).click();
        await waitFor(() => current(kind)?.getAttribute('aria-label').endsWith(`: ${names[rank]}`));
        await waitFor(() => !popup.matches(':popover-open'));
    };
    const color = element => getComputedStyle(element).backgroundColor;
    const currentColor = kind => color(current(kind).querySelector('.rank-gem'));
    await choose('Owned', 7);
    await choose('Target', 0);
    const grey = currentColor('Target');
    const ownedColor = currentColor('Owned');
    if (grey === ownedColor) throw new Error('None must be grey.');
    await choose('Target', 7);
    if (currentColor('Target') !== ownedColor) throw new Error('An owned target must be colored.');

    const owned = current('Owned');
    owned.click();
    const ownedPopup = await waitFor(() => popupFor(owned)?.matches(':popover-open') && popupFor(owned));
    const ownedColors = [...ownedPopup.querySelectorAll('.rank-option .rank-gem')].map(color);
    ownedPopup.hidePopover();
    if (ownedColors.length !== 10 || ownedColors.some(value => value !== ownedColor))
        throw new Error('Every owned-picker rank must be colored.');

    const target = current('Target');
    target.click();
    const targetPopup = await waitFor(() => popupFor(target)?.matches(':popover-open') && popupFor(target));
    const actual = [...targetPopup.querySelectorAll('.rank-option .rank-gem')].map(color);
    const expected = Array.from({ length: 10 }, (_, index) => index < 7 ? ownedColor : grey);
    if (actual.length !== 10 || actual.some((value, index) => value !== expected[index]))
        throw new Error(`Owned VII: target I-VII must be colored and VIII-X grey. Actual: ${JSON.stringify(actual)}`);
    targetPopup.hidePopover();

    await choose('Target', 8);
    if (currentColor('Target') !== grey) throw new Error('An unowned target must be grey.');
    await choose('Owned', 8);
    if (currentColor('Target') !== ownedColor) throw new Error('Reaching the target must color it immediately.');
    await choose('Owned', 7);
    if (currentColor('Target') !== grey) throw new Error('Reducing the owned rank must return the higher target to grey.');
    await choose('Target', 6);
    if (currentColor('Target') !== ownedColor) throw new Error('A lower target than the owned rank must be colored.');
    await choose('Target', 0);
    if (currentColor('Target') !== grey) throw new Error('Clearing the target must return it to grey.');
    await choose('Target', 7);
    return { passed: true, ownedTargetColored: true, unownedTargetGrey: true, noneGrey: true, targetDropdownColors: actual, ownedOptionsAllColored: true };
})()
