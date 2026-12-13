"""Fail closed when a successful exit hides missing CI test evidence."""
import hashlib
import json
from pathlib import Path
import re

VIEWS = {"320x640", "390x844", "440x900", "844x390", "820x1080"}
PAGES = set("""agents appearance blocked calendar changes chat connect controls day diff draft
    files filter folders-filter folders functions github history host hosts issues keyboard limits
    menu new-agent pair sessions settings shell-keys shell-strip shell skills-dock skills snippets
    symbols terminal-composer terminal tools usage welcome""".split())


def require(condition, reason):
    if not condition:
        raise ValueError(reason)


def verify_pages(folder):
    report = json.loads((folder / "results.json").read_text())
    require(not report["errors"], "Browser reported errors")
    captured = set()
    for row in report["pages"]:
        view, name = row["size"], row["name"]
        filename = f"{view}/{name}.png"
        require(view in VIEWS and name in PAGES and row["png"] == filename, f"Unexpected view {filename}")
        require(filename not in captured and not row["overflow"], f"Duplicate or overflowing view {filename}")
        png = (folder / filename).read_bytes()
        require(png.startswith(b"\x89PNG\r\n\x1a\n") and hashlib.sha256(png).hexdigest() == row["sha256"],
                f"Invalid screenshot {filename}")
        captured.add(filename)
    expected = {f"{view}/{name}.png" for view in VIEWS for name in PAGES}
    require(captured == expected, f"Missing browser screenshots: {sorted(expected - captured)}")
    for view in VIEWS:
        labels = {r["label"] for r in report["checks"] if r["size"] == view and r["label"]}
        require(len(labels) >= 19, f"{view}: only {len(labels)} distinct UI assertions")
    return report


def passed(path, minimum=1, *, android=False):
    lines = path.read_text().splitlines()
    require(not any("FAIL " in s for s in lines), f"Failure marker in {path}")
    if android:
        codes = [s for s in lines if s.startswith("INSTRUMENTATION_CODE:")]
        require(codes == ["INSTRUMENTATION_CODE: -1"], f"Invalid instrumentation result in {path}")
    # Do not count Android's per-step stream twice or accept the same assertion repeatedly.
    results = {s[5:] for s in lines if s.startswith("PASS ")}
    require(len(results) >= minimum, f"{path}: only {len(results)} distinct passes, expected {minimum}")
    return results


def verify_device(root):
    device = root / "device"
    for suite, count, required in (
        ("direct", 33, {"Direct input checks complete", "Live Android theme switch preserved terminal and draft"}),
        ("pages", 10, {"Cold start seed", "Page checks complete", "Android private status summary and timeout"}),
        ("full", 24, {"Cold start verify", "Activity recreation retains device identity",
                      "Android IME shown after touch and hidden via insets, toolbar reset"}),
    ):
        folder = device / suite
        results = passed(folder / "instrumentation.log", android=True)
        require(required <= results, f"{suite}: missing checks {sorted(required - results)}")
        manifest = set((folder / "captures.txt").read_text().splitlines())
        shots = {s for s in results if re.fullmatch(r"[0-9]{2}[a-z]?-[a-z0-9-]+", s)}
        require(len(shots) >= count, f"{suite}: incomplete screenshot set")
        for shot in shots:
            name = shot + ".png"
            require(name in manifest and (folder / name).read_bytes().startswith(b"\x89PNG\r\n\x1a\n"),
                    f"{suite}: missing or invalid {name}")
    push = passed(device / "push.log", android=True)
    require("Remote notification reopened app, unsubscribe removed plugin and local notifications" in push,
            "Missing SSH notification test")
    for marker in ("Android live retention gap warned once and kept the newer event",
                   "Android notification opened the exact Herdr Agent and restored its draft",
                   "Android stale notification did not switch Agents",
                   "Android cold notification verified target after reconnect and rejected forged intents"):
        require(marker in push, f"Missing Android notification test: {marker}")
    for tool in ("OpenCode ", "OMP ", "devin-", "droid-"):
        actions = [s for s in push if s.startswith("Android and SSH " + tool)]
        require(len(actions) >= 4, f"Incomplete approval checks for {tool}")
    camera = passed(root / "camera/camera.log", android=True)
    for i in (1, 2):
        require(any(s.startswith("AVD camera feed decoded") and s.endswith(f"released camera {i}") for s in camera),
                f"Missing camera cycle {i}")
    idle = passed(root / "idle/push.log", android=True)
    require("Subscription ready for cold start and sleep checks" in idle, "Missing idle setup")
    delivery = passed(root / "idle/idle.log", 5)
    for marker in ("force-stopped,", "replayed on explicit launch,", "background with display off,",
                   "after leaving deep idle without reopening the app,", "six distinct events,",
                   "129 offline changes, one durable gap and 128 retained events summarized once"):
        require(any(s.startswith(marker) for s in delivery), f"Missing notification check: {marker}")


def verify_resumes(folder, version):
    require((folder / "version.txt").read_text().strip() == "tmux " + version, "Unexpected tmux version")
    passed(folder / "history.txt", 11)
    for n in range(1, 6):
        passed(folder / f"race-{n}.txt", 7)
    ssh = passed(folder / "ssh.txt", 3)
    for label in ("round 1 1 accepted, 3 conflicts", "round 2 0 accepted, 4 conflicts"):
        require(any(s.startswith(label + " via Remote.exec, one CLI invocation in total") for s in ssh),
                f"{version}: missing SSH outcome {label}")


def verify_ci(root):
    verify_device(root)
    for version in ("3.4", "3.5a"):
        verify_resumes(root / ("tmux-" + version), version)
    logs = root / "logs"
    for name, marker in (
        ("notification-open", "Agent notification routing"),
        ("push033", "gap remains visible until acknowledged and stale confirmation preserves a newer gap"),
        ("push-ssh", "SSH retention gaps warn once before catch-up and live delivery of all 128 retained events"),
        ("push-ssh", "New enrollment, exactly 128 events and a host rollback produce no false gap"),
    ):
        require(marker in passed(logs / (name + ".txt")), f"Missing notification evidence: {marker}")
    for name, minimum in (("navigation029", 29), ("resume", 16), ("history031", 3), ("contrast029", 25)):
        passed(logs / (name + ".txt"), minimum)
    for name, marker in (("approval032", "78 offline approval scenarios"), ("approval033", "97 offline scenarios,"),
                         ("approval-corpus", "481 upstream screens opened, 534 scenarios, 90 keys,")):
        require(any(line.startswith(marker) for line in passed(logs / (name + ".txt"))), f"Missing {name} coverage")
    print("PASS device, camera, sleep, approvals, resume matrix and UI evidence")
