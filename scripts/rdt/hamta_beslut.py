#!/usr/bin/env python3
"""Hämtar de officiella beslutstexterna (Svensk trafikföreskriftssamling) för posterna i stadens ptillaten-data.

  python3 scripts/rdt/hamta_beslut.py ptillaten.json(.gz) beslut/ [max sekunder]

Ett beslut per fil, redan hämtade hoppas över. Kräver pdftotext (poppler). Reserverade platser
(rörelsehindrade, mc …) tas inte med: dem svarar appen redan nej på för vanliga bilar.
"""
import gzip, html, json, os, re, subprocess, sys, time
from concurrent.futures import ThreadPoolExecutor

BAS = "https://rdt.transportstyrelsen.se/rdt/"
SAMTIDIGA = 8

def curl(url):
    for _ in range(3):
        r = subprocess.run(["curl", "-sm", "40", url], capture_output=True)
        if r.returncode == 0 and r.stdout:
            return r.stdout
        time.sleep(2)
    return b""

def hamta(cit, mapp):
    fil = os.path.join(mapp, cit + ".txt")
    if os.path.exists(fil):
        return
    ar, nr = cit.split("-")
    sida = html.unescape(curl(f"{BAS}AF06_View.aspx?BeslutsMyndighetKod=0180&BeslutadAr={ar}&LopNr={nr}").decode("utf-8", "replace"))
    dok = re.search(r"AF06_ViewDocument\.aspx\?ForeskriftId=[0-9a-f-]+", sida)
    if not dok:
        print("saknas:", cit)
        return
    pdf = curl(BAS + dok.group(0) + "&NoNavigation=1")
    if pdf[:4] != b"%PDF":
        print("ingen pdf:", cit)
        return
    txt = subprocess.run(["pdftotext", "-layout", "-", "-"], input=pdf, capture_output=True).stdout.decode("utf-8", "replace")
    rubrik = re.search(r"(Stockholms kommuns? lokala[^<;]*)", sida)
    with open(fil, "w", encoding="utf-8") as f:
        f.write((rubrik.group(1).strip() if rubrik else "?") + "\n" + txt)

if __name__ == "__main__":
    oppna = gzip.open if sys.argv[1].endswith(".gz") else open
    with oppna(sys.argv[1]) as f:
        poster = json.load(f)["features"]
    mapp, slut = sys.argv[2], time.time() + float(sys.argv[3] if len(sys.argv) > 3 else 1e9)
    os.makedirs(mapp, exist_ok=True)
    cits = sorted({p["properties"]["CITATION"].split()[1] for p in poster if not (p["properties"].get("VF_PLATS_TYP") or "").startswith("Reserverad")})
    with ThreadPoolExecutor(SAMTIDIGA) as ex:
        list(ex.map(lambda c: hamta(c, mapp) if time.time() < slut else None, cits))
    print(sum(os.path.exists(os.path.join(mapp, c + ".txt")) for c in cits), "av", len(cits), "beslut finns i", mapp)
