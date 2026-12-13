"""Offline checks for partial, stale or contradictory CI evidence."""
from hashlib import sha256
import json
from pathlib import Path
import sys
from tempfile import TemporaryDirectory
import unittest

sys.path.insert(0, str(Path(__file__).resolve().parents[2] / "ci"))
import evidence


class GateTest(unittest.TestCase):
    def setUp(self):
        temp = TemporaryDirectory()
        self.addCleanup(temp.cleanup)
        self.root = Path(temp.name)

    def test_streams_are_not_results(self):
        log = self.root / "instrumentation.log"
        code = "INSTRUMENTATION_CODE: -1\n"
        progress = "INSTRUMENTATION_STATUS: stream=PASS a\n"
        log.write_text(progress + "PASS a\n" + code)
        self.assertEqual(evidence.passed(log, android=True), {"a"})
        for invalid in (progress + code, "PASS a\n", "PASS a\n" + code * 2,
                        "PASS a\nINSTRUMENTATION_CODE: -10\n", "PASS a\nFAIL b\n" + code):
            with self.subTest(invalid=invalid), self.assertRaises(ValueError):
                log.write_text(invalid)
                evidence.passed(log, android=True)

    def test_missing_round_and_duplicate_assertions(self):
        folder = self.root
        (folder / "version.txt").write_text("tmux 3.4\n")
        assertions = [f"PASS assertion {n}\n" for n in range(11)]
        (folder / "history.txt").write_text("".join(assertions))
        (folder / "ssh.txt").write_text(
            "PASS connected\nPASS round 1 1 accepted, 3 conflicts via Remote.exec, one CLI invocation in total\n"
            "PASS round 2 0 accepted, 4 conflicts via Remote.exec, one CLI invocation in total\n")
        for n in range(1, 6):
            (folder / f"race-{n}.txt").write_text("".join(assertions[:7]))
        evidence.verify_resumes(folder, "3.4")
        with self.assertRaises(ValueError):
            evidence.verify_resumes(folder, "3.5a")
        (folder / "race-5.txt").write_text(assertions[0] * 7)
        with self.assertRaises(ValueError):
            evidence.verify_resumes(folder, "3.4")
        (folder / "race-5.txt").unlink()
        with self.assertRaises(FileNotFoundError):
            evidence.verify_resumes(folder, "3.4")

    def test_incomplete_browser_report(self):
        pages, checks = [], []
        for view in evidence.VIEWS:
            (self.root / view).mkdir()
            checks.extend(dict(size=view, label=str(n)) for n in range(19))
            for name in evidence.PAGES:
                png = f"{view}/{name}.png"
                data = b"\x89PNG\r\n\x1a\n" + png.encode()
                (self.root / png).write_bytes(data)
                pages.append(dict(size=view, name=name, png=png, sha256=sha256(data).hexdigest(), overflow=[]))

        def check(images, cases):
            report = dict(pages=images, checks=cases, errors=[])
            (self.root / "results.json").write_text(json.dumps(report))
            evidence.verify_pages(self.root)

        check(pages, checks)
        for images, cases in ((pages[:-1], checks), (pages[:-1] + pages[:1], checks),
                              (pages, checks[:-1]), (pages, checks[:-1] + checks[:1])):
            with self.assertRaises(ValueError):
                check(images, cases)
        (self.root / pages[0]["png"]).write_bytes(b"stale")
        with self.assertRaises(ValueError):
            check(pages, checks)


if __name__ == "__main__":
    unittest.main()
