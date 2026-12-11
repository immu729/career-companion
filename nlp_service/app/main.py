import os
import time
from contextlib import asynccontextmanager
from threading import BoundedSemaphore
from typing import Annotated, Literal

from fastapi import FastAPI, HTTPException, Request
from fastapi.exceptions import RequestValidationError
from fastapi.responses import JSONResponse
from pydantic import BaseModel, Field, StringConstraints

from .engine import DEFAULT_CACHE, MODEL, REVISION, SentenceEncoder, TargetCache, compare

Text = Annotated[str, StringConstraints(min_length=1, max_length=700)]


class Target(BaseModel):
    key: Annotated[str, StringConstraints(max_length=120)] | None = None
    semantic: list[Text] = Field(max_length=12)
    projects: list[Text] = Field(max_length=6)


class Comparison(BaseModel):
    method: Literal["auto", "tfidf", "hybrid"] = "auto"
    candidate: list[Text] = Field(max_length=28)
    projects: list[Text] = Field(max_length=12)
    targets: list[Target] = Field(min_length=1, max_length=32)


class Invalidation(BaseModel):
    key: Annotated[str, StringConstraints(min_length=1, max_length=120)]


@asynccontextmanager
async def lifespan(app):
    app.state.cache = TargetCache()
    app.state.encoder = None
    app.state.reason = None
    app.state.slots = BoundedSemaphore(2)
    started = time.perf_counter()
    if os.getenv("NLP_DISABLE_MODEL") == "1":
        app.state.reason = "The local embedding model is disabled."
    else:
        try:
            app.state.encoder = SentenceEncoder(os.getenv("MODEL_DIR") or DEFAULT_CACHE)
        except Exception:
            app.state.reason = "The local model could not be loaded. Prepare the model cache and restart NLP."
    app.state.startup_ms = round((time.perf_counter() - started) * 1000, 1)
    yield


app = FastAPI(lifespan=lifespan, docs_url=None, redoc_url=None)

@app.exception_handler(RequestValidationError)
def invalid_input(_request, _error):
    return JSONResponse(status_code=422, content={"error": "Invalid comparison input."})


@app.get("/health")
def health(request: Request):
    state = request.app.state
    return {
        "ready": True, "embeddingReady": state.encoder is not None, "model": MODEL, "revision": REVISION,
        "reason": state.reason, "modelLoadMs": state.startup_ms,
    }


@app.post("/compare")
def run(body: Comparison, request: Request):
    state = request.app.state
    if not state.slots.acquire(blocking=False):
        raise HTTPException(503, "NLP service is busy.")
    started = time.perf_counter()
    try:
        encoder = None if body.method == "tfidf" else state.encoder
        reason = "TF-IDF was explicitly requested." if body.method == "tfidf" else state.reason
        try:
            results = compare(body.candidate, body.projects, [target.model_dump() for target in body.targets], encoder, state.cache)
        except (RuntimeError, ValueError):
            encoder = None
            reason = "The local model could not complete this comparison."
            results = compare(body.candidate, body.projects, [target.model_dump() for target in body.targets])
        return {
            "mode": "hybrid" if encoder else "tfidf",
            "model": MODEL if encoder else "scikit-learn TF-IDF",
            "revision": REVISION if encoder else "1.8.0",
            "reason": None if encoder else reason,
            "results": results,
            "computeMs": round((time.perf_counter() - started) * 1000, 1),
        }
    finally:
        state.slots.release()


@app.post("/invalidate", status_code=204)
def invalidate(body: Invalidation, request: Request):
    request.app.state.cache.invalidate(body.key)
