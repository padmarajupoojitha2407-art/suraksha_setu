import os
from dotenv import load_dotenv

load_dotenv()
from datetime import datetime, timedelta, timezone
from typing import Optional

import jwt
from argon2 import PasswordHasher
from argon2.exceptions import VerifyMismatchError
from sqlalchemy import Boolean, DateTime, Float, ForeignKey, Integer, String, Text, create_engine
from sqlalchemy.orm import DeclarativeBase, Mapped, mapped_column, sessionmaker

DATABASE_URL = os.getenv("DATABASE_URL", "sqlite:///./suraksha.db")
connect_args = {"check_same_thread": False} if DATABASE_URL.startswith("sqlite") else {}
engine = create_engine(DATABASE_URL, connect_args=connect_args)
SessionLocal = sessionmaker(bind=engine, autoflush=False, autocommit=False)

class Base(DeclarativeBase):
    pass

ph = PasswordHasher()
SECRET_KEY = os.getenv("SECRET_KEY", "CHANGE_THIS_DEVELOPMENT_SECRET_BEFORE_DEPLOYMENT")
ALGORITHM = "HS256"
ACCESS_TOKEN_MINUTES = 30

class User(Base):
    __tablename__ = "users"
    user_id: Mapped[int] = mapped_column(Integer, primary_key=True)
    full_name: Mapped[str] = mapped_column(String(120))
    email: Mapped[str] = mapped_column(String(160), unique=True, index=True)
    phone: Mapped[str] = mapped_column(String(25))
    password_hash: Mapped[str] = mapped_column(String(255))
    role: Mapped[str] = mapped_column(String(30), default="citizen")
    department: Mapped[Optional[str]] = mapped_column(String(30), nullable=True)
    facility_name: Mapped[Optional[str]] = mapped_column(String(160), nullable=True)
    created_at: Mapped[datetime] = mapped_column(DateTime, default=lambda: datetime.now(timezone.utc))

class EmergencyRequest(Base):
    __tablename__ = "emergency_requests"
    request_id: Mapped[int] = mapped_column(Integer, primary_key=True)
    citizen_id: Mapped[int] = mapped_column(ForeignKey("users.user_id"), index=True)
    department: Mapped[str] = mapped_column(String(30))
    description: Mapped[str] = mapped_column(Text, default="")
    latitude: Mapped[float] = mapped_column(Float)
    longitude: Mapped[float] = mapped_column(Float)
    area: Mapped[str] = mapped_column(String(100))
    city: Mapped[str] = mapped_column(String(80), default="Bengaluru")
    status: Mapped[str] = mapped_column(String(50), default="Request Received")
    demo_mode: Mapped[bool] = mapped_column(Boolean, default=True)
    created_at: Mapped[datetime] = mapped_column(DateTime, default=lambda: datetime.now(timezone.utc))

class Responder(Base):
    __tablename__ = "responders"
    responder_id: Mapped[int] = mapped_column(Integer, primary_key=True)
    name: Mapped[str] = mapped_column(String(120))
    department: Mapped[str] = mapped_column(String(30))
    designation: Mapped[str] = mapped_column(String(100))
    vehicle_id: Mapped[str] = mapped_column(String(40), default="DEMO-001")
    area: Mapped[str] = mapped_column(String(100), default="Bengaluru")
    is_available: Mapped[bool] = mapped_column(Boolean, default=True)

class Assignment(Base):
    __tablename__ = "assignments"
    assignment_id: Mapped[int] = mapped_column(Integer, primary_key=True)
    request_id: Mapped[int] = mapped_column(ForeignKey("emergency_requests.request_id"), unique=True)
    responder_id: Mapped[int] = mapped_column(ForeignKey("responders.responder_id"))
    assigned_by: Mapped[int] = mapped_column(ForeignKey("users.user_id"))
    assigned_at: Mapped[datetime] = mapped_column(DateTime, default=lambda: datetime.now(timezone.utc))
    hospital_name: Mapped[Optional[str]] = mapped_column(String(160), nullable=True)

class CaseUpdate(Base):
    __tablename__ = "case_updates"
    update_id: Mapped[int] = mapped_column(Integer, primary_key=True)
    request_id: Mapped[int] = mapped_column(ForeignKey("emergency_requests.request_id"), index=True)
    updated_by: Mapped[int] = mapped_column(ForeignKey("users.user_id"))
    status: Mapped[str] = mapped_column(String(60))
    note: Mapped[str] = mapped_column(Text, default="")
    created_at: Mapped[datetime] = mapped_column(DateTime, default=lambda: datetime.now(timezone.utc))

class PatientUpdate(Base):
    __tablename__ = "patient_updates"
    patient_update_id: Mapped[int] = mapped_column(Integer, primary_key=True)
    request_id: Mapped[int] = mapped_column(ForeignKey("emergency_requests.request_id"), index=True)
    hospital_admin_id: Mapped[int] = mapped_column(ForeignKey("users.user_id"))
    update_type: Mapped[str] = mapped_column(String(60))
    note: Mapped[str] = mapped_column(Text)
    document_name: Mapped[Optional[str]] = mapped_column(String(255), nullable=True)
    created_at: Mapped[datetime] = mapped_column(DateTime, default=lambda: datetime.now(timezone.utc))

class AuditLog(Base):
    __tablename__ = "audit_logs"
    audit_id: Mapped[int] = mapped_column(Integer, primary_key=True)
    actor_id: Mapped[int] = mapped_column(ForeignKey("users.user_id"))
    request_id: Mapped[Optional[int]] = mapped_column(ForeignKey("emergency_requests.request_id"), nullable=True)
    action: Mapped[str] = mapped_column(String(120))
    created_at: Mapped[datetime] = mapped_column(DateTime, default=lambda: datetime.now(timezone.utc))

Base.metadata.create_all(engine)

def hash_password(password: str) -> str:
    return ph.hash(password)

def check_password(password_hash: str, password: str) -> bool:
    try:
        return ph.verify(password_hash, password)
    except VerifyMismatchError:
        return False

def create_access_token(user: User) -> str:
    now = datetime.now(timezone.utc)
    payload = {
        "sub": str(user.user_id), "email": user.email, "role": user.role,
        "department": user.department, "iat": now,
        "exp": now + timedelta(minutes=ACCESS_TOKEN_MINUTES)
    }
    return jwt.encode(payload, SECRET_KEY, algorithm=ALGORITHM)

def decode_access_token(token: str):
    try:
        return jwt.decode(token, SECRET_KEY, algorithms=[ALGORITHM])
    except jwt.PyJWTError:
        return None

def add_audit(db, actor_id: int, action: str, request_id=None):
    db.add(AuditLog(actor_id=actor_id, action=action, request_id=request_id))
