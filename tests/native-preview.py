"""Black-box tests of the optional Love tools, no user's journal or browser."""
import hashlib
import json
import os
from pathlib import Path
import subprocess
import sys
import tempfile
import unittest
from unittest.mock import patch

ROOT = Path(__file__).resolve().parents[1]
RENDER = ROOT / "native" / "bin" / ("wayz-render.exe" if os.name=="nt" else "wayz-render")


class Preview(unittest.TestCase):
    def test_default_visible_handler(self):
        with patch.object(sys,"path",[str(ROOT),*sys.path]):
            from agentwayz import onboarding as app
        with patch.dict(os.environ,{"BROWSER":"","CHROME":"not-a-default"}), \
                patch.object(app.sys,"platform","darwin"), patch.object(app.subprocess,"run") as opened:
            opened.return_value.returncode=0
            url = "http://127.0.0.1:1/"
            self.assertEqual(app.show("test",{"url":url},True),"requested")
            self.assertEqual(opened.call_args.args[0],["/usr/bin/open",url])
        with patch.dict(os.environ,{"BROWSER":"","CHROME":"not-a-default"}), \
                patch.object(app.sys,"platform","win32"), patch.object(app.os,"name","nt"), \
                patch.object(app.os,"startfile",create=True) as start:
            self.assertEqual(app.show("test",{"url":url},True),"requested")
            start.assert_called_once_with(url)

    def test_direct_read_does_not_replace_last_frame_on_error(self):
        with tempfile.TemporaryDirectory() as tmp:
            journal = Path(tmp)/"route.jsonl"
            image = Path(tmp)/"result.png"
            journal.write_bytes((ROOT/"native/example.route").read_bytes())
            env=dict(os.environ,PATH=os.environ.get("SystemRoot","")+"/System32" if os.name=="nt" else "")
            def run(*more):
                return subprocess.run([RENDER,journal,image,*more],capture_output=True,timeout=10,env=env)
            self.assertEqual(run().stdout.strip(),b"10")
            data = image.read_bytes()
            self.assertEqual(data[:8],b"\x89PNG\r\n\x1a\n")
            self.assertEqual(run("absent").returncode,5)
            self.assertEqual(data,image.read_bytes())
            self.assertEqual(run("pins").returncode,0)
            focused=image.read_bytes()
            self.assertNotEqual(data,focused)
            with journal.open("ab") as f:
                f.write(b'{"n":11,')
            self.assertEqual(run().returncode,4)
            self.assertEqual(focused,image.read_bytes())

    def test_headless_edits_then_offline(self):
        with tempfile.TemporaryDirectory(prefix="Map & רכבת ") as tmp:
            env=dict(os.environ,AGENTWAYZ_HOME=tmp,PLAYWRIGHT_CORE="disabled-for-test",BROWSER="missing-browser")
            def cli(*args,stdin=None,rc=0):
                r=subprocess.run([sys.executable,"-X","utf8","wayz.py",*args],cwd=ROOT,
                    env=env,capture_output=True,text=True,encoding="utf-8",input=stdin,timeout=30)
                self.assertEqual(r.returncode,rc,r.stdout+r.stderr)
                return r
            first=json.loads(cli("start","--headless","--stdin","--json",stdin="Show a route.").stdout)
            mid=first["map"]
            try:
                self.assertIsNone(first["browser_request"])
                self.assertFalse(first["visible"] or first["window_requested"])
                self.assertEqual(first["snapshot_engine"],"native")
                self.assertEqual(first["snapshot_revision"],first["guide"]["revision"])
                key=first["guide"]["stops"][0]["id"]
                def digest(msg):
                    return hashlib.sha256(Path(msg["snapshot"]).read_bytes()).hexdigest()
                before=digest(first)
                edited=cli("--image","plan",mid,key,"--area","Trains","--title","Platform","--done","Show track")
                frame=json.loads(edited.stderr)
                self.assertGreater(frame["revision"],first["snapshot_revision"])
                self.assertNotEqual(digest(frame),before)
                cli("drive",mid,key)
                frame2=json.loads(cli("--image","step",mid,key,"Testing track").stderr)
                self.assertGreater(frame2["revision"],frame["revision"])
                self.assertFalse(json.loads(cli("check",mid,"--json").stdout)["visible"])
            finally:
                cli("stop",mid)
            saved=json.loads(cli("snapshot",mid,"--focus",key,"--json").stdout)
            self.assertFalse(saved["visible"] or saved["server"])
            self.assertTrue(Path(saved["snapshot"]).is_file())
            self.assertEqual(saved["snapshot_revision"],frame2["revision"])
            self.assertEqual(saved["snapshot_revision"],saved["guide"]["revision"])
            invalid=json.loads(cli("snapshot",mid,"--focus","absent","--json",rc=2).stdout)
            self.assertIsNone(invalid["snapshot"])

if __name__=="__main__":
    unittest.main(verbosity=2)
