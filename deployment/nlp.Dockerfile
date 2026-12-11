FROM python:3.12-slim
WORKDIR /app
COPY --chown=10001:10001 nlp_service/ ./nlp_service/
RUN --mount=type=secret,id=build_ca \
    if [ -r /run/secrets/build_ca ]; then export PIP_CERT=/run/secrets/build_ca; fi; \
    pip install --no-cache-dir -r nlp_service/requirements.txt
USER 10001
ENV PYTHONUNBUFFERED=1
CMD ["python", "-m", "uvicorn", "nlp_service.app.main:app", "--host", "0.0.0.0", "--port", "8009", "--no-access-log"]
