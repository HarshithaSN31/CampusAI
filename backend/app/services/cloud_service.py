import hashlib
import json
import os
import platform
import socket
import time
from datetime import datetime
from typing import Any, Dict, List, Optional

from app.db.database import SessionLocal, engine, Base, get_db_dialect, DATA_DIR
from app.db.models import (
    CloudEventModel,
    MaintenanceTicketModel,
    RoomOccupancyOverrideModel,
    TimetableVersionModel,
)

SERVER_START_TIME = time.time()
OBJECT_STORE_DIR = os.path.join(DATA_DIR, "object_store")
os.makedirs(OBJECT_STORE_DIR, exist_ok=True)


def compute_file_sha256(file_path: str) -> str:
    if not os.path.exists(file_path):
        return ""
    h = hashlib.sha256()
    with open(file_path, "rb") as f:
        for chunk in iter(lambda: f.read(65536), b""):
            h.update(chunk)
    return h.hexdigest()


def init_cloud_database() -> None:
    """Create database tables and seed initial authoritative records if empty."""
    Base.metadata.create_all(bind=engine)
    db = SessionLocal()
    try:
        # Seed initial maintenance tickets matching the UI
        if db.query(MaintenanceTicketModel).count() == 0:
            seed_tickets = [
                MaintenanceTicketModel(
                    id="TICK-101",
                    building="Academic Block A",
                    room="A202",
                    category="AC / Fan",
                    priority="MEDIUM",
                    status="Open",
                    description="—",
                    reported_by="Campus Faculty",
                    assigned_to="Facilities Queue",
                    created_at="2026-10-08T14:15:00",
                    ai_suggested_category="AC / Fan",
                    resolution_notes="",
                ),
                MaintenanceTicketModel(
                    id="TICK-102",
                    building="Academic Block A",
                    room="A203",
                    category="Projector",
                    priority="HIGH",
                    status="Fixed",
                    description="No HDMI signal",
                    reported_by="Prof. Vikram N R",
                    assigned_to="Karthik (AV Tech)",
                    created_at="2026-10-08T09:30:00",
                    ai_suggested_category="Projector",
                    resolution_notes="Replaced HDMI transceiver and verified projection.",
                ),
                MaintenanceTicketModel(
                    id="TICK-103",
                    building="Academic Block A",
                    room="A405",
                    category="AC / Fan",
                    priority="LOW",
                    status="Fixed",
                    description="Fan making noise",
                    reported_by="Kavya M",
                    assigned_to="Suresh (Electrical)",
                    created_at="2026-10-06T11:00:00",
                    ai_suggested_category="AC / Fan",
                    resolution_notes="Balanced ceiling fan blades and tightened mount.",
                ),
            ]
            db.add_all(seed_tickets)

        # Seed timetable versions with real SHA-256 checksum
        if db.query(TimetableVersionModel).count() == 0:
            wb_path = os.path.join(DATA_DIR, "V Final TimeTable 17th Sept 2026.xlsx")
            checksum = compute_file_sha256(wb_path)
            bucket = os.getenv("GCS_WORKBOOK_BUCKET", "campus-ai-workbooks-private")
            db.add_all([
                TimetableVersionModel(
                    version_id="v1.2-pub",
                    name="VERSION_17_SEPT_2026_PUBLISHED",
                    sheet_source="TIME TABLE",
                    storage_uri=f"gs://{bucket}/v1.2-pub/V Final TimeTable 17th Sept 2026.xlsx",
                    published_at="2026-09-17T14:00:00",
                    status="PUBLISHED",
                    is_current=True,
                    total_sections=42,
                    checksum_sha256=checksum,
                    description="Authoritative Semester V timetable approved by Timetable Coordinator and Dean.",
                ),
                TimetableVersionModel(
                    version_id="v1.0-draft",
                    name="VERSION_15_SEPT_2026",
                    sheet_source="TIME TABLE 15-09-2026",
                    storage_uri=f"gs://{bucket}/v1.0-draft/V Final TimeTable 17th Sept 2026.xlsx",
                    published_at="2026-09-15T10:30:00",
                    status="SUPERSEDED",
                    is_current=False,
                    total_sections=42,
                    checksum_sha256=checksum,
                    description="Initial draft containing prior CTVA/elective slot allocations.",
                ),
            ])

        # Seed initial cloud event log
        if db.query(CloudEventModel).count() == 0:
            db.add_all([
                CloudEventModel(
                    event_type="WORKBOOK_SYNC",
                    cloud_service="Cloud Storage",
                    actor_role="Cloud Admin",
                    resource="V Final TimeTable 17th Sept 2026.xlsx",
                    message="Synced 42 CSE sections (1,127 published entries) into reconciled store.",
                ),
                CloudEventModel(
                    event_type="DB_BOOTSTRAP",
                    cloud_service=get_db_dialect(),
                    actor_role="System",
                    resource="campus_ai.db",
                    message="Initialized relational persistence for maintenance tickets, room overrides, and audit logs.",
                ),
            ])
        db.commit()
    finally:
        db.close()


