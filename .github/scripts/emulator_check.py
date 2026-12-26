"""Kör den riktiga APK:n i en Android-emulator, tar sig förbi introt och tar en skärmbild av kartan.
Användning (inne i emulatorn): python3 emulator_check.py app.apk outdir"""
import os, re, subprocess, sys, time, xml.etree.ElementTree as ET

apk, out = sys.argv[1], sys.argv[2]
os.makedirs(out, exist_ok=True)
PKG = "app.wisepark"

def adb(*a, check=True, text=True):
    r = subprocess.run(["adb", *a], capture_output=True, text=text)
    if check and r.returncode: print("adb fel:", a, r.stderr[:300])
    return r.stdout

def texts():
    adb("shell", "uiautomator", "dump", "/sdcard/ui.xml", check=False)
    x = adb("shell", "cat", "/sdcard/ui.xml", check=False)
    try: root = ET.fromstring(x[x.index("<"):])
    except Exception: return []
    res = []
    for n in root.iter("node"):
        t = (n.get("text") or n.get("content-desc") or "").strip()
        m = re.match(r"\[(\d+),(\d+)\]\[(\d+),(\d+)\]", n.get("bounds") or "")
        if t and m:
            x1, y1, x2, y2 = map(int, m.groups())
            res.append((t, (x1 + x2) // 2, (y1 + y2) // 2))
    return res

def shot(name):
    with open(f"{out}/{name}.png", "wb") as f:
        f.write(subprocess.run(["adb", "exec-out", "screencap", "-p"], capture_output=True).stdout)

print(adb("install", "-r", apk))
for p in ["ACCESS_FINE_LOCATION", "ACCESS_COARSE_LOCATION", "ACCESS_BACKGROUND_LOCATION", "POST_NOTIFICATIONS", "ACTIVITY_RECOGNITION", "BLUETOOTH_CONNECT"]:
    adb("shell", "pm", "grant", PKG, f"android.permission.{p}", check=False)
adb("emu", "geo", "fix", "18.05723", "59.31779", check=False)
adb("shell", "monkey", "-p", PKG, "-c", "android.intent.category.LAUNCHER", "1")
# "Do it later" hoppar över bilfrågan i introt: ingen text skrivs, så skärmen kan inte fastna (förut skrevs regnumret om och om igen).
PRIORITY = ["Open the map", "Öppna kartan", "Do it later", "Gör det senare", "Get started", "Allow and start", "Kom igång", "Tillåt och börja", "I don't have one yet", "Jag har ingen ännu", "Continue", "Fortsätt", "Done", "Klar", "Skip", "Hoppa över", "Allow", "Tillåt", "Save", "Spara", "Next", "Nästa"]
HOME = {"Jag har parkerat", "I've parked", "I\u2019ve parked"}
reached = False
for i in range(45):
    time.sleep(3)
    ts = texts()
    names = [t for t, _, _ in ts]
    print(i, names[:14])
    if any(t in HOME for t in names):
        reached = True
        break
    for want in PRIORITY:
        hit = next((x for x in ts if x[0] == want or (len(want) > 8 and x[0].startswith(want))), None)
        if hit:
            adb("shell", "input", "tap", str(hit[1]), str(hit[2]))
            break
    else:
        # Ingen knapp syns: knappen ligger troligen under skärmkanten (bilsteget är högt). Skrolla upp och försök igen.
        # Skärmen i emulatorn är liten (t.ex. 320x640): räkna swipen från den riktiga storleken, inte från en fast telefon.
        m = re.search(r"(\d+)x(\d+)", adb("shell", "wm", "size", check=False))
        W, H = (int(m.group(1)), int(m.group(2))) if m else (320, 640)
        adb("shell", "input", "swipe", str(W // 2), str(int(H * 0.8)), str(W // 2), str(int(H * 0.2)), "300", check=False)
shot("1-start")
print("startsidan nåddes:", reached)
time.sleep(20)  # kartbilderna
shot("2-karta")
log = adb("logcat", "-d", "-s", "chromium:*", "ReactNativeJS:*", "AndroidRuntime:E", check=False)
open(f"{out}/logcat.txt", "w").write(log)
print("krasch i loggen:", "FATAL EXCEPTION" in log)
try:
    from PIL import Image
except ImportError:
    subprocess.run([sys.executable, "-m", "pip", "install", "-q", "pillow"])
    from PIL import Image
im = Image.open(f"{out}/2-karta.png").convert("RGB")
w, h = im.size
region = im.crop((0, int(h * 0.08), w, int(h * 0.55)))  # kartan ovanför panelen
cols = region.getcolors(maxcolors=1 << 20) or []
total = sum(c for c, _ in cols)
top = sorted(cols, reverse=True)[:5]
print("kartområde: %d olika färger, vanligaste %s" % (len(cols), [(round(c / total * 100), rgb) for c, rgb in top]))
# En riktig OSM-karta har många färger (vägar, hus, grönt, vatten). En tom/felkarta har nästan bara en enda färg.
map_ok = len(cols) > 300 and top[0][0] / total < 0.8
print("kartan ritas med innehåll:", map_ok)
import base64, io
small = im.resize((w * 2 // 3, h * 2 // 3))
buf = io.BytesIO(); small.save(buf, "JPEG", quality=55)
print("SKARMBILD_B64_START"); print(base64.b64encode(buf.getvalue()).decode()); print("SKARMBILD_B64_END")
errs = [l for l in log.splitlines() if re.search(r"ERR_|net::|Failed to load|CORS|403|401|API key", l)]
print("nätverksfel i WebView-loggen:", len(errs))
for l in errs[:8]: print("  ", l[:200])
sys.exit(0 if reached and map_ok and "FATAL EXCEPTION" not in log else 1)
