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
for p in ["ACCESS_FINE_LOCATION", "ACCESS_COARSE_LOCATION", "POST_NOTIFICATIONS", "ACTIVITY_RECOGNITION"]:
    adb("shell", "pm", "grant", PKG, f"android.permission.{p}", check=False)
adb("emu", "geo", "fix", "18.05723", "59.31779", check=False)
adb("shell", "monkey", "-p", PKG, "-c", "android.intent.category.LAUNCHER", "1")
PRIORITY = ["Get started", "Allow and start", "Kom igång", "Tillåt och börja"]
HOME = {"Jag har parkerat", "I've parked", "I\u2019ve parked"}
reached = False
for i in range(45):
    time.sleep(3)
    ts = texts()
    names = [t for t, _, _ in ts]
    print(i, names[:12])
    if any(t in HOME for t in names):
        reached = True
        break
    for want in PRIORITY:
        hit = next((x for x in ts if x[0].startswith(want)), None)
        if hit:
            adb("shell", "input", "tap", str(hit[1]), str(hit[2]))
            break
shot("1-start")
print("startsidan nåddes:", reached)
time.sleep(20)  # kartbilderna
shot("2-karta")
log = adb("logcat", "-d", "-s", "chromium:*", "ReactNativeJS:*", "AndroidRuntime:E", check=False)
open(f"{out}/logcat.txt", "w").write(log)
print("krasch i loggen:", "FATAL EXCEPTION" in log)
sys.exit(0 if reached and "FATAL EXCEPTION" not in log else 1)
