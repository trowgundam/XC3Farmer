// Playwright function reproducing the Spartan Fennick / Ageshu example.
async (page) => {
    const appUrl = new URL('./', page.url()).href;
    const catalog = await (await page.request.get(new URL('data/catalog.json', appUrl).href)).json();
    const names = ['Spartan Fennick', 'Alaat Ageshu', 'Etrekt Ageshu', 'Yolmun Drague', 'Alaat Quadwing', 'Wizda Quadwing'];
    const nearExample = position => Math.hypot(position.x - 1232, position.y + 239, position.z + 528) <= 150;
    const sources = names.map(name => catalog.sources.find(source => source.name === name && source.positions.some(nearExample)));
    if (sources.some(source => !source)) throw Error('Example sources could not be resolved.');
    const stock = [
        ['Fine Ageshu Wing', 0, 16], ['Fine Ageshu Wing', 2, 16],
        ['Ageshu Needleclaw', 1, 13], ['Ageshu Needleclaw', 2, 19],
        ['Drague Everflame', 2, 4], ['Evil Drague Eye', 2, 1], ["Quadwing's Indulgence", 0, 15]
    ];
    const inventory = {};
    for (const gem of catalog.gems.filter(gem => gem.rank === 10))
        for (const ingredient of gem.ingredients) inventory[ingredient.itemId] = (inventory[ingredient.itemId] || 0) + ingredient.quantity;
    for (const [name, rarity, quantity] of stock) inventory[catalog.items.find(item => item.name === name && item.rarity === rarity).id] = quantity;
    const allowed = new Set(sources.map(source => source.id));
    const seed = { version: 2, ownedRanks: {}, targetRanks: {}, inventory, ignoredSources: catalog.sources.filter(source => !allowed.has(source.id)).map(source => source.id) };
    const context = await page.context().browser().newContext({ viewport: { width: 1552, height: 1000 } });
    await context.addInitScript(value => localStorage.setItem('xc3farmer.progress.v2', JSON.stringify(value)), seed);
    const p = await context.newPage();
    const errors = [];
    p.on('pageerror', error => errors.push(error.message));
    const check = (condition, message) => { if (!condition) throw Error(message); };
    try {
        await p.goto(appUrl);
        await p.getByRole('button', { name: /Farming planner/ }).click();
        const card = p.locator('.farm-stop').filter({ has: p.getByRole('heading', { name: 'Spartan Fennick', exact: true }) }).first();
        await card.waitFor();
        const toggle = card.getByRole('button', { name: 'Materials', exact: true });
        check(await toggle.getAttribute('aria-expanded') === 'false' && await card.locator('table').count() === 0, 'Tables must start collapsed without creating material rows.');
        await toggle.click();
        const table = card.locator('.farm-material-table');
        await table.waitFor();
        const groups = table.locator('tbody');
        check(await groups.count() === 3, 'The example should have three distinct material groups.');
        check(await table.getByRole('spinbutton').count() === 7, 'The example should have seven controls instead of sixteen repeated rows.');
        const ageshu = groups.filter({ has: p.locator('.farm-source-entry[data-source-index="0"]') });
        check(await ageshu.locator('.farm-source-entry').count() === 3 && await ageshu.getByRole('spinbutton').count() === 4, 'The three Ageshu mobs must share four material rows.');
        const expectedNames = names.slice(0, 3);
        for (const name of expectedNames) check((await ageshu.innerText()).includes(name), `Missing grouped source ${name}`);
        const firstRow = ageshu.locator('.farm-material-row').first();
        const rateText = await firstRow.locator('.farm-material-name').getAttribute('title');
        check(expectedNames.every(name => rateText.includes(name)), 'Rates must retain each mob attribution.');
        const input = firstRow.getByRole('spinbutton');
        await input.fill('17'); await input.press('Tab');
        check(await ageshu.getByRole('spinbutton').count() === 4 && await input.inputValue() === '17', 'Shared quantities must edit without duplicating rows.');
        const nearby = ageshu.locator(`.farm-source-entry[data-source-id="${sources[1].id}"]`);
        await nearby.getByRole('button', { name: `Ignore source: ${sources[1].name}`, exact: true }).click();
        await p.waitForFunction(id => JSON.parse(localStorage.getItem('xc3farmer.progress.v2')).ignoredSources.includes(id), sources[1].id);
        check(await ageshu.locator('.farm-source-entry').count() === 3, 'Ignoring a member must wait for Recalculate.');
        await p.getByRole('button', { name: 'Recalculate', exact: true }).click();
        await card.waitFor();
        if (await toggle.getAttribute('aria-expanded') === 'false') await toggle.click();
        await table.waitFor();
        await p.waitForFunction(id => !document.querySelector(`.farm-source-entry[data-source-id="${id}"]`), sources[1].id);
        check(await ageshu.locator('.farm-source-entry').count() === 2 && await ageshu.getByRole('spinbutton').count() === 4, 'Ignoring one member must preserve the remaining shared sources.');
        await card.locator('.area-details > summary').click();
        await card.locator('.spawn-map svg').waitFor();
        const markers = await card.locator('.farm-source-entry').evaluateAll(entries => entries.map(entry => +entry.dataset.sourceIndex).filter(index => index > 0).sort());
        const mapMarkers = (await card.locator('.spawn-map svg g text').allTextContents()).map(Number).sort();
        check(JSON.stringify(markers) === JSON.stringify(mapMarkers), 'Grouped sources must keep their spawn-map markers.');
        await toggle.click();
        check(await card.locator('table').count() === 0, 'Closing Materials should release its table rows.');
        await toggle.click();
        await input.waitFor();
        check(await input.inputValue() === '17', 'Reopening must preserve saved quantity edits.');
        check(errors.length === 0, errors.join('; '));
        return { passed: true, groupedMobs: 3, sharedMaterialRows: 4, totalMaterialRows: 7, individualIgnore: true, lazyRendering: true, markersPreserved: true };
    } finally {
        await context.close();
    }
}
