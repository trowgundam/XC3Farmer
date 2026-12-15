# XC3 Farmer

A Blazor WebAssembly gem upgrade tracker and farming planner for Xenoblade Chronicles 3.

```sh
dotnet run --project XC3Farmer --no-launch-profile --urls http://localhost:5251
```

Requires .NET 10. No backend, accounts, or additional app dependencies.

- Each of the 20 gem types has an owned rank and a target rank. Arrows step through ranks; clicking a gem opens an I-X picker arranged in two rows. Targets default to X; None skips that gem. Only the target recipe is counted when its rank exceeds the owned rank. Intermediate ranks are skipped.
- Material totals subtract inventory by exact item ID, including rarity.
- Inventory scrolls continuously with Blazor virtualization, in alphabetical order with rarities descending: Legendary, Rare, Common. Source details stay outside the virtualized ranges so their variable height does not change row measurements.
- Changing the owned rank preserves inventory. **Craft with inventory** deducts the recipe once and raises the owned rank. Equal or lower ranks cannot be crafted.
- Progress, ignored sources, and farming priorities save in browser storage. JSON export/import transfers or backs them up. The rank-based format uses version 2 and ignores the earlier checklist storage; old checklist backups are not imported.
- Planner priorities use a strict, reorderable order of source type, lower enemy level, and material yield. The default source order is Fabricators, Unique monsters, Gathering, Other monsters, including elites. Each category can be unchecked independently of individual ignored sources. Priorities apply only to the planner; material source lists retain their yield ordering.
- The planner calculates once on first opening. Editing priorities, category selections, filters, inventory, ignored sources, or gem targets keeps the current plan until **Recalculate** is pressed. The button enables when the current inputs differ from those used for the displayed plan. Switching tabs preserves the plan.
- Farming cards have a Materials section, collapsed by default. The table is created when opened. Sources listing the same material IDs and rarities share one material list and quantity controls, while each source keeps its type, level, distance, unlock notes, ignore control, and spawn marker. Differing drop rates remain attributed to each source in material tooltips. Columns show source, type, material, and editable inventory quantity. Type abbreviations are UM, M, C, and F. Quantity inputs and increment/decrement buttons update saved inventory immediately without recalculating. Materials without any eligible source are omitted from planner results and their material count.
- Farming recommendations combine shared drops and nearby spawns. Region, enemy level, and distance filters apply to the whole recommendation.
- The published PWA caches the app and catalog for offline use after its first successful load.

## Deployment

[GitHub Actions](.github/workflows/pages.yml) compiles the Release build, runs the planner/catalog checks, publishes the app, and verifies every offline asset hash. Pull requests run these checks without deploying. Changes to `main` deploy the checked artifact to GitHub Pages. The workflow also supports manual runs on `main`; documentation-only changes do not trigger a build.

The repository's Pages publishing source must be **GitHub Actions**. Deployment uses the `github-pages` environment and the workflow's built-in token, with Pages and OIDC write permissions limited to the deployment job. No deployment secret or game dump is needed. Actions are pinned to commit hashes.

The workflow gets the URL prefix from GitHub Pages and updates the base element **before** publishing, so offline integrity hashes match the final HTML. The service worker derives its base URL and cache names from its registration scope, which supports repository paths and root/custom-domain hosting without deleting another app's caches.

To verify a repository-path build locally:

```sh
python tools/set_pages_base.py /XC3Farmer
dotnet publish XC3Farmer -c Release -o artifacts/pages
python tools/set_pages_base.py ''
node tests/check-pages.mjs artifacts/pages/wwwroot /XC3Farmer
```

The second Python command restores the development base path. The published artifact keeps its repository prefix. The artifact check uses Node's standard library and verifies offline navigation and cache isolation at both root and repository URLs.

## Data

The catalog comes from the supplied Switch base game, update v655360, and DLC archives in `Non-Git Resources`. Main-game `Craft` recipes are used; Future Redeemed's `Craft2` recipes and maps are excluded. Nopon Coins are omitted.

The catalog has 200 recipes and 653 distinct materials, including 99 gathering collectibles. Patched base-game recipe quantities agree with the main-game rows in the DLC tables. Monster materials and gathering collectibles have separate inventory filters.

Drop percentages are item weights divided by **all** eligible material weights for the enemy family and level. Expected yields also use the material trigger and midpoint of the roll-count range. They exclude food, Burst, and Lucky bonuses. Sources assume the main story and all side quests are completed. First-defeat drops, temporary encounters, and unresolved conditions are excluded from source details and recommendations. Permanent unlocks have notes, and Ignore/Include removes or restores a source throughout the planner. The supplied tables currently resolve repeatable sources for 649 ingredients. Glaring Eyeball and the three gemstone grades have only conditional or first-defeat sources resolved; they remain in recipes and inventory and are omitted from planner results.

