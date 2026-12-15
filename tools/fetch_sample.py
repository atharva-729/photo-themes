"""Download a freely licensed event archive from Wikimedia Commons, with credits.

Walks one or more Commons categories (and their subcategories, a few levels down), keeps JPEG photos under
CC BY, CC BY-SA, CC0 or public domain, and saves each at 1280 px on the long side with its capture time,
camera make and model written back into EXIF (Commons thumbnails drop EXIF; the app reads it for capture time).
Writes <out>/credits.json: file, Commons title, author, licence, licence URL, source page, capture time,
the category it was found in, size.

Default: the Wikimania 2023 (Singapore) conference days, about 2,500 photos:
  python tools/fetch_sample.py                      # -> sample/wikimania2023/
  python tools/fetch_sample.py --list               # count only, download nothing
  python tools/fetch_sample.py --max 1200 --out sample/small "Category:Some event"

Photos stay out of git (sample/ is gitignored); only this script is committed.
Needs: pillow (and truststore on machines whose network re-signs HTTPS). Safe to re-run: files already on disk are kept.
"""
import argparse, io, json, os, re, sys, time, urllib.error, urllib.parse, urllib.request

try:
    import truststore; truststore.inject_into_ssl()   # use the OS certificate store where HTTPS is inspected
except ImportError:
    pass
from PIL import Image

API = "https://commons.wikimedia.org/w/api.php"
UA = {"User-Agent": "photo-themes-sample/1.0 (sample fetcher for an open-source photo grouping prototype)"}
OK = re.compile(r"^(CC BY(-SA)? [0-9.]+( [a-z]+)?|CC0( 1\.0)?|Public domain)$", re.I)
SKIP_CAT = re.compile(r"video|audio|recording|logo|graphic recording|by media type|preparations", re.I)
DEFAULT = ["Category:Wikimania 2023 day 1", "Category:Wikimania 2023 day 2", "Category:Wikimania 2023 day 3",
           "Category:Wikimania 2023 day 4", "Category:Wikimania 2023 food"]
LONG = 1280


def get(url, tries=7):
    for k in range(tries):
        try:
            with urllib.request.urlopen(urllib.request.Request(url, headers=UA), timeout=90) as r:
                data = r.read(); time.sleep(.25); return data
        except (urllib.error.HTTPError, urllib.error.URLError, TimeoutError) as e:
            code = getattr(e, "code", None)
            if (code is not None and code not in (429, 500, 502, 503, 504)) or k == tries - 1: raise
            ra = e.headers.get("Retry-After") if code else None
            time.sleep(float(ra) if ra and ra.isdigit() else 3 * 2 ** k)


def api(**q):
    q.update(action="query", format="json", formatversion=2)
    return json.loads(get(API + "?" + urllib.parse.urlencode(q)))


def members(cat, depth, seen_cats):
    """(file title, category) for every file in cat and its subcategories, depth levels down."""
    if cat in seen_cats: return
    seen_cats.add(cat)
    cont = {}
    while True:
        r = api(list="categorymembers", cmtitle=cat, cmlimit=500, cmtype="file|subcat", **cont)
        for m in r["query"]["categorymembers"]:
            if m["ns"] == 6: yield m["title"], cat
            elif m["ns"] == 14 and depth > 0 and not SKIP_CAT.search(m["title"]):
                yield from members(m["title"], depth - 1, seen_cats)
        if "continue" not in r: break
        cont = {"cmcontinue": r["continue"]["cmcontinue"]}


def strip(html):
    return re.sub(r"\s+", " ", re.sub(r"<[^>]+>", "", html or "")).strip()


def info(titles):
    """imageinfo for up to 50 titles: url, size, mime, licence, author, EXIF capture time and camera."""
    r = api(titles="|".join(titles), prop="imageinfo", iiprop="url|size|mime|extmetadata|metadata", iiurlwidth=LONG,
            iiextmetadatafilter="LicenseShortName|LicenseUrl|Artist|DateTimeOriginal")
    out = {}
    for p in r["query"]["pages"]:
        if "imageinfo" not in p: continue
        ii = p["imageinfo"][0]; em = ii.get("extmetadata", {})
        md = {m["name"]: m["value"] for m in (ii.get("metadata") or []) if isinstance(m.get("value"), (str, int, float))}
        out[p["title"]] = dict(ii=ii, lic=strip(em.get("LicenseShortName", {}).get("value", "")),
                               lic_url=em.get("LicenseUrl", {}).get("value", ""), author=strip(em.get("Artist", {}).get("value", "")),
                               dto=str(md.get("DateTimeOriginal", "")), sub=str(md.get("SubSecTimeOriginal", "")),
                               make=str(md.get("Make", "")).strip(), model=str(md.get("Model", "")).strip())
    return out


