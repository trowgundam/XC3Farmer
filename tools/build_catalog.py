#!/usr/bin/env python3
"""Normalize locally extracted XC3 BDAT JSON. No game keys or archives enter the app.

Input: bdat-toolset 0.6, extract -u -s --hashes hashes.txt, one folder per archive.
Usage: python tools/build_catalog.py [path/to/tables]
"""
from pathlib import Path
from collections import defaultdict
import csv, hashlib, json, math, re, sys

ROOT = Path(__file__).resolve().parents[1]
TABLES = Path(sys.argv[1]) if len(sys.argv) > 1 else ROOT / 'Non-Git Resources/tables'
HASHES = ROOT / 'Non-Git Resources/tools/xb3_hashes.csv'
known = {name: int(h, 16) for h, name, *rest in csv.reader(HASHES.open())}
def hashed(value):
    if isinstance(value, int): return value
    return int(value[1:-1], 16) if value.startswith('<') else known[value]

tables, provenance = {}, {}
for archive in ['update', 'dlc1', 'dlc2', 'dlc3', 'dlc4']:
    for path in sorted((TABLES / archive).rglob('*.json')):
        rel = path.relative_to(TABLES / archive)
        if len(rel.parts) > 2 and rel.parts[0] != 'gb': continue
        tables[path.stem] = json.loads(path.read_text())['rows']
        provenance[path.stem] = {'archive': archive, 'path': str(rel), 'sha256': hashlib.sha256(path.read_bytes()).hexdigest()}
indexes = {name: {r['$id']: r for r in rows} for name, rows in tables.items()}
def row(table, ident): return indexes.get(table, {}).get(ident, {})
def text(table, ident): return row(table, ident).get('name', '').replace('\n', ' ')
def clean(s): return re.sub(r'\s+', ' ', s).strip()

def postgame_requirement(ident):
    """Keep sources available after the main story and completed side quests.

    NextPremise continues at the following row. Requiring every branch to be
    eligible is conservative for mixed AND/OR groups. Unsupported flag/gimmick
    conditions are omitted rather than guessed to be permanent unlocks.
    """
    notes = []
    if not ident: return True, ''
    for _ in range(64):
        cond = row('FLD_ConditionList', ident)
        if not cond: return False, ''
        kind = cond['ConditionType']
        if kind == 2:
            rule = row('FLD_ConditionScenario', cond['Condition'])
            if not rule['ScenarioMin'] <= 1571 <= rule['ScenarioMax']: return False, ''
            if rule['NotScenarioMax'] and rule['NotScenarioMin'] <= 1571 <= rule['NotScenarioMax']: return False, ''
            if rule['ScenarioMin'] > 0: notes.append('Story area unlocked')
        elif kind == 3:
            rule = row('FLD_ConditionQuest', cond['Condition'])
            for prefix in ['', 'Not']:
                for slot in [1, 2]:
                    quest = rule[f'{prefix}QuestFlag{slot}']
                    if not quest: continue
                    if rule[f'{prefix}IsQuestList{slot}'] != 1: return False, ''
                    matches = rule[f'{prefix}QuestFlagMin{slot}'] <= 2 <= rule[f'{prefix}QuestFlagMax{slot}']
                    if matches == bool(prefix): return False, ''
                    if not prefix and rule[f'QuestFlagMin{slot}'] >= 2:
                        name = text('msg_qst_task', row('QST_List', quest)['QuestTitle'])
                        notes.append(name + ' completed')
        elif kind == 5:
            notes.append('Time/weather conditions')
        else:
            return False, ''
        if not cond['NextPremise']: return True, ' · '.join(dict.fromkeys(notes))
        ident += 1
    return False, ''

