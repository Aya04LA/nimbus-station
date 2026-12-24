"""Compile the firmware for the virtual board: python firmware/sim/build.py

Needs `pip install ziglang` (a C++ compiler for WebAssembly) and ArduinoJson, which PlatformIO
downloads with `pio run`. Writes web/nimbus.wasm.
"""

import argparse
import subprocess
import sys
from pathlib import Path

HERE = Path(__file__).parent
FIRMWARE = HERE.parent


def main() -> int:
    ap = argparse.ArgumentParser()
    ap.add_argument("--json", default=FIRMWARE / ".pio/libdeps/esp32dev/ArduinoJson/src", type=Path)
    ap.add_argument("--out", default=HERE / "web/nimbus.wasm", type=Path)
    a = ap.parse_args()
    if not (a.json / "ArduinoJson.h").is_file():
        print(f"ArduinoJson not found in {a.json}: run `pio run` first, or pass --json", file=sys.stderr)
        return 1
    sources = [HERE / "sim.cpp", *sorted((FIRMWARE / "lib/nimbus_core/src").glob("*.cpp"))]
    sources += [FIRMWARE / "src" / f"{name}.cpp" for name in ("main", "net", "sensors", "station", "ui")]
    includes = [HERE / "shim", FIRMWARE / "src", FIRMWARE / "lib/nimbus_core/src", FIRMWARE / "include", a.json]
    flags = "-target wasm32-wasi -mexec-model=reactor -std=gnu++17 -Os -s -Wall -Wextra -fno-exceptions -fno-rtti"
    command = [sys.executable, "-m", "ziglang", "c++", *flags.split()]
    command += [f"-I{p}" for p in includes] + [str(p) for p in sources] + ["-o", str(a.out)]
    code = subprocess.run(command).returncode
    if code == 0:
        print(f"{a.out}: {a.out.stat().st_size / 1024:.0f} KB")
    return code


if __name__ == "__main__":
    raise SystemExit(main())
