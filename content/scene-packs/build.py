#!/usr/bin/env python3
"""シーンパックのソース（src/*.txt の簡易記法）から正式なシーンパックJSONを生成する。

使い方: python3 content/scene-packs/build.py
  -> content/scene-packs/packs/*.json と content/scene-packs/CATALOG.md を出力
記法は content/scene-packs/README.md を参照。
"""
import json, re, sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent
SRC, OUT = ROOT / "src", ROOT / "packs"
TURNS = {"beginner": 12, "elementary": 16, "intermediate": 20, "advanced": 24}
ID_RE = re.compile(r"^[a-z0-9][a-z0-9._-]{2,63}$")
COND_RE = re.compile(r"^[a-z][a-z0-9_]{1,63}$")
UNSAFE = re.compile(r"<\s*(script|iframe|object|embed|style)|javascript:|on\w+\s*=", re.I)
VARIATION = ("Variation rule: use variantSeed to pick ONE twist below (at most two) and to vary names, prices, times "
             "and availability a little each session. Introduce the twist naturally mid-conversation. Never contradict what the learner already said.")

errors = []
def err(where, msg): errors.append(f"{where}: {msg}")


def parse_phrase(line, where):
    parts = [x.strip() for x in line.split(" | ")]
    while len(parts) < 5: parts.append("")
    intent, ja, en, alts, note = parts[:5]
    if not (intent and ja and en): err(where, f"phrase needs intent|ja|en: {line}")
    p = {"intent": intent, "sourceText": ja, "targetText": en}
    if alts: p["alternatives"] = [a.strip() for a in alts.split(" / ") if a.strip()]
    if note: p["usageNote"] = note
    return p


def load_libs():
    libs, cur = {}, None
    for n, raw in enumerate((SRC / "_libs.txt").read_text(encoding="utf-8").splitlines(), 1):
        line = raw.strip()
        if not line or line.startswith("#"): continue
        if line.startswith("@lib "): cur = line[5:].strip(); libs[cur] = []; continue
        if line.startswith("p:"): libs[cur].append(parse_phrase(line[2:].strip(), f"_libs.txt:{n}"))
    return libs


def parse_file(path, libs):
    meta, scenes, sc = {}, [], None
    for n, raw in enumerate(path.read_text(encoding="utf-8").splitlines(), 1):
        where = f"{path.name}:{n}"
        line = raw.strip()
        if not line or (line.startswith("#") and not line.startswith("## ")): continue
        if line.startswith("@"):
            k, _, v = line[1:].partition(" "); meta[k] = v.strip(); continue
        if line.startswith("## "):
            sc = {"id": line[3:].strip(), "facts": [], "twists": [], "conds": [], "phrases": [], "libs": None, "where": where}
            scenes.append(sc); continue
        key, _, val = line.partition(":")
        val = val.strip()
        if sc is None: err(where, "content before first scene"); continue
        if key == "fact": sc["facts"].append(val)
        elif key == "twist": sc["twists"].append(val)
        elif key == "cond":
            cid, _, desc = val.partition(" | ")
            sc["conds"].append({"id": cid.strip().lstrip("*"), "description": desc.strip(), "required": cid.strip().startswith("*")})
        elif key == "p": sc["phrases"].append(parse_phrase(val, where))
        elif key == "libs": sc["libs"] = [x.strip() for x in val.split(",") if x.strip()]
        elif key in ("title", "goal", "end", "level", "role", "turns"): sc[key] = val
        else: err(where, f"unknown key {key}")
    return meta, scenes


def build_scene(sc, meta, libs):
    sid, where = sc["id"], sc["where"]
    if not ID_RE.match(sid) or len(sid) > 56: err(where, f"bad scenarioId {sid}")
    level, _, minutes = sc.get("level", "").partition(" | ")
    level = level.strip()
    if level not in TURNS: err(where, f"bad level {level}")
    rname, rstyle, rdesc = (sc.get("role", "") + " | | ").split(" | ")[:3]
    prefix = meta.get("prefix", "")
    title = f"【{prefix}】{sc.get('title','')}" if prefix else sc.get("title", "")
    facts = list(sc["facts"])
    if sc["twists"]:
        facts.append(VARIATION)
        facts += [f"Twist {i+1}: {t}" for i, t in enumerate(sc["twists"])]
    if len(facts) > 20: err(where, f"{sid}: facts {len(facts)} > 20")
    phrases, tags = [], [t.strip() for t in meta.get("tags", "").split(",") if t.strip()]
    for i, p in enumerate(sc["phrases"], 1):
        phrases.append({"phraseId": f"{sid}-{i:02d}", **p, "audioText": p["targetText"], "tags": tags + ["core"]})
    for lib in (sc["libs"] if sc["libs"] is not None else ["repair"]):
        if lib not in libs: err(where, f"unknown lib {lib}"); continue
        for i, p in enumerate(libs[lib], 1):
            phrases.append({"phraseId": f"{sid}-{lib}{i}", **p, "audioText": p["targetText"], "tags": tags + [lib]})
    for c in sc["conds"]:
        if not COND_RE.match(c["id"]): err(where, f"bad cond id {c['id']}")
    if not any(c["required"] for c in sc["conds"]): err(where, f"{sid}: no required condition")
    return {
        "scenarioId": sid, "title": title, "category": meta["category"], "level": level,
        "estimatedMinutes": int(minutes or 6), "goal": sc.get("goal", ""),
        "aiRole": {"name": rname.strip(), "description": rdesc.strip(), "languageStyle": rstyle.strip() or "polite", "accent": meta.get("accent", "en-US")},
        "facts": facts, "successConditions": sc["conds"],
        "conversationRules": {"varyWording": True, "adaptToUserAnswer": True, "maxTurns": int(sc.get("turns") or TURNS.get(level, 16)),
                              "correctionTiming": "after_session", "allowHints": True, "endCondition": sc.get("end", "")},
        "phrases": phrases,
    }


