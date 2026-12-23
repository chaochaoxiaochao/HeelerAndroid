"""Linux integration test. Run as a regular user with herdr and sshd on PATH.
Set JSON_JAR to org.json and HEELER_HOST_KIT to the unpacked host kit.
Add --expiry to wait through one real two-minute pairing timeout.
No scanned data, QR screenshots or SSH credentials are kept.
"""
import contextlib
import json
import os
from pathlib import Path
import pwd
import re
import select
import shutil
import socket
import subprocess as sp
import sys
import tempfile
import termios
import time

HERE = Path(__file__).resolve().parent
ROOT = HERE.parents[1]
KIT = Path(os.environ.get("HEELER_HOST_KIT", ROOT.parent / "Heeler-Host-Kit")).resolve()
def find_kotlin():
    klib = os.environ.get("KOTLIN_LIB")
    if not klib:
        guser = Path(os.environ.get("GRADLE_USER_HOME", Path.home() / ".gradle"))
        matches = sorted(guser.glob("wrapper/dists/gradle-8.9-bin/*/gradle-8.9/lib"))
        if not matches:
            raise RuntimeError("Set KOTLIN_LIB to the Kotlin or Gradle lib directory")
        klib = str(matches[0])
    stdlib = next(
        p for p in sorted(Path(klib).glob("kotlin-stdlib*.jar"))
        if not any(s in p.name for s in ("-jdk", "-sources", "-js"))
    )
    return Path(klib), stdlib


KOTLIN_LIB, KOTLIN_STDLIB = find_kotlin()
LIBS_CP = ":".join(str(p) for p in sorted((ROOT / "libs").glob("*.jar")))
CP = LIBS_CP + ":" + str(Path(os.environ["JSON_JAR"]).resolve()) + ":" + str(KOTLIN_STDLIB)
NODE = shutil.which("node")
HERDR = shutil.which("herdr")
SSHD = shutil.which("sshd")
USER = pwd.getpwuid(os.getuid()).pw_name
DRIVER = HERE / "pairing030.cjs"


@contextlib.contextmanager
def child(command, **kwargs):
    proc = sp.Popen(command, **kwargs)
    try:
        yield proc
    finally:
        if proc.poll() is None:
            proc.terminate()
            try:
                proc.wait(3)
            except sp.TimeoutExpired:
                proc.kill()
                proc.wait()


def read_until(fd, token, timeout=12):
    buf = b""
    deadline = time.monotonic() + timeout
    while token not in buf:
        if not select.select([fd], [], [], max(deadline - time.monotonic(), 0))[0]:
            raise TimeoutError("Waiting for " + ("matching paste code" if token.startswith(b"HERDR-PAIR") else token.decode()))
        chunk = os.read(fd, 16384)
        if not chunk:
            raise RuntimeError("Test subprocess stopped early")
        buf += chunk
    return buf


@contextlib.contextmanager
def popup(home, env, version, port):
    env = dict(env, QR_FIXTURE_PUB=str(home / "host.pub"))
    command = [NODE, "--require", DRIVER]
    if version == 3:
        command += [KIT / "heeler-pair/src/pair-cli.js", "--port", str(port), "--address", "127.0.0.1"]
    else:
        base = home / (".config" if version == 1 else "xdg")
        config = base / "herdr/plugins/config/heeler"
        config.mkdir(parents=True, exist_ok=True)
        (config / "pair.json").write_text(json.dumps({"ssh_port": port, "addresses": ["127.0.0.1"]}))
        env.update(HERDR_BIN_PATH=HERDR, XDG_CONFIG_HOME=str(base), XDG_STATE_HOME=str(home / "state"),
                   HERDR_SOCKET_PATH=str(base / ("herdr/herdr.sock" if version == 1 else "herdr/sessions/qa/herdr.sock")),
                   HERDR_PLUGIN_CONFIG_DIR=str(config), HERDR_PLUGIN_STATE_DIR=str(home / "state/herdr/plugins/heeler"))
        command += [home / "plugin/src/pair-popup.js"]
    master, slave = os.openpty()
    try:
        termios.tcsetwinsize(slave, (128, 160))
        with child(command, env=env, cwd=home, stdin=slave, stdout=slave, stderr=slave) as proc:
            read_until(master, b"q quit" if version != 2 else b"(generated)")
            # The upstream first paint precedes setRawMode; in canonical mode
            # Enter would be translated to LF instead of the expected CR.
            deadline = time.monotonic() + 5
            while termios.tcgetattr(slave)[3] & termios.ICANON:
                if time.monotonic() > deadline:
                    raise TimeoutError("Waiting for terminal raw mode")
                time.sleep(.01)
            os.write(master, b"\r")
            screen = read_until(master, b"single use")
            text = re.sub(r"\x1b\[[?;0-9]*[A-Za-z]", "", screen.decode())
            rows = [s for s in text.splitlines() if re.fullmatch("[ ▄▀█]{21,}", s)]
            assert rows and len(rows) == (len(rows[0]) + 1) // 2
            qr = sp.check_output(["java", "-cp", str(home) + ":" + CP, "dev.heeler.Pairing030"],
                                 input="\n".join(rows), text=True, env=env, timeout=8)
            assert qr.startswith(f"HERDR-PAIR:{version}:")
            os.write(master, b"c")
            read_until(master, qr.encode())
            yield master, qr
            os.write(master, b"q")
            assert proc.wait(5) == 0
    finally:
        os.close(slave)
        os.close(master)


