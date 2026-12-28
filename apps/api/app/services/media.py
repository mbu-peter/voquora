import base64
import binascii
import io
import re
import secrets
from datetime import datetime, timezone
from pathlib import Path

from PIL import Image, ImageOps, UnidentifiedImageError
from sqlalchemy.orm import Session

from app.core.config import settings
from app.models.publishing import MediaAsset, SocialPost

DATA_URL = re.compile(r"^data:image/(png|jpeg|webp);base64,(?P<data>[A-Za-z0-9+/=\s]+)$")
FILENAME = re.compile(r"^[A-Za-z0-9_-]{16,40}\.jpg$")
MAX_WIDTH = 1440  # Instagram's recommended maximum


class MediaError(ValueError):
    pass


def media_dir() -> Path:
    path = Path(settings.MEDIA_DIR)
    path.mkdir(parents=True, exist_ok=True)
    return path


def public_url(token: str) -> str:
    base = (settings.API_PUBLIC_URL or "http://localhost:8000").rstrip("/")
    return f"{base}/api/v1/public/media/{token}.jpg"


def ratio_ok(width: int, height: int) -> bool:
    """Instagram feed images must be between 4:5 portrait and 1.91:1 landscape."""
    return 0.8 - 0.005 <= width / height <= 1.91 + 0.005


def store_image(db: Session, organization_id: int, filename: str, data_url: str) -> MediaAsset:
    match = DATA_URL.match(data_url.strip())
    if not match:
        raise MediaError("Upload a PNG, JPG or WebP image.")
    limit = settings.MEDIA_MAX_MB * 1024 * 1024
    if len(match["data"]) * 3 // 4 > limit:
        raise MediaError(f"That image is larger than {settings.MEDIA_MAX_MB} MB.")
    try:
        raw = base64.b64decode(match["data"], validate=False)
        image = ImageOps.exif_transpose(Image.open(io.BytesIO(raw)))
        image.load()
    except (binascii.Error, UnidentifiedImageError, OSError, Image.DecompressionBombError) as exc:
        raise MediaError("That file is not a readable image.") from exc

    if image.mode in ("RGBA", "LA", "P"):
        image = image.convert("RGBA")
        flat = Image.new("RGB", image.size, (255, 255, 255))
        flat.paste(image, mask=image.split()[-1])
        image = flat
    else:
        image = image.convert("RGB")
    if image.width > MAX_WIDTH:
        image = image.resize((MAX_WIDTH, round(image.height * MAX_WIDTH / image.width)), Image.LANCZOS)
    if min(image.size) < 100:
        raise MediaError("That image is too small. Use at least 100 pixels on each side.")

    token = secrets.token_urlsafe(24)
    path = media_dir() / f"{token}.jpg"
    image.save(path, "JPEG", quality=90, optimize=True)
    asset = MediaAsset(organization_id=organization_id, token=token, filename=(filename or "image")[:160], width=image.width, height=image.height, size_bytes=path.stat().st_size)
    db.add(asset)
    db.commit()
    return asset


def remove_asset(db: Session, asset: MediaAsset) -> None:
    """Take an image out of the library. The file is deleted only if no post has ever used it."""
    if db.query(SocialPost.id).filter(SocialPost.media_id == asset.id).first():
        asset.removed_at = datetime.now(timezone.utc)
        db.commit()
        return
    path = media_dir() / f"{asset.token}.jpg"
    db.delete(asset)
    db.commit()
    path.unlink(missing_ok=True)


def asset_data(asset: MediaAsset) -> dict:
    return {"id": asset.id, "filename": asset.filename, "width": asset.width, "height": asset.height, "url": public_url(asset.token), "instagram_ok": ratio_ok(asset.width, asset.height), "created_at": asset.created_at}
