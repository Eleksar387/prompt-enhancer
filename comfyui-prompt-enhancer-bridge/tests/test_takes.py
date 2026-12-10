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


if __name__ == "__main__":
    unittest.main()
