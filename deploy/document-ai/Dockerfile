FROM python:3.11-slim
ARG ENGINE=paddle
ENV PYTHONUNBUFFERED=1 DOC_AI_PROVIDER=${ENGINE} HOME=/home/reader
RUN apt-get update && apt-get install -y --no-install-recommends libgl1 libglib2.0-0 libgomp1 && rm -rf /var/lib/apt/lists/*
WORKDIR /app
COPY requirements.txt .
RUN pip install --no-cache-dir -r requirements.txt && \
    if [ "$ENGINE" = "paddle" ]; then pip install --no-cache-dir 'paddlepaddle==3.2.2' 'paddleocr[doc-parser]==3.3.2'; \
    elif [ "$ENGINE" = "docling" ]; then pip install --no-cache-dir 'docling==2.57.0'; \
    else exit 1; fi
RUN useradd --create-home --uid 10001 reader
COPY app.py .
USER reader
EXPOSE 8088
CMD ["uvicorn", "app:app", "--host", "0.0.0.0", "--port", "8088", "--workers", "1", "--no-access-log"]