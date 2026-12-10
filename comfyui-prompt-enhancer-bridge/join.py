# Joins the clips of a chained film into one video. Stdlib plus the ffmpeg that
# ComfyUI already ships (imageio_ffmpeg); independent of ComfyUI's modules so it
# can be tested on its own (tests/test_join.py). Never overwrites a file.

import os
import re
import shutil
import subprocess


class JoinError(Exception):
    pass


def find_ffmpeg():
    try:
        import imageio_ffmpeg
        return imageio_ffmpeg.get_ffmpeg_exe()
    except Exception:
        exe = shutil.which("ffmpeg")
        if not exe:
            raise JoinError("No ffmpeg found (imageio_ffmpeg is missing and none is on PATH).")
        return exe


def _inside(root, *parts):
    root = os.path.realpath(root)
    path = os.path.realpath(os.path.join(root, *parts))
    if os.path.commonpath([root, path]) != root:
        raise JoinError("A clip path leads outside ComfyUI's output folder.")
    return path


def resolve_clips(output_dir, files):
    """[{filename, subfolder}] (as /history reports them) -> absolute paths."""
    paths = []
    for f in files or []:
        path = _inside(output_dir, str(f.get("subfolder") or ""), str(f.get("filename") or ""))
        if not os.path.isfile(path):
            raise JoinError(f"Clip not found: {f.get('filename')}")
        paths.append(path)
    if not paths:
        raise JoinError("No clips to join.")
    return paths


def film_path(folder, title):
    """<folder>/<title>-film.mp4, or -film_2, _3 … when that name is taken."""
    stem = re.sub(r"[^\w\- ]+", "", str(title or "")).strip().replace(" ", "-")[:120] or "film"
    path = os.path.join(folder, f"{stem}-film.mp4")
    n = 2
    while os.path.exists(path):
        path = os.path.join(folder, f"{stem}-film_{n}.mp4")
        n += 1
    return path


def ffmpeg_args(ffmpeg, paths, out):
    # The concat FILTER on decoded streams (not stream copy): copied AAC tracks
    # carry encoder priming, which would drift the sound at every join.
    args = [ffmpeg, "-hide_banner", "-loglevel", "error", "-n"]
    for p in paths:
        args += ["-i", p]
    streams = "".join(f"[{i}:v:0][{i}:a:0]" for i in range(len(paths)))
    args += ["-filter_complex", f"{streams}concat=n={len(paths)}:v=1:a=1[v][a]",
             "-map", "[v]", "-map", "[a]",
             "-c:v", "libx264", "-crf", "16", "-preset", "slow", "-pix_fmt", "yuv420p",
             "-c:a", "aac", "-b:a", "192k", "-movflags", "+faststart", out]
    return args


def join_film(output_dir, files, title, ffmpeg=None):
    """Returns {filename, subfolder} of the new film, next to the first clip."""
    paths = resolve_clips(output_dir, files)
    out = film_path(os.path.dirname(paths[0]), title)
    run = subprocess.run(ffmpeg_args(ffmpeg or find_ffmpeg(), paths, out), capture_output=True, text=True, errors="replace")
    if run.returncode != 0:
        raise JoinError(f"ffmpeg failed: {run.stderr.strip()[-800:]}")
    subfolder = os.path.relpath(os.path.dirname(out), os.path.realpath(output_dir))
    return {"filename": os.path.basename(out), "subfolder": "" if subfolder == "." else subfolder}


def preview_clip(output_dir, file, ffmpeg=None):
    """A browser-playable copy of a clip (4:2:0; the workflow saves 4:4:4) in a
    pe_preview/ folder beside it. The clip itself is not touched. Returns
    {filename, subfolder}."""
    src = resolve_clips(output_dir, [file])[0]
    folder = os.path.join(os.path.dirname(src), "pe_preview")
    os.makedirs(folder, exist_ok=True)
    out = os.path.join(folder, os.path.splitext(os.path.basename(src))[0] + ".mp4")
    if not os.path.exists(out):
        part = out + ".part.mp4"
        run = subprocess.run(
            [ffmpeg or find_ffmpeg(), "-hide_banner", "-loglevel", "error", "-y", "-i", src,
             "-c:v", "libx264", "-crf", "18", "-preset", "veryfast", "-pix_fmt", "yuv420p",
             "-c:a", "aac", "-b:a", "192k", "-movflags", "+faststart", part],
            capture_output=True, text=True, errors="replace")
        if run.returncode != 0:
            raise JoinError(f"ffmpeg failed: {run.stderr.strip()[-800:]}")
        os.replace(part, out)
    return {"filename": os.path.basename(out), "subfolder": os.path.relpath(folder, os.path.realpath(output_dir))}
