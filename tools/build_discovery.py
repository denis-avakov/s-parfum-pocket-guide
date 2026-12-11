"""Generate discovery.json from Le Decanteur's Kaggle Fragrantica Perfumes v3 ZIP.

Requires Python 3 and NumPy. Run offline_release.py after refreshing the index.
Only factual labels, identifiers and derived product matches are shipped.
"""
import json
import re
import sys
import zipfile
from collections import Counter, defaultdict
from pathlib import Path

import numpy as np

APP = Path(__file__).resolve().parents[1]
GENDERS = {"female": "w", "male": "m", "unisex": "u"}


def records(archive):
    with archive.open('perfumes.jsonl') as source:
        for line in source:
            yield json.loads(line)


def features(row):
    accords = {a["name"]: a["strength"] / 100 for a in row["accords"] if a["strength"]}
    notes = {}
    pyramid = row["notes"]
    for layer in [pyramid["flat"], *(pyramid.get("tiered") or {}).values()]:
        for note in layer:
            # Zero votes do not imply that a listed ingredient is absent.
            weight = 0.4 + 0.6 * (note.get("weight") or 0) / 100
            notes[note["slug"]] = max(weight, notes.get(note["slug"], 0))
    return accords, notes


def matrix(vectors, columns):
    result = np.zeros((len(vectors), len(columns)), dtype=np.float32)
    for i, vector in enumerate(vectors):
        norm = sum(weight * weight for weight in vector.values()) ** 0.5
        if not norm:
            continue
        for key, weight in vector.items():
            if key in columns:
                result[i, columns[key]] = weight / norm
    return result


class Profiles:
    """Compare a batch with the small set of originals sold by S Parfum."""
    def __init__(self, originals):
        self.features = []
        for vectors in zip(*(features(row) for row in originals)):
            columns = {key: i for i, key in enumerate(sorted(set().union(*vectors)))}
            self.features.append((columns, matrix(vectors, columns).T))

    def similarity(self, batch):
        vectors = zip(*(features(row) for row in batch))
        accord, note = [matrix(group, keys) @ ref for group, (keys, ref) in zip(vectors, self.features)]
        # Ignore weak coincidences from a single common ingredient.
        score = 0.72 * accord + 0.28 * note
        score[(accord < 0.48) & (note < 0.60)] = 0
        return score


def votes(row):
    for entry in row["similar"]["reminds_me_of"]:
        if entry["up_votes"] > entry["down_votes"]:
            yield entry["id"]


def recommend(row, by_id, reverse, scores, candidates):
    ident = row["id"]
    if ident in by_id:
        return [[code, "exact"] for code in by_id[ident]]
    gender = GENDERS[row["gender"]]
    result = []
    used = set()
    nearest = [candidates[i] for i in np.argsort(-scores) if scores[i] >= 0.43]
    for reason, source in [('vote', list(votes(row))), ('reverse', reverse.get(ident, [])),
                           ('profile', nearest)]:
        for same_gender in (True, False):
            for target in source:
                if target not in by_id or target in used:
                    continue
                code = by_id[target][0]
                if (gender == code[-1]) != same_gender:
                    continue
                if gender != 'u' and code[-1] not in (gender, 'u'):
                    continue
                result.append([code, reason])
                used.add(target)
                if len(result) == 3:
                    return result
    return result


def build(archive):
    products = json.loads((APP / "catalog.json").read_text())
    by_id = defaultdict(list)
    for row in products:
        if row.get("profile"):
            ident = int(re.search(r'-(\d+)\.html$', row["profile"]["url"])[1])
            by_id[ident].append(row["code"])
    originals = {row["id"]: row for row in records(archive) if row["id"] in by_id}
    print('Local originals:', len(by_id), 'outside snapshot:', by_id.keys() - originals.keys(), flush=True)
    candidates = list(originals)
    profiles = Profiles(originals.values())
    reverse = defaultdict(list)
    for ident, original in originals.items():
        for other in votes(original):
            reverse[other].append(ident)
    brands, output, choices = {}, [], {}
    counts = Counter()

    def process(batch):
        for row, scores in zip(batch, profiles.similarity(batch)):
            brand = brands.setdefault(row["brand"], len(brands))
            gender = GENDERS[row["gender"]]
            matches = recommend(row, by_id, reverse, scores, candidates)
            counts[matches[0][1] if matches else 'empty'] += 1
            links = [choices.setdefault(tuple(pair), len(choices)) for pair in matches]
            data = [row['id'], brand, row['name'], row['year'] or 0, gender, links]
            output.append((row['people'] or 0, data))

    batch = []
    for row in records(archive):
        batch.append(row)
        if len(batch) == 1024:
            process(batch)
            batch.clear()
    if batch:
        process(batch)
    output.sort(key=lambda pair: -pair[0])
    rows = [data for _, data in output]
    if len({r[0] for r in rows}) != len(rows):
        raise ValueError('Duplicate perfume identifiers')
    print(len(rows), len(brands), counts)
    index = {'source': 'https://www.kaggle.com/datasets/ledecanteur/fragrantica-perfumes/versions/3',
             'credit': 'Le Decanteur, Fragrantica Perfumes, v3. Adapted for S Parfum: searchable names and ranked matches.',
             'license': 'https://creativecommons.org/licenses/by-nc-sa/4.0/',
             'brands': list(brands), 'choices': list(choices), 'rows': rows}
    tmp = APP / 'discovery.tmp'
    tmp.write_text(json.dumps(index, ensure_ascii=False, separators=(',', ':'), allow_nan=False))
    tmp.replace(APP / 'discovery.json')


if __name__ == '__main__':
    with zipfile.ZipFile(sys.argv[1]) as archive:
        build(archive)
