"""Exercise the real emulator and instrumentation gates offline on Linux.

Run with python3 tests/ci/device_gate.py. Only the two scripts under test are
copied into a temporary project. No SDK, device, network or third-party package
is used. Keep the expected evidence independent of the shell implementation.
"""

from pathlib import Path
import shutil
import subprocess
from tempfile import TemporaryDirectory
from typing import NamedTuple


ROOT = Path(__file__).resolve().parents[2]
ORDER = ("direct", "pages", "force-stop", "pid-check", "full", "push")
SUCCESS = "PASS All Android suites"
COUNT = 51
SHOTS = {
    "direct": """01-default 02-direct-ime 03-composer-ime 04-draft 04b-confirm 05-draft-down
        01-agents 02-agent 04-keyboard 05-draft 06-text 07-dismiss 08-chat 09-return
        10-terminals 11-usage 12-hosts 13-settings 14-appearance 15-fields
        03-direct 16-keypad 17-snippets 18-skills 19-host-detail 21-hosts 22-single
        09b-light 20-custom 30-approval 31-camera 32-album 33-notification""".split(),
    "pages": """06-sessions 04-chat 04e-skills 04f-changes 04g-diff 04h-history
        08-usage 11-widget 11b-compact 11c-empty""".split(),
    "full": """01-welcome 02-add-host 03-agents 03b-directories 03c-start 03d-history
        03e-preview 03f-hold 04-chat 04c-file 04d-switch 05-terminal 05b-compose
        05c-keys 05d-control 06-sessions 07-github 08-usage 09-hosts 09b-machine
        10-settings 10b-appearance 10c-fields 04b-system-ime""".split(),
}
CHECKS = {
    "direct": (
        "Direct input checks complete",
        "Live Android theme switch preserved terminal and draft",
        "Demo approval card accepted one touch and continued the same agent",
        "Scanner synthetic NV21, four rotations, normal/inverted, damaged and empty frames",
        "Scanner received two Android emulator camera frames and retried after a miss",
        "Scanner cancel released camera and ignored a late QR result",
        "Scanner reopened via WebView, synthetic preview decoded into unsaved pairing form",
        "Album picker cancellation, blank PNG and real content URI QR decode without pairing",
        "Android notification denial left the app switch off",
        "Foreground local notification survived Home, opened Heeler and auto-cancelled",
    ),
    "pages": ("Page checks complete", "Cold start seed"),
    "full": (
        "Activity recreation retains device identity",
        "Cold start verify",
        "Android IME shown after touch and hidden via insets, toolbar reset",
    ),
}


class Case(NamedTuple):
    stage: str
    fault: str
    reuse: bool = False


def cases():
    yield Case("", "success")
    for suite in SHOTS:
        for fault in ("empty", "code-only", "adb-error", "bad-code", "code-prefix",
                      "fail-log", "no-file", "no-file-pass", "list-error"):
            yield Case(suite, fault)
        for check in CHECKS[suite]:
            yield Case(suite, "omit " + check)
        # A prior success must never supply this run's missing screenshots.
        yield Case(suite, "no-file-pass", reuse=True)
        yield Case(suite, "list-error", reuse=True)
    yield Case("force-stop", "command-error")
    yield Case("pid-check", "command-error")


def write_fixture(work, suite, fault):
    shots = SHOTS[suite]
    files = shots[1:] if fault == "no-file" else shots
    checks = [check for check in CHECKS[suite] if fault != "omit " + check]
    checks += shots[1:] if fault == "no-file-pass" else shots
    log = ["INSTRUMENTATION_RESULT: stream=", "PASS WebView ready"]
    log += ["PASS " + name for name in checks]
    if fault == "fail-log":
        log.append("FAIL injected assertion")
    if fault == "code-only":
        log = []
    code = {"bad-code": 0, "code-prefix": -10}.get(fault, -1)
    log.append(f"INSTRUMENTATION_CODE: {code}")
    if fault == "empty":
        log = []
    (work / (suite + ".log")).write_bytes("".join(line + "\r\n" for line in log).encode())
    (work / (suite + ".files")).write_bytes("".join(name + ".png\r\n" for name in files).encode())