def exif_bytes(dto, sub, make, model):
    ex = Image.Exif()
    if make: ex[0x010F] = make
    if model: ex[0x0110] = model
    sub_ifd = ex.get_ifd(0x8769)
    if dto: sub_ifd[0x9003] = dto
    if sub: sub_ifd[0x9291] = sub
    return ex.tobytes()


def main():
    sys.stdout.reconfigure(encoding="utf-8", errors="replace")
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("cats", nargs="*", default=DEFAULT)
    ap.add_argument("--out", default="sample/wikimania2023")
    ap.add_argument("--depth", type=int, default=2)
    ap.add_argument("--max", type=int, default=3000)
    ap.add_argument("--list", action="store_true", help="count what would be fetched, download nothing")
    a = ap.parse_args()

    # the category walk and metadata are kept in <out>/.commons-cache.json, so a re-run starts downloading at once
    cache_path = os.path.join(a.out, ".commons-cache.json")
    cache = json.load(open(cache_path, encoding="utf-8")) if os.path.exists(cache_path) else {}
    if cache.get("cats") == a.cats and cache.get("depth") == a.depth:
        titles, meta = cache["titles"], cache["meta"]
        print(f"{len(titles)} JPEG files (from {cache_path})")
    else:
        cats, titles = set(), {}
        for c in a.cats:
            for t, cat in members(c, a.depth, cats):
                if re.search(r"\.jpe?g$", t, re.I) and t not in titles: titles[t] = cat
        print(f"{len(titles)} JPEG files in {len(cats)} categories", flush=True)
        meta, names = {}, list(titles)
        for i in range(0, len(names), 50):
            meta.update(info(names[i:i + 50]))
            print(f"  metadata {min(i + 50, len(names))}/{len(names)}", end="\r", flush=True)
        print()
        os.makedirs(a.out, exist_ok=True)
        json.dump({"cats": a.cats, "depth": a.depth, "titles": titles, "meta": meta}, open(cache_path, "w", encoding="utf-8"))
    names = list(titles)
    ok = [t for t in names if t in meta and OK.match(meta[t]["lic"]) and meta[t]["ii"].get("mime") == "image/jpeg"]
    bad = {}
    for t in names:
        if t in meta and t not in ok: bad[meta[t]["lic"] or "?"] = bad.get(meta[t]["lic"] or "?", 0) + 1
    print(f"{len(ok)} freely licensed JPEGs; left out by licence or type: {bad or 'none'}")
    # in capture-time order (no time: last), thinned evenly if over --max
    key = lambda t: (0, meta[t]["dto"]) if re.match(r"\d{4}:\d\d:\d\d \d\d:\d\d:\d\d", meta[t]["dto"]) else (1, t)
    ok.sort(key=key)
    if len(ok) > a.max: ok = [ok[int(i * len(ok) / a.max)] for i in range(a.max)]
    kinds = {}
    for t in ok: kinds[titles[t]] = kinds.get(titles[t], 0) + 1
    for c, n in sorted(kinds.items(), key=lambda x: -x[1]): print(f"  {n:5} {c[9:]}")
    if a.list: return

    os.makedirs(a.out, exist_ok=True)
    credits, t0 = [], time.time()
    for i, t in enumerate(ok, 1):
        m = meta[t]; ii = m["ii"]
        name = f"wm{i:04d}.jpg"; path = os.path.join(a.out, name)
        if not os.path.exists(path):
            url = ii.get("thumburl") or ii["url"]
            if ii["height"] > ii["width"] and "thumburl" in ii and ii["width"] > 960:   # portrait: 960 wide, a standard
                url = re.sub(r"/\d+px-", "/960px-", url)                              # thumbnail width (others are refused)
            try:
                im = Image.open(io.BytesIO(get(url))).convert("RGB")
            except Exception as e:
                print(f"\n  skip {t}: {e}"); continue
            if max(im.size) > LONG: im.thumbnail((LONG, LONG), Image.LANCZOS)
            im.save(path, "JPEG", quality=85, optimize=True, exif=exif_bytes(m["dto"], m["sub"], m["make"], m["model"]))
        else:
            im = Image.open(path)
        credits.append({"file": name, "title": t, "author": m["author"] or "unknown", "licence": m["lic"],
                        "licence_url": m["lic_url"], "source": ii.get("descriptionurl", ""), "taken": m["dto"],
                        "camera": " ".join(x for x in (m["make"], m["model"]) if x), "category": titles[t][9:], "size": list(im.size)})
        if i % 25 == 0 or i == len(ok):
            el = time.time() - t0
            print(f"  {i}/{len(ok)}  {el / 60:.1f} min", end="\r", flush=True)
            json.dump(credits, open(os.path.join(a.out, "credits.json"), "w", encoding="utf-8"), indent=1, ensure_ascii=False)
    print(f"\nsaved {len(credits)} photos and credits.json to {a.out}")


if __name__ == "__main__":
    main()
