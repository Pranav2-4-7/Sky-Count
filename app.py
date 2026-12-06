"""FastAPI entry point for the SkyCount local web app."""
import base64
from io import BytesIO
import logging
from pathlib import Path
from threading import BoundedSemaphore
import warnings

from fastapi import FastAPI, HTTPException, Request
from fastapi.responses import FileResponse, JSONResponse
from fastapi.staticfiles import StaticFiles
from PIL import Image, ImageOps, UnidentifiedImageError
from starlette.concurrency import run_in_threadpool

from detector import analyze

ROOT = Path(__file__).resolve().parent
STATIC = ROOT / "static"
MAX_BYTES = 16 * 1024 * 1024
MAX_PIXELS = 20_000_000
MAX_EDGE = 2048
FORMATS = {"JPEG", "PNG", "WEBP"}
Image.MAX_IMAGE_PIXELS = MAX_PIXELS
LOGGER = logging.getLogger(__name__)
UPLOAD_SLOT = BoundedSemaphore(1)

app = FastAPI(title="SkyCount")
app.mount("/static", StaticFiles(directory=STATIC), name="static")


@app.get("/")
def index():
    return FileResponse(STATIC / "index.html")


def prepare_image(blob, max_edge=MAX_EDGE):
    try:
        with warnings.catch_warnings():
            warnings.simplefilter("error", Image.DecompressionBombWarning)
            with Image.open(BytesIO(blob), formats=sorted(FORMATS)) as candidate:
                width, height = candidate.size
                if width * height > MAX_PIXELS:
                    raise HTTPException(413, "Use a photo with at most 20 megapixels.")
                if getattr(candidate, "n_frames", 1) != 1:
                    raise HTTPException(415, "Use a single still image.")
                if min(width, height) < 32:
                    raise HTTPException(422, "Both sides of the image must be at least 32 pixels.")
                fixed = ImageOps.exif_transpose(candidate).convert("RGBA")
                original_size = fixed.size
                display = Image.new("RGB", fixed.size, (114, 114, 114))
                display.paste(fixed, mask=fixed.getchannel("A"))
                display.thumbnail((max_edge, max_edge), Image.Resampling.LANCZOS)
    except (Image.DecompressionBombError, Image.DecompressionBombWarning) as exc:
        raise HTTPException(413, "Use a photo with at most 20 megapixels.") from exc
    except (UnidentifiedImageError, OSError, ValueError, SyntaxError) as exc:
        raise HTTPException(415, "Choose a valid JPEG, PNG, or WebP still image.") from exc
    return display, original_size


def analyze_upload(blob, profile="aerial"):
    display, (width, height) = prepare_image(blob, 3072 if profile == "nadir" else MAX_EDGE)
    try:
        result = analyze(display, profile)
    except (FileNotFoundError, ImportError) as exc:
        raise HTTPException(503, "Live detector unavailable. Check dependencies and run the model fetch step.") from exc
    except Exception as exc:
        LOGGER.exception("Vehicle inference failed")
        raise HTTPException(500, "The local detector could not finish this image.") from exc
    buffer = BytesIO()
    display.save(buffer, "JPEG", quality=91)
    return {
        **result,
        "original": {"width": width, "height": height},
        "image": "data:image/jpeg;base64," + base64.b64encode(buffer.getvalue()).decode("ascii"),
        "source": "live",
    }


@app.post("/api/analyze")
async def upload(request: Request, profile: str = "aerial"):
    if profile not in {"aerial", "nadir"}:
        raise HTTPException(422, "Unknown detector profile.")
    if not UPLOAD_SLOT.acquire(blocking=False):
        raise HTTPException(429, "The local detector is busy. Try again in a moment.")
    try:
        blob = bytearray()
        async for chunk in request.stream():
            if len(blob) + len(chunk) > MAX_BYTES:
                raise HTTPException(413, "Choose an image under 16 MiB.")
            blob.extend(chunk)
        if not blob:
            raise HTTPException(400, "Select a photo first.")
        result = await run_in_threadpool(analyze_upload, bytes(blob), profile)
        return JSONResponse(result, headers={"Cache-Control": "no-store"})
    finally:
        UPLOAD_SLOT.release()
