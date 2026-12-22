"""Produce a self-contained web export and Windows bootstrapper outside the working tree."""

import hashlib
import os
import shutil
import subprocess
import sys
import tempfile
import tomllib
from pathlib import Path
from zipfile import ZIP_DEFLATED, ZipFile

ROOT = Path(__file__).resolve().parents[2]
HERE = Path(__file__).parent
OUT = ROOT / ".runtime" / "b6-build"
CACHE = OUT / "cache"
RELEASE = OUT / "graphical"
RUNTIME = "python-3.14.11-embed-amd64.zip"
DIGEST = "52b9775fe08eb7344068fb2ea161482cd78fdccbbe921603271cd60aaaec5964"
DEPS = [
    "fastapi",
    "uvicorn",
    "pydantic-settings",
    "pydantic",
    "pydantic-core",
    "annotated-types",
    "annotated-doc",
    "opentelemetry-api",
    "typing-extensions",
    "typing-inspection",
    "python-dotenv",
    "starlette",
    "anyio",
    "idna",
    "click",
    "colorama",
    "h11",
]


def download(url: str, digest: str) -> Path:
    target = CACHE / url.split("/")[-1]
    if target.exists() and hashlib.sha256(target.read_bytes()).hexdigest() == digest:
        return target
    subprocess.run(
        [
            "curl.exe",
            "--fail",
            "--silent",
            "--show-error",
            "--max-time",
            "90",
            "--retry",
            "1",
            "-o",
            str(target),
            url,
        ],
        check=True,
    )
    if hashlib.sha256(target.read_bytes()).hexdigest() != digest:
        raise ValueError(f"Package mismatch: {target.name}")
    return target


def components() -> list[Path]:
    CACHE.mkdir(parents=True, exist_ok=True)
    download(f"https://www.python.org/ftp/python/3.14.11/{RUNTIME}", DIGEST)
    lock = tomllib.loads((ROOT / "apps/api/uv.lock").read_text(encoding="utf-8"))
    wheels = []
    for name in DEPS:
        package = next(p for p in lock["package"] if p["name"] == name)
        wheel = next(
            w
            for w in package["wheels"]
            if w["url"].endswith(("none-any.whl", "cp314-cp314-win_amd64.whl"))
        )
        wheels.append(download(wheel["url"], wheel["hash"].removeprefix("sha256:")))
    return wheels


def build_web(stage: Path) -> Path:
    source = ROOT / "apps/web"
    shutil.copytree(source / "app", stage / "app", ignore=shutil.ignore_patterns("api", "legacy"))
    shutil.copyfile(source / "tsconfig.json", stage / "tsconfig.json")
    shutil.copyfile(ROOT / "package.json", stage / "package.json")
    (stage / "next.config.mjs").write_text(
        "export default {output:'export',trailingSlash:true,experimental:{cpus:2},"
        "env:{NEXT_PUBLIC_MAPINK_LOCAL:'1'}};\n"
    )
    subprocess.run(
        ["node", str(ROOT / "node_modules/next/dist/bin/next"), "build", "--webpack"],
        cwd=stage,
        env={**os.environ, "NEXT_TELEMETRY_DISABLED": "1"},
        check=True,
    )
    return stage / "out"


def verify(stage: Path) -> None:
    shutil.copyfile(HERE / "smoke.py", stage / "smoke.py")
    clean = {k: v for k, v in os.environ.items() if not k.upper().startswith(("AMAP_", "PYTHON"))}
    clean["MAPINK_DATA_HOME"] = str(stage.parent / "isolated-user")
    subprocess.run([str(stage / "python.exe"), "-B", "smoke.py"], cwd=stage, env=clean, check=True)