def prepare(work):
    for script in ("ci/emulator.sh", "tests/device/run.sh"):
        (work / script).parent.mkdir(parents=True, exist_ok=True)
        shutil.copyfile(ROOT / script, work / script)
    (work / "ci/push-emulator.sh").write_text('echo push >> "$TRACE"\n')
    for apk in ("debug/HeelerAndroid-debug.apk", "androidTest/debug/HeelerAndroid-debug-androidTest.apk"):
        path = work / "build/outputs/apk" / apk
        path.parent.mkdir(parents=True)
        path.write_text("stub")

    # Whitelist host utilities. A missing SDK stub must never reach a real adb.
    bin_dir = work / "bin"
    bin_dir.mkdir()
    for tool in "bash cat dirname grep id mkdir sleep tail tee timeout tr".split():
        (bin_dir / tool).symlink_to(Path("/usr/bin") / tool)
    for name, commands in {
        "sudo": '[[ "$1" == setfacl ]]',
        "sdkmanager": '[[ "$1" == emulator ]]',
        "avdmanager": 'echo stub > "$ANDROID_AVD_HOME/heeler-ci.ini"',
        "emulator": 'if [[ "$1" == -list-avds ]]; then echo heeler-ci; else exec sleep 30; fi',
    }.items():
        path = bin_dir / name
        path.write_text("#!/bin/bash\nset -eu\n" + commands + "\n")
        path.chmod(0o700)
    shutil.copyfile(Path(__file__).with_name("fake_adb.sh"), bin_dir / "adb")
    (bin_dir / "adb").chmod(0o700)


def run_case(work, case, baseline):
    prepare(work)
    output = work / "build/ci/device"
    if case.reuse:
        shutil.copytree(baseline, output)
    for suite in SHOTS:
        write_fixture(work, suite, case.fault if case.stage == suite else "")

    trace = work / "trace"
    trace.touch()
    env = {
        "HOME": str(work), "PATH": str(work / "bin"), "ANDROID_HOME": str(work / "sdk"),
        "RUNNER_TEMP": str(work), "GITHUB_ACTIONS": "true", "RUNNER_ENVIRONMENT": "github-hosted",
        "TRACE": str(trace), "FAULT_STAGE": case.stage, "FAULT": case.fault,
        # Even inherited single-suite settings must not short-circuit the CI run.
        "TEST_DIRECT": "1", "TEST_PAGES": "1", "TEST_IME": "0", "TEST_APPEARANCE": "0",
    }
    result = subprocess.run(["bash", "ci/emulator.sh"], cwd=work, env=env, timeout=30,
                            capture_output=True, text=True)
    expected_order = ORDER[:ORDER.index(case.stage) + 1] if case.stage else ORDER
    status = {"success": 0, "adb-error": 17, "list-error": 16}.get(case.fault, 1)
    expected = (status, expected_order, int(status == 0))
    actual = (result.returncode, tuple(trace.read_text().splitlines()), result.stdout.splitlines().count(SUCCESS))
    if actual != expected:
        raise SystemExit(f"FAIL {case}\nExpected {expected}\nGot {actual}\n{result.stdout}{result.stderr}")
    if status == 0:
        for suite, shots in SHOTS.items():
            manifest = (output / suite / "captures.txt").read_text().splitlines()
            if sorted(manifest) != sorted(name + ".png" for name in shots):
                raise SystemExit(f"FAIL incomplete {suite} screenshot manifest")
        shutil.copytree(output, baseline)


def main():
    matrix = list(cases())
    if len(matrix) != COUNT or len(set(matrix)) != COUNT:
        raise SystemExit(f"FAIL expected {COUNT} distinct device gate cases")
    passed = set()
    with TemporaryDirectory(prefix="device-gate-") as directory:
        root = Path(directory)
        for index, case in enumerate(matrix, 1):
            print(f"[{index}/{COUNT}] {case}", flush=True)
            run_case(root / str(index), case, root / "baseline")
            passed.add(case)
    if passed != set(matrix):
        raise SystemExit(f"FAIL missing device gate cases {set(matrix) - passed}")
    print(f"PASS Android device gate ({len(passed)}/{COUNT} offline cases)")


if __name__ == "__main__":
    main()