gems, required = [], set()
roles = {**dict.fromkeys(range(1, 6), 'Universal'), **dict.fromkeys(range(6, 11), 'Attacker'), **dict.fromkeys(range(11, 16), 'Defender'), **dict.fromkeys(range(16, 21), 'Healer')}
for g in tables['ITM_Gem']:
    # Craft2 contains Future Redeemed recipes. Craft is the main-game recipe.
    c = row('BTL_GemCraft', g['Craft'])
    ingredients = [{'itemId': c[f'ItemID{i}'], 'quantity': c[f'ItemNum{i}']} for i in range(1, 7) if c[f'ItemID{i}'] and c[f'ItemNum{i}']]
    if c['NeedEther']: ingredients.append({'itemId': 6001, 'quantity': c['NeedEther']})
    required.update(i['itemId'] for i in ingredients)
    e = row('BTL_Enhance', g['Enhance'])
    caption = text('msg_btl_enhance_cap', e['Caption'])
    for i in (1, 2):
        caption = re.sub(r'\[ML:EnhanceParam paramtype=' + str(i) + r'\s*\]', f"{e[f'Param{i}']:g}", caption)
    assert '[ML:' not in caption, caption
    name = text('msg_item_gem', g['Name'])
    gems.append({'id': g['$id'], 'family': g['Category'], 'name': name.rsplit(' ', 1)[0], 'rank': g['GemLv'], 'role': roles[g['Category']], 'effect': clean(caption), 'ingredients': ingredients})
assert len(gems) == 200 and len({g['id'] for g in gems}) == 200
assert sorted(g['rank'] for g in gems if g['family'] == 1) == list(range(1, 11))
items = []
for ident in sorted(required):
    table, msg = ('ITM_Cylinder', 'msg_item_cylinder') if ident == 6001 else ('ITM_Collection', 'msg_item_collection')
    r = row(table, ident)
    name = text(msg, r['Name'])
    assert name and ident < 16000
    kind = 'Ether' if ident == 6001 else 'Gemstone' if ident in [3245, 3246, 3247] else 'Monster' if r['ID'].startswith('ITM_ENEMY_') else 'Collectible'
    items.append({'id': ident, 'name': name, 'rarity': r['Rarity'], 'kind': kind})

# Build main-game map and location dictionaries. Challenge and FR maps are excluded.
regions, prefixes = {}, {}
for m in tables['SYS_MapList']:
    if m['$id'] not in [18, 19, 20, 21, 22, 23, 24, 25, 26, 27, 28, 29, 51]: continue
    name = text('msg_location_name', m['Name'])
    if not name: continue
    regions[m['$id']] = name
    prefixes[m['$id']] = row('RSC_MapFile', m['ResourceId'])['DefaultBdatPrefix']
locations = {}
for prefix in sorted(set(prefixes.values())):
    for loc in tables.get(prefix + '_GMK_Location', []):
        locations[hashed(loc['ID'])] = text('msg_location_name', loc['LocationName'])
gimmicks = tables.get('SYS_GimmickLocation_dlc04', tables['SYS_GimmickLocation'])
landmarks = defaultdict(list)
for g in gimmicks:
    if g['MapID'] in regions and g['GimmickType'] == 'Location':
        name = locations.get(g['<6C50B44E>'])
        if name: landmarks[g['MapID']].append((name, g['X'], g['Y'], g['Z']))
def position(g):
    near = sorted(landmarks[g['MapID']], key=lambda l: (l[1]-g['X'])**2 + (l[2]-g['Y'])**2 + (l[3]-g['Z'])**2)
    loc = locations.get(hashed(g['LocationID']), '')
    return {'mapId': g['MapID'], 'region': regions[g['MapID']], 'location': loc or (near[0][0] if near else regions[g['MapID']]), 'nearestLocation': near[0][0] if near else '', 'x': round(g['X'], 2), 'y': round(g['Y'], 2), 'z': round(g['Z'], 2)}

pops, collections, ether = {}, {}, {}
for prefix in sorted(set(prefixes.values())):
    for name, dest in [('EnemyPop', pops), ('Collection', collections), ('EtherPoint', ether)]:
        for g in tables.get(prefix + '_GMK_' + name, []): dest[hashed(g['ID'])] = g
