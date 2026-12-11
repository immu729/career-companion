import os
import unittest

import numpy as np
from nlp_service.app.engine import DEFAULT_CACHE, SentenceEncoder, TargetCache, compare, tfidf_matrix


class SimilarityTest(unittest.TestCase):
    def test_tfidf_handles_blank_and_scores_overlap(self):
        matrix = tfidf_matrix(["validate requests in JavaScript", "write poems"], ["validate HTTP requests"])
        self.assertGreater(matrix[0][0], matrix[0][1])
        self.assertEqual(tfidf_matrix(["?"], ["!"])[0][0], 0)

    def test_fallback_compares_same_candidate_and_target_indices(self):
        target = [{"semantic": ["write integration tests"], "projects": [], "key": "demo"}]
        result = compare(["designed furniture", "write integration tests"], [], target)[0]
        self.assertEqual(result["semantic"]["best"][0]["candidate"], 1)
        self.assertEqual(result["projects"]["similarity"], 0)

    def test_cache_invalidation_and_eviction(self):
        cache = TargetCache(limit=1)
        key = ("held", "revision", "digest")
        cache.put(key, [1])
        self.assertEqual(cache.get(key), [1])
        cache.put(("new", "revision", "digest"), [2])
        self.assertIsNone(cache.get(key))
        cache.invalidate("new")
        self.assertIsNone(cache.get(("new", "revision", "digest")))

    @unittest.skipUnless((DEFAULT_CACHE / "model.onnx").exists() or os.getenv("MODEL_DIR"), "Prepare model to run real inference.")
    def test_real_cpu_embeddings_are_normalized_and_preserve_long_input(self):
        encoder = SentenceEncoder(os.getenv("MODEL_DIR") or DEFAULT_CACHE)
        inputs = ["Built HTTP services with JavaScript", "Developed backend APIs", "The painting has yellow flowers"]
        vectors = encoder.encode(inputs)
        np.testing.assert_allclose(np.linalg.norm(vectors, axis=1), [1, 1, 1], atol=1e-5)
        self.assertGreater(vectors[0] @ vectors[1], vectors[0] @ vectors[2])
        shared = "restaurant food drinks lunch " * 110
        self.assertFalse(np.allclose(encoder.encode([shared + "database", shared + "football"])[0], encoder.encode([shared + "football"])[0]))


if __name__ == "__main__":
    unittest.main()
