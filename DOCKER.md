# Run the CRM with Docker

Two containers:

| Container | Contents |
|-----------|----------|
| `web`     | nginx with the built React app; the only one open to the network |
| `backend` | Django API and admin |

The database is SQLite, kept in the `crm-data` volume. No database container is needed.

## What to copy to the server

`docker-compose.yml`, `.env.example`, `backend/`, `frontend/` and `import/`.
Leave out `.venv`, `node_modules`, `share/`, the backup files and `*.sqlite3` (except as below).

## First start

1. Install Docker Engine with the Compose plugin on the server.
2. `cp .env.example .env`, then set `ALLOWED_HOSTS` to the server's IP or domain.
3. Choose where the data comes from:
   - **Your current data:** copy `backend/db.sqlite3` to `import/db.sqlite3`.
     Change the demo passwords (`admin123`, `market123`) first, or straight after starting.
   - **Empty CRM:** set a strong `ADMIN_PASSWORD` in `.env`.
4. `docker compose up -d --build`
5. Open `http://your-server-ip/`

Check it: `docker compose ps` and `docker compose logs backend`.

## Everyday commands

    docker compose up -d --build      # after changing code
    docker compose down               # stop (data is kept)
    docker compose exec backend python manage.py changepassword admin

**Never run `docker compose down -v`**: `-v` deletes the database.

## Backup

    docker compose exec backend python -c "import sqlite3; s=sqlite3.connect('/data/db.sqlite3'); d=sqlite3.connect('/data/backup.sqlite3'); s.backup(d); d.close()"
    docker compose cp backend:/data/backup.sqlite3 ./backup.sqlite3

## Before real use on the internet

- Put HTTPS in front (for example Caddy or nginx with a certificate), then set `HTTPS=1`.
  Over plain http, passwords travel unencrypted.
- To send real email, fill in the `EMAIL_...` lines of `.env` (see `.env.example`), restart, then test with
  `docker compose exec backend python manage.py sendtestemail you@example.com`.
  Until then, emails are only printed in the backend log.
- Delete `import/db.sqlite3` after the first start.
