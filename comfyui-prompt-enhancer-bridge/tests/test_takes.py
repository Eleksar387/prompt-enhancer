import os
import sys
import tempfile
import unittest

sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
import takes  # noqa: E402


class ApproveTake(unittest.TestCase):
    def setUp(self):
        self.out = tempfile.mkdtemp()
        for run, data in (("r1", b"one"), ("r2", b"two")):
            os.makedirs(os.path.join(self.out, "h3_context_pe", run, "t1"))
            with open(os.path.join(self.out, "h3_context_pe", run, "t1", "clip_00002.safetensors"), "wb") as f:
                f.write(data)

    def latent(self, run):
        return {"subfolder": f"h3_context_pe/{run}/t1", "filename": "clip_00002.safetensors"}

    def read(self, *parts):
        with open(os.path.join(self.out, *parts), "rb") as f:
            return f.read()

    def test_copies_and_rechoosing_keeps_both_takes(self):
        path = takes.approve_take(self.out, self.latent("r1"), "abc", 1, 2)["path"]
        self.assertEqual(path, "h3_context_pe/film-abc/scene-1/clip_00002.safetensors")
        self.assertEqual(self.read(path), b"one")
        takes.approve_take(self.out, self.latent("r2"), "abc", 1, 2)
        self.assertEqual(self.read(path), b"two")
        for run, data in (("r1", b"one"), ("r2", b"two")):
            self.assertEqual(self.read("h3_context_pe", run, "t1", "clip_00002.safetensors"), data)

    def test_rejects_paths_and_ids_outside_the_film_folder(self):
        for latent, film in (({"subfolder": "..", "filename": "x.safetensors"}, "abc"),
                             (self.latent("r1"), "../evil"), (self.latent("nope"), "abc")):
            with self.assertRaises(takes.TakeError):
                takes.approve_take(self.out, latent, film, 1, 2)


class DeleteTake(unittest.TestCase):
    def setUp(self):
        self.out = tempfile.mkdtemp()
        self.video = {"subfolder": "video", "filename": "film-abc-c02-k1_00001_.mp4"}
        self.latent = {"subfolder": "h3_context_pe/r1/t1", "filename": "clip_00002.safetensors"}
        self.files = ["video/film-abc-c02-k1_00001_.mp4", "video/pe_preview/film-abc-c02-k1_00001_.mp4",
                      "h3_context_pe/r1/t1/clip_00002.safetensors", "h3_context_pe/film-abc/scene-1/clip_00002.safetensors"]
        self.others = ["video/film-abc-c02-k2_00001_.mp4", "h3_context_pe/film-abc/scene-1/clip_00001.safetensors", "keep.mp4"]
        for name in self.files + self.others:
            os.makedirs(os.path.dirname(os.path.join(self.out, name)), exist_ok=True)
            open(os.path.join(self.out, name), "wb").close()

    def there(self, names):
        return [os.path.isfile(os.path.join(self.out, n)) for n in names]

    def test_deletes_only_this_take_and_a_second_call_is_fine(self):
        slot = {"scene": 1, "index": 2}
        self.assertEqual(takes.delete_take(self.out, "abc", "k1", self.video, self.latent, slot), {"deleted": 4})
        self.assertEqual(self.there(self.files), [False] * 4)
        self.assertEqual(self.there(self.others), [True] * 3)
        self.assertEqual(takes.delete_take(self.out, "abc", "k1", self.video, self.latent, slot), {"deleted": 0})

    def test_without_a_slot_the_scene_copy_stays(self):
        takes.delete_take(self.out, "abc", "k1", self.video, self.latent)
        self.assertEqual(self.there(self.files), [False, False, False, True])

    def test_accepts_the_latent_of_an_older_take(self):
        latent = {"subfolder": "h3_context_pe/r0", "filename": "clip_00001.safetensors"}
        os.makedirs(os.path.join(self.out, latent["subfolder"]))
        open(os.path.join(self.out, latent["subfolder"], latent["filename"]), "wb").close()
        self.assertEqual(takes.delete_take(self.out, "abc", "k1", self.video, latent), {"deleted": 3})

    def test_refuses_foreign_files_and_removes_nothing(self):
        bad = (
            {"video": {"subfolder": "", "filename": "keep.mp4"}},
            {"video": {"subfolder": "video", "filename": "film-abc-c02-k2_00001_.mp4"}},
            {"video": {"subfolder": "..", "filename": "film-abc-c02-k1_00001_.mp4"}},
            {"video": self.video, "latent": {"subfolder": "h3_context_pe/film-abc/scene-1", "filename": "clip_00001.safetensors"}},
            {"video": self.video, "latent": {"subfolder": "", "filename": "model.safetensors"}},
            {"video": self.video, "slot": {"scene": "../..", "index": 1}},
            {"video": self.video, "latent": {"subfolder": "h3_context_pe/film-abc", "filename": "x.safetensors"}},
            {"latent": self.latent},
            {"slot": {"scene": 1, "index": 2}},
        )
        for kwargs in bad:
            with self.assertRaises(takes.TakeError):
                takes.delete_take(self.out, "abc", "k1", **kwargs)
        with self.assertRaises(takes.TakeError):
            takes.delete_take(self.out, "../x", "k1", self.video)
        self.assertEqual(self.there(self.files + self.others), [True] * 7)


if __name__ == "__main__":
    unittest.main()
