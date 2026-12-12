"""Build app/seed.js from exercises.py + history.txt.
Usage: python3 build_seed.py
"""
import json, re, sys, datetime as dt
from pathlib import Path

HERE = Path(__file__).parent
sys.path.insert(0, str(HERE))
from exercises import EXERCISES, GOALS, CALI, WARM_CONFIG, WARM_ORDER  # noqa

LAST_DATE = dt.date(2026, 12, 3)  # newest session in the log
GAP_CYCLE = [1, 2, 1, 3]          # ~4 sessions / week, upper+lower pairs

DEFAULT_DAYS = {"upper": ["upper"], "lower": ["lower"], "core": ["upper", "lower"],
                "cardio": ["cardio"], "mobility": ["light"]}
ALL_DAYS = ["upper", "lower", "cali", "full", "cardio", "light"]
EXTRA_DAYS = {"bike_sprints": ALL_DAYS, "run_sprints": ALL_DAYS,
              "double_unders": ["lower"], "sled_push": ["lower"], "squat_hold": ["lower", "upper"],
              "wgs": ["upper", "lower"], "thoracic_stretch": ["upper"], "hip_90_90": ["lower"],
              "calf_stretch": ["lower"], "hip_flexor_stretch": ["lower"], "farmers_carry": ["cardio"],
              "skin_the_cat": ["full"], "handstand": ["full"], "muscle_ups": ["full"],
              "bb_hip_thrust": ["full"], "cossack_squat": ["light", "full"]}


def build_exercises():
    out, ids = [], set()
    for (eid, name, pl, region, role, pattern, metric, remind, warm, note) in EXERCISES:
        assert eid not in ids, eid
        ids.add(eid)
        days = list(DEFAULT_DAYS[region])
        for d in EXTRA_DAYS.get(eid, []):
            if d not in days:
                days.append(d)
        tags = ["calisthenics"] if eid in CALI else []
        if eid in CALI and "cali" not in days and role != "warmup":
            days.append("cali")
        out.append({"id": eid, "name": name, "pl": pl, "region": region, "role": role, "tags": tags,
                     "pattern": pattern, "metric": metric, "remindDays": remind,
                     "warmupFor": warm, "dayTypes": days, "note": note, "active": True,
                     "reviewed": False})
    for e in out:
        e.update(WARM_CONFIG.get(e["id"], {}))
        for t, lst in WARM_ORDER.items():
            assert e["id"] in ids
            if e["id"] in lst and t not in e["warmupFor"]:
                e["warmupFor"].append(t)
    return out, ids


UNIT = {"kg": "kg", "k": "kg", "b": "lb", "lb": "lb"}
W_RE = re.compile(r"^(bw|\d+(?:\.\d+)?)\s*(kg|k|lb|b)?\s*/\s*(.*)$|^(\d+(?:\.\d+)?)\s*(kg|k|lb|b)\s*x\s*(.*)$", re.I)


def parse_reps(spec):
    spec = spec.strip()
    if spec == "":
        return [None]
    m = re.match(r"^(\d+(?:\.\d+)?)\s*\((\d+)\)$", spec) or re.match(r"^(\d+(?:\.\d+)?)\s*x\s*(\d+)$", spec)
    if m:
        return [float(m.group(1))] * int(m.group(2))
    if "," in spec:
        return [float(x) for x in spec.split(",") if x.strip()]
    if re.match(r"^\d+(?:\.\d+)?$", spec):
        return [float(spec)]
    raise ValueError(spec)


def num(x):
    return None if x is None else (int(x) if float(x).is_integer() else x)


