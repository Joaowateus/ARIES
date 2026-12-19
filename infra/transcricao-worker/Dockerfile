# Worker local de transcrição do ARIES (Doutrina v15).
# faster-whisper small int8 em CPU: sem GPU, sem custo de API de terceiro.
FROM python:3.12-slim

ENV PYTHONUNBUFFERED=1 \
    PIP_NO_CACHE_DIR=1 \
    HF_HOME=/modelos \
    HOME=/home/worker

RUN useradd --create-home --uid 10001 worker \
    && mkdir -p /modelos \
    && chown worker:worker /modelos

WORKDIR /app
COPY requirements.txt .
RUN pip install --no-cache-dir -r requirements.txt
COPY worker.py .

USER worker
# O modelo (~500 MB) baixa na primeira subida para o volume /modelos.
VOLUME ["/modelos"]
CMD ["python", "worker.py"]
