"""
Curated 24-track real SFX library:
  - 01-06: Freesound CC0 real bamboo sticks, chopsticks, bamboo chimes (NEW)
  - 07-12: Mixkit real wood knocks / clicks (KEPT — includes boss picks 07 drop & 10 shake!)
  - 13-18: Freesound CC0 real parchment scroll unroll, unfurling paper, old book pages (NEW)
  - 19-24: Freesound CC0 real meditation bell, Tibetan singing bowls, temple gong (NEW)
"""

import json
import os
import time
import urllib.request

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
OUT_DIR = os.path.join(ROOT, "public", "audio", "audition")
os.makedirs(OUT_DIR, exist_ok=True)

HEADERS = {
    "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36",
}

KEEP_FILES = {
    "07_wood_hard_hit.mp3",
    "08_tribal_dry_drum.mp3",
    "09_hand_tribal_drum.mp3",
    "10_twig_breaking.mp3",
    "11_wooden_scrap.mp3",
    "12_soft_click.mp3",
}

TRACKS = [
    # 01-06: NEW Freesound CC0 Bamboo / Chopsticks shake candidates
    ("01", "01_falling_bamboo.mp3", "散落天然竹签", "Falling Bamboo", "shake", "Freesound CC0", "https://cdn.freesound.org/previews/326/326299_2794435-hq.mp3"),
    ("02", "02_bamboo_hit.mp3", "干竹清脆撞击", "Bamboo hit", "shake", "Freesound CC0", "https://cdn.freesound.org/previews/386/386888_3094998-hq.mp3"),
    ("03", "03_chopsticks_clack.mp3", "竹筷抓取轻碰", "chopsticks.wav", "shake", "Freesound CC0", "https://cdn.freesound.org/previews/345/345003_6079560-hq.mp3"),
    ("04", "04_drawer_chopsticks.mp3", "匣内竹筷哗啦", "Drawer, chopsticks.wav", "shake", "Freesound CC0", "https://cdn.freesound.org/previews/561/561037_5600420-hq.mp3"),
    ("05", "05_bamboo_hollow.mp3", "天然竹筒轻晃", "bamboo.wav", "shake", "Freesound CC0", "https://cdn.freesound.org/previews/67/67046_261599-hq.mp3"),
    ("06", "06_bamboo_chimes.mp3", "竹管木质轻碰", "bamboo wind chimes.wav", "shake", "Freesound CC0", "https://cdn.freesound.org/previews/587/587294_2305630-hq.mp3"),
    # 07-12: KEPT Mixkit wood knock / click candidates (boss picks 07 & 10)
    ("07", "07_wood_hard_hit.mp3", "实木清脆敲击（已选落签）", "Wood hard hit", "drop", "Mixkit", "https://assets.mixkit.co/active_storage/sfx/2182/2182-preview.mp3"),
    ("08", "08_tribal_dry_drum.mp3", "干木清脆轻敲", "Tribal dry drum", "drop", "Mixkit", "https://assets.mixkit.co/active_storage/sfx/558/558-preview.mp3"),
    ("09", "09_hand_tribal_drum.mp3", "浑厚手拍木响", "Hand tribal drum", "drop", "Mixkit", "https://assets.mixkit.co/active_storage/sfx/562/562-preview.mp3"),
    ("10", "10_twig_breaking.mp3", "细枝干竹脆响（已选摇签）", "Twig breaking", "drop", "Mixkit", "https://assets.mixkit.co/active_storage/sfx/2945/2945-preview.mp3"),
    ("11", "11_wooden_scrap.mp3", "木质轻刮擦声", "Creaky wooden scrap", "drop", "Mixkit", "https://assets.mixkit.co/active_storage/sfx/3157/3157-preview.mp3"),
    ("12", "12_soft_click.mp3", "轻巧点选脆响", "Typewriter soft click", "drop", "Mixkit", "https://assets.mixkit.co/active_storage/sfx/1125/1125-preview.mp3"),
    # 13-18: NEW Freesound CC0 Parchment / Scroll / Book candidates
    ("13", "13_parchment_unroll.mp3", "古卷轴缓缓展开", "Parchment - Unroll", "scroll", "Freesound CC0", "https://cdn.freesound.org/previews/753/753282_13973196-hq.mp3"),
    ("14", "14_unfurling_paper.mp3", "纸卷舒展轻响", "Unfurling Paper.m4a", "scroll", "Freesound CC0", "https://cdn.freesound.org/previews/522/522185_9088543-hq.mp3"),
    ("15", "15_scroll_open.mp3", "传统竹纸展卷", "Scroll.wav", "scroll", "Freesound CC0", "https://cdn.freesound.org/previews/185/185051_3050308-hq.mp3"),
    ("16", "16_heavy_parchment.mp3", "厚实古宣纸摩擦", "Old Heavy Parchment.wav", "scroll", "Freesound CC0", "https://cdn.freesound.org/previews/112/112579_1046667-hq.mp3"),
    ("17", "17_paper_flip.mp3", "单页宣纸轻翻", "Paper_Flip_01", "scroll", "Freesound CC0", "https://cdn.freesound.org/previews/615/615337_13649160-hq.mp3"),
    ("18", "18_book_pages.mp3", "线装古籍翻页", "book_pages.flac", "scroll", "Freesound CC0", "https://cdn.freesound.org/previews/458/458887_1089681-hq.mp3"),
    # 19-24: NEW Freesound CC0 Zen Meditation Bell / Tibetan Singing Bowls / Temple Gong
    ("19", "19_meditation_bell.mp3", "净音禅修冥想钟", "bell-meditation_cleaned.wav", "chime", "Freesound CC0", "https://cdn.freesound.org/previews/140/140128_2545754-hq.mp3"),
    ("20", "20_tibetan_bowl_1.mp3", "藏式铜颂钵 · 柔韵", "TIBETAN BOWL - 1", "chime", "Freesound CC0", "https://cdn.freesound.org/previews/518/518705_8031303-hq.mp3"),
    ("21", "21_tibetan_bowl_3.mp3", "藏式铜颂钵 · 清鸣", "TIBETAN BOWL - 3", "chime", "Freesound CC0", "https://cdn.freesound.org/previews/518/518703_8031303-hq.mp3"),
    ("22", "22_tibetan_bowl_5.mp3", "藏式铜颂钵 · 深沉", "TIBETAN BOWL - 5", "chime", "Freesound CC0", "https://cdn.freesound.org/previews/518/518706_8031303-hq.mp3"),
    ("23", "23_bowl_bell_bb5.mp3", "钵盂清越泛音", "Bowl Bell — Bb5", "chime", "Freesound CC0", "https://cdn.freesound.org/previews/857/857905_15636277-hq.mp3"),
    ("24", "24_temple_gong.mp3", "古刹深邃铜磬", "gong 9w.wav", "chime", "Freesound CC0", "https://cdn.freesound.org/previews/685/685425_3797507-hq.mp3"),
]

