// Playwright function. Uses a fresh context with one farmable material plus an
// unowned gemstone, and closes the context after checking planner behavior.
async (page) => {
    const appUrl = new URL('./', page.url()).href;
    const catalog = await (await page.request.get(new URL('data/catalog.json', appUrl).href)).json();
    const gem = catalog.gems.find(g => g.id === 12008);
    const item = catalog.items.find(i => i.id === 2007);
    const materialIds = new Map(catalog.items.map(i => [i.id, i]));
    const seed = {
        version: 2, ownedRanks: {}, ignoredSources: [],
        targetRanks: Object.fromEntries(Array.from({ length: 20 }, (_, i) => [i + 1, i === 0 ? 8 : 0])),
        inventory: Object.fromEntries(gem.ingredients.filter(i => i.itemId !== item.id && materialIds.get(i.itemId).kind !== 'Gemstone').map(i => [i.itemId, i.quantity]))
    };
    const context = await page.context().browser().newContext({ viewport: { width: 1440, height: 1000 } });
    await context.addInitScript(value => {
        if (!localStorage.getItem('xc3farmer.progress.v2')) localStorage.setItem('xc3farmer.progress.v2', JSON.stringify(value));
    }, seed);
    const p = await context.newPage();
    const errors = [];
    p.on('pageerror', error => errors.push(error.message));
    const check = (condition, message) => { if (!condition) throw Error(message); };
    const saved = () => p.evaluate(() => JSON.parse(localStorage.getItem('xc3farmer.progress.v2')));
    const waitQuantity = amount => p.waitForFunction(({ id, amount }) => JSON.parse(localStorage.getItem('xc3farmer.progress.v2')).inventory[id] === amount, { id: item.id, amount });
    const stages = [];
    try {
        await p.goto(appUrl);
        await p.getByRole('button', { name: /Materials & inventory/ }).click();
        await p.getByRole('searchbox', { name: 'Search materials' }).fill(item.name);
        await p.locator('.material-row').first().getByRole('button').click();
        const sourceOrder = await p.locator('.source-entry summary strong').allTextContents();
        await p.getByRole('button', { name: /Farming planner/ }).click();
        await p.locator('.farm-stop').first().waitFor();
        const recalculate = p.getByRole('button', { name: 'Recalculate', exact: true });
        const topKind = () => p.locator('.farm-stop .stop-meta').first().innerText();
        check((await topKind()).startsWith('Fabricator'), 'Fabricators should be first by default.');
        check(await recalculate.isDisabled(), 'A newly calculated plan should be clean.');
        const openMaterials = async () => {
            const button = p.locator('.farm-stop').first().getByRole('button', { name: 'Materials', exact: true });
            if (await button.getAttribute('aria-expanded') === 'false') await button.click();
            await p.locator('.farm-stop').first().locator('.farm-material-table').waitFor();
        };
        check(await p.locator('.farm-material-table').count() === 0, 'Material tables must not render before being opened.');
        await openMaterials();
        check(await p.locator('.section-count').last().innerText() === '1 material', 'An ingredient with no sources must not enter the planner count.');
        check(await p.locator('.farm-stop .farm-material-name').filter({ hasText: 'Gemstone' }).count() === 0, 'Gemstones must not be listed.');
        const firstTable = p.locator('.farm-stop').first().locator('.farm-material-table');
        check(JSON.stringify(await firstTable.locator('thead th').allTextContents()) === JSON.stringify(['Source', 'Type', 'Material', 'Quantity']), 'Farming materials must use the compact four-column table.');
        check(await p.locator('.nearby-details').count() === 0, 'Nearby materials must not require expansion.');
        for (const member of await firstTable.locator('.farm-source-entry').all()) {
            const sourceId = Number(await member.getAttribute('data-source-id'));
            const source = catalog.sources.find(s => s.id === sourceId);
            const type = source.kind === 'Enemy' ? source.unique ? 'UM' : 'M' : source.kind === 'Fabricator' ? 'F' : 'C';
            check(await member.locator('abbr').innerText() === type, 'Source abbreviations must match their actual types.');
        }
        check(await firstTable.locator('tbody').count() === 1 && await firstTable.getByRole('spinbutton').count() === 1, 'Sources offering the same item must share one quantity control.');
        check(await firstTable.locator('.farm-source-entry').count() >= 1, 'Source details must remain visible beside shared material rows.');
        stages.push('default priorities and source eligibility');

        const tag = p.locator('.farm-stop').first().locator('.farm-source-group[data-source-index="0"] .farm-material-row').first();
        const input = tag.getByRole('spinbutton');
        const plus = tag.getByRole('button', { name: /^Increase inventory:/ });
        const minus = tag.getByRole('button', { name: /^Decrease inventory:/ });
        await plus.click(); await waitQuantity(1);
        await plus.click(); await waitQuantity(2);
        check(await recalculate.isEnabled(), 'Quantity changes must mark the plan dirty.');
        await input.fill('4'); await input.press('Tab'); await waitQuantity(4);
        await minus.click(); await waitQuantity(3);
        await input.fill('10'); await input.press('Tab'); await waitQuantity(10);
        check(await p.locator('.farm-stop').count() > 0, 'Completing a material must keep the old plan until Recalculate.');
        check((await tag.innerText()).includes('0 to find'), 'The cached card must show current inventory.');
        await input.fill('0'); await input.press('Tab'); await waitQuantity(0);
        check(await minus.isDisabled(), 'Quantity cannot go below zero.');
        check(await recalculate.isDisabled(), 'Undoing quantity changes must restore the clean state.');
        await input.fill('999999'); await input.press('Tab'); await waitQuantity(999999);
        check(await plus.isDisabled(), 'Quantity cannot exceed the inventory limit.');
        await input.fill('0'); await input.press('Tab'); await waitQuantity(0);
        const nearby = p.locator('.farm-stop').first().locator('.farm-source-group:not([data-source-index="0"])');
        if (await nearby.count()) {
            const nearbyInput = nearby.first().getByRole('spinbutton').first();
            await nearbyInput.fill('6'); await nearbyInput.press('Tab'); await waitQuantity(6);
            check(await input.inputValue() === '6', 'Primary and nearby quantity controls must share inventory.');
            await input.fill('0'); await input.press('Tab'); await waitQuantity(0);
        }
        stages.push('direct quantity edits, steps, bounds, and no automatic recalculation');

        await p.getByRole('button', { name: /Gem collection/ }).click();
        const chooseTarget = async rank => {
            const button = p.getByRole('button', { name: /^Target rank: Ironclad:/ });
            const id = await button.getAttribute('aria-controls');
            await button.click();
            await p.locator(`#${id} [data-rank="${rank}"]`).click();
        };
        await chooseTarget(0);
        await p.getByRole('button', { name: /Farming planner/ }).click();
        check(await recalculate.isEnabled() && await p.locator('.farm-stop').count() > 0, 'Target changes must retain the old plan until Recalculate.');
        check((await tag.innerText()).includes('0 to find'), 'Cached materials no longer in any target must remain safe to edit.');
        await recalculate.click();
        await p.getByText('No farming sources match', { exact: true }).waitFor();
        await p.getByRole('button', { name: /Gem collection/ }).click();
        await chooseTarget(8);
        await p.getByRole('button', { name: /Farming planner/ }).click();
        await recalculate.click();
        await p.locator('.farm-stop').first().waitFor();
        const region = p.getByRole('combobox', { name: 'Region', exact: true });
        await region.selectOption('Cadensia Region');
        check(await recalculate.isEnabled() && (await topKind()).startsWith('Fabricator'), 'Region changes must not recalculate automatically.');
        await region.selectOption('');
        check(await recalculate.isDisabled(), 'Undoing a region filter must restore the clean state.');
        const level = p.getByRole('spinbutton', { name: 'Maximum enemy level', exact: true });
        await level.fill('20'); await level.press('Tab');
        check(await recalculate.isEnabled(), 'Level changes must enable Recalculate.');
        await level.fill('200'); await level.press('Tab');
        const radius = p.getByRole('combobox', { name: 'Nearby radius', exact: true });
        await radius.selectOption('75');
        check(await recalculate.isEnabled(), 'Radius changes must enable Recalculate.');
        await radius.selectOption('150');
        check(await recalculate.isDisabled(), 'Undoing filters must restore the clean state.');
        stages.push('target changes, cached obsolete materials, and filter changes');

        await p.locator('.farming-priorities > summary').click();
        await p.getByRole('button', { name: 'Move Gathering up', exact: true }).click();
        await p.getByRole('button', { name: 'Move Gathering up', exact: true }).click();
        check((await saved()).farmingPreferences.sourceTypes[0] === 'Gathering', 'Source order must save immediately.');
        check((await topKind()).startsWith('Fabricator'), 'Changing priorities must not replace the current plan.');
        await recalculate.click();
        await p.waitForFunction(() => document.querySelector('.farm-stop .stop-meta')?.textContent.startsWith('Collection'));
        check(await recalculate.isDisabled(), 'Recalculate must apply pending priorities.');
        await p.getByRole('button', { name: 'Move Material yield up', exact: true }).focus();
        await p.keyboard.press('Enter');
        await p.getByRole('button', { name: 'Move Material yield up', exact: true }).focus();
        await p.keyboard.press('Enter');
        check((await saved()).farmingPreferences.criteria[0] === 'MaterialYield', 'Criteria must reorder with the keyboard.');
        check(await p.getByRole('button', { name: 'Move Material yield down', exact: true }).evaluate(e => e === document.activeElement), 'Focus must stay on the moved criterion.');
        await p.getByRole('button', { name: 'Reset farming priorities', exact: true }).click();
        await recalculate.click();
        stages.push('strict source ordering, criteria ordering, and keyboard focus');

        await p.getByRole('checkbox', { name: 'Use Fabricators', exact: true }).uncheck();
        check((await saved()).ignoredSources.length === 0, 'Category toggles must not add individually ignored sources.');
        check((await topKind()).startsWith('Fabricator'), 'Category toggles must wait for Recalculate.');
        await recalculate.click();
        await p.waitForFunction(() => document.querySelector('.farm-stop .stop-meta')?.textContent.startsWith('Collection'));
        await p.getByRole('checkbox', { name: 'Use Gathering', exact: true }).uncheck();
        await recalculate.click();
        await p.getByText('No farming sources match', { exact: true }).waitFor();
        check(await p.locator('.section-count').last().innerText() === '0 materials', 'Materials whose source types are disabled must be omitted.');
        await p.getByRole('checkbox', { name: 'Use Fabricators', exact: true }).check();
        await p.getByRole('button', { name: 'Move Fabricators down', exact: true }).click();
        check((await saved()).farmingPreferences.disabledSourceTypes.includes('Gathering'), 'Reordering must preserve unchecked categories.');
        await recalculate.click();
        check((await topKind()).startsWith('Fabricator'), 'Re-enabling a category must restore its sources.');
        const ignore = p.locator('.farm-stop').first().getByRole('button', { name: /^Ignore source:/ }).first();
        await ignore.click();
        check(await p.locator('.farm-stop').count() > 0, 'Ignoring a source must wait for Recalculate.');
        await recalculate.click();
        await p.getByText('No farming sources match', { exact: true }).waitFor();
        const ignoredList = p.locator('.ignored-sources');
        if (!await ignoredList.evaluate(e => e.open)) await ignoredList.locator('summary').click();
        await ignoredList.getByRole('button', { name: /^Include source:/ }).first().click();
        await recalculate.click();
        stages.push('category filters, individual ignores, and omission of unavailable materials');

        await openMaterials();
        const currentInput = p.locator('.farm-stop').first().locator('.farm-source-group[data-source-index="0"] .farm-material-row').first().getByRole('spinbutton');
        await currentInput.fill('3'); await currentInput.press('Tab'); await waitQuantity(3);
        const oldNames = await p.locator('.farm-stop h3').allTextContents();
        await p.getByRole('button', { name: /Materials & inventory/ }).click();
        check(JSON.stringify(await p.locator('.source-entry summary strong').allTextContents()) === JSON.stringify(sourceOrder), 'Planner priorities must not reorder material source lists.');
        check(await p.getByRole('spinbutton', { name: `Inventory: ${item.name}, ${item.rarity === 0 ? 'Common' : 'Rare'}`, exact: true }).inputValue() === '3', 'Planner edits must update the inventory page.');
        await p.getByRole('button', { name: /Farming planner/ }).click();
        check(JSON.stringify(await p.locator('.farm-stop h3').allTextContents()) === JSON.stringify(oldNames) && await recalculate.isEnabled(), 'Switching tabs must retain the unapplied plan and dirty state.');
        stages.push('inventory integration and cached plan across tabs');

        const [download] = await Promise.all([p.waitForEvent('download'), p.getByRole('button', { name: 'Export progress', exact: true }).click()]);
        let backup = '';
        for await (const chunk of await download.createReadStream()) backup += chunk.toString();
        const exported = JSON.parse(backup);
        check(exported.inventory[item.id] === 3 && exported.farmingPreferences.disabledSourceTypes.includes('Gathering'), 'Backup must include quantities and disabled categories.');
        await p.getByRole('button', { name: 'Reset farming priorities', exact: true }).click();
        await p.getByRole('button', { name: /Backup & data/ }).click();
        await p.locator('input[type=file]').evaluate((input, json) => {
            const transfer = new DataTransfer();
            transfer.items.add(new File([json], 'backup.json', { type: 'application/json' }));
            input.files = transfer.files;
            input.dispatchEvent(new Event('change', { bubbles: true }));
        }, backup);
        await p.getByRole('button', { name: 'Replace progress', exact: true }).click();
        await p.getByRole('button', { name: /Farming planner/ }).click();
        check(await p.getByRole('checkbox', { name: 'Use Gathering', exact: true }).isChecked() === false, 'Import must restore category selection.');
        await p.reload();
        await p.getByRole('button', { name: /Farming planner/ }).click();
        await p.locator('.farm-stop').first().waitFor();
        await openMaterials();
        check(await recalculate.isDisabled(), 'Reload should calculate once using saved preferences.');
        await p.locator('.farming-priorities > summary').click();
        check(await p.getByRole('checkbox', { name: 'Use Gathering', exact: true }).isChecked() === false, 'Reload must preserve category selections.');
        check(await p.locator('.farm-stop').first().locator('.farm-source-group[data-source-index="0"] .farm-material-row').first().getByRole('spinbutton').inputValue() === '3', 'Reload must preserve planner inventory.');
        check(errors.length === 0, `Browser errors: ${errors.join('; ')}`);
        stages.push('JSON export/import and reload persistence');
        return { passed: true, stages, errors };
    } catch (error) {
        throw Error(`${error.message}. Completed stages: ${stages.join(', ')}`);
    } finally {
        await context.close();
    }
}
