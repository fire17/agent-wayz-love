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

    def test_windows_listener_lock_does_not_start_another_server(self):
        with patch.object(sys,"path",[str(ROOT),*sys.path]):
            from agentwayz import onboarding
        mid = "own-0123456789abcdefabcd"
        record = {"instance":"same", "url":"http://127.0.0.1:8123/#streets/live/"+mid}
        with patch.object(onboarding.sys,"platform","win32"), \
                patch.object(onboarding,"home",return_value=self.home), \
                patch.object(onboarding,"serial",return_value=onboarding.contextlib.nullcontext()), \
                patch.object(onboarding.time,"sleep") as sleep, \
                patch.object(onboarding,"detached") as launch, \
                patch.object(onboarding.http.client,"HTTPConnection") as connection, \
                patch.object(Path,"read_text") as read:
            response = connection.return_value.getresponse.return_value
            response.status = 200
            response.read.return_value = json.dumps(dict(instance="same",map=mid,view={}))
            read.side_effect = [PermissionError(), PermissionError(), json.dumps(record)]
            status, started = onboarding.connect(mid)
            self.assertFalse(started)
            self.assertEqual(status["instance"],"same")
            self.assertEqual(sleep.call_count,2)
            read.side_effect = PermissionError("private filename")
            with self.assertRaisesRegex(onboarding.board.Refused,"locked or inaccessible"):
                onboarding.connect(mid)
            self.assertLess(sum(c.args[0] for c in sleep.call_args_list),.5)
            launch.assert_not_called()
            read.side_effect = FileNotFoundError()
            self.assertIsNone(onboarding.probe(mid))

    def test_transient_preview_retry_is_bounded(self):
        with patch.object(sys,"path",[str(ROOT),*sys.path]):
            from agentwayz import onboarding
        with patch.object(onboarding, "home",return_value=self.home), \
                patch.object(onboarding,"detached") as launch, patch.object(onboarding,"mark") as mark:
            launch.return_value.poll.return_value = 36
            result, warning = onboarding.capture("test",{"url":"test URL"})
            self.assertIsNone(result)
            self.assertIn("live frame",warning)
            self.assertEqual(launch.call_count,2)
            self.assertEqual([c.args[1] for c in mark.call_args_list],["snapshot_retry","snapshot_failed"])

    def test_failed_preview_is_specific_and_content_free(self):
        a = self.start("--request","Private request")
        mid = a["map"]
        self.env["PLAYWRIGHT_CORE"] = str(self.home/"private-library-missing")
        result = json.loads(self.call("snapshot",mid,"--web","--json",ok=False))
        self.assertIn("snapshot library",result["warning"])
        self.assertFalse(result["snapshot"] or result["visible"])
        self.assertTrue(result["server"])
        d = self.call("diagnose",mid)
        self.assertNotIn("private-library",d)
        self.assertNotIn("Private request",d)
        stages = json.loads(d)["checkpoints_ms"]
        self.assertNotIn("snapshot_retry",stages)
        self.assertEqual(stages["snapshot_failed"]["phase"],"snapshot library")

    def test_multiple_outcomes_keep_the_original_words(self):
        a = self.start("--stdin", text="Show the train arrival time.\nLet me pin a station.")
        mid = a["map"]
        key = a["guide"]["stops"][0]["id"]
        self.assertIn("Split independent outcomes",a["next"])
        ops = [dict(op="area",id="train",title="Train information"),
               {"op":"change","id":key,"in":"train","title":"Show arrival time","said":[1],"done":"Matches timetable"},
               {"op":"place","id":"pin","in":"train","title":"Pin a station","said":[2],"done":"Survives relaunch"}]
        self.call("op",mid,"-",text="".join(json.dumps(o)+"\n" for o in ops))
        g = json.loads(self.call("check",mid,"--json"))["guide"]
        self.assertEqual([p["refs"] for p in g["stops"]],[[1],[2]])
        self.assertEqual(g["uncovered"],0)
        draft = json.loads(self.call("draft",mid,"--json"))
        self.assertIn("nothing written",self.call("rainbow",mid,"check",draft["file"]))
        goal = json.loads(Path(draft["file"]).read_text(encoding="utf8"))["batches"][0]["items"]
        self.assertEqual([i["refs"] for i in goal],[["P1"],["P2"]])
        self.assertTrue(all(i["scores"]==[None]*3 for i in goal))

    def test_browser_fallback_and_expired_view(self):
        with patch.object(sys,"path",[str(ROOT),*sys.path]):
            from agentwayz import onboarding
        with patch.dict(os.environ,{"BROWSER":sys.executable}), \
                patch.object(onboarding, "detached") as start, \
                patch("webbrowser.open",side_effect=AssertionError("opened another profile")):
            running = {"url":"http://127.0.0.1:1/"}
            start.return_value.wait.return_value = 2
            self.assertEqual(onboarding.show("unused",running,True),"unavailable")
            start.assert_called_once_with([sys.executable,running["url"]])
            start.return_value.wait.side_effect = subprocess.TimeoutExpired("browser",.2)
            self.assertEqual(onboarding.show("unused",running,True),"requested")
        self.assertFalse(onboarding.fresh({"view":{"visible":True,"at":0}}))


if __name__=="__main__":
    unittest.main(verbosity=2)