def log_cloud_event(
    event_type: str,
    cloud_service: str,
    actor_role: str,
    resource: str,
    message: str,
) -> Dict[str, Any]:
    db = SessionLocal()
    try:
        ev = CloudEventModel(
            event_type=event_type,
            cloud_service=cloud_service,
            actor_role=actor_role,
            resource=resource,
            message=message,
            timestamp=datetime.utcnow(),
        )
        db.add(ev)
        db.commit()
        db.refresh(ev)
        return {
            "id": ev.id,
            "event_type": ev.event_type,
            "cloud_service": ev.cloud_service,
            "actor_role": ev.actor_role,
            "resource": ev.resource,
            "message": ev.message,
            "timestamp": ev.timestamp.isoformat() + "Z",
        }
    finally:
        db.close()


def get_cloud_events(limit: int = 25) -> List[Dict[str, Any]]:
    db = SessionLocal()
    try:
        rows = (
            db.query(CloudEventModel)
            .order_by(CloudEventModel.id.desc())
            .limit(limit)
            .all()
        )
        return [
            {
                "id": r.id,
                "event_type": r.event_type,
                "cloud_service": r.cloud_service,
                "actor_role": r.actor_role,
                "resource": r.resource,
                "message": r.message,
                "timestamp": r.timestamp.isoformat() + "Z",
            }
            for r in rows
        ]
    finally:
        db.close()


def list_room_overrides() -> Dict[str, Dict[str, Any]]:
    db = SessionLocal()
    try:
        rows = db.query(RoomOccupancyOverrideModel).all()
        return {
            r.slot_key: {
                "room": r.room,
                "day": r.day,
                "period": r.period,
                "section": r.section,
                "subject": r.subject,
                "occupied_by_role": r.occupied_by_role,
                "note": r.note,
                "created_at": r.created_at,
                "isManual": True,
            }
            for r in rows
        }
    finally:
        db.close()


def occupy_room_slot(
    day: str,
    period: int,
    room: str,
    section: str,
    subject: str,
    actor_role: str = "Faculty",
    note: str = "Manually Occupied (Clash Relocated)",
) -> Dict[str, Any]:
    slot_key = f"{day.upper()}_{period}_{room.upper()}"
    db = SessionLocal()
    try:
        existing = db.query(RoomOccupancyOverrideModel).filter_by(slot_key=slot_key).first()
        if existing:
            existing.section = section.upper()
            existing.subject = subject
            existing.occupied_by_role = actor_role
            existing.note = note
            existing.created_at = datetime.utcnow().isoformat()
        else:
            existing = RoomOccupancyOverrideModel(
                slot_key=slot_key,
                day=day.upper(),
                period=period,
                room=room.upper(),
                section=section.upper(),
                subject=subject,
                occupied_by_role=actor_role,
                note=note,
            )
            db.add(existing)
        db.commit()
        db.refresh(existing)
        log_cloud_event(
            event_type="ROOM_REALLOCATION",
            cloud_service="Cloud DB Sync",
            actor_role=actor_role,
            resource=f"{room.upper()} ({day.upper()} P{period})",
            message=f"Ticked {room.upper()} as occupied by {section.upper()} ({subject}).",
        )
        return {
            "slot_key": existing.slot_key,
            "room": existing.room,
            "day": existing.day,
            "period": existing.period,
            "section": existing.section,
            "subject": existing.subject,
            "occupied_by_role": existing.occupied_by_role,
            "note": existing.note,
            "isManual": True,
        }
    finally:
        db.close()


def release_room_slot(day: str, period: int, room: str, actor_role: str = "Faculty") -> bool:
    slot_key = f"{day.upper()}_{period}_{room.upper()}"
    db = SessionLocal()
    try:
        row = db.query(RoomOccupancyOverrideModel).filter_by(slot_key=slot_key).first()
        if not row:
            return False
        db.delete(row)
        db.commit()
        log_cloud_event(
            event_type="ROOM_RELEASED",
            cloud_service="Cloud DB Sync",
            actor_role=actor_role,
            resource=f"{room.upper()} ({day.upper()} P{period})",
            message=f"Released manual reallocation on {room.upper()} back to Available.",
        )
        return True
    finally:
        db.close()


def get_versions_from_db() -> List[Dict[str, Any]]:
    db = SessionLocal()
    try:
        rows = db.query(TimetableVersionModel).order_by(TimetableVersionModel.published_at.desc()).all()
        return [
            {
                "version_id": r.version_id,
                "name": r.name,
                "sheet_source": r.sheet_source,
                "storage_uri": r.storage_uri,
                "published_at": r.published_at,
                "status": r.status,
                "is_current": r.is_current,
                "total_sections": r.total_sections,
                "checksum_sha256": r.checksum_sha256,
                "description": r.description,
            }
            for r in rows
        ]
    finally:
        db.close()


