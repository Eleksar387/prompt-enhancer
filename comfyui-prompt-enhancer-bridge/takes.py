# Iterative films: the chosen take's latent is COPIED into the film's scene folder
# (h3_context_pe/film-<id>/scene-N/clip_0000K.safetensors), which the next clip
# continues from and H3 Chain Upscale reads. The take itself stays where it was
# rendered, so choosing again never loses anything. Only delete_take removes files,
# when the user asks for it in the app. Stdlib only (tests/test_takes.py).

import os
import re
import shutil
import time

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


def _inside(output_dir, ref):
    root = os.path.realpath(output_dir)
    path = os.path.realpath(os.path.join(root, str(ref.get("subfolder") or ""), str(ref.get("filename") or "")))
    if os.path.commonpath([root, path]) != root:
        raise TakeError("That path leads outside ComfyUI's output folder.")
    return path


def _remove(path):
    # Windows refuses while the file is still being streamed to the browser.
    for attempt in range(6):
        try:
            os.remove(path)
            return
        except FileNotFoundError:
            return
        except PermissionError:
            if attempt == 5:
                raise TakeError(f"{os.path.basename(path)} is in use. Try again in a moment.")
            time.sleep(0.5)


def delete_take(output_dir, film, take, video=None, latent=None, slot=None):
    """Permanently deletes one take of an iterative film. Any web page can reach
    ComfyUI, so only files that are recognisably this film's are accepted, and all
    are checked before the first one is removed. Returns {deleted: n}."""
    for value, label in ((film, "film id"), (take, "take id")):
        if not re.fullmatch(r"[a-z0-9]{1,32}", str(value or "")):
            raise TakeError(f"Bad {label}.")
    root = os.path.realpath(os.path.join(output_dir, ROOT))
    paths = []
    if (latent or slot) and not video:
        raise TakeError("A take is deleted together with its video.")
    if video:
        path = _inside(output_dir, video)
        stem, ext = os.path.splitext(os.path.basename(path))
        if ext.lower() not in (".mp4", ".webm", ".mkv", ".mov") or not re.fullmatch(rf"film-{film}-c\d{{2,}}-{take}(_\d+_?)?", stem):
            raise TakeError("That video is not this take's.")
        paths.append(path)
        paths.append(_inside(output_dir, {"subfolder": os.path.join(os.path.dirname(path), "pe_preview"), "filename": stem + ".mp4"}))
    if latent:
        path = _inside(output_dir, latent)
        # takes save to h3_context_pe/<run>/t<k>/ (older ones to <run>/), never film-<id>/
        parts = os.path.relpath(path, root).split(os.sep)
        in_run = len(parts) == 2 or (len(parts) == 3 and re.fullmatch(r"t\d+", parts[1]))
        if not in_run or parts[0] == ".." or parts[0].startswith("film-") or not path.endswith(".safetensors"):
            raise TakeError("That latent is not a take's latent.")
        paths.append(path)
    if slot:
        scene, index = _number(slot.get("scene"), "scene"), _number(slot.get("index"), "clip number")
        paths.append(os.path.join(root, f"film-{film}", f"scene-{scene}", f"clip_{index:05d}.safetensors"))
    there = [p for p in paths if os.path.isfile(p)]
    for path in there:
        _remove(path)
    return {"deleted": len(there)}