def parse_sets(raw, metric="reps"):
    raw = raw.strip()
    if raw.startswith("!") or raw == "":
        return []
    if raw == "✔":
        return [{"done": True}]
    units = re.findall(r"\d\s*(kg|k|lb|b)\b", raw)
    default_unit = UNIT[units[-1].lower()] if units else None
    sets = []
    for seg in re.split(r"\s*[-—]\s*", raw):
        seg = seg.strip()
        m = re.match(r"^x\s*(\d+)$", seg)
        if m:
            n = int(m.group(1))  # "x3" = 3 rounds, or 3 sets with reps not logged
            sets.extend([{"r": n}] if metric == "rounds" else [{"r": None} for _ in range(n)])
            continue
        m = re.match(r"^(\d+(?:\.\d+)?)\s*(kg|k|lb|b)$", seg, re.I)
        if m:  # weight with no reps logged
            sets.append({"w": num(float(m.group(1))), "u": UNIT[m.group(2).lower()], "r": None})
            continue
        m = W_RE.match(seg)
        if m:
            g = m.groups()[:3] if m.group(1) else m.groups()[3:]
            w = 0 if g[0].lower() == "bw" else float(g[0])
            u = UNIT[g[1].lower()] if g[1] else (None if w == 0 else default_unit)
            for r in parse_reps(g[2]):
                sets.append({"w": num(w), "u": u, "r": num(r)})
        else:
            for r in parse_reps(seg):
                sets.append({"r": num(r)})
    return sets


METRIC = {e[0]: e[6] for e in EXERCISES}


def build_sessions(ids):
    sessions, cur = [], None
    for line in (HERE / "history.txt").read_text(encoding="utf-8").splitlines():
        line = line.strip()
        if not line or line.startswith("#"):
            continue
        if line.startswith("=="):
            typ, _, note = line[2:].partition("|")
            cur = {"type": typ.strip(), "notes": note.strip(), "entries": []}
            sessions.append(cur)
            continue
        ex, _, rest = line.partition(":")
        ex = ex.strip()
        if ex not in ids:
            raise SystemExit(f"Unknown exercise id: {ex}")
        sets_raw, _, note = rest.partition("//")
        try:
            sets = parse_sets(sets_raw, METRIC[ex])
        except ValueError as e:
            raise SystemExit(f"Can't parse '{sets_raw}' ({ex}): {e}")
        cur["entries"].append({"exId": ex, "sets": sets, "raw": sets_raw.strip().lstrip("! ").strip(),
                               "note": note.strip()})
    # dates: newest first
    d = LAST_DATE
    for i, s in enumerate(sessions):
        if i == 1:
            d -= dt.timedelta(days=1)
        elif i > 1:
            d -= dt.timedelta(days=GAP_CYCLE[(i - 2) % len(GAP_CYCLE)])
        s["date"] = d.isoformat()
        s["id"] = f"imp{len(sessions) - i:03d}"
        s["imported"] = True
        s["estimated"] = i > 1  # first two dates confirmed by user
        if s["notes"].startswith("Yesterday") or s["notes"] == "Dec 2":
            s["notes"] = ""
    sessions.reverse()  # store oldest first
    return sessions


def main():
    exercises, ids = build_exercises()
    assert CALI <= ids, CALI - ids
    for g in GOALS:
        for e in g["exIds"]:
            assert e in ids, e
    sessions = build_sessions(ids)
    goals = [dict(g, active=True) for g in GOALS]
    no_history = "--no-history" in sys.argv
    seed = {"seedVersion": 8, "warmOrder": WARM_ORDER, "exercises": exercises, "sessions": [] if no_history else sessions, "goals": goals}
    # Always also write a one-time "starting data" backup file (app → More → Restore from backup)
    dist = HERE.parent / "dist"; dist.mkdir(exist_ok=True)
    start = {"app": "forma", "exportedAt": "2026-12-04T00:00:00Z",
             "data": {"seedVersion": 8, "exercises": exercises, "sessions": sessions, "goals": goals,
                      "settings": {"unit": "kg", "lastBackup": None, "warmOrder": WARM_ORDER}, "plan": None}}
    (dist / "forma-starting-data.json").write_text(json.dumps(start, ensure_ascii=False), encoding="utf-8")
    out = HERE.parent / "seed.js"
    out.write_text("// Generated by tools/build_seed.py\nwindow.SEED = " +
                   json.dumps(seed, ensure_ascii=False, indent=0) + ";\n", encoding="utf-8")
    n_entries = sum(len(s["entries"]) for s in sessions)
    print(f"{len(exercises)} exercises, {len(sessions)} sessions, {n_entries} entries"
          + (" (history NOT bundled in seed.js — use dist/forma-starting-data.json)" if no_history else ""))
    print("date range:", sessions[0]["date"], "→", sessions[-1]["date"])
    used = {e["exId"] for s in sessions for e in s["entries"]}
    print("exercises never logged:", len(ids - used))


if __name__ == "__main__":
    main()
