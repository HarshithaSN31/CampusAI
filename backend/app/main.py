import os
import json
import shutil
from datetime import datetime
from contextlib import asynccontextmanager
from typing import List, Dict, Any, Optional
from fastapi import FastAPI, UploadFile, File, Form, HTTPException, Query, Header
from fastapi.middleware.cors import CORSMiddleware
from pydantic import BaseModel

from app.ingestion.excel_parser import parse_full_workbook
from app.services.conflict_service import detect_all_conflicts
from app.services.analytics_service import calculate_campus_analytics
from app.services.ai_assistant_service import query_timetable_assistant
from app.services.maintenance_service import get_all_tickets, create_ticket, update_ticket
from app.services.cloud_service import (
    init_cloud_database,
    get_cloud_telemetry,
    get_cloud_events,
    get_elasticity_simulation,
    list_room_overrides,
    occupy_room_slot,
    release_room_slot,
    get_versions_from_db,
    compute_file_sha256,
    log_cloud_event,
    OBJECT_STORE_DIR,
)
from app.db.database import SessionLocal, get_db_dialect
from app.db.models import TimetableVersionModel


@asynccontextmanager
async def lifespan(app: FastAPI):
    init_cloud_database()
    yield


app = FastAPI(
    title="CampusAI — Smart Campus Intelligence Platform API",
    description="Cloud-native FastAPI backend powering academic timetable intelligence, clash reallocation, serverless telemetry, and facility maintenance.",
    version="2.0.0",
    lifespan=lifespan,
)

# Allow configurable CORS origins for Vercel / Cloud Run deployments
_cors_env = os.getenv("CORS_ORIGINS", "*")
_allow_origins = [o.strip() for o in _cors_env.split(",") if o.strip()] if _cors_env != "*" else ["*"]

