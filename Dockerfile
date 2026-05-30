FROM python:3.12-slim

WORKDIR /app

# Install system dependencies
RUN apt-get update && apt-get install -y --no-install-recommends \
    build-essential \
    libpq-dev \
    curl \
    && rm -rf /var/lib/apt/lists/*

# Copy only the production requirements file to leverage Docker build cache
COPY backend/requirements-prod.txt .

# Install dependencies using the production-optimized CPU wheel registry
RUN pip install --no-cache-dir -r requirements-prod.txt

# Copy the rest of the application
COPY backend/ ./backend/
COPY alembic.ini .

# Expose FastAPI default port
EXPOSE 8000

# Command to start the application using Uvicorn
CMD ["uvicorn", "backend.main:app", "--host", "0.0.0.0", "--port", "8000"]