def check_lengths(pack, name):
    lim = {"title": 120, "goal": 500, "endCondition": 500, "description": 300, "sourceText": 300, "targetText": 300, "usageNote": 500, "audioText": 300, "intent": 80, "name": 80}
    def walk(v, path):
        if isinstance(v, dict):
            for k, x in v.items():
                if isinstance(x, str):
                    m = lim.get(k)
                    if k == "description" and path.endswith("aiRole"): m = 500
                    if path == "" and k == "description": m = 1000
                    if m and len(x) > m: err(name, f"{path}.{k} too long ({len(x)}>{m})")
                    if not x and k not in ("accent",): err(name, f"{path}.{k} empty")
                walk(x, f"{path}.{k}")
        elif isinstance(v, list):
            for i, x in enumerate(v):
                if isinstance(x, str) and len(x) > 300: err(name, f"{path}[{i}] too long ({len(x)})")
                walk(x, f"{path}[{i}]")
        elif isinstance(v, str) and UNSAFE.search(v): err(name, f"{path} unsafe text: {v[:60]}")
    walk(pack, "")


def main():
    libs = load_libs()
    OUT.mkdir(exist_ok=True)
    catalog, total, seen = [], {"travel": 0, "daily": 0}, set()
    for path in sorted(SRC.glob("[0-9]*.txt")):
        meta, scenes = parse_file(path, libs)
        built = [build_scene(s, meta, libs) for s in scenes]
        for s in built:
            if s["scenarioId"] in seen: err(path.name, f"duplicate scenarioId {s['scenarioId']}")
            seen.add(s["scenarioId"])
            if len(s["phrases"]) > 200: err(path.name, f"{s['scenarioId']} phrases > 200")
        if not 1 <= len(built) <= 100: err(path.name, f"scenarios {len(built)} out of 1..100")
        pack = {"schemaVersion": "1.0", "packId": meta["pack"], "version": meta["version"], "language": "en-US", "supportLanguage": "ja-JP",
                "title": meta["title"], "description": meta.get("desc", ""), "author": "Kotovira Scene Library", "createdAt": "2026-12-09T00:00:00Z",
                "scenarios": built}
        check_lengths(pack, path.name)
        text = json.dumps(pack, ensure_ascii=False, indent=2) + "\n"
        if len(text.encode()) > 1_048_576: err(path.name, "pack exceeds 1MB")
        (OUT / f"{meta['pack']}.json").write_text(text, encoding="utf-8")
        total[meta["category"]] = total.get(meta["category"], 0) + len(built)
        catalog.append(f"\n## {meta['title']}（`{meta['pack']}` v{meta['version']}・{len(built)}シーン・{len(text.encode())//1024}KB）\n")
        catalog.append("| # | シーン | レベル | 分 | 成功条件 | フレーズ | 変化 |\n|---|---|---|---|---|---|---|")
        for i, s in enumerate(built, 1):
            tw = sum(1 for f in s["facts"] if f.startswith("Twist "))
            catalog.append(f"| {i} | {s['title']} | {s['level']} | {s['estimatedMinutes']} | {len(s['successConditions'])} | {len(s['phrases'])} | {tw} |")
    head = [f"# Kotovira シーンライブラリ一覧\n\n旅行 {total.get('travel',0)} シーン、日常 {total.get('daily',0)} シーン、合計 {sum(total.values())} シーン。\n`python3 content/scene-packs/build.py` で自動生成。"]
    (ROOT / "CATALOG.md").write_text("\n".join(head + catalog) + "\n", encoding="utf-8")
    if errors:
        print("\n".join(errors[:60])); print(f"{len(errors)} error(s)"); sys.exit(1)
    print(f"OK travel={total.get('travel',0)} daily={total.get('daily',0)} total={sum(total.values())}")


if __name__ == "__main__":
    main()
