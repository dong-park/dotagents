#!/usr/bin/env python3
"""tools/rex/install.sh 점검: 업데이트 끝에 rexboard serve 를 다시 띄우고, 주소가 겹치는 rex 호스트를 경고한다.

실행: python3 -m unittest scripts/test_rex_install.py
임시 HOME 과 가짜 rex·rexboard 로 돈다. 이 기기의 Rex 설정은 건드리지 않는다.
"""
import json
import os
from pathlib import Path
import subprocess
import tempfile
import unittest

ROOT = Path(__file__).resolve().parents[1]
FAKE = """#!/bin/sh
echo "$(basename "$0") $*" >> "$FAKE_LOG"
if [ "$(basename "$0")" = rex ] && [ "$1 $2 $3" = "hosts list --json" ]; then cat "$FAKE_HOSTS"; fi
"""


class RexInstallTest(unittest.TestCase):
    def setUp(self):
        self.temp = tempfile.TemporaryDirectory(prefix="dotagents-rex-test-")
        self.addCleanup(self.temp.cleanup)
        base = Path(self.temp.name)
        self.home = base / "home"
        self.home.mkdir()
        bin_dir = base / "bin"
        bin_dir.mkdir()
        for name in ("rex", "rexboard"):
            (bin_dir / name).write_text(FAKE)
            (bin_dir / name).chmod(0o755)
        self.log = base / "calls.log"
        self.hosts = base / "hosts.json"
        self.env = {**os.environ, "HOME": str(self.home), "XDG_CONFIG_HOME": str(self.home / ".config"),
                    "PATH": f"{bin_dir}:/usr/bin:/bin:/usr/local/bin:/opt/homebrew/bin",
                    "FAKE_LOG": str(self.log), "FAKE_HOSTS": str(self.hosts)}

    def run_install(self, hosts):
        self.hosts.write_text(json.dumps({"hosts": [{"host": h, "from": "home", "held": False} for h in hosts], "warnings": []}))
        r = subprocess.run(["bash", str(ROOT / "tools/rex/install.sh")], env=self.env, capture_output=True, text=True)
        self.assertEqual(r.returncode, 0, r.stderr)
        return r, self.log.read_text().splitlines()

    def test_restarts_rexboard_serve(self):
        _, calls = self.run_install([])
        self.assertIn("rexboard serve --stop", calls)

    def test_warns_hosts_sharing_an_endpoint(self):
        url = "https://mac-rex.example.ts.net"
        r, _ = self.run_install([{"label": "company", "endpoints": [url]},
                                 {"label": "macbook-pro", "endpoints": [url]},
                                 {"label": "studio", "endpoints": ["https://studio.example.ts.net"]}])
        out = r.stdout + r.stderr
        self.assertIn("company, macbook-pro", out)
        self.assertIn(url, out)
        self.assertNotIn("studio", out)

    def test_no_warning_without_duplicates(self):
        r, calls = self.run_install([{"label": "a", "endpoints": ["https://a"]}, {"label": "b", "endpoints": ["https://b"]}])
        self.assertNotIn("겹친다", r.stdout + r.stderr)
        self.assertFalse(any(c.startswith("rex hosts remove") for c in calls))


if __name__ == "__main__":
    unittest.main()