CATEGORY_LABELS = {
    "shake": "摇筒洗签候选",
    "drop": "落案敲击 / 拨签候选",
    "scroll": "宣纸展卷 / 翻簿候选",
    "chime": "禅意古磬 / 颂钵候选",
}


def try_download(url, dst):
    for candidate in (url, url.replace("-hq.mp3", "-lq.mp3")):
        try:
            req = urllib.request.Request(candidate, headers=HEADERS)
            with urllib.request.urlopen(req, timeout=25) as r:
                data = r.read()
            if len(data) > 2048:
                with open(dst, "wb") as f:
                    f.write(data)
                return len(data), candidate
        except Exception as e:
            print(f"  [retry/err] {candidate}: {e}")
    return 0, url


def main():
    # Remove replaced old files (categories 1, 3, 4) while keeping 07-12 untouched
    new_names = {t[1] for t in TRACKS}
    for f in os.listdir(OUT_DIR):
        if f.endswith(".mp3") and f not in KEEP_FILES and f not in new_names:
            try:
                os.remove(os.path.join(OUT_DIR, f))
                print(f"[removed old] {f}")
            except Exception:
                pass

    manifest = []
    ok_count = 0
    for num, filename, label_zh, label_en, cat, source, url in TRACKS:
        dst = os.path.join(OUT_DIR, filename)
        size = 0
        if os.path.exists(dst) and os.path.getsize(dst) > 2048:
            size = os.path.getsize(dst)
            print(f"[kept/cached] {num} {filename} ({size//1024} KB)")
            ok_count += 1
        else:
            size, used = try_download(url, dst)
            if size > 2048:
                print(f"[ok] {num} {filename} ({size//1024} KB) <- {source}")
                ok_count += 1
            else:
                print(f"[FAILED] {num} {filename}")
            time.sleep(0.2)

        if size > 2048:
            manifest.append({
                "id": num,
                "file": filename,
                "url": f"./audio/audition/{filename}",
                "title": label_zh,
                "enTitle": label_en,
                "category": cat,
                "categoryLabel": CATEGORY_LABELS[cat],
                "source": source,
                "sizeKB": round(size / 1024, 1)
            })

    mpath = os.path.join(OUT_DIR, "manifest.json")
    with open(mpath, "w", encoding="utf-8") as f:
        json.dump(manifest, f, ensure_ascii=False, indent=2)
    print(f"Ready: {ok_count}/{len(TRACKS)} real SFX. Manifest saved to {mpath}")


if __name__ == "__main__":
    main()
