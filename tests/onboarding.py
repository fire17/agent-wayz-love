"""Cold profile, no installed wayz, no session directory or user desktop required."""
from concurrent.futures import ThreadPoolExecutor
import json
import os
from pathlib import Path
import subprocess
import sys
import tempfile
import unittest
from unittest.mock import patch

ROOT = Path(__file__).resolve().parents[1]


class FirstUse(unittest.TestCase):
    def setUp(self):
        temp = tempfile.TemporaryDirectory(prefix="Wayz & נסיעה ")
        self.addCleanup(temp.cleanup)
        self.home = Path(temp.name)
        self.env = dict(os.environ, AGENTWAYZ_HOME=temp.name, PYTHONUTF8="1")
        for key in ("CODEX_THREAD_ID","CLAUDE_CODE_SESSION_ID","WAYZ_LAUNCHER"):
            self.env.pop(key,None)
        self.maps = set()
        self.addCleanup(self.shutdown)

    def shutdown(self):
        for mid in self.maps:
            self.call("stop", mid)

    def call(self,*args,text=None,ok=True):
        proc = subprocess.run([sys.executable,"-B","-X","utf8",str(ROOT / "wayz.py"),*args],
                              input=text,encoding="utf-8",capture_output=True,timeout=35,
                              env=self.env,cwd=self.home)
        self.assertEqual(proc.returncode==0,ok,proc.stdout+proc.stderr)
        return proc.stdout if ok else proc.stdout+proc.stderr

    def start(self,*args,text=None,alias="start"):
        data = json.loads(self.call(alias,*args,"--no-open","--json",text=text))
        self.maps.add(data["map"])
        self.assertTrue(data["registered"] and data["server"])
        self.assertFalse(data["visible"])
        return data

    def test_concurrent_registration_and_reconnect(self):
        with ThreadPoolExecutor(max_workers=3) as pool:
            runs = list(pool.map(lambda _:self.start("--stdin",text="בדיקת רישום 🎈"),range(3)))
        self.assertEqual(len({d["url"] for d in runs}),1)
        self.assertEqual(sum(d['created'] for d in runs),1)
        self.assertEqual(sum(d['started'] for d in runs),1)
        mid = runs[0]["map"]
        self.assertEqual(self.call("phrases",mid).count("בדיקת רישום"),1)
        self.assertIn("server offline",self.call("stop",mid)+self.call("check",mid,ok=False))
        self.assertFalse(self.start(mid)["created"])
        self.assertEqual(self.call("phrases",mid).count("בדיקת רישום"),1)
        self.assertIn("start",self.call("check",mid,"--require-view",ok=False))

    def test_milestones_and_new_input(self):
        a = self.start("--request","A private notebook",alias="loveways")
        mid = a["map"]
        key = a["guide"]["stops"][0]["id"]
        self.assertIn(key,a["guide"]["planning"])
        self.assertIn("plan",a["command"])
        self.assertIn("start "+mid,self.call("sync",mid))
        self.assertIn("Replace",self.call("plan",mid,key,"--area","Area","--title","Outcome",
            "--done","Observable test",ok=False))
        result = self.call("plan",mid,key,"--area","Reading","--title","Open notebook","--done","Read a page")
        self.assertIn("draft",result)
        draft = json.loads(self.call("draft",mid,"--json"))
        file = Path(draft["file"])
        self.assertTrue(file.is_relative_to(self.home))
        self.assertIn("nothing written",self.call("rainbow",mid,"check",str(file)))
        self.assertIn("drive "+mid,self.call("rainbow",mid,"import",str(file)))
        self.assertIn("step "+mid,self.call("drive",mid,key))
        self.assertIn("Road Guide",self.call("step",mid,key,"Reading page six"))
        self.call("arrive",mid,key,"Read page six")
        self.assertFalse(json.loads(self.call("rainbow",mid,"gate",ok=False))["ready"])
        for _ in range(2):
            out=self.call("update",mid,"-","--request-id","new",text="Add a full text search.")
            self.assertIn("Rainbow Guide",out)
        self.assertEqual(self.call("phrases",mid).count("full text search"),1)
        self.assertIn("plan",json.loads(self.call("check",mid,"--json"))["command"])
        diagnostics=self.call("diagnose",mid)
        for private in (mid, "notebook", "page six", "127.0.0.1", str(self.home), "navigator"):
            self.assertNotIn(private,diagnostics)
        d=json.loads(diagnostics)
        self.assertIn("listening",d["checkpoints_ms"])
        self.assertIn("guide",d["checkpoints_ms"])
        self.assertEqual(d["last_progress"]["kind"],"arrive")

    def test_aliases_and_isolation(self):
        self.call("start","--stdin",text="   ",ok=False)
        self.call("start","../unsafe",ok=False)
        a = self.start("--session","a","--request","Sketch a map",alias="agentic-ways")
        for alias in ("love-ways","agent-wayz","loveways"):
            self.assertEqual(self.start(a["map"],alias=alias)["url"],a["url"])
        self.call("start","--no-open","--session","a","--request","Other input",ok=False)
        b=self.start("--session","b","--request","Sketch a map")
        self.assertNotEqual(a["map"],b["map"])
        self.call("stop",a["map"])
        self.assertTrue(json.loads(self.call("check",b["map"],"--json"))["server"])
        self.call("pause",b["map"])
        self.call("start",b["map"],"--no-open",ok=False)
        self.assertFalse(json.loads(self.call("check",b["map"],"--json"))["guide"]["active"])
        self.call("plan",b["map"],"r4","--area","Test","--title","Test","--done","Done",ok=False)

    def test_browser_fallback_and_expired_view(self):
        with patch.object(sys,"path",[str(ROOT),*sys.path]):
            from agentwayz import onboarding
        with patch.dict(os.environ,{"BROWSER":sys.executable}), \
                patch("webbrowser.GenericBrowser.open",return_value=False), \
                patch("webbrowser.open",side_effect=AssertionError("opened another profile")):
            self.assertEqual(onboarding.show("unused",{"url":"http://127.0.0.1:1/"},True),"unavailable")
        self.assertFalse(onboarding.fresh({"view":{"visible":True,"at":0}}))


if __name__=="__main__":
    unittest.main(verbosity=2)