family_drops = defaultdict(list)
for d in tables['BTL_EnemyDrop_Material']: family_drops[d['EnFamily']].append(d)
# All weights, including items not needed for gems, stay in each denominator.
def drops_for(enemy, level):
    p = row('152F4D70', enemy['<C6717CFE>'])
    if not p or p['FlagNoReward']: return []
    battle = row('BTL_Enemy', enemy['IdBattleEnemy'])
    family = battle.get('EnemyFamily')
    level += p['DropLvRev']
    candidates = [d for d in family_drops[family] if d['LvMin'] <= level <= d['LvMax'] and d['Param'] > 0]
    total = sum(d['Param'] for d in candidates)
    weights = defaultdict(int)
    for d in candidates: weights[d['ItemID']] += d['Param']
    drops = []
    low, high = p['MaterialDropNumMin'], p['MaterialDropNumMax']
    trigger = p['MaterialDropProb'] / 1000
    if total and high >= low and trigger:
        for item, weight in weights.items():
            if item not in required: continue
            share = weight / total
            chance = trigger * sum(1 - (1-share)**n for n in range(low, high+1)) / (high-low+1)
            expected = trigger * (low+high)/2 * share
            drops.append({'itemId': item, 'rollChance': round(share, 6), 'chance': round(chance, 6), 'expected': round(expected, 6), 'triggerChance': trigger, 'rollsMin': low, 'rollsMax': high, 'conditional': False, 'firstKillOnly': False})
    appoint = row('BTL_EnemyDrop_Appoint', p['<791E2B72>'])
    for i in range(1, 9):
        if appoint.get(f'ItemID{i}') not in required or not appoint.get(f'DropProb{i}'): continue
        prob = appoint[f'DropProb{i}'] / 1000
        drops.append({'itemId': appoint[f'ItemID{i}'], 'rollChance': prob, 'chance': prob, 'expected': prob, 'triggerChance': 1, 'rollsMin': 1, 'rollsMax': 1, 'conditional': bool(appoint[f'Conditon{i}']), 'firstKillOnly': bool(appoint[f'FirstNamed{i}'])})
    if enemy.get('IdDropPrecious') in required:
        drops.append({'itemId': enemy['IdDropPrecious'], 'rollChance': 1, 'chance': 1, 'expected': 1, 'triggerChance': 1, 'rollsMin': 1, 'rollsMax': 1, 'conditional': True, 'firstKillOnly': False})
    return drops

# Fold duplicate spawns into one source variant. Keep every coordinate for clustering.
sources, source_keys = [], {}
for g in gimmicks:
    if g['MapID'] not in regions: continue
    gid = g['<6C50B44E>']
    if g['GimmickType'] == 'Enemy':
        pop = pops.get(gid)
        if not pop or pop['LegionFlg']: continue
        for slot in range(1, 7):
            enemy = row('FLD_EnemyData', pop[f'EnemyID{slot}'])
            if not enemy or enemy['FlgNoTarget'] or enemy['FlgNoDead'] or pop[f'PopCount{slot}'] == 0 or pop[f'PopRate{slot}'] == 0: continue
            name = text('msg_enemy_name', enemy['MsgName'])
            if not name: continue
            minimum = enemy['Level'] + pop[f'LvCorrection{slot}']
            maximum = minimum + enemy['LevPlus']
            variants = defaultdict(list)
            for level in range(minimum, maximum+1):
                drops = drops_for(enemy, level)
                if drops: variants[json.dumps(drops, sort_keys=True)].append(level)
            for serialized, levels in variants.items():
                key = (enemy['$id'], g['MapID'], serialized, min(levels), bool(pop[f'Elite{slot}']))
                if key not in source_keys:
                    source = {'id': len(sources)+1, 'enemyId': enemy['$id'], 'name': name, 'kind': 'Enemy', 'level': min(levels), 'levelMax': max(levels), 'unique': enemy['CatMain'] == 2, 'elite': bool(pop[f'Elite{slot}']), 'repeatable': enemy['CatMain'] != 1, 'drops': json.loads(serialized), 'positions': []}
                    source_keys[key] = source; sources.append(source)
                pos = position(g) | {'conditional': bool(pop['Condition']), 'conditionId': pop['Condition'], 'count': pop[f'PopCount{slot}']}
                if pos not in source_keys[key]['positions']: source_keys[key]['positions'].append(pos)
    elif g['GimmickType'] in ['Collection', 'EtherPoint']:
        is_ether = g['GimmickType'] == 'EtherPoint'
        pop = (ether if is_ether else collections).get(gid)
        if not pop: continue
        drops = []
        if is_ether:
            drops = [{'itemId': 6001, 'rollChance': 1, 'chance': 1, 'expected': 1, 'triggerChance': 1, 'rollsMin': 1, 'rollsMax': 1, 'conditional': False, 'firstKillOnly': False}]
        else:
            weights = defaultdict(int)
            for i in range(1,11): weights[pop[f'ItemId{i}']] += pop[f'ItemRate{i}']
            total = sum(weights.values())
            low, high = pop['ItemCountMin'], pop['ItemCountMax']
            for item, weight in weights.items():
                if item not in required or not weight or not total: continue
                share = weight/total
                drops.append({'itemId': item, 'rollChance': round(share,6), 'chance': round(sum(1-(1-share)**n for n in range(low,high+1))/(high-low+1),6), 'expected': round(share*(low+high)/2,6), 'triggerChance': 1, 'rollsMin': low, 'rollsMax': high, 'conditional': False, 'firstKillOnly': False})
        if not drops: continue
        key = ('gather', gid, g['MapID'])
        if key not in source_keys:
            source = {'id': len(sources)+1, 'enemyId': 0, 'name': 'Ether channel' if is_ether else 'Collectible cluster', 'kind': 'Ether' if is_ether else 'Collection', 'level': 0, 'levelMax': 0, 'unique': False, 'elite': False, 'repeatable': True, 'drops': drops, 'positions': []}
            source_keys[key] = source; sources.append(source)
        source_keys[key]['positions'].append(position(g) | {'conditional': bool(pop.get('Condition')), 'conditionId': pop.get('Condition',0), 'count': 1})

