FROM python:3.12-slim

WORKDIR /app

ENV PYTHONDONTWRITEBYTECODE=1
ENV PYTHONUNBUFFERED=1

# Install system dependencies

RUN apt-get update && apt-get install -y --no-install-recommends \
    build-essential \
    libpq-dev \
    curl \
    && rm -rf /var/lib/apt/lists/*

# Copy only production requirements first for Docker cache

COPY backend/requirements-prod.txt ./requirements-prod.txt

# Install Python dependencies

RUN python -m pip install --upgrade pip \
    && pip install --no-cache-dir \
        --extra-index-url https://download.pytorch.org/whl/cpu \
        -r requirements-prod.txt

# Verify important runtime dependency is installed

RUN python -c "import resend; print('resend ok')" \
    && python -c "from fastembed import TextEmbedding; list(TextEmbedding('sentence-transformers/all-MiniLM-L6-v2').embed(['warmup'])); print('fastembed model ok')"

# Copy backend app

COPY backend/ ./backend/
COPY alembic.ini ./alembic.ini

# Railway provides PORT dynamically

EXPOSE 8000

CMD ["sh", "-c", "uvicorn backend.main:app --host 0.0.0.0 --port ${PORT:-8000}"]
