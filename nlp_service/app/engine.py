import hashlib
import os
import threading
import time
from collections import OrderedDict
from pathlib import Path

import numpy as np
import onnxruntime as ort
from sklearn.feature_extraction.text import TfidfVectorizer
from tokenizers import Tokenizer

MODEL = "sentence-transformers/all-MiniLM-L6-v2"
REVISION = "c9745ed1d9f207416be6d2e6f8de32d1f16199bf"
DEFAULT_CACHE = Path(__file__).resolve().parents[2] / ".model-cache"


class SentenceEncoder:
    def __init__(self, directory):
        options = ort.SessionOptions()
        options.intra_op_num_threads = max(1, min(4, int(os.getenv("NLP_THREADS", "2"))))
        options.inter_op_num_threads = 1
        self.session = ort.InferenceSession(
            str(Path(directory) / "model.onnx"), sess_options=options, providers=["CPUExecutionProvider"]
        )
        self.tokenizer = Tokenizer.from_file(str(Path(directory) / "tokenizer.json"))
        self.tokenizer.no_truncation()
        self.tokenizer.no_padding()
        self.input_names = {value.name for value in self.session.get_inputs()}
        self.guard = threading.Lock()

    def encode(self, texts):
        if not texts:
            return np.zeros((0, 384), dtype=np.float32)
        sep = self.tokenizer.token_to_id("[SEP]")
        cls = self.tokenizer.token_to_id("[CLS]")
        with self.guard:
            tokenized = self.tokenizer.encode_batch(texts, add_special_tokens=False)
        sequences = []
        owners = []
        for index, encoding in enumerate(tokenized):
            ids = encoding.ids
            for offset in range(0, max(1, len(ids)), 254):
                sequences.append([cls, *ids[offset : offset + 254], sep])
                owners.append(index)
        vectors = np.zeros((len(texts), 384), dtype=np.float32)
        for start in range(0, len(sequences), 32):
            batch = sequences[start : start + 32]
            width = max(map(len, batch))
            ids = np.zeros((len(batch), width), dtype=np.int64)
            mask = np.zeros_like(ids)
            for index, sequence in enumerate(batch):
                ids[index, : len(sequence)] = sequence
                mask[index, : len(sequence)] = 1
            available = {"input_ids": ids, "attention_mask": mask, "token_type_ids": np.zeros_like(ids)}
            output = self.session.run(None, {key: available[key] for key in self.input_names})[0]
            pooled = (output * mask[:, :, None]).sum(axis=1) / mask.sum(axis=1, keepdims=True)
            for owner, vector in zip(owners[start : start + 32], pooled):
                vectors[owner] += vector
        return vectors / np.maximum(np.linalg.norm(vectors, axis=1, keepdims=True), 1e-9)


class TargetCache:
    def __init__(self, limit=256, ttl=900):
        self.limit = limit
        self.ttl = ttl
        self.items = OrderedDict()
        self.lock = threading.Lock()

    def get(self, key):
        with self.lock:
            record = self.items.get(key)
            if record and record[0] > time.monotonic():
                self.items.move_to_end(key)
                return record[1]
            self.items.pop(key, None)
            return None

    def put(self, key, vectors):
        with self.lock:
            self.items[key] = (time.monotonic() + self.ttl, vectors)
            self.items.move_to_end(key)
            while len(self.items) > self.limit:
                self.items.popitem(last=False)

    def invalidate(self, scope):
        with self.lock:
            for key in list(self.items):
                if key[0] == scope:
                    del self.items[key]


def summarize(matrix):
    if not matrix.size:
        return {"similarity": 0, "best": []}
    positions = np.argmax(matrix, axis=1)
    values = np.clip(matrix[np.arange(len(positions)), positions], 0, 1)
    return {
        "similarity": float(values.mean()),
        "best": [
            {"candidate": int(pos), "target": index, "cosine": float(value)}
            for index, (pos, value) in enumerate(zip(positions, values))
        ],
    }


def tfidf_matrix(candidate, target):
    if not candidate or not target:
        return np.empty((len(target), len(candidate)))
    try:
        matrix = TfidfVectorizer(
            lowercase=True, ngram_range=(1, 2), sublinear_tf=True,
            token_pattern=r"(?u)\b[\w][\w+#.]*",
        ).fit_transform([*target, *candidate])
    except ValueError:
        return np.zeros((len(target), len(candidate)))
    return (matrix[:len(target)] @ matrix[len(target):].T).toarray()


def compare(candidate, projects, targets, encoder=None, cache=None):
    if encoder is None:
        return [
            {
                "semantic": summarize(tfidf_matrix(candidate, job["semantic"])),
                "projects": summarize(tfidf_matrix(projects, job["projects"])),
            }
            for job in targets
        ]

    candidate_vectors = encoder.encode(candidate)
    project_vectors = encoder.encode(projects)
    results = []
    pending = []
    spans = []
    for job in targets:
        lines = job["semantic"] + job["projects"]
        digest = hashlib.sha256("\x00".join(lines).encode()).hexdigest()
        key = (job.get("key"), REVISION, digest)
        vectors = cache.get(key) if cache is not None and key[0] else None
        if vectors is None:
            start = len(pending)
            pending.extend(lines)
            spans.append((key, start, len(pending)))
        else:
            spans.append(None)
        results.append(vectors)
    if pending:
        embedded = encoder.encode(pending)
        for index, span in enumerate(spans):
            if span is not None:
                key, start, end = span
                vectors = embedded[start:end].copy()
                results[index] = vectors
                if cache is not None and key[0]:
                    cache.put(key, vectors)

    return [
        {
            "semantic": summarize(vectors[:len(job["semantic"])] @ candidate_vectors.T) if vectors is not None else summarize(np.zeros((0, 0))),
            "projects": summarize(vectors[len(job["semantic"]):] @ project_vectors.T) if vectors is not None else summarize(np.zeros((0, 0))),
        }
        for job, vectors in zip(targets, results)
    ]
