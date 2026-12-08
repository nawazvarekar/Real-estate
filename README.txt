Wow Infratech CRM

backend/   Django JSON API and database   http://127.0.0.1:8000/api/
frontend/  React app (Vite)               http://127.0.0.1:5173

Run both: double-click start.bat. Open the frontend address (5173).

Manual:
  cd backend  &&  ..\.venv\Scripts\python manage.py runserver 127.0.0.1:8000
  cd frontend &&  npm install  &&  npm run dev

The Vite dev server forwards /api, /admin and /static to Django.
backup-before-react.zip holds the previous single-app version.
