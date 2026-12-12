FROM python:3.11-slim

RUN apt-get update && apt-get install -y --no-install-recommends \
    git \
    g++ \
    default-jdk-headless \
    nodejs \
    npm \
    curl \
    && rm -rf /var/lib/apt/lists/*

WORKDIR /app

COPY backend/requirements.txt /app/backend/requirements.txt
RUN pip install --no-cache-dir -r /app/backend/requirements.txt

COPY frontend /app/frontend
RUN cd /app/frontend && npm ci && npm run build

COPY backend /app/backend

WORKDIR /app/backend
EXPOSE 8000

CMD ["sh", "-c", "uvicorn main:app --host 0.0.0.0 --port ${PORT:-8000}"]