Fabricators are included in source details and farming recommendations, with G costs per batch. The dump contains eight Hulk fabricators and the Perimeter Outlet fabricator. Their 15-20 item batches cover 97 collectible ingredients in the completed-game output tables. All eligible item weights, including non-recipe items, enter each denominator. Output-table eligibility uses main-game scenario 1571 and completed quest status 2. Mutually exclusive earlier tables are excluded. G costs are shown but do not affect ranking; the app does not track G balances. Spawn conditions are checked conservatively. Unsupported flag/gimmick conditions and mixed branches that cannot all be satisfied after completion are omitted. All 649 materials with repeatable sources remain covered.

Recommendations compare criteria in priority order without weighted tradeoffs between criteria. Enemy level uses each source's maximum level; noncombat sources count as level zero. Material yield scores the fraction of remaining materials expected per encounter. Up to five nearby sources, selected using the same priorities, contribute 35% of their yield score, reduced by 3D distance. Selected areas are separated by the chosen radius after priorities are applied. This is a heuristic shortlist; terrain, travel time, and battle duration are not modeled. The spawn diagram shows relative X/Z coordinates, not terrain.

Location labels use the containing location, or the closest named location when none is assigned. Ether-channel yield is represented conservatively as one cylinder, since actual channel yield varies.

[Catalog provenance](tools/catalog-provenance.json) records source-table hashes. [UI provenance](XC3Farmer/wwwroot/ui/provenance.json) records the extracted UI assets. The flat gem silhouettes are SVG/CSS; role icons, rank numerals, selection frames, window borders, and rarity glows come from the supplied game. The farming table confines rarity glows to the bottom quarter of each row, using the atlas's base colors and original alpha gradient without the pale highlight. Item and source-group borders remain visible; monsters sharing a loot table have no internal dividers. The Latin web font is reconstructed from its distance-field atlas.

## Verification

```sh
dotnet run --project tests/XC3Farmer.Checks
dotnet publish XC3Farmer -c Release
```

The package-free checks cover target-only recipes, owned-rank limits, inventory, crafting, backups, repeatable sources, fabricator costs/yields, strict priority ordering, category filtering, farming recommendations, and display grouping. [Planner regression](tests/check-planner.js) checks manual recalculation, category and priority controls, quantity edits, cached plans across tabs and target changes, omission of materials without sources, and backup restore. [Grouped material regression](tests/check-grouped-materials.js) reproduces the Spartan Fennick / Ageshu example, checks shared controls, individual ignores, spawn markers, and lazy table rendering. [Source-control regression](tests/check-source-controls.js) checks fabricator costs, Ignore/Include, persistence, and JSON export/import. These are Playwright functions that use isolated contexts.

[Inventory regression](tests/check-inventory.js) scrolls through every material, verifies alphabetical order and bounded row rendering, and checks editing, source expansion, and filters. [Target color regression](tests/check-target-colors.js) reproduces owned VII / target VII and checks both pickers. These are browser expressions to evaluate in a fresh test session. [Farming table touch regression](tests/check-farm-table-touch.js) checks quantity edits, visible nearby rows, contained horizontal scrolling, and the spawn layout at 320px. Browser checks also cover published offline loading. Run checks against the development URL as well as published output; building Release does not update a running Debug dev server.

## Regenerating assets

Extraction tools and raw data stay under the ignored `Non-Git Resources` directory. Keys and game archives are never included in the app. Tools were inspected and run in Bubblewrap with no network access and read-only input mounts.

The extraction used [hactool](https://github.com/SciresM/hactool), [bdat-toolset 0.6.0](https://github.com/roccodev/bdat-rs), [XC3 hash names](https://xenobladedata.github.io/xb3_hashes.csv), and [xc3_tex 0.23.0](https://github.com/ScanMountGoat/xc3_lib). Archive-layout research came from [XbTool](https://github.com/AlexCSDev/XbTool). Drop-table interpretation was cross-checked against [XC3 Enemy Compendium](https://github.com/roccodev/xc3-enemy-compendium).

Given the extracted tables and decoded UI files already present locally:

```sh
python tools/build_catalog.py
python tools/build_ui_assets.py
```

The catalog converter uses Python's standard library. The optional UI converter uses the locally installed Pillow and fontTools. These are extraction tools, not web-app dependencies.
