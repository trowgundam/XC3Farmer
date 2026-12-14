// Run this Playwright function with a page on the app URL. It uses a fresh context.
async (page) => {
    const appUrl = new URL('./', page.url()).href;
    const catalog = await (await page.request.get(new URL('data/catalog.json', appUrl).href)).json();
    const gem = catalog.gems.find(g => g.id === 12007);
    const item = catalog.items.find(i => i.id === 2097);
    const fabricator = catalog.sources.find(s => s.kind === 'Fabricator' && s.drops.some(d => d.itemId === item.id));
    const ignored = catalog.sources.filter(s => s.id !== fabricator.id && s.drops.some(d => d.itemId === item.id)).map(s => s.id);
    const seed = {
        version: 2,
        ownedRanks: {},
        targetRanks: Object.fromEntries(Array.from({ length: 20 }, (_, i) => [i + 1, i === 0 ? 7 : 0])),
        inventory: Object.fromEntries(gem.ingredients.filter(i => i.itemId !== item.id).map(i => [i.itemId, i.quantity])),
        ignoredSources: ignored
    };
    const context = await page.context().browser().newContext({ viewport: { width: 1440, height: 1000 } });
    await context.addInitScript(value => {
        if (!localStorage.getItem('xc3farmer.progress.v2'))
            localStorage.setItem('xc3farmer.progress.v2', JSON.stringify(value));
    }, seed);
    const p = await context.newPage();
    const stages = [];
    const recalculate = async () => {
        const button = p.getByRole('button', { name: 'Recalculate', exact: true });
        if (await button.isEnabled()) await button.click();
    };
    try {
        await p.goto(appUrl);
        await p.getByRole('button', { name: /Materials & inventory/ }).click();
        await p.getByRole('searchbox', { name: 'Search materials' }).fill(item.name);
        await p.locator('.material-row').first().getByRole('button').click();
        const entry = p.locator('.source-entry').filter({ hasText: fabricator.name });
        await entry.locator('summary').click();
        const cost = `${fabricator.goldCost.toLocaleString('en-US')} G / batch`;
        if (!(await entry.innerText()).includes(cost)) throw Error('Source cost absent');
        stages.push('source cost');
        await entry.getByRole('button', { name: `Ignore source: ${fabricator.name}`, exact: true }).click();
        await p.waitForFunction(id => JSON.parse(localStorage.getItem('xc3farmer.progress.v2')).ignoredSources.includes(id), fabricator.id);
        await p.getByRole('button', { name: /Farming planner/ }).click();
        await recalculate();
        await p.getByText('No farming sources match', { exact: true }).waitFor({ timeout: 5000 });
        stages.push('source excluded');
        if (!await p.locator('.ignored-sources').evaluate(e => e.open))
            await p.locator('.ignored-sources > summary').click();
        await p.getByRole('button', { name: `Include source: ${fabricator.name}`, exact: true }).click();
        const stop = p.locator('.farm-stop').filter({ hasText: fabricator.name });
        await recalculate();
        await stop.waitFor({ timeout: 5000 });
        if (!(await stop.innerText()).includes(cost)) throw Error('Recommended cost absent');
        stages.push('source restored with cost');
        await stop.getByRole('button', { name: `Ignore source: ${fabricator.name}`, exact: true }).click();
        await recalculate();
        await p.waitForFunction(() => !document.querySelector('.farm-stop'));
        stages.push('planner ignore');
        const [download] = await Promise.all([
            p.waitForEvent('download'),
            p.getByRole('button', { name: 'Export progress', exact: true }).click()
        ]);
        const stream = await download.createReadStream();
        let data = '';
        for await (const chunk of stream) data += chunk.toString();
        if (!JSON.parse(data).ignoredSources.includes(fabricator.id)) throw Error('Export lost ignored source');
        stages.push('export');
        if (!await p.locator('.ignored-sources').evaluate(e => e.open))
            await p.locator('.ignored-sources > summary').click();
        await p.getByRole('button', { name: `Include source: ${fabricator.name}`, exact: true }).click();
        await recalculate();
        await stop.waitFor({ timeout: 5000 });
        await p.getByRole('button', { name: /Backup & data/ }).click();
        await p.locator('input[type=file]').evaluate((input, json) => {
            const transfer = new DataTransfer();
            transfer.items.add(new File([json], 'backup.json', { type: 'application/json' }));
            input.files = transfer.files;
            input.dispatchEvent(new Event('change', { bubbles: true }));
        }, data);
        await p.getByRole('button', { name: 'Replace progress', exact: true }).click();
        await p.getByRole('button', { name: /Farming planner/ }).click();
        await recalculate();
        await p.getByText('No farming sources match', { exact: true }).waitFor({ timeout: 5000 });
        stages.push('import restores ignored source');
        await p.reload();
        await p.getByRole('button', { name: /Farming planner/ }).click();
        await recalculate();
        await p.getByText('No farming sources match', { exact: true }).waitFor({ timeout: 5000 });
        stages.push('reload persistence');
        return { passed: true, stages, fabricator: fabricator.name, cost };
    } catch (error) {
        throw new Error(`${error.message}. Completed stages: ${stages.join(', ')}`);
    } finally {
        await context.close();
    }
}
