FROM python:3.14-slim

ENV PYTHONDONTWRITEBYTECODE=1 PYTHONUNBUFFERED=1 DJANGO_SETTINGS_MODULE=config.settings_docker
WORKDIR /app

COPY requirements.txt requirements-docker.txt ./
RUN pip install --no-cache-dir -r requirements-docker.txt

COPY . .
RUN DATA_DIR=/nowhere python manage.py collectstatic --noinput \
 && useradd --system --uid 10001 app \
 && mkdir /data && chown app /data

USER app
EXPOSE 8000
CMD ["python", "docker_start.py"]
