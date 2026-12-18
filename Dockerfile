FROM python:3.12-slim

ENV PYTHONDONTWRITEBYTECODE=1 \
    PYTHONUNBUFFERED=1 \
    PORT=8080

WORKDIR /app

COPY requirements.txt .
RUN pip install --no-cache-dir -r requirements.txt

COPY server.py .
COPY voice_website_builder_reference.json ./voice_website_builder_reference.json
COPY public ./public

EXPOSE 8080

CMD ["python", "server.py"]