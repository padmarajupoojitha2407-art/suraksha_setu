# Suraksha Setu — prototype code

This is a two-portal prototype:
- Citizen portal: register/login, choose police/ambulance/fire, request browser GPS, create a demo request, view status history and patient updates, and use a scripted support chat.
- Department portal: role-specific case access, case status updates, demo responder assignment, and hospital updates for cases assigned to that hospital.

## Important prototype limits

- **No real emergency calls or dispatch happen.** The API returns `demo_mode: true`; the interface explicitly says it does not contact 112. If someone is in immediate danger, they must contact India's emergency number **112** directly.
- Demo responders are fictional. No real police officer, ambulance, fire crew or hospital is being notified.
- The chat assistant is scripted and is not medical advice, a doctor, or an emergency dispatcher.
- Patient information in this prototype must be fictional. Do not upload real medical records or real personal health information.
- The WebSocket route is only a placeholder connection. The UI currently refreshes case details when requested; production real-time delivery needs authenticated WebSockets or another notification service.
- The demo admin bootstrap endpoint is intentionally open for local testing. Disable it and replace it with an invitation/approval workflow before any public deployment.

## 1. Backend setup (Mac / zsh)

From the repository root:

```bash
cd backend
python3 -m venv .venv
source .venv/bin/activate
pip install -r requirements.txt
cp .env.example .env
```

Set a strong random `SECRET_KEY` in `backend/.env` before starting. Then run:

```bash
uvicorn main:app --reload --port 8000
```

API documentation: `http://127.0.0.1:8000/docs`

The SQLite database `suraksha.db` and demo responder records are created automatically.

## 2. Create local demo admin accounts

Use the Swagger page (`/docs`) or curl. Create a super admin first:

```bash
curl -X POST http://127.0.0.1:8000/auth/demo-admins \
  -H 'Content-Type: application/json' \
  -d '{"full_name":"Demo Super Admin","email":"superadmin@suraksha.test","phone":"9000000001","password":"DemoPass123!","role":"super_admin"}'
```

Create a police account:

```bash
curl -X POST http://127.0.0.1:8000/auth/demo-admins \
  -H 'Content-Type: application/json' \
  -d '{"full_name":"Demo Police Admin","email":"police@suraksha.test","phone":"9000000002","password":"DemoPass123!","role":"police_admin"}'
```

Create a fire account:

```bash
curl -X POST http://127.0.0.1:8000/auth/demo-admins \
  -H 'Content-Type: application/json' \
  -d '{"full_name":"Demo Fire Admin","email":"fire@suraksha.test","phone":"9000000003","password":"DemoPass123!","role":"fire_admin"}'
```

Create a hospital account. The `facility_name` must match the hospital name used when the super admin assigns an ambulance case:

```bash
curl -X POST http://127.0.0.1:8000/auth/demo-admins \
  -H 'Content-Type: application/json' \
  -d '{"full_name":"Demo Hospital Admin","email":"hospital@suraksha.test","phone":"9000000004","password":"DemoPass123!","role":"hospital_admin","facility_name":"Demo Bengaluru Hospital"}'
```

All these credentials are test-only. Change them for your local demonstration and never use them in production.

## 3. Frontend setup

Open another terminal from the repository root:

```bash
cd frontend
npm install
cp .env.example .env
npm run dev
```

Open the Vite URL, normally `http://localhost:5173`.

Browser GPS generally requires localhost or HTTPS and the user must grant location permission.

## 4. Suggested prototype workflow

1. Register a citizen account from the Citizen tab.
2. Log in as the citizen, choose Emergency, select a department and use GPS. Create a demo request.
3. Log out and log in as `superadmin@suraksha.test`.
4. Load cases, open the case, select a demo responder and assign it. For ambulance cases, enter the same hospital name configured on the hospital admin account.
5. Log out and log in as the matching department account. Police and fire admins can update their department cases. The hospital admin sees only ambulance cases assigned to its exact facility name.
6. Hospital admin can add patient updates to an assigned ambulance case. The citizen can open the case and read those updates.

## 5. Notes before real deployment

A real system needs security review, HTTPS, secure secrets, refresh-token/session management, rate limiting, audit review, encrypted and access-controlled medical document storage, explicit patient consent, retention policies, verified staff onboarding, hospital identity and case routing, and formal integrations with authorized emergency agencies. Do not use this prototype to coordinate actual emergencies.