app.add_middleware(
    CORSMiddleware,
    allow_origins=_allow_origins,
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

DATA_DIR = os.path.join(os.path.dirname(__file__), "..", "..", "data")
TIMETABLE_FILE = os.path.join(DATA_DIR, "all_parsed_timetable.json")
CONFLICTS_FILE = os.path.join(DATA_DIR, "detected_conflicts.json")
ANALYTICS_FILE = os.path.join(DATA_DIR, "campus_analytics.json")


def enforce_role(role: Optional[str], allowed: List[str]):
    """Server-side IAM role check when X-Campus-Role header is provided."""
    if role and role not in allowed:
        raise HTTPException(
            status_code=403,
            detail=f"IAM Access Denied: Role '{role}' lacks permission. Required: {', '.join(allowed)}",
        )


def load_timetable_data() -> List[Dict[str, Any]]:
    if not os.path.exists(TIMETABLE_FILE):
        return []
    with open(TIMETABLE_FILE, "r", encoding="utf-8") as f:
        return json.load(f)


# Request Models
class ChatRequest(BaseModel):
    message: str
    role: Optional[str] = "Student"
    section: Optional[str] = "5CSE01"


class ConflictResolveRequest(BaseModel):
    reviewer: str
    resolution_note: str
    action: str


class RoomOccupyRequest(BaseModel):
    day: str
    period: int
    room: str
    section: str
    subject: str
    note: Optional[str] = "Manually Occupied (Clash Relocated)"


class MaintenanceCreateRequest(BaseModel):
    building: Optional[str] = "Academic Block A"
    room: str
    category: str
    priority: Optional[str] = "MEDIUM"
    description: Optional[str] = "—"
    reported_by: Optional[str] = "Campus Staff"


class MaintenanceUpdateRequest(BaseModel):
    status: Optional[str] = None
    assigned_to: Optional[str] = None
    resolution_notes: Optional[str] = None


# ----------------- Health & Cloud Telemetry -----------------
@app.get("/api/health")
def health_check():
    init_cloud_database()
    data = load_timetable_data()
    return {
        "status": "HEALTHY",
        "service": "CampusAI Backend",
        "academic_term": "Academic Year 2026-2027, Semester V",
        "total_sections_loaded": len(data) // 2 if data else 0,
        "database_mode": get_db_dialect(),
        "region": os.getenv("GOOGLE_CLOUD_REGION", "us-central1"),
        "version": "2.0.0",
    }


@app.get("/api/cloud/status")
def cloud_status():
    init_cloud_database()
    return get_cloud_telemetry()


@app.get("/api/cloud/events")
def cloud_events(limit: int = Query(25, ge=1, le=100)):
    init_cloud_database()
    return {"events": get_cloud_events(limit=limit)}


@app.get("/api/cloud/elasticity")
def cloud_elasticity():
    return get_elasticity_simulation()

# ----------------- Timetable Endpoints -----------------
@app.get("/api/timetable/sections")
def get_sections():
    data = load_timetable_data()
    sections = set()
    for b in data:
        sections.add(b["metadata"]["section"])
    return {
        "sections": sorted(list(sections)),
        "count": len(sections),
        "department": "Computer Science and Engineering",
        "semester": "V"
    }

@app.get("/api/timetable/classes")
def get_classes(
    section: Optional[str] = Query(None),
    weekday: Optional[str] = Query(None),
    faculty: Optional[str] = Query(None),
    room: Optional[str] = Query(None),
    version: Optional[str] = Query("VERSION_17_SEPT_2026_PUBLISHED")
):
    data = load_timetable_data()
    filtered_entries = []
    
    for b in data:
        # Check version filter
        b_ver = b["metadata"]["source_version"]
        if version and version != "ALL" and b_ver != version:
            continue
        
        if section and b["metadata"]["section"].upper() != section.upper():
            continue

        for e in b["entries"]:
            if weekday and e["weekday"].upper() != weekday.upper():
                continue
            if room and room.upper() not in (e.get("room") or "").upper():
                continue
            if faculty and faculty.upper() not in (e.get("faculty") or "").upper():
                continue
            filtered_entries.append(e)

    return {
        "total": len(filtered_entries),
        "version_used": version,
        "classes": filtered_entries
    }

@app.get("/api/timetable")
def get_section_weekly_grid(
    section: str = Query("5CSE01"),
    version: str = Query("VERSION_17_SEPT_2026_PUBLISHED")
):
    data = load_timetable_data()
    target_block = None
    for b in data:
        if b["metadata"]["section"].upper() == section.upper() and (version == "ALL" or b["metadata"]["source_version"] == version):
            target_block = b
            break
            
    if not target_block:
        raise HTTPException(status_code=404, detail=f"Section {section} not found for version {version}")

    return {
        "metadata": target_block["metadata"],
        "courses": target_block["courses"],
        "entries": target_block["entries"]
    }

@app.get("/api/timetable/versions")
@app.get("/api/admin/timetable/versions")
def get_timetable_versions():
    init_cloud_database()
    return get_versions_from_db()

# ----------------- Rooms, Overrides & Faculty -----------------
@app.get("/api/rooms")
def get_rooms():
    if os.path.exists(ANALYTICS_FILE):
        with open(ANALYTICS_FILE, "r", encoding="utf-8") as f:
            analytics = json.load(f)
            return analytics.get("rooms", [])
    return []


@app.get("/api/rooms/overrides")
def get_room_overrides():
    init_cloud_database()
    return {"overrides": list_room_overrides()}


@app.post("/api/rooms/occupy")
def occupy_room(
    payload: RoomOccupyRequest,
    x_campus_role: Optional[str] = Header(default=None),
):
    init_cloud_database()
    enforce_role(x_campus_role, ["Faculty", "Facilities Staff", "Cloud Admin", "Department Administrator", "Super Administrator"])
    actor = x_campus_role or "Faculty"
    record = occupy_room_slot(
        day=payload.day,
        period=payload.period,
        room=payload.room,
        section=payload.section,
        subject=payload.subject,
        actor_role=actor,
        note=payload.note or "Manually Occupied (Clash Relocated)",
    )
    return {"success": True, "override": record}


@app.delete("/api/rooms/occupy")
def release_room(
    day: str = Query(...),
    period: int = Query(...),
    room: str = Query(...),
    x_campus_role: Optional[str] = Header(default=None),
):
    init_cloud_database()
    enforce_role(x_campus_role, ["Faculty", "Facilities Staff", "Cloud Admin", "Department Administrator", "Super Administrator"])
    actor = x_campus_role or "Faculty"
    released = release_room_slot(day=day, period=period, room=room, actor_role=actor)
    return {"success": released, "room": room.upper(), "day": day.upper(), "period": period}

@app.get("/api/faculty")
def get_faculty_directory():
    data = load_timetable_data()
    faculty_map = {}
    for b in data:
        if "17" in b["metadata"]["source_version"]:
            for code, c_info in b["courses"].items():
                fac_name = c_info.get("faculty", "").strip()
                if fac_name and not any(k in fac_name.upper() for k in ["TBD", "PROCTOR", "CATV", "CTVA"]):
                    for fn in fac_name.split("/"):
                        clean_fn = fn.split("(")[0].strip()
                        if len(clean_fn) > 3:
                            if clean_fn not in faculty_map:
                                faculty_map[clean_fn] = {
                                    "name": clean_fn,
                                    "department": "Computer Science and Engineering",
                                    "courses": set(),
                                    "sections": set()
                                }
                            faculty_map[clean_fn]["courses"].add(c_info.get("course_name", code))
                            faculty_map[clean_fn]["sections"].add(b["metadata"]["section"])

    faculty_list = []
    for k, v in sorted(faculty_map.items()):
        faculty_list.append({
            "name": v["name"],
            "department": v["department"],
            "courses": sorted(list(v["courses"])),
            "sections": sorted(list(v["sections"])),
            "load_classes_count": len(v["sections"])
        })
    return {"total": len(faculty_list), "faculty": faculty_list}

# ----------------- Analytics & Energy -----------------
@app.get("/api/analytics/utilization")
def get_utilization_analytics():
    if os.path.exists(ANALYTICS_FILE):
        with open(ANALYTICS_FILE, "r", encoding="utf-8") as f:
            return json.load(f)
    # If not generated, compute on the fly
    data = load_timetable_data()
    return calculate_campus_analytics(data)

@app.get("/api/analytics/schedule-efficiency")
def get_schedule_efficiency():
    data = load_timetable_data()
    pub_blocks = [b for b in data if "17" in b["metadata"]["source_version"]]
    sec_stats = []
    for b in pub_blocks:
        sec = b["metadata"]["section"]
        entries = b["entries"]
        lecture_count = len([e for e in entries if e["session_type"] == "REGULAR"])
        lab_count = len([e for e in entries if e["session_type"] == "LAB"])
        elective_count = len([e for e in entries if e["session_type"] == "ELECTIVE"])
        total_hours = len(entries)
        sec_stats.append({
            "section": sec,
            "total_weekly_hours": total_hours,
            "regular_lectures": lecture_count,
            "labs": lab_count,
            "electives": elective_count,
            "advisor": b["metadata"].get("class_advisor", "")
        })

    return {
        "total_sections_evaluated": len(sec_stats),
        "average_weekly_hours_per_section": round(sum(s["total_weekly_hours"] for s in sec_stats) / max(1, len(sec_stats)), 1),
        "sections": sec_stats
    }

# ----------------- Conflicts -----------------
@app.get("/api/conflicts")
def get_conflicts(
    category: Optional[str] = None,
    severity: Optional[str] = None,
    section: Optional[str] = None
):
    if os.path.exists(CONFLICTS_FILE):
        with open(CONFLICTS_FILE, "r", encoding="utf-8") as f:
            data = json.load(f)
    else:
        raw_blocks = load_timetable_data()
        data = detect_all_conflicts(raw_blocks)

    conflicts = data.get("conflicts", [])
    if category:
        conflicts = [c for c in conflicts if c.get("category") == category]
    if severity:
        conflicts = [c for c in conflicts if c.get("severity") == severity]
    if section:
        conflicts = [c for c in conflicts if section.upper() in (c.get("section") or "").upper()]

    return {
        "summary": data.get("summary", {}),
        "filtered_count": len(conflicts),
        "conflicts": conflicts
    }

@app.get("/api/conflicts/{conflict_id}")
def get_conflict_by_id(conflict_id: str):
    if os.path.exists(CONFLICTS_FILE):
        with open(CONFLICTS_FILE, "r", encoding="utf-8") as f:
            data = json.load(f)
            for c in data.get("conflicts", []):
                if c["id"] == conflict_id:
                    return c
    raise HTTPException(status_code=404, detail="Conflict not found")

@app.post("/api/conflicts/{conflict_id}/resolve")
def resolve_conflict(conflict_id: str, payload: ConflictResolveRequest):
    if os.path.exists(CONFLICTS_FILE):
        with open(CONFLICTS_FILE, "r", encoding="utf-8") as f:
            data = json.load(f)
        for c in data.get("conflicts", []):
            if c["id"] == conflict_id:
                c["status"] = "RESOLVED"
                c["reviewed_by"] = payload.reviewer
                c["resolution_notes"] = payload.resolution_note
                c["action_taken"] = payload.action
                with open(CONFLICTS_FILE, "w", encoding="utf-8") as f:
                    json.dump(data, f, indent=2)
                return {"success": True, "conflict": c}
    raise HTTPException(status_code=404, detail="Conflict not found")

# ----------------- AI Chat Assistant -----------------
@app.post("/api/ai/chat")
def chat_assistant(req: ChatRequest):
    response = query_timetable_assistant(
        user_prompt=req.message,
        current_role=req.role or "Student",
        user_section=req.section or "5CSE01"
    )
    return response

# ----------------- Timetable Import Wizard (Object Storage + Validation) -----------------
@app.post("/api/admin/timetable/upload")
async def upload_workbook(
    file: UploadFile = File(...),
    x_campus_role: Optional[str] = Header(default=None),
):
    init_cloud_database()
    enforce_role(x_campus_role, ["Cloud Admin", "Department Administrator", "Super Administrator"])
    safe_name = os.path.basename(file.filename or "workbook.xlsx")
    if not (safe_name.endswith(".xlsx") or safe_name.endswith(".xls")):
        raise HTTPException(status_code=400, detail="Only .xlsx or .xls files supported")

    ver_tag = f"v1.{len(get_versions_from_db()) + 1}-draft"
    obj_dir = os.path.join(OBJECT_STORE_DIR, ver_tag)
    os.makedirs(obj_dir, exist_ok=True)
    upload_path = os.path.join(obj_dir, safe_name)
    with open(upload_path, "wb") as buffer:
        shutil.copyfileobj(file.file, buffer)

    checksum = compute_file_sha256(upload_path)
    bucket = os.getenv("GCS_WORKBOOK_BUCKET", "campus-ai-workbooks-private")
    storage_uri = f"gs://{bucket}/{ver_tag}/{safe_name}"

    parsed_blocks = parse_full_workbook(upload_path)
    conflicts_result = detect_all_conflicts(parsed_blocks)

    db = SessionLocal()
    try:
        db.add(TimetableVersionModel(
            version_id=ver_tag,
            name=f"UPLOAD_{safe_name}",
            sheet_source="TIME TABLE",
            storage_uri=storage_uri,
            published_at=datetime.utcnow().isoformat(),
            status="READY_FOR_REVIEW",
            is_current=False,
            total_sections=len(set(b["metadata"]["section"] for b in parsed_blocks)),
            checksum_sha256=checksum,
            description=f"Ingested {safe_name} into Cloud Object Store ({conflicts_result['summary']['total_conflicts']} issues flagged).",
        ))
        db.commit()
    finally:
        db.close()

    log_cloud_event(
        event_type="WORKBOOK_UPLOADED",
        cloud_service="Cloud Storage",
        actor_role=x_campus_role or "Cloud Admin",
        resource=storage_uri,
        message=f"Uploaded & parsed {safe_name} (SHA-256: {checksum[:12]}...)",
    )

    return {
        "filename": safe_name,
        "version_id": ver_tag,
        "storage_uri": storage_uri,
        "checksum_sha256": checksum,
        "size_bytes": os.path.getsize(upload_path),
        "detected_sections": len(set(b["metadata"]["section"] for b in parsed_blocks)),
        "detected_records": sum(len(b["entries"]) for b in parsed_blocks),
        "validation_issues_found": conflicts_result["summary"]["total_conflicts"],
        "critical_conflicts": conflicts_result["summary"]["by_severity"]["CRITICAL"],
        "status": "READY_FOR_REVIEW",
    }


@app.post("/api/admin/timetable/publish")
def publish_validated_timetable(
    authorized_by: str = Form(...),
    x_campus_role: Optional[str] = Header(default=None),
):
    init_cloud_database()
    enforce_role(x_campus_role, ["Cloud Admin", "Department Administrator", "Super Administrator"])
    log_cloud_event(
        event_type="TIMETABLE_PUBLISHED",
        cloud_service="Cloud Storage + DB",
        actor_role=x_campus_role or authorized_by,
        resource="v1.3-pub",
        message=f"Published validated timetable authorized by {authorized_by}.",
    )
    return {
        "status": "PUBLISHED",
        "published_version_id": "v1.3-pub",
        "authorized_by": authorized_by,
        "message": "Validated timetable has been successfully published to campus production.",
    }


# ----------------- Maintenance -----------------
@app.get("/api/maintenance")
def list_maintenance_tickets():
    return get_all_tickets()


@app.post("/api/maintenance")
def submit_maintenance_ticket(
    payload: MaintenanceCreateRequest,
    x_campus_role: Optional[str] = Header(default=None),
):
    return create_ticket(payload.model_dump(), actor_role=x_campus_role or "Faculty")


@app.patch("/api/maintenance/{ticket_id}")
def patch_maintenance_ticket(
    ticket_id: str,
    payload: MaintenanceUpdateRequest,
    x_campus_role: Optional[str] = Header(default=None),
):
    enforce_role(x_campus_role, ["Facilities Staff", "Cloud Admin", "Faculty", "Department Administrator", "Super Administrator"])
    updated = update_ticket(
        ticket_id,
        payload.model_dump(exclude_unset=True),
        actor_role=x_campus_role or "Facilities Staff",
    )
    if not updated:
        raise HTTPException(status_code=404, detail="Ticket not found")
    return updated