def package() -> None:
    wheels = components()
    with tempfile.TemporaryDirectory(dir=OUT) as temp:
        stage = Path(temp)
        web = build_web(stage)
        payload = stage / "payload.zip"
        with ZipFile(payload, "w", ZIP_DEFLATED) as bundle:
            for wheel in wheels:
                with ZipFile(wheel) as files:
                    for item in files.namelist():
                        if ".data/" in item:
                            raise ValueError(item)
                        bundle.writestr(item, files.read(item))
            for module in (
                "__init__",
                "config",
                "board",
                "map_sdk",
                "hardening",
                "local_setup",
                "providers/__init__",
                "providers/amap",
                "providers/contracts",
            ):
                path = "app/" + module + ".py"
                bundle.write(ROOT / "apps/api" / path, path)
            bundle.write(HERE / "desktop.py", "desktop.py")
            for path in web.rglob("*"):
                if path.is_file():
                    bundle.write(path, "web/" + path.relative_to(web).as_posix())
            for dep in ("next", "react", "react-dom", "@phosphor-icons/react"):
                license_file = next((ROOT / "node_modules" / dep).glob("LICENSE*"))
                bundle.write(license_file, f"licenses/{dep}.txt")
            bundle.write(ROOT / "apps/web/app/board/_glisse/LICENSE", "licenses/glisse.txt")
        compiler = Path(os.environ["WINDIR"]) / "Microsoft.NET/Framework64/v4.0.30319/csc.exe"
        RELEASE.mkdir(exist_ok=True)
        dest = RELEASE / "MapInk-Setup.exe"
        sources = {
            name: (HERE / name).read_text(encoding="utf-8")
            for name in ("Launcher.cs", "Install.cs", "Setup.cs", "SetupTests.cs", "Instance.cs")
        }
        layout = (HERE / "Setup.xaml").read_bytes()
        (stage / "Setup.xaml").write_bytes(layout)
        replacements = {
            "$RUNTIME": RUNTIME,
            "$SHA": DIGEST,
            "$BUILD": hashlib.sha256(
                payload.read_bytes() + layout + "".join(sources.values()).encode()
            ).hexdigest()[:16],
        }
        for name, source in sources.items():
            for key, value in replacements.items():
                source = source.replace(key, value)
            (stage / name).write_text(source, encoding="utf-8-sig")
        base = [
            str(compiler),
            "/nologo",
            "/optimize+",
            "/platform:x64",
            "/r:System.Web.Extensions.dll",
        ]
        subprocess.run(
            [*base, "/out:MapInk.exe", "Launcher.cs", "Instance.cs"], cwd=stage, check=True
        )
        with ZipFile(payload, "a", ZIP_DEFLATED) as bundle:
            bundle.write(stage / "MapInk.exe", "MapInk.exe")
        compile_args = [
            *base,
            "/lib:" + str(compiler.parent / "WPF"),
            "/r:WindowsBase.dll,PresentationCore.dll,PresentationFramework.dll",
            "/r:System.Xaml.dll,System.Windows.Forms.dll",
            "/resource:Setup.xaml,setup",
            "/r:System.IO.Compression.dll",
            "/r:System.IO.Compression.FileSystem.dll",
            "/resource:payload.zip,payload",
        ]
        subprocess.run(
            [
                *compile_args,
                "/define:PACKAGE_TEST",
                "/out:Verify.exe",
                "Install.cs",
                "Setup.cs",
                "SetupTests.cs",
                "Instance.cs",
            ],
            cwd=stage,
            check=True,
        )
        shutil.copyfile(CACHE / RUNTIME, stage / RUNTIME)
        subprocess.run([str(stage / "Verify.exe")], cwd=stage, check=True)
        verify(Path((stage / "stage.txt").read_text(encoding="utf-8-sig")))
        subprocess.run(
            [*compile_args, "/target:winexe", "/out:" + str(dest), "Install.cs", "Setup.cs"],
            cwd=stage,
            check=True,
        )
        with ZipFile(RELEASE / "MapInk-Windows-x64.zip", "w", ZIP_DEFLATED) as offline:
            offline.write(dest, dest.name)
            offline.write(CACHE / RUNTIME, RUNTIME)
            offline.write(HERE / "使用说明.txt", "使用说明.txt")
        print(dest)


if __name__ == "__main__":
    if "--fetch" in sys.argv:
        print(len(components()), "wheels verified")
    else:
        package()
