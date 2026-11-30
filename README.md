# UPSC Prep App (1995–2026)

Topic-wise UPSC Prelims PYQ browser with an AI Notes & Discussion Chat.

## Stack
- **Backend:** Django 5 + Django Ninja (Python `.venv`)
- **Database:** SQLite (`backend/db.sqlite3`)
- **Frontend:** React + TypeScript + Vite

## Run Locally

### 1. Backend
```powershell
cd backend
.\.venv\Scripts\Activate.ps1
python manage.py runserver
```

Backend runs at `http://127.0.0.1:8000` (Admin at `http://127.0.0.1:8000/admin/`).

### 2. Frontend
In a second terminal:
```powershell
cd frontend
npm run dev
```

Open `http://localhost:5173`.
