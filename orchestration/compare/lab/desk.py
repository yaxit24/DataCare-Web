"""Desktop DataCareNext driver (pywinauto UIA backend) for the Win(2) comparison lab.

Usage (run with C:\\Users\\DELL\\datacare-lab\\venv\\Scripts\\python.exe):
  desk.py acquire | release | holder      desktop GUI lock; set env LANE=C1..C8 first. keys/click need the lock.
  desk.py windows                         list DataCare top-level windows
  desk.py shot <name>                     screenshot the main DataCare window -> evidence/desktop/<name>.png
  desk.py tree [depth]                    dump the control tree (auto_id = the C# field name in the desktop source)
  desk.py keys "<keys>"                   send pywinauto keys to the desktop, e.g. "{F5}", "ABC{ENTER}", "%{F4}"
  desk.py click <auto_id>                 click a control by auto_id
  desk.py get <auto_id>                   print a control's value/text

The desktop is ONE shared window: always `acquire` before a desktop scenario and `release` right after it.
The MSFlexGrid grids may not expose cells; read saved rows from SQL Server (sql-desktop.ps1) instead.
"""
import os
import sys
import time
import ctypes
from ctypes import wintypes

import mss
import mss.tools
from pywinauto import Application, Desktop
from pywinauto.keyboard import send_keys

LAB = r"C:\Users\DELL\datacare-lab"
EV = os.path.join(LAB, "evidence", "desktop")
LOCK = os.path.join(LAB, "desk.lock")
STALE = 25 * 60  # an untouched lock older than 25 minutes counts as abandoned
os.makedirs(EV, exist_ok=True)


def _exe(pid):
    h = ctypes.windll.kernel32.OpenProcess(0x1000, False, pid)
    buf = ctypes.create_unicode_buffer(512)
    n = wintypes.DWORD(512)
    ctypes.windll.kernel32.QueryFullProcessImageNameW(h, 0, buf, ctypes.byref(n))
    ctypes.windll.kernel32.CloseHandle(h)
    return buf.value.lower()


def wins():
    out = []
    for w in Desktop(backend="uia").windows():
        try:
            if "datacarenexts" in _exe(w.process_id()):
                out.append(w)
        except Exception:
            pass
    return out


def top():
    ws = wins()
    if not ws:
        sys.exit("no DataCare window is open")
    main = [w for w in ws if w.window_text() != "Login Form"]
    return (main or ws)[0]


def spec():
    w = top()
    return Application(backend="uia").connect(process=w.process_id()).window(handle=w.handle)


def holder():
    try:
        lane, ts = open(LOCK).read().split("|")
        return None if time.time() - float(ts) > STALE else lane
    except Exception:
        return None


def need_lock():
    lane = os.environ.get("LANE")
    if not lane or holder() != lane:
        sys.exit(f"desktop lock held by {holder()!r}, you are {lane!r}: run `desk.py acquire` with LANE set")
    open(LOCK, "w").write(f"{lane}|{time.time()}")  # refresh the lease


def shot(name):
    w = top()
    w.set_focus()
    time.sleep(0.4)
    r = w.rectangle()
    with mss.MSS() as s:
        img = s.grab({"left": max(r.left, 0), "top": max(r.top, 0), "width": r.width(), "height": r.height()})
        p = os.path.join(EV, name + ".png")
        mss.tools.to_png(img.rgb, img.size, output=p)
    print(p)


def main():
    cmd = sys.argv[1] if len(sys.argv) > 1 else "help"
    if cmd == "tree" and (len(sys.argv) < 3 or int(sys.argv[2]) > 4):
        sys.exit("tree depth must be 1-4: a full UIA dump of the desktop exhausted memory on this 8 GB laptop (C5)")
    if cmd in ("keys", "nkeys", "click"):
        need_lock()
    if cmd == "acquire":
        lane = os.environ.get("LANE") or sys.exit("set env LANE first")
        while holder() not in (None, lane):
            print(f"waiting: desktop held by {holder()}", flush=True)
            time.sleep(20)
        open(LOCK, "w").write(f"{lane}|{time.time()}")
        print(f"acquired by {lane}")
    elif cmd == "release":
        if holder() == os.environ.get("LANE"):
            os.remove(LOCK)
            print("released")
        else:
            print(f"not held by you (holder {holder()!r})")
    elif cmd == "holder":
        print(holder())
    elif cmd == "windows":
        for w in wins():
            print(repr(w.window_text()), w.rectangle(), w.process_id())
    elif cmd == "shot":
        shot(sys.argv[2])
    elif cmd == "tree":
        spec().print_control_identifiers(depth=int(sys.argv[2]) if len(sys.argv) > 2 else 3)
    elif cmd == "keys":
        top().set_focus()
        time.sleep(0.3)
        send_keys(sys.argv[2], with_spaces=True, pause=0.05)
        time.sleep(0.8)
    elif cmd == "nkeys":
        # keys to whatever has focus now (a desktop MsgBox/dialog) without re-focusing the main window
        send_keys(sys.argv[2], with_spaces=True, pause=0.05)
        time.sleep(0.8)
    elif cmd == "click":
        spec().child_window(auto_id=sys.argv[2]).click_input()
        time.sleep(0.8)
    elif cmd == "get":
        c = spec().child_window(auto_id=sys.argv[2]).wrapper_object()
        try:
            print(c.get_value())
        except Exception:
            print(c.window_text())
    else:
        print(__doc__)


if __name__ == "__main__":
    main()
