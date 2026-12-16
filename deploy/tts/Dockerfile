# Reads texts from the Twitch chat aloud (Piper, two free German voices). Everything is pinned and
# the running container has no internet access: see docker-compose.web.yml.
FROM python:3.11-slim
ENV PYTHONDONTWRITEBYTECODE=1 PYTHONUNBUFFERED=1 PIP_NO_CACHE_DIR=1
RUN pip install piper-tts==1.8.0 onnxruntime==1.30.0
COPY fetch.py server.py /app/
RUN python /app/fetch.py
USER nobody
CMD ["python", "/app/server.py"]
