// Evaluate in a fresh browser session after the app loads. This changes inventory.
(async () => {
    const waitFor = async find => {
        for (let attempt = 0; attempt < 400; attempt++) {
            const result = find();
            if (result) return result;
            await new Promise(resolve => setTimeout(resolve, 25));
        }
        throw new Error('Inventory did not finish updating.');
    };
    const check = (condition, message) => { if (!condition) throw new Error(message); };
    const catalog = await (await fetch('data/catalog.json')).json();
    const expected = [...catalog.items].sort((a, b) => {
        const left = a.name.toUpperCase(), right = b.name.toUpperCase();
        return (left < right ? -1 : left > right ? 1 : 0) || b.rarity - a.rarity || a.id - b.id;
    });
    const tab = [...document.querySelectorAll('.nav-button')].find(e => e.textContent.includes('Materials & inventory'));
    tab.click();
    await waitFor(() => document.querySelector('.material-table-wrap'));
    const toggle = name => [...document.querySelectorAll('.material-toolbar label')].find(e => e.textContent.includes(name)).querySelector('input');
    if (toggle('Still needed').checked) toggle('Still needed').click();
    if (!toggle('Entire catalog').checked) toggle('Entire catalog').click();
    await waitFor(() => document.querySelector('.material-count')?.textContent === `${expected.length} materials`);
    const viewport = document.querySelector('.material-table-wrap');
    const row = id => document.querySelector(`.material-row[data-item-id="${id}"]`);
    const seen = new Set();
    let peakRows = 0;
    const inspect = () => {
        const rows = [...document.querySelectorAll('.material-row')];
        peakRows = Math.max(peakRows, rows.length);
        check(rows.length < 50, 'The full inventory must not be rendered at once.');
        const indexes = rows.map(element => expected.findIndex(item => item.id === +element.dataset.itemId));
        check(indexes.every((index, i) => i === 0 || index > indexes[i - 1]), 'Rendered inventory must stay alphabetical, with rarity descending.');
        rows.forEach(element => {
            seen.add(+element.dataset.itemId);
            check(Math.abs(element.getBoundingClientRect().height - 64) < 1, 'Virtualized rows must have a stable height.');
        });
    };
    for (let index = 0; index < expected.length; index += 4) {
        viewport.scrollTop = index * 64;
        await new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)));
        await waitFor(() => row(expected[index].id));
        inspect();
    }
    viewport.scrollTop = viewport.scrollHeight;
    await waitFor(() => row(expected.at(-1).id));
    inspect();
    check(seen.size === expected.length, `Every item must be reachable. Missing: ${expected.filter(item => !seen.has(item.id)).map(item => `${item.name} (${item.rarity})`).join(', ')}.`);

    const item = expected[Math.floor(expected.length / 2)];
    viewport.scrollTop = expected.indexOf(item) * 64;
    await waitFor(() => row(item.id));
    const input = row(item.id).querySelector('input');
    input.value = '23';
    input.dispatchEvent(new Event('change', { bubbles: true }));
    await waitFor(() => JSON.parse(localStorage.getItem('xc3farmer.progress.v2')).inventory[item.id] === 23);
    const before = row(item.id).getBoundingClientRect().top;
    row(item.id).querySelector('button').click();
    await waitFor(() => document.querySelector('.expanded-material'));
    check(Math.abs(row(item.id).getBoundingClientRect().top - before) < 2, 'Opening source details must preserve the row position.');
    const source = document.querySelector('.expanded-material .source-entry summary');
    if (source) source.click();
    viewport.scrollTop = viewport.scrollHeight;
    await waitFor(() => row(expected.at(-1).id));
    inspect();
    viewport.scrollTop = expected.indexOf(item) * 64;
    await waitFor(() => row(item.id));
    row(item.id).querySelector('button').click();
    await waitFor(() => !document.querySelector('.expanded-material'));
    await waitFor(() => row(item.id)?.querySelector('input').value === '23');
    check(document.activeElement === row(item.id).querySelector('button'), 'Closing source details must preserve keyboard focus.');
    viewport.scrollTop = 0;
    await waitFor(() => row(expected[0].id));
    viewport.scrollTop = expected.indexOf(item) * 64;
    await waitFor(() => row(item.id)?.querySelector('input').value === '23');

    const search = document.querySelector('input[type="search"][placeholder="Search materials"]');
    search.value = 'Flamii';
    search.dispatchEvent(new Event('input', { bubbles: true }));
    await waitFor(() => document.querySelector('.material-count')?.textContent === '6 materials' && viewport.scrollTop === 0);
    check([...document.querySelectorAll('.material-label')].every(e => e.textContent.includes('Flamii')), 'Filtering must replace the scrolled list.');
    search.value = 'no-such-material';
    search.dispatchEvent(new Event('input', { bubbles: true }));
    await waitFor(() => viewport.querySelector('.empty-state'));
    check(!document.querySelector('.material-row'), 'An empty filter must not leave stale rows.');
    search.value = '';
    search.dispatchEvent(new Event('input', { bubbles: true }));
    await waitFor(() => row(expected[0].id));
    return { passed: true, reachableItems: seen.size, peakRenderedRows: peakRows, editedItem: item.name, persistedQuantity: 23, expandedDetailsPreservePosition: true, filtersResetScroll: true };
})()
