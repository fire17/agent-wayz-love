"""No desktop services, credentials, session files, or global wayz installation."""
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path
import os
import re
import subprocess
import sys
import tempfile
import unittest
from unittest import mock

ROOT = Path(__file__).resolve().parents[1]

class OfflineStartup(unittest.TestCase):
    def test_loopback_binds_without_name_resolution(self):
        with tempfile.TemporaryDirectory() as home, mock.patch.dict(os.environ, {"AGENTWAYZ_HOME": home}), \
                mock.patch.object(sys, "path", [str(ROOT), *sys.path]), \
                mock.patch("socket.getfqdn", side_effect=AssertionError("Unexpected DNS lookup")):
            from agentwayz import live, server
            with server.LoopbackServer(0, live.View) as httpd:
                self.assertEqual(httpd.server_name, "127.0.0.1")
                self.assertGreater(httpd.server_port, 0)
                self.assertEqual(httpd.socket.getsockname(), (httpd.server_name, httpd.server_port))


class Drive(unittest.TestCase):
    def setUp(self):
        folder = tempfile.TemporaryDirectory(prefix="Wayz test ")
        self.addCleanup(folder.cleanup)
        self.home = Path(folder.name)
        self.mid = self.run_cli("init", text="Deliver a sample.")
        self.assertRegex(self.mid, r"^own-[a-f0-9]{20}$")

    def run_cli(self, *args, text="", ok=True):
        job = subprocess.run([sys.executable, "-X", "utf8", str(ROOT / "wayz.py"), *args],
            input=text, capture_output=True, encoding="utf-8", cwd=self.home, timeout=45,
            env=dict(os.environ,AGENTWAYZ_HOME=str(self.home)))
        self.assertEqual(job.returncode == 0, ok, job.stderr + job.stdout)
        return job.stdout.strip()

    def test_route(self):
        mid = self.mid
        sync = self.run_cli("sync", mid)
        pid = re.search(r"(r\d+) open", sync)[1]
        self.run_cli("inbox",mid,"--check")  # a single task can stand alone
        self.run_cli("op",mid,"-",text='{"op":"area","id":"ship","title":"Delivery"}\n'
            '{"op":"change","id":"'+pid+'","in":"ship","title":"Launch offline","said":[1],"done":"Local map loads"}\n')
        self.run_cli("drive",mid,pid)
        self.run_cli("step",mid,pid,"Testing map")
        self.run_cli("arrive",mid,pid,"Local map loaded")
        self.run_cli("inbox",mid,"--check")
        self.assertIn("Launch offline",self.run_cli("sync",mid))
        self.run_cli("guide",mid)
        self.run_cli("update",mid,"-",text="Add a second task.")
        self.run_cli("inbox",mid,"--check",ok=False)
        self.run_cli("open","../escape",ok=False)

    def test_review(self):
        mid = self.run_cli("init",text="Make the first screen available offline.")
        review = str(ROOT / "docs" / "review.example.json")
        self.assertIn("nothing written",self.run_cli("rainbow",mid,"check",review))
        self.assertIn("Review 1 appended",self.run_cli("rainbow",mid,"import",review))
        self.assertIn("unchanged",self.run_cli("rainbow",mid,"import",review))
        self.run_cli("rainbow",mid,"gate",ok=False)
        self.run_cli("inbox",mid,"preview")
        self.run_cli("update",mid,"-",text="Please support another screen")
        self.assertIn("P2",self.run_cli("rainbow",mid))

    def test_concurrent_updates(self):
        def post(i):
            self.run_cli("update",self.mid,"-","--request-id","try-"+str(i),text=f"נסיעה {i} 🚲")
        with ThreadPoolExecutor(max_workers=4) as pool:
            list(pool.map(post,[1,1,2,3]))
        rows = self.run_cli("phrases",self.mid)
        for i in (1,2,3):
            self.assertEqual(rows.count(f"נסיעה {i}"),1,rows)

if __name__ == "__main__":
    unittest.main(verbosity=2)
