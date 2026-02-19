# Staff Time Tracker – Fly.io
FROM python:3.11-slim

WORKDIR /app

# Install dependencies
COPY requirements.txt .
RUN pip install --no-cache-dir -r requirements.txt

# App and static files
COPY server.py .
COPY index.html manager.html app.js styles.css entec-logo.png ./

# Create data dir for persistent volume mount
RUN mkdir -p /data

ENV PORT=8080
ENV DATA_DIR=/data

EXPOSE 8080

CMD ["gunicorn", "--bind", "0.0.0.0:8080", "--workers", "1", "server:app"]
