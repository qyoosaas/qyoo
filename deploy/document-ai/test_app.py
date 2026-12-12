import os
from pathlib import Path
import unittest
from unittest.mock import patch

from fastapi.testclient import TestClient
import app as reader


class ReaderTests(unittest.TestCase):
    def setUp(self):
        self.env = patch.dict(os.environ, {"DOC_AI_TOKEN": "unit-test-only-" + "x" * 32})
        self.env.start()
        self.client = TestClient(reader.app)
        self.headers = {"Authorization": "Bearer " + os.environ["DOC_AI_TOKEN"]}

    def tearDown(self):
        self.env.stop()

    def test_unauthenticated_health_is_refused(self):
        self.assertEqual(self.client.get("/health").status_code, 401)

    def test_health_requires_loaded_engine(self):
        with patch.object(reader, "engine", None):
            self.assertEqual(self.client.get("/health", headers=self.headers).status_code, 503)

    def test_uploaded_text_is_returned_and_temp_file_removed(self):
        paths = []
        def read(path):
            paths.append(path)
            self.assertTrue(Path(path).exists())
            return "Tax invoice no TEST-123\nTotal 105.00", 1
        with patch.object(reader, "read_document", side_effect=read):
            result = self.client.post("/v1/extract", headers=self.headers,
                                      files={"file": ("scan.png", b"test-image", "image/png")})
        self.assertEqual(result.status_code, 200)
        self.assertEqual(result.json()["raw_text"], "Tax invoice no TEST-123\nTotal 105.00")
        self.assertFalse(paths[0].exists())

    def test_rejects_unsupported_files(self):
        result = self.client.post("/v1/extract", headers=self.headers,
                                  files={"file": ("script.py", b"print(1)")})
        self.assertEqual(result.status_code, 415)

    def test_rejects_oversize_files(self):
        with patch.object(reader, "MAX_BYTES", 3):
            result = self.client.post("/v1/extract", headers=self.headers,
                                      files={"file": ("scan.png", b"1234")})
        self.assertEqual(result.status_code, 413)

    def test_preserves_table_values(self):
        self.assertEqual(reader.plain_text("<table><tr><td>Widget</td><td>100.00</td></tr></table>"), "Widget  100.00")


if __name__ == "__main__":
    unittest.main()