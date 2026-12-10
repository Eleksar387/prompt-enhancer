# Iterative films: the chosen take's latent is COPIED into the film's scene folder
# (h3_context_pe/film-<id>/scene-N/clip_0000K.safetensors), which the next clip
# continues from and H3 Chain Upscale reads. The take itself stays where it was
# rendered, so choosing again never loses anything. Stdlib only (tests/test_takes.py).

import os
import re
import shutil

ROOT = "h3_context_pe"


class TakeError(Exception):
    pass


def _number(value, label):
    try:
        n = int(value)
    except (TypeError, ValueError):
        raise TakeError(f"Bad {label}.")
    if not 1 <= n <= 9999:
        raise TakeError(f"Bad {label}.")
    return n


def approve_take(output_dir, latent, film, scene, index):
    """latent = {filename, subfolder} as /history reports it. Returns {path}."""
    latent = latent or {}
    root = os.path.realpath(os.path.join(output_dir, ROOT))
    src = os.path.realpath(os.path.join(output_dir, str(latent.get("subfolder") or ""), str(latent.get("filename") or "")))
    if os.path.commonpath([root, src]) != root or not src.endswith(".safetensors"):
        raise TakeError("The take's latent is not in the film's latent folder.")
    if not os.path.isfile(src):
        raise TakeError("The take's latent file is missing.")
    if not re.fullmatch(r"[a-z0-9]{1,32}", str(film or "")):
        raise TakeError("Bad film id.")
    scene, index = _number(scene, "scene"), _number(index, "clip number")
    folder = os.path.join(root, f"film-{film}", f"scene-{scene}")
    os.makedirs(folder, exist_ok=True)
    name = f"clip_{index:05d}.safetensors"
    dest = os.path.join(folder, name)
    # copyfile (new modification time), so Chain Upscale sees the slot changed
    shutil.copyfile(src, dest + ".part")
    os.replace(dest + ".part", dest)
    return {"path": f"{ROOT}/film-{film}/scene-{scene}/{name}"}
