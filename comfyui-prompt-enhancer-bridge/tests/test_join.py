# Offline test for join.py, using a real ffmpeg on generated clips. Run with:
#   python3 comfyui-prompt-enhancer-bridge/tests/test_join.py

import os
import shutil
import subprocess
import sys
import tempfile

sys.path.insert(0, os.path.join(os.path.dirname(__file__), ".."))
import join  # noqa: E402

FFMPEG = join.find_ffmpeg()


def make_clip(path, seconds):
    subprocess.run([FFMPEG, "-loglevel", "error", "-f", "lavfi", "-i", f"testsrc=size=64x64:rate=24:duration={seconds}",
                    "-f", "lavfi", "-i", f"sine=frequency=440:sample_rate=32000:duration={seconds}",
                    "-c:v", "libx264", "-pix_fmt", "yuv444p", "-c:a", "aac", "-shortest", path], check=True)


def duration(path):
    out = subprocess.run([FFMPEG, "-i", path], capture_output=True, text=True).stderr
    h, m, s = out.split("Duration: ")[1].split(",")[0].split(":")
    return int(h) * 3600 + int(m) * 60 + float(s)


def expect_error(fn):
    try:
        fn()
    except join.JoinError:
        return
    raise AssertionError("expected JoinError")


root = tempfile.mkdtemp()
try:
    os.makedirs(os.path.join(root, "video"))
    make_clip(os.path.join(root, "video", "a.mp4"), 1)
    make_clip(os.path.join(root, "video", "b.mp4"), 2)
    files = [{"filename": "a.mp4", "subfolder": "video"}, {"filename": "b.mp4", "subfolder": "video"}]

    first = join.join_film(root, files, "My Film: 1")
    assert first == {"filename": "My-Film-1-film.mp4", "subfolder": "video"}, first
    path = os.path.join(root, "video", first["filename"])
    assert abs(duration(path) - 3.0) < 0.15, duration(path)
    print("ok - joins the clips in order into one film")

    before = os.path.getmtime(path)
    second = join.join_film(root, files, "My Film: 1")
    assert second["filename"] == "My-Film-1-film_2.mp4" and os.path.getmtime(path) == before
    print("ok - never overwrites an existing film")

    expect_error(lambda: join.join_film(root, [{"filename": "../../x.mp4", "subfolder": "video"}], "t"))
    expect_error(lambda: join.join_film(root, [{"filename": "missing.mp4", "subfolder": "video"}], "t"))
    expect_error(lambda: join.join_film(root, [], "t"))
    print("ok - rejects outside, missing and empty input")

    clip = os.path.join(root, "video", "a.mp4")
    original = os.path.getsize(clip), os.path.getmtime(clip)
    preview = join.preview_clip(root, files[0])
    assert preview == {"filename": "a.mp4", "subfolder": os.path.join("video", "pe_preview")}, preview
    info = subprocess.run([FFMPEG, "-i", os.path.join(root, preview["subfolder"], "a.mp4")], capture_output=True, text=True).stderr
    assert "yuv420p" in info, info
    assert join.preview_clip(root, files[0]) == preview
    assert (os.path.getsize(clip), os.path.getmtime(clip)) == original
    print("ok - preview is a 4:2:0 copy, the clip itself stays")
finally:
    shutil.rmtree(root)
