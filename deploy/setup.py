#!/usr/bin/python3
"""Transactional systemd installation for DVX Psiphon."""

import fcntl
import os
from pathlib import Path
import shutil
import subprocess as sp
import sys
import tempfile
import time

app = Path("/opt/psiphon-manager")
cfg = Path("/etc/psiphon-manager")
state = Path("/var/lib/psiphon-manager")
svc = "psiphon-manager"
binpath = Path("/usr/local/bin")
units = Path("/etc/systemd/system")
sudo = Path("/etc/sudoers.d/psiphon-manager")
hook = Path("/etc/letsencrypt/renewal-hooks/deploy/psiphon-manager")
paths = [
    app,
    cfg,
    state,
    binpath / svc,
    binpath / "dvx-psiphon",
    units / "psiphon-manager.service",
    units / "psiphon-region@.service",
    sudo,
    Path("/var/lib/dvx-restore"),
]


def run(*args, **kw):
    return sp.run(args, check=True, **kw)


def ok(*args):
    return sp.run(args, stdout=sp.DEVNULL, stderr=sp.DEVNULL).returncode == 0


def ctl(*args):
    run("systemctl", *args)


def stop():
    if paths[5].exists():
        ctl("stop", svc)
    if paths[6].exists() and sp.check_output(
        ["systemctl", "list-units", "--no-legend", "psiphon-region@*.service"]
    ):
        ctl("stop", "psiphon-region@*.service")


def remove(p):
    if p not in paths + [hook]:
        raise ValueError(p)
    if p.is_symlink():
        raise ValueError("Unexpected symlink " + str(p))
    if p.is_dir():
        shutil.rmtree(p)
    else:
        p.unlink(missing_ok=True)


def uninstall():
    print("Permanently remove DVX Psiphon, accounts, settings and all tunnel data.")
    if input("Type UNINSTALL to continue: ") != "UNINSTALL":
        print("Cancelled")
        return
    stop()
    if paths[5].exists():
        ctl("disable", svc)
    for p in paths + [hook]:
        remove(p)
    ctl("daemon-reload")
    if ok("id", "psimgr"):
        import pwd

        user = pwd.getpwnam("psimgr")
        if user.pw_dir == str(state) and user.pw_shell.endswith("/nologin"):
            run("userdel", "psimgr")
    print("DVX Psiphon removed.")
    Path("/run/dvx-psiphon.lock").unlink(missing_ok=True)


def install():
    port = int(os.getenv("DVX_PORT", "8443"))
    if (cfg / "env").exists():
        print(
            "Existing installation detected. Preserving accounts, settings and ports."
        )
        env = dict(
            line.split("=", 1)
            for line in (cfg / "env").read_text().splitlines()
            if "=" in line
        )
        port = int(env["LISTEN"].split(":")[-1])
    if not 1024 <= port <= 65535:
        sys.exit("Invalid port")
    active = ok("systemctl", "is-active", "--quiet", svc)
    enabled = ok("systemctl", "is-enabled", "--quiet", svc)
    exists = ok("id", "psimgr")
    if exists:
        import pwd

        if pwd.getpwnam("psimgr").pw_dir != str(state):
            sys.exit("Unrelated psimgr account exists")
    if not active and sp.check_output(["ss", "-H", "-ltn", f"sport = :{port}"]):
        sys.exit("Port occupied")
    print("[2/4] Checking package and preparing recovery")
    if paths[4].exists() and b"DVX Psiphon" not in paths[4].read_bytes():
        sys.exit("CLI name already in use")
    Path("sudoers").write_text(
        "psimgr ALL=(root) NOPASSWD: /opt/psiphon-manager/control\n"
    )
    run("visudo", "-cf", "sudoers")
    with tempfile.TemporaryDirectory() as d:
        run(Path.cwd() / "manager", "list", cwd=d)
    backup = Path(tempfile.mkdtemp(prefix="dvx-recovery-", dir="/var/tmp"))
    saved = backup / "snapshot.tar"
    old = [str(p.relative_to("/")) for p in paths if p.exists()]
    complete = False
    try:
        stop()
        if old:
            run("tar", "-C", "/", "-cpf", saved, "--", *old)
        complete = True
        print("[3/4] Installing panel, CLI and units")
        if not exists:
            run(
                "useradd",
                "--system",
                "--user-group",
                "--home-dir",
                state,
                "--shell",
                "/usr/sbin/nologin",
                "psimgr",
            )
        run("install", "-d", "-m755", app, cfg)
        run("install", "-d", "-m700", "-o", "psimgr", "-g", "psimgr", state)
        if not (cfg / "env").exists():
            (cfg / "env").write_text(
                f"LISTEN=127.0.0.1:{port}\nDISCOVERY_TIMEOUT=120\nCONCURRENCY=4\n"
            )
        run(
            "install",
            "-m755",
            "core",
            "manager",
            "install.sh",
            "uninstall.sh",
            "deploy/setup.py",
            "deploy/control",
            app,
        )
        run("install", "-m755", "deploy/dvx-psiphon", "deploy/psiphon-manager", binpath)
        run(
            "install",
            "-m644",
            "deploy/psiphon-manager.service",
            "deploy/psiphon-region@.service",
            units,
        )
        run("install", "-m440", "sudoers", sudo)
        if not (state / "manager.db").exists():
            run("runuser", "-u", "psimgr", "--", app / "manager", "reset", cwd=state)
        ctl("daemon-reload")
        ctl("enable", svc)
        ok("systemctl", "reset-failed", svc)
        ctl("start", svc)
        print("[4/4] Verifying panel and control socket")
        for _ in range(20):
            if ok(binpath / "dvx-psiphon", "doctor"):
                break
            time.sleep(0.6)
        else:
            raise RuntimeError("Panel health check failed")
    except BaseException:
        print("Installation failed. Restoring previous state.", flush=True)
        try:
            if complete:
                ok("systemctl", "disable", "--now", svc)
                stop()
                for p in paths:
                    remove(p)
                if old:
                    run("tar", "-C", "/", "-xpf", saved)
                if not exists and ok("id", "psimgr"):
                    run("userdel", "psimgr")
                ctl("daemon-reload")
                if enabled:
                    ctl("enable", svc)
            if active:
                ok("systemctl", "reset-failed", svc)
                ctl("start", svc)
        except BaseException:
            print("Manual recovery needed. Snapshot at", backup)
            raise
        shutil.rmtree(backup)
        raise
    shutil.rmtree(backup)
    print("Ready. Run dvx-psiphon to manage your installation.")


if __name__ == "__main__":
    if os.geteuid():
        sys.exit("Run as root")
    os.umask(0o077)
    lock = open("/run/dvx-psiphon.lock", "a")
    fcntl.flock(lock, fcntl.LOCK_EX | fcntl.LOCK_NB)
    for path in paths + [hook]:
        if path.is_symlink():
            sys.exit("Unexpected symlink " + str(path))
    if sys.argv[1:] == ["uninstall"]:
        uninstall()
    elif sys.argv[1:] == ["install"]:
        install()
    else:
        sys.exit("Expected install or uninstall")
