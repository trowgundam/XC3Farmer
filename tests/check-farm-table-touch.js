// Playwright function. Checks the compact table at a narrow touch viewport.
async (page) => {
    const appUrl = new URL('./', page.url()).href;
    const context = await page.context().browser().newContext({ viewport: { width: 320, height: 740 }, isMobile: true, hasTouch: true });
    const p = await context.newPage();
    const errors = [];
    p.on('pageerror', error => errors.push(error.message));
    try {
        await p.goto(appUrl);
        await p.getByRole('button', { name: /Farming planner/ }).tap();
        const card = p.locator('.farm-stop').first();
        if (await card.locator('.farm-material-table').count()) throw Error('Material tables should start collapsed.');
        await card.getByRole('button', { name: 'Materials', exact: true }).tap();
        const table = card.locator('.farm-table-wrap');
        await table.waitFor();
        const primary = card.locator('.farm-source-group[data-source-index="0"] .farm-material-row').first();
        const input = primary.getByRole('spinbutton');
        const label = await input.getAttribute('aria-label');
        await primary.getByRole('button', { name: label.replace('Inventory:', 'Increase inventory:'), exact: true }).tap();
        if (await input.inputValue() !== '1') throw Error('Touch increment failed.');
        const nearby = card.locator('.farm-source-group:not([data-source-index="0"])').first();
        const nearbyInput = nearby.getByRole('spinbutton').first();
        await nearbyInput.fill('2');
        await nearbyInput.press('Tab');
        if (!await p.getByRole('button', { name: 'Recalculate', exact: true }).isEnabled()) throw Error('Quantity changes must enable Recalculate.');
        const widths = await table.evaluate(element => ({
            viewport: element.clientWidth, content: element.scrollWidth, left: element.scrollLeft,
            body: document.documentElement.scrollWidth, window: innerWidth
        }));
        if (widths.body !== 320 || widths.window !== 320 || widths.left === 0) throw Error('Horizontal overflow must stay inside the table.');
        if (await card.locator('.nearby-details').count()) throw Error('Nearby rows must stay expanded.');
        await card.locator('.area-details > summary').tap();
        await card.locator('.spawn-map svg').waitFor();
        if (errors.length) throw Error(errors.join('; '));
        return { passed: true, touchQuantity: true, nearbyEdit: true, manualRecalculate: true, spawnLayout: true, widths };
    } finally {
        await context.close();
    }
}