def form(code, fp, env, expired=False):
    result = sp.check_output([NODE, DRIVER], env=env, cwd=ROOT, timeout=5, text=True,
                             input=json.dumps(dict(code=code, fp=fp, expired=expired)))
    return None if expired else json.loads(result)


def exercise(home, env, port, fp, version):
    keys = home / ".ssh/authorized_keys"
    with popup(home, env, version, port) as (fd, code):
        assert keys.read_text().startswith("restrict,command=")
        data = form(code, fp, env)
        assert data["user"] == USER and data["addr"] == "127.0.0.1" and data["port"] == port
        assert data["fp"] == fp and 0 < data["exp"] - time.time() <= 120
        if version == 2:
            assert data["sock"] == str(home / "xdg/herdr/sessions/qa/herdr.sock")
            assert data["herdr"] == str(home / "xdg/herdr/plugins/config/heeler/launcher")
        else:
            assert "sock" not in data and "herdr" not in data
        print(f"PASS v{version} PTY QR → ZXing RGB and YUV → Android import form, matching paste code", flush=True)
        cmd = ["java", "-cp", str(home) + ":" + CP, "dev.heeler.Pairing030", home]
        with child(cmd, env=env, cwd=home, stdin=sp.PIPE, stdout=sp.PIPE) as proc:
            proc.stdin.write((json.dumps(data) + "\n").encode())
            proc.stdin.flush()
            read_until(proc.stdout.fileno(), b"enrolled", 35)
            read_until(fd, b"r revoke this device")
            assert keys.read_text().strip().endswith(" Heeler-Android")
            assert len(keys.read_text().splitlines()) == 1
            os.write(fd, b"r")
            read_until(fd, b"Device Key revoked")
            assert not keys.read_text().strip()
            proc.stdin.write(b"revoked\n")
            proc.stdin.close()
            assert proc.wait(15) == 0
        print(f"PASS v{version} SSH pin mismatch, enrollment, device login, replay refusal and revoke", flush=True)


def main(home):
    env = dict(HOME=str(home), USER=USER, PATH="/usr/bin:/bin", TERM="xterm-256color", LC_ALL="C.UTF-8")
    for name in ["java", "javac"]:
        (home / name).symlink_to(shutil.which(name))
    env["PATH"] = str(home) + ":" + env["PATH"]
    shutil.copytree(KIT / "plugin/src", home / "plugin/src")
    shutil.copy(KIT / "plugin/package.json", home / "plugin")
    (home / "plugin/node_modules").symlink_to(KIT / "heeler-pair/node_modules", target_is_directory=True)
    sp.run(["java", "-Xmx256m", "-cp", str(KOTLIN_LIB / "*"),
            "org.jetbrains.kotlin.cli.jvm.K2JVMCompiler",
            "-no-stdlib", "-no-reflect", "-jvm-target", "11",
            "-classpath", CP, "-d", str(home), "src/dev/heeler/Remote.kt"],
           cwd=ROOT, env=env, check=True, timeout=45)
    sp.run(["javac", "--release", "11", "-cp", str(home) + ":" + CP, "-d", str(home),
            HERE / "pairing030.java"],
           cwd=ROOT, env=env, check=True, timeout=25)
    sp.run(["ssh-keygen", "-q", "-t", "ed25519", "-N", "", "-f", home / "host"], env=env, check=True)
    fp = sp.check_output(["ssh-keygen", "-lf", home / "host.pub"], env=env, text=True).split()[1]
    if "--expiry" in sys.argv:
        with popup(home, env, 3, 2222) as (fd, code):
            print("Checking the CLI's real 120-second timeout...", flush=True)
            read_until(fd, b"Pairing Code expired", 130)
            assert not (home / ".ssh/authorized_keys").read_text().strip()
            form(code, fp, env, expired=True)
            print("PASS CLI expiry removed the bootstrap key and Android refused the original code", flush=True)
    # Give each ceremony its own sshd and port so refusal counters are independent.
    for version in [1, 2, 3]:
        check_version(home, env, fp, version)
    assert not list(home.rglob("pending/*.json")) and not list(home.rglob("enrolled/*.json"))
    print("PASS pending and enrolled pairing records cleaned up")


def check_version(home, env, fp, version):
    with socket.socket() as sock:
        sock.bind(("127.0.0.1", 0))
        port = sock.getsockname()[1]
    config = home / "sshd.conf"
    config.write_text(f"""ListenAddress 127.0.0.1
AddressFamily inet
Port {port}
PidFile {home}/pid
HostKey {home}/host
AuthorizedKeysFile {home}/.ssh/authorized_keys
AllowUsers {USER}
AuthenticationMethods publickey
PasswordAuthentication no
KbdInteractiveAuthentication no
UsePAM no
StrictModes yes
DisableForwarding yes
PermitUserRC no
SetEnv HOME={home} PATH=/usr/bin:/bin LC_ALL=C.UTF-8
""")
    with child([SSHD, "-D", "-e", "-f", config], env=env, cwd=home, stderr=sp.PIPE) as server:
        read_until(server.stderr.fileno(), b"Server listening")
        exercise(home, env, port, fp, version)


if __name__ == "__main__":
    if os.geteuid() == 0 or not __debug__:
        sys.exit("Run as a regular user with Python assertions enabled.")
    if not re.fullmatch(r"/[A-Za-z0-9_./-]+", str(ROOT)) or len(str(ROOT)) > 44:
        sys.exit("Use a short checkout path without spaces, as required by sshd and Herdr sockets.")
    os.umask(0o077)
    with tempfile.TemporaryDirectory(dir=ROOT, prefix="fixture.") as tmp:
        main(Path(tmp))
