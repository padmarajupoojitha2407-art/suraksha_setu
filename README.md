# Suraksha Setu

A React + Vite frontend and FastAPI backend prototype for a citizen safety portal. It demonstrates citizen registration/login, emergency request creation, case tracking, department dashboards, responder assignment, hospital updates, and a scripted support chat.

> **Safety notice:** This is a demonstration prototype only. It does not contact emergency services, dispatch responders, or place calls. In India, call **112** directly in an actual emergency. Do not use this prototype to coordinate real emergencies or store real medical/personal records.

## Project structure

```text
suraksha_setu/
├── frontend/
│   ├── index.html
│   ├── package.json
│   ├── .env.example
│   └── src/
│       ├── App.jsx
│       ├── App.css
│       ├── index.css
│       ├── api.js
│       └── main.jsx
├── backend/
│   ├── main.py
│   ├── functions.py
│   ├── requirements.txt
│   └── .env.example
├── .gitignore
└── README.md
```

## Requirements

- Python 3.10 or newer
- Node.js 20 or newer (LTS recommended)
- npm

## 1. Run the backend (macOS / Linux)

From the repository root:

```bash
cd backend
python3 -m venv .venv
source .venv/bin/activate
pip install -r requirements.txt
cp .env.example .env
```

Edit `backend/.env` and set a long random `SECRET_KEY`. Keep `.env` private; it is ignored by Git.

Start the API:

```bash
uvicorn main:app --reload --port 8000
```

- API: http://127.0.0.1:8000
- Interactive API docs: http://127.0.0.1:8000/docs

The SQLite database and demo responder records are initialized by the backend when it runs.

## 2. Run the frontend

Open a second terminal at the repository root:

```bash
cd frontend
npm install
cp .env.example .env
npm run dev
```

Open the local URL printed by Vite, normally http://localhost:5173.

The frontend `.env` contains:

```env
VITE_API_URL=http://127.0.0.1:8000
```

If you change the API URL, restart the Vite development server. Browser geolocation works on localhost or HTTPS and requires user permission.

## 3. Demo department accounts

Create demo-only administrator accounts through the backend's `/auth/demo-admins` endpoint. For example, with the backend running:

```bash
curl -X POST http://127.0.0.1:8000/auth/demo-admins \
  -H 'Content-Type: application/json' \
  -d '{"full_name":"Demo Super Admin","email":"superadmin@suraksha.test","phone":"9000000001","password":"DemoPass123!","role":"super_admin"}'
```

Other supported demo roles include `police_admin`, `fire_admin`, and `hospital_admin`. For a hospital admin, provide `facility_name` matching the hospital name used when assigning an ambulance case. These are test credentials only; change them for local demos and never use them in production.

The demo-admin bootstrap route is intended only for local development. Disable it and replace it with an invitation/approval process before deployment.

## 4. Suggested demo flow

1. Register a citizen account in the Citizen portal.
2. Log in, choose Emergency, select a department, allow location access, and create a demo request.
3. Log out and sign in with the demo super-admin account.
4. Load cases, open a case, and assign a demo responder. For ambulance cases, use the hospital facility name configured for the hospital admin.
5. Sign in with the matching department or hospital account to review permitted cases and post demo updates.

## 5. Troubleshooting

- **Blank page:** In the frontend terminal run `npm run build` and inspect the first error. Also open browser DevTools → Console. Confirm `frontend/src/main.jsx` imports `./App.jsx` and `./index.css`, and that `frontend/index.html` contains `<div id="root"></div>`.
- **API/network error:** Confirm the backend is running on port 8000 and `frontend/.env` points to `http://127.0.0.1:8000`.
- **CORS error:** Add the exact frontend origin (for example `http://localhost:5173`) to `CORS_ORIGINS` in `backend/.env`, then restart the backend.
- **Location unavailable:** Allow location permission and use localhost or HTTPS.

## 6. Before any real deployment

This prototype is not production-ready. A real service requires security and privacy review, HTTPS, strong secret management, robust authentication/session handling, rate limiting, audit logs, access controls, encrypted storage, data-retention rules, verified staff onboarding, patient consent, and formal integrations with authorized emergency agencies and hospitals. Never store real medical records in this demo.
