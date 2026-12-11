"""Download the pinned model once. Runtime inference has no download path."""
import hashlib
import os
import sys
import tempfile
from pathlib import Path
from urllib.request import urlopen

from nlp_service.app.engine import DEFAULT_CACHE, MODEL, REVISION

FILES = {
    "tokenizer.json": ("tokenizer.json", "be50c3628f2bf5bb5e3a7f17b1f74611b2561a3a27eeab05e5aa30f411572037"),
    "model.onnx": ("onnx/model.onnx", "6fd5d72fe4589f189f8ebc006442dbb529bb7ce38f8082112682524616046452"),
}


def digest(path):
    with path.open("rb") as source:
        return hashlib.file_digest(source, "sha256").hexdigest()


def main():
    directory = Path(os.getenv("MODEL_DIR") or DEFAULT_CACHE)
    directory.mkdir(parents=True, exist_ok=True)
    for name, (remote, expected) in FILES.items():
        target = directory / name
        if target.exists() and expected and digest(target) == expected:
            target.chmod(0o644)
            print(f"Verified {name}")
            continue
        with tempfile.NamedTemporaryFile(dir=directory, delete=False) as staging:
            temporary = Path(staging.name)
            try:
                with urlopen(f"https://huggingface.co/{MODEL}/resolve/{REVISION}/{remote}", timeout=45) as response:
                    while chunk := response.read(1024 * 1024):
                        staging.write(chunk)
                staging.flush()
                if expected and digest(temporary) != expected:
                    raise RuntimeError(f"SHA-256 mismatch for {name}")
                temporary.replace(target)
                target.chmod(0o644)
                print(f"Prepared {name}")
            finally:
                temporary.unlink(missing_ok=True)


if __name__ == "__main__":
    try:
        main()
    except (OSError, RuntimeError) as error:
        sys.exit(f"Model preparation failed: {error}")
