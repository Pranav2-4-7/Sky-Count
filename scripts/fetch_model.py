"""Download the official CPU model and verify the exact release bytes."""
import hashlib
from pathlib import Path
import shutil
import tempfile
from urllib.request import Request, urlopen

URL = "https://github.com/Megvii-BaseDetection/YOLOX/releases/download/0.1.1rc0/yolox_s.onnx"
SHA = "c5c2d13e59ae883e6af3b45daea64af4833a4951c92d116ec270d9ddbe998063"
TARGET = Path(__file__).resolve().parents[1] / "weights" / "yolox_s.onnx"


def digest(path):
    with path.open("rb") as handle:
        return hashlib.file_digest(handle, "sha256").hexdigest()


if __name__ == "__main__":
    if TARGET.is_file() and digest(TARGET) == SHA:
        print(f"Verified {TARGET.name}")
    else:
        TARGET.parent.mkdir(exist_ok=True)
        with tempfile.NamedTemporaryFile(dir=TARGET.parent, suffix=".part", delete=False) as handle:
            staging = Path(handle.name)
            try:
                request = Request(URL, headers={"User-Agent": "SkyCount/1.0"})
                with urlopen(request, timeout=45) as response:
                    shutil.copyfileobj(response, handle)
                handle.close()
                if digest(staging) != SHA:
                    raise SystemExit("Model checksum mismatch")
                staging.replace(TARGET)
            finally:
                staging.unlink(missing_ok=True)
        print(f"Installed {TARGET.name}")