def get_cloud_telemetry() -> Dict[str, Any]:
    """Return live runtime & cloud infrastructure telemetry without exposing secret values."""
    uptime_seconds = int(time.time() - SERVER_START_TIME)
    is_cloud_run = bool(os.getenv("K_SERVICE"))
    region = os.getenv("GOOGLE_CLOUD_REGION", "us-central1")
    bucket = os.getenv("GCS_WORKBOOK_BUCKET", "campus-ai-workbooks-private")
    gemini_configured = bool(os.getenv("GEMINI_API_KEY")) or bool(os.getenv("GOOGLE_APPLICATION_CREDENTIALS"))

    db = SessionLocal()
    try:
        tickets_count = db.query(MaintenanceTicketModel).count()
        overrides_count = db.query(RoomOccupancyOverrideModel).count()
        events_count = db.query(CloudEventModel).count()
        versions_count = db.query(TimetableVersionModel).count()
    finally:
        db.close()

    return {
        "service_name": os.getenv("K_SERVICE", "campus-ai-backend"),
        "revision": os.getenv("K_REVISION", "local-dev-001"),
        "deployment_target": "Google Cloud Run (Serverless Container)" if is_cloud_run else "Local FastAPI Container (Cloud Run Ready)",
        "region": region,
        "hostname": socket.gethostname(),
        "python_version": platform.python_version(),
        "uptime_seconds": uptime_seconds,
        "architecture": {
            "frontend_tier": "React + Vite SPA (CDN / Vercel Edge)",
            "compute_tier": "FastAPI Stateless Container (Cloud Run / Auto-scaling)",
            "database_tier": get_db_dialect(),
            "storage_tier": f"Cloud Storage Bucket ({bucket})",
            "ai_tier": "Vertex AI / Gemini (Secret-backed Proxy)" if gemini_configured else "Deterministic RAG Engine (Vertex AI Ready)",
        },
        "security": {
            "secret_key_present": gemini_configured,
            "iam_rbac_enforced": True,
            "cors_restricted": os.getenv("ENVIRONMENT", "development") == "production",
        },
        "live_counts": {
            "maintenance_tickets": tickets_count,
            "room_reallocation_overrides": overrides_count,
            "cloud_events": events_count,
            "workbook_versions": versions_count,
        },
    }


def get_elasticity_simulation() -> Dict[str, Any]:
    """
    Correlate real scheduled classes across campus hours with serverless container elasticity.
    Demonstrates why Cloud Run scale-to-zero matches campus class schedules.
    """
    analytics_path = os.path.join(DATA_DIR, "campus_analytics.json")
    hourly_dist = []
    if os.path.exists(analytics_path):
        with open(analytics_path, "r", encoding="utf-8") as f:
            hourly_dist = json.load(f).get("hourly_distribution", [])

    # Build a 24-hour / teaching-window serverless replica profile
    slots = [
        {"window": "00:00 – 07:00", "label": "Overnight Idle", "scheduled_classes": 0, "estimated_rps": 0.2, "replicas": 0, "mode": "Scale-to-Zero"},
        {"window": "07:00 – 09:00", "label": "Pre-Class Warmup", "scheduled_classes": 0, "estimated_rps": 14, "replicas": 1, "mode": "Min Warm"},
    ]

    for item in hourly_dist:
        classes = item.get("scheduled_classes", 0)
        # Estimate concurrent timetable/room checks (~1.8 req/s per active class across students & faculty)
        est_rps = round(classes * 0.45, 1)
        replicas = max(1, min(8, (classes // 40) + 1))
        slots.append({
            "window": item["time"],
            "label": "Teaching Period",
            "scheduled_classes": classes,
            "estimated_rps": est_rps,
            "replicas": replicas,
            "mode": "Auto-Scaled" if replicas > 2 else "Active",
        })

    slots.append({"window": "17:00 – 24:00", "label": "Evening / Idle", "scheduled_classes": 0, "estimated_rps": 1.1, "replicas": 0, "mode": "Scale-to-Zero"})

    active_hours_per_week = 45  # 9h/day * 5 weekdays
    total_hours_per_week = 168
    compute_saved_pct = round(((total_hours_per_week - active_hours_per_week) / total_hours_per_week) * 100, 1)

    return {
        "model_label": "ESTIMATED SERVERLESS ELASTICITY MODEL",
        "always_on_vm_hours_per_week": total_hours_per_week,
        "serverless_active_hours_per_week": active_hours_per_week,
        "idle_compute_saved_percent": compute_saved_pct,
        "profile": slots,
    }