# Fabricator definitions point to a run of output rows, terminated by the next
# definition's start. Empty header rows are not rolls. Enabled rows form one pool;
# all item weights, including non-recipe items, participate in its denominator.
# Keep one source per machine. Combining mutually exclusive output tables would
# otherwise invent shared drops and overstate the farming recommendation.
plants = tables['6EDF0096']
starts = sorted({p['Item'] for p in plants} | {len(tables['7729B35C']) + 1})
spot_names = {hashed(r['ID']): text('msg_comspot_name', r['SpotName']) for r in tables['GMK_ComSpot']}
spots = [(g, spot_names.get(g['<6C50B44E>'], '')) for g in gimmicks if g['GimmickType'] == 'CommunicationSpot']
fabricator_count = 0
for plant in plants:
    g = next((g for g in gimmicks if g['MapID'] in regions and g['GimmickType'] == 'Event' and g['<6C50B44E>'] == hashed(plant['ID'])), None)
    if not g: continue  # Test definition and tutorial alias have no separate machine.
    end = next(start for start in starts if start > plant['Item'])
    output = [r for r in tables['7729B35C'] if plant['Item'] <= r['$id'] < end and any(r[f'ItemRate{i}'] for i in range(1, 11))]
    weights = defaultdict(int)
    for output_row in output:
        eligible, _ = postgame_requirement(output_row['Condition'])
        if not eligible: continue
        for i in range(1, 11):
            if output_row[f'ItemId{i}']: weights[output_row[f'ItemId{i}']] += output_row[f'ItemRate{i}']
    total = sum(weights.values())
    assert total, plant
    low, high = plant['ItemCountMin'], plant['ItemCountMax']
    drops = []
    for item in sorted(required & weights.keys()):
        share = weights[item] / total
        if not share: continue
        drops.append({'itemId': item, 'rollChance': round(share, 6),
                      'chance': round(sum(1-(1-share)**n for n in range(low,high+1))/(high-low+1), 6),
                      'expected': round(share*(low+high)/2, 6), 'triggerChance': 1,
                      'rollsMin': low, 'rollsMax': high, 'conditional': False, 'firstKillOnly': False})
    assert drops, plant
    nearby = sorted(((s, name) for s, name in spots if s['MapID'] == g['MapID'] and 'Ferronis Hulk' in name),
                    key=lambda pair: sum((pair[0][axis]-g[axis])**2 for axis in ['X', 'Y', 'Z']))
    hulk = nearby[0][1] if nearby and sum((nearby[0][0][axis]-g[axis])**2 for axis in ['X','Y','Z']) < 100**2 else ''
    pos = position(g) | {'conditional': True, 'conditionId': 0, 'count': 1}
    name = hulk or pos['nearestLocation']
    pos['location'] = name
    sources.append({'id': len(sources)+1, 'enemyId': 0, 'name': name + ' fabricator', 'kind': 'Fabricator',
                    'level': 0, 'levelMax': 0, 'unique': False, 'elite': False, 'repeatable': True,
                    'goldCost': plant['Cylinder'], 'requirements': 'Hulk rebooted' if hulk else 'Prison refurbishment level 1',
                    'drops': drops, 'positions': [pos]})
    fabricator_count += 1
