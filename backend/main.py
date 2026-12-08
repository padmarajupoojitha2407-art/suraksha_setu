import difflib
import os
import re
from datetime import datetime, timezone
from typing import Optional

from fastapi import FastAPI, Depends, Header, HTTPException, WebSocket, WebSocketDisconnect
from fastapi.middleware.cors import CORSMiddleware
from pydantic import BaseModel, EmailStr, Field
from sqlalchemy.orm import Session

import functions as dbf

app = FastAPI(
    title="Suraksha Setu API",
    description="Prototype citizen emergency reporting and department case-management platform. Demo mode only; it does not dispatch real emergency services.",
    version="1.0.0"
)
app.add_middleware(
    CORSMiddleware,
    allow_origins=os.getenv("CORS_ORIGINS", "http://localhost:5173,http://127.0.0.1:5173").split(","),
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

DEPARTMENTS = {"police", "ambulance", "fire"}
ADMIN_ROLES = {"police_admin", "hospital_admin", "fire_admin", "super_admin"}
STATUSES = {
    "Request Received", "Under Review", "Responder Assigned", "Responder On The Way",
    "Responder Arrived", "Patient Transported", "At Hospital", "Assessment In Progress",
    "Treatment In Progress", "Discharged", "Follow-up Required", "Completed", "Cancelled"
}

class RegisterRequest(BaseModel):
    full_name: str = Field(min_length=2, max_length=120)
    email: EmailStr
    phone: str = Field(min_length=7, max_length=25)
    password: str = Field(min_length=8, max_length=128)

class LoginRequest(BaseModel):
    email: EmailStr
    password: str

class EmergencyCreate(BaseModel):
    department: str
    description: str = Field(default="", max_length=2000)
    latitude: float = Field(ge=-90, le=90)
    longitude: float = Field(ge=-180, le=180)
    area: str = Field(min_length=2, max_length=100)
    city: str = Field(default="Bengaluru", max_length=80)

class StatusUpdateRequest(BaseModel):
    status: str
    note: str = Field(default="", max_length=3000)

class AssignmentRequest(BaseModel):
    responder_id: int = Field(gt=0)
    hospital_name: Optional[str] = None

class PatientUpdateRequest(BaseModel):
    update_type: str = Field(min_length=2, max_length=60)
    note: str = Field(min_length=2, max_length=4000)
    document_name: Optional[str] = Field(default=None, max_length=255)

class ChatRequest(BaseModel):
    message: str = Field(min_length=1, max_length=1500)

class DemoAdminCreate(BaseModel):
    facility_name: Optional[str] = None
    full_name: str = Field(min_length=2)
    email: EmailStr
    phone: str = Field(min_length=7)
    password: str = Field(min_length=8)
    role: str


def get_db():
    db = dbf.SessionLocal()
    try:
        yield db
    finally:
        db.close()


def current_user(authorization: Optional[str] = Header(default=None), db: Session = Depends(get_db)):
    if not authorization or not authorization.lower().startswith("bearer "):
        raise HTTPException(status_code=401, detail="Bearer token required")
    payload = dbf.decode_access_token(authorization.split(" ", 1)[1])
    if not payload:
        raise HTTPException(status_code=401, detail="Invalid or expired token")
    user = db.query(dbf.User).filter_by(user_id=int(payload["sub"])).first()
    if not user:
        raise HTTPException(status_code=401, detail="User not found")
    return user


def require_roles(*roles):
    def checker(user: dbf.User = Depends(current_user)):
        if user.role not in roles:
            raise HTTPException(status_code=403, detail="You do not have permission")
        return user
    return checker


def serialize_request(item, db):
    assignment = db.query(dbf.Assignment).filter_by(request_id=item.request_id).first()
    responder_data = None
    if assignment:
        responder = db.query(dbf.Responder).filter_by(responder_id=assignment.responder_id).first()
        if responder:
            responder_data = {
                "responder_id": responder.responder_id, "name": responder.name,
                "department": responder.department, "designation": responder.designation,
                "vehicle_id": responder.vehicle_id, "area": responder.area
            }
    citizen = db.query(dbf.User).filter_by(user_id=item.citizen_id).first()
    return {
        "request_id": item.request_id, "citizen_id": item.citizen_id,
        "citizen_name": citizen.full_name if citizen else "Citizen",
        "citizen_phone": citizen.phone if citizen else "",
        "department": item.department, "description": item.description,
        "latitude": item.latitude, "longitude": item.longitude,
        "area": item.area, "city": item.city, "status": item.status,
        "demo_mode": item.demo_mode, "created_at": item.created_at.isoformat(),
        "responder": responder_data
    }


def ensure_case_access(user, case, db):
    if user.role == "citizen" and case.citizen_id != user.user_id:
        raise HTTPException(status_code=404, detail="Case not found")
    if user.role == "police_admin" and case.department != "police":
        raise HTTPException(status_code=403, detail="Police staff can only access police cases")
    if user.role == "fire_admin" and case.department != "fire":
        raise HTTPException(status_code=403, detail="Fire staff can only access fire cases")
    # Hospital staff can only access ambulance cases explicitly routed to their hospital.
    if user.role == "hospital_admin":
        assignment = db.query(dbf.Assignment).filter_by(request_id=case.request_id).first()
        if case.department != "ambulance" or not assignment or assignment.hospital_name != user.facility_name:
            raise HTTPException(status_code=403, detail="This case has not been assigned to your hospital")


@app.get("/")
def root():
    return {"message": "Suraksha Setu API is running", "demo_mode": True, "real_dispatch": False}

@app.post("/auth/register")
def register(data: RegisterRequest, db: Session = Depends(get_db)):
    email = data.email.lower()
    if db.query(dbf.User).filter_by(email=email).first():
        raise HTTPException(status_code=409, detail="Email already registered")
    user = dbf.User(full_name=data.full_name, email=email, phone=data.phone,
                    password_hash=dbf.hash_password(data.password), role="citizen")
    db.add(user)
    db.commit()
    db.refresh(user)
    return {"message": "Account created", "user_id": user.user_id}

@app.post("/auth/login")
def login(data: LoginRequest, db: Session = Depends(get_db)):
    user = db.query(dbf.User).filter_by(email=data.email.lower()).first()
    if not user or not dbf.check_password(user.password_hash, data.password):
        raise HTTPException(status_code=401, detail="Invalid email or password")
    return {
        "access_token": dbf.create_access_token(user), "token_type": "bearer",
        "user": {"user_id": user.user_id, "full_name": user.full_name,
                 "email": user.email, "role": user.role, "department": user.department}
    }

@app.post("/auth/demo-admins")
def create_demo_admin(data: DemoAdminCreate, db: Session = Depends(get_db)):
    """Prototype-only bootstrap endpoint. Disable/remove before deployment."""
    if os.getenv("ALLOW_DEMO_ADMIN_CREATION", "true").lower() != "true":
        raise HTTPException(status_code=403, detail="Demo admin creation is disabled")
    if data.role not in ADMIN_ROLES:
        raise HTTPException(status_code=400, detail="Invalid department role")
    if db.query(dbf.User).filter_by(email=data.email.lower()).first():
        raise HTTPException(status_code=409, detail="Email already registered")
    department = {"police_admin": "police", "hospital_admin": "hospital", "fire_admin": "fire", "super_admin": None}[data.role]
    if data.role == "hospital_admin" and not data.facility_name:
        raise HTTPException(status_code=400, detail="Hospital admin accounts must include a facility_name")
    user = dbf.User(full_name=data.full_name, email=data.email.lower(), phone=data.phone,
                    password_hash=dbf.hash_password(data.password), role=data.role, department=department,
                    facility_name=data.facility_name)
    db.add(user)
    db.commit()
    return {"message": "Demo department account created", "role": data.role, "demo_mode": True}

@app.post("/emergency/create")
def create_emergency(data: EmergencyCreate, user: dbf.User = Depends(require_roles("citizen")), db: Session = Depends(get_db)):
    department = data.department.lower()
    if department not in DEPARTMENTS:
        raise HTTPException(status_code=400, detail="Department must be police, ambulance or fire")
    item = dbf.EmergencyRequest(
        citizen_id=user.user_id, department=department, description=data.description,
        latitude=data.latitude, longitude=data.longitude, area=data.area,
        city=data.city, status="Request Received", demo_mode=True
    )
    db.add(item)
    db.flush()
    db.add(dbf.CaseUpdate(request_id=item.request_id, updated_by=user.user_id,
                          status="Request Received", note="Prototype request created. No emergency service has been contacted."))
    dbf.add_audit(db, user.user_id, "Created demo emergency request", item.request_id)
    db.commit()
    db.refresh(item)
    return serialize_request(item, db)

@app.get("/emergency/mine")
def my_requests(user: dbf.User = Depends(require_roles("citizen")), db: Session = Depends(get_db)):
    items = db.query(dbf.EmergencyRequest).filter_by(citizen_id=user.user_id).order_by(dbf.EmergencyRequest.created_at.desc()).all()
    return [serialize_request(item, db) for item in items]

@app.get("/emergency/department")
def department_requests(user: dbf.User = Depends(require_roles("police_admin", "hospital_admin", "fire_admin", "super_admin")), db: Session = Depends(get_db)):
    query = db.query(dbf.EmergencyRequest)
    if user.role == "police_admin":
        query = query.filter_by(department="police")
    elif user.role == "fire_admin":
        query = query.filter_by(department="fire")
    elif user.role == "hospital_admin":
        assigned_ids = [a.request_id for a in db.query(dbf.Assignment).filter_by(hospital_name=user.facility_name).all()]
        query = query.filter(dbf.EmergencyRequest.department == "ambulance", dbf.EmergencyRequest.request_id.in_(assigned_ids))
    items = query.order_by(dbf.EmergencyRequest.created_at.desc()).all()
    return [serialize_request(item, db) for item in items]

@app.get("/emergency/{request_id}")
def get_emergency(request_id: int, user: dbf.User = Depends(current_user), db: Session = Depends(get_db)):
    item = db.query(dbf.EmergencyRequest).filter_by(request_id=request_id).first()
    if not item:
        raise HTTPException(status_code=404, detail="Request not found")
    ensure_case_access(user, item, db)
    return serialize_request(item, db)

@app.get("/emergency/{request_id}/updates")
def get_updates(request_id: int, user: dbf.User = Depends(current_user), db: Session = Depends(get_db)):
    item = db.query(dbf.EmergencyRequest).filter_by(request_id=request_id).first()
    if not item:
        raise HTTPException(status_code=404, detail="Request not found")
    ensure_case_access(user, item, db)
    updates = db.query(dbf.CaseUpdate).filter_by(request_id=request_id).order_by(dbf.CaseUpdate.created_at.asc()).all()
    return [{"update_id": x.update_id, "status": x.status, "note": x.note,
             "created_at": x.created_at.isoformat()} for x in updates]

@app.put("/emergency/{request_id}/status")
def update_status(request_id: int, data: StatusUpdateRequest, user: dbf.User = Depends(require_roles("police_admin", "hospital_admin", "fire_admin", "super_admin")), db: Session = Depends(get_db)):
    item = db.query(dbf.EmergencyRequest).filter_by(request_id=request_id).first()
    if not item:
        raise HTTPException(status_code=404, detail="Request not found")
    ensure_case_access(user, item, db)
    if data.status not in STATUSES:
        raise HTTPException(status_code=400, detail="Invalid status")
    item.status = data.status
    db.add(dbf.CaseUpdate(request_id=request_id, updated_by=user.user_id, status=data.status, note=data.note))
    dbf.add_audit(db, user.user_id, f"Updated case status to {data.status}", request_id)
    db.commit()
    return {"message": "Status updated", "request_id": request_id, "status": data.status}

@app.get("/responders")
def list_responders(department: str, user: dbf.User = Depends(require_roles("police_admin", "hospital_admin", "fire_admin", "super_admin")), db: Session = Depends(get_db)):
    if department not in DEPARTMENTS:
        raise HTTPException(status_code=400, detail="Invalid department")
    if user.role not in {"super_admin", f"{department}_admin"} and not (user.role == "hospital_admin" and department == "ambulance"):
        raise HTTPException(status_code=403, detail="Not allowed to view this department's responders")
    rows = db.query(dbf.Responder).filter_by(department=department).all()
    return [{"responder_id": r.responder_id, "name": r.name, "department": r.department,
             "designation": r.designation, "vehicle_id": r.vehicle_id, "area": r.area,
             "is_available": r.is_available} for r in rows]

@app.post("/emergency/{request_id}/assign")
def assign_responder(request_id: int, data: AssignmentRequest, user: dbf.User = Depends(require_roles("police_admin", "hospital_admin", "fire_admin", "super_admin")), db: Session = Depends(get_db)):
    item = db.query(dbf.EmergencyRequest).filter_by(request_id=request_id).first()
    responder = db.query(dbf.Responder).filter_by(responder_id=data.responder_id).first()
    if not item or not responder:
        raise HTTPException(status_code=404, detail="Request or responder not found")
    ensure_case_access(user, item, db)
    if responder.department != item.department:
        raise HTTPException(status_code=400, detail="Responder department does not match case")
    if not responder.is_available:
        raise HTTPException(status_code=400, detail="Responder is not available")
    existing = db.query(dbf.Assignment).filter_by(request_id=request_id).first()
    if existing:
        raise HTTPException(status_code=409, detail="A responder is already assigned")
    if item.department == "ambulance" and user.role == "super_admin" and not data.hospital_name:
        raise HTTPException(status_code=400, detail="Provide the receiving hospital name for ambulance cases")
    db.add(dbf.Assignment(request_id=request_id, responder_id=responder.responder_id, assigned_by=user.user_id,
                          hospital_name=data.hospital_name if item.department == "ambulance" else None))
    responder.is_available = False
    item.status = "Responder Assigned"
    db.add(dbf.CaseUpdate(request_id=request_id, updated_by=user.user_id, status="Responder Assigned", note="Demo responder assigned. This is not a real dispatch."))
    dbf.add_audit(db, user.user_id, "Assigned demo responder", request_id)
    db.commit()
    return {"message": "Demo responder assigned", "demo_mode": True}

@app.post("/emergency/{request_id}/patient-updates")
def add_patient_update(request_id: int, data: PatientUpdateRequest, user: dbf.User = Depends(require_roles("hospital_admin", "super_admin")), db: Session = Depends(get_db)):
    item = db.query(dbf.EmergencyRequest).filter_by(request_id=request_id).first()
    if not item:
        raise HTTPException(status_code=404, detail="Request not found")
    ensure_case_access(user, item, db)
    assignment = db.query(dbf.Assignment).filter_by(request_id=request_id).first()
    if not assignment:
        raise HTTPException(status_code=403, detail="Case must be assigned to a hospital workflow first")
    update = dbf.PatientUpdate(request_id=request_id, hospital_admin_id=user.user_id,
                               update_type=data.update_type, note=data.note,
                               document_name=data.document_name)
    db.add(update)
    dbf.add_audit(db, user.user_id, "Added patient update", request_id)
    db.commit()
    return {"message": "Patient update added", "patient_update_id": update.patient_update_id}

@app.get("/emergency/{request_id}/patient-updates")
def patient_updates(request_id: int, user: dbf.User = Depends(current_user), db: Session = Depends(get_db)):
    item = db.query(dbf.EmergencyRequest).filter_by(request_id=request_id).first()
    if not item:
        raise HTTPException(status_code=404, detail="Request not found")
    ensure_case_access(user, item, db)
    rows = db.query(dbf.PatientUpdate).filter_by(request_id=request_id).order_by(dbf.PatientUpdate.created_at.asc()).all()
    return [{"patient_update_id": r.patient_update_id, "update_type": r.update_type,
             "note": r.note, "document_name": r.document_name,
             "created_at": r.created_at.isoformat()} for r in rows]

@app.post("/emergency/{request_id}/chat")
def ai_chat(request_id: int, data: ChatRequest, user: dbf.User = Depends(current_user), db: Session = Depends(get_db)):
    item = db.query(dbf.EmergencyRequest).filter_by(request_id=request_id).first()
    if not item:
        raise HTTPException(status_code=404, detail="Request not found")
    ensure_case_access(user, item, db)
    # Prototype scripted assistant; it is not a clinician or emergency dispatcher.
    message = data.message.lower()
    if any(word in message for word in ["breathing", "unconscious", "bleeding", "chest pain"]):
        reply = "This may need urgent professional attention. Contact India's emergency number 112 now if you have not already. Follow instructions from the emergency operator. I cannot assess or treat medical conditions."
    elif any(word in message for word in ["scared", "panic", "afraid", "anxious"]):
        reply = "I'm here with you. If it is safe, move away from immediate danger and sit somewhere secure. Try breathing slowly and focus on one thing you can see. If the situation is urgent, call 112 directly."
    else:
        reply = "I can stay with you while you seek help. Please tell the emergency operator what happened, your exact location and whether anyone is in immediate danger. I am a demo support assistant, not an emergency service."
    return {"reply": reply, "demo_mode": True, "disclaimer": "This scripted assistant does not provide medical advice or contact emergency services."}

# General help chat for the citizen home and non-emergency screens (no case number needed).
# Fixed answers on purpose: predictable and safe for seniors. A real AI chatbot is future work.
CALL_FIRST = "If you have not called yet, call 112 now.\n\nWhile you wait:\n"
SAFETY_NOTE = "\n\n(General first-aid guidance only, not a doctor's advice. Follow what the 112 operator tells you.)"

# First-aid tips while waiting for help. General guidance (Indian Red Cross / St John-style basics).
# TODO(team): have these checked by a doctor or first-aid trainer before the demo.
FIRST_AID = [
    (["heart attack", "heart", "chest pain", "chest"],
     "• Sit down and rest. Do not walk around.\n• Loosen tight clothes.\n• Stay calm and breathe slowly.\n• Do not eat or drink anything.\n• Unlock the door and keep the phone near you.\n• If the person becomes unconscious and is not breathing, start CPR: push hard and fast in the centre of the chest."),
    (["not breathing", "unconscious", "fainted", "faint", "collapsed", "cpr"],
     "• Check if they respond and are breathing.\n• If breathing: turn them on their side so the airway stays clear.\n• If NOT breathing: start CPR. Push hard and fast in the centre of the chest, about 2 pushes per second.\n• Do not give water or food.\n• Keep going until help arrives."),
    (["stroke", "face drooping", "slurred", "paralysis"],
     "• Note the time the signs started. Tell the doctor.\n• Let them lie down with head and shoulders slightly raised.\n• Do not give food, water or medicine.\n• Loosen tight clothes and stay with them."),
    (["bleeding", "blood", "cut", "wound"],
     "• Press firmly on the wound with a clean cloth.\n• Keep pressing. Do not lift the cloth to check.\n• If blood soaks through, add another cloth on top.\n• Raise the injured part above the heart if possible.\n• Keep the person lying down and warm."),
    (["burn", "burnt", "burned", "fire", "smoke"],
     "• Get away from the fire and smoke first. Stay low under smoke.\n• Cool the burn under running tap water for 20 minutes.\n• Remove rings or tight items near the burn.\n• Do not apply ice, butter, toothpaste or oil.\n• Cover loosely with a clean cloth or cling film."),
    (["breathing problem", "breathless", "breath", "asthma", "choking"],
     "• Sit upright, leaning slightly forward. Do not lie down.\n• Take slow, steady breaths.\n• If they have an inhaler, help them use it.\n• Open windows for fresh air and loosen tight clothes.\n• If choking: give 5 firm back blows between the shoulder blades."),
    (["fall", "fell", "fracture", "broken", "injury", "accident"],
     "• Do not move the person if the head, neck or back may be hurt.\n• Keep the injured part still. Do not try to straighten it.\n• Press a clean cloth on any bleeding.\n• Keep them warm and talk to them calmly."),
    (["snake", "bite", "dog bite"],
     "• Keep the person calm and still.\n• Keep the bitten part below heart level.\n• Remove rings, watches and tight clothes.\n• Do not cut, suck or tie the bite.\n• For a dog bite: wash with soap and running water for 15 minutes."),
    (["scared", "panic", "afraid", "anxious", "nervous", "alone"],
     "• You are doing the right thing. Help is on the way.\n• Sit somewhere safe.\n• Breathe in slowly for 4 counts, hold for 4, breathe out for 4.\n• Call a family member or neighbour to be with you.\n• Keep your phone charged and near you."),
    # Generic "what do I do while waiting" with no condition named.
    (["survive", "survival", "tips", "what should i do", "what to do", "waiting", "first aid", "ambulance"],
     "• Stay calm and keep the person still and comfortable.\n• Do not give food, water or medicine unless a doctor says so.\n• Loosen tight clothes.\n• Unlock the door and switch on the lights so the ambulance team can find you.\n• Keep the phone near you and your address ready.\n\nTell me what happened (heart attack, bleeding, burn, fall, breathing problem, unconscious) for specific steps."),
]

HELP_TOPICS = [
    (["status", "update", "my request", "my complaint", "track"], None),  # answered from the database below
    (["complaint", "non-emergency", "non emergency", "report", "problem"],
     "To raise a complaint:\n1. Tap Non-Emergency on the home screen.\n2. Choose the type of problem.\n3. Describe what happened.\n4. Tap Submit.\nYou can check its status on your home screen."),
    (["emergency", "police", "help now"],
     "For urgent help, tap Emergency on the home screen and choose Police, Ambulance or Fire. If anyone is in danger, call 112 directly.\n\nWaiting for an ambulance? Tell me what happened (heart attack, bleeding, burn, fall, breathing problem) and I will give first-aid steps."),
    (["password", "login", "log in", "sign in"],
     "Use the email and password you signed up with. If you forgot them, ask a family member to help you create a new account."),
    (["hello", "hi", "namaste", "hey", "thanks", "thank you"],
     "Namaste! I can help you raise a complaint, check your request status, or give first-aid steps while you wait for help. What do you need?"),
]
HELP_MENU = ("I can help with:\n1) Raising a complaint\n2) Checking your request status\n3) Emergency help\n"
             "Or tell me what happened (heart attack, bleeding, burn, fall, breathing problem) for first-aid steps.\nIf it is urgent, call 112.")


def mentions(message: str, words: list[str]) -> bool:
    """Whole-word match ("hi" not inside "which"), plus small spelling mistakes ("abulance")."""
    tokens = re.findall(r"[a-z0-9]+", message)
    for w in words:
        if re.search(rf"\b{re.escape(w)}\b", message):
            return True
        if " " not in w and len(w) >= 5 and difflib.get_close_matches(w, tokens, n=1, cutoff=0.87):
            return True
    return False


@app.post("/chat")
def help_chat(data: ChatRequest, user: dbf.User = Depends(current_user), db: Session = Depends(get_db)):
    message = data.message.lower().strip()
    message = {"1": "complaint", "2": "status", "3": "emergency"}.get(message, message)  # menu numbers
    for words, tips in FIRST_AID:          # first-aid comes first: a life may depend on it
        if mentions(message, words):
            return {"reply": CALL_FIRST + tips + SAFETY_NOTE}
    for words, reply in HELP_TOPICS:
        if mentions(message, words):
            if reply is None:
                latest = db.query(dbf.EmergencyRequest).filter_by(citizen_id=user.user_id).order_by(dbf.EmergencyRequest.created_at.desc()).first()
                reply = (f"Your latest request SS-{latest.request_id:04d} ({latest.department}) is: {latest.status}."
                         if latest else "You have no requests yet. Tap Emergency or Non-Emergency on the home screen to start one.")
            return {"reply": reply}
    return {"reply": HELP_MENU}

@app.get("/areas")
def bengaluru_areas():
    return ["Hebbal", "Whitefield", "Electronic City", "Koramangala", "Indiranagar",
            "Jayanagar", "Malleshwaram", "Yelahanka", "Rajajinagar", "Marathahalli",
            "HSR Layout", "Banashankari", "MG Road", "Vijayanagar"]

@app.websocket("/ws/emergency/{request_id}")
async def emergency_socket(websocket: WebSocket, request_id: int):
    # Prototype notification channel. Production must authenticate WebSocket connections.
    await websocket.accept()
    try:
        await websocket.send_json({"message": "Connected to demo updates", "request_id": request_id})
        while True:
            await websocket.receive_text()
    except WebSocketDisconnect:
        pass

# Create sample responder records for a local demonstration only.
@app.on_event("startup")
def seed_demo_data():
    db = dbf.SessionLocal()
    try:
        if db.query(dbf.Responder).count() == 0:
            db.add_all([
                dbf.Responder(name="Demo Police Officer 01", department="police", designation="Police Response Officer", vehicle_id="POL-DEMO-01", area="Hebbal"),
                dbf.Responder(name="Demo Ambulance Driver 01", department="ambulance", designation="Ambulance Driver", vehicle_id="AMB-DEMO-01", area="Hebbal"),
                dbf.Responder(name="Demo Fire Officer 01", department="fire", designation="Fire Response Officer", vehicle_id="FIRE-DEMO-01", area="Hebbal"),
            ])
            db.commit()
    finally:
        db.close()
