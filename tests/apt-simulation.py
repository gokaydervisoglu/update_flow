"""Gerçek APT çözücüsünü geçici durum dosyasıyla ve yalnız simülasyonda çalıştır."""
import subprocess
import tempfile
from pathlib import Path

worker = Path(__file__).resolve().parents[1] / "src-tauri/resources/updateflow-worker"


def package(name, version, fields):
    return (f"Package: {name}\nVersion: {version}\nArchitecture: amd64\n"
            f"{fields}\nDescription: UpdateFlow test\n\n")


with tempfile.TemporaryDirectory() as temp:
    root = Path(temp)
    for folder in ["etc/apt.conf.d", "etc/preferences.d", "etc/sources.list.d", "lists/partial", "cache", "bin", "log"]:
        (root / folder).mkdir(parents=True, exist_ok=True)
    config = root / "apt.conf"
    config.write_text(f'''
Dir::Etc "{root}/etc";
Dir::Etc::parts "apt.conf.d";
Dir::Etc::main "unused";
Dir::State "{root}";
Dir::State::status "{root}/status";
Dir::State::lists "{root}/lists";
Dir::Cache "{root}/cache";
Dir::Log "{root}/log";
APT::Architecture "amd64";
APT::Architectures {{ "amd64"; }};
Acquire::Languages "none";
''')
    (root / "etc/sources.list").write_text("deb [trusted=yes] https://fixture.invalid/ demo-security main\n")
    installed = "".join(package(name, 1, "Status: install ok installed")
                        for name in ["uf-security", "uf-retained", "uf-required"])
    (root / "status").write_text(installed)
    (root / "lists/fixture.invalid_dists_demo-security_Release").write_text(
        "Suite: demo-security\nCodename: demo-security\nComponents: main\nArchitectures: amd64\n")
    index = root / "lists/fixture.invalid_dists_demo-security_main_binary-amd64_Packages"
    # APT yalnızca paket boyutu ve özeti bulunan kayıtları aday kabul eder.
    metadata = "Size: 20\nSHA256: " + "a" * 64 + "\nFilename: "
    index.write_text(
        package("uf-security", 2, "Depends: uf-new\n" + metadata + "a.deb")
        + package("uf-new", 1, metadata + "b.deb")
        + package("uf-retained", 2, "Conflicts: uf-required\n" + metadata + "c.deb")
    )
    # İşçinin PATH'inde gerçek dpkg veya kurulum komutu yoktur.
    for name, body in {
        "dpkg": '[[ $1 == --audit ]]',
        "apt-get": '''case "$1" in
  -o) [[ $3 == update ]] ;;
  upgrade|install) exec /usr/bin/apt-get --simulate "$@" ;;
  *) exit 90 ;;
esac''',
    }.items():
        stub = root / "bin" / name
        stub.write_text("#!/bin/bash\n" + body + "\n")
        stub.chmod(0o700)
    env = {"APT_CONFIG": str(config), "PATH": str(root / "bin"), "LC_ALL": "C"}
    def run(*args):
        return subprocess.check_output(args, env=env, cwd=root, text=True, timeout=20)

    listing = run("/usr/bin/apt", "list", "--upgradable")
    assert "uf-security/demo-security" in listing, listing
    for targets in [[], ["uf-security"]]:
        result = run("/bin/bash", str(worker), "session-apt", *targets)
        assert "Inst uf-security " in result and "Inst uf-new " in result, result
        assert "Remv " not in result and "Inst uf-retained " not in result, result
    assert (root / "status").read_text() == installed
    print("APT simülasyonu geçti. Güvenlik paketi ve bağımlılığı seçildi, kaldırma yapılmadı.")