assert fabricator_count == 9, fabricator_count

# The app lists repeatable farming sources only, including in material details.
# Keep recipe ingredients even when their only resolved source is a one-time drop.
sources = [s for s in sources if s['repeatable']]
excluded_condition_positions = 0
for source in sources:
    source['drops'] = [d for d in source['drops'] if not d['conditional'] and not d['firstKillOnly'] and d['expected'] > 0]
    if source['kind'] == 'Fabricator': continue
    positions = []
    for pos in source['positions']:
        eligible, requirement = postgame_requirement(pos['conditionId'])
        if eligible:
            pos['requirements'] = requirement
            pos['conditional'] = bool(requirement)
            positions.append(pos)
        else:
            excluded_condition_positions += 1
    source['positions'] = positions
sources = [s for s in sources if s['drops'] and s['positions']]

# Only ship items used by main-game recipes and their relevant farming sources.
found = {d['itemId'] for s in sources for d in s['drops']}
missing = [i for i in items if i['id'] not in found]
# Main-game recipes must agree across every supplied version containing them.
recipe_conflicts = []
base_recipes = {r['$id']: r for r in json.loads((TABLES/'update/btl/BTL_GemCraft.json').read_text())['rows']}
for g in gems:
    old, new = base_recipes[g['id']-12000], row('BTL_GemCraft',g['id']-12000)
    for key in ['NeedEther']+[f'Item{part}{i}' for i in range(1,7) for part in ['ID','Num']]:
        if old[key] != new[key]: recipe_conflicts.append((g['id'],key,old[key],new[key]))
assert not recipe_conflicts, recipe_conflicts
catalog = {'schemaVersion': 1, 'source': 'Supplied Switch dump, update v655360 and DLC 1-4. Main-game recipes only.', 'gems': gems, 'items': items, 'sources': sources}
dest=ROOT/'XC3Farmer/wwwroot/data/catalog.json';dest.write_text(json.dumps(catalog,separators=(',',':'))+'\n')
manifest={'schemaVersion':1,'gemRanks':len(gems),'gemFamilies':20,'items':len(items),'farmingSources':len(sources),'fabricators':fabricator_count,'postgameScenario':1571,'excludedUnverifiedOrTemporaryPositions':excluded_condition_positions,'positions':sum(len(s['positions']) for s in sources),'missingSourceItems':missing,'recipeConflicts':recipe_conflicts,'catalogSha256':hashlib.sha256(dest.read_bytes()).hexdigest(),'tables':{n:p for n,p in provenance.items() if n in ['ITM_Gem','BTL_GemCraft','ITM_Collection','ITM_Cylinder','BTL_Enhance','FLD_EnemyData','BTL_Enemy','152F4D70','BTL_EnemyDrop_Material','BTL_EnemyDrop_Appoint','SYS_GimmickLocation_dlc04','SYS_MapList','6EDF0096','7729B35C','GMK_ComSpot','FLD_ConditionList','FLD_ConditionScenario','FLD_ConditionQuest','msg_comspot_name']}}
(ROOT/'tools/catalog-provenance.json').write_text(json.dumps(manifest,indent=2)+'\n')
print(json.dumps({k:v for k,v in manifest.items() if k!='tables'},indent=2))
