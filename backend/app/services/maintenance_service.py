from datetime import datetime
from typing import Dict, Any, List, Optional

from app.db.database import SessionLocal
from app.db.models import MaintenanceTicketModel
from app.services.cloud_service import init_cloud_database, log_cloud_event


def _to_dict(t: MaintenanceTicketModel) -> Dict[str, Any]:
    return {
        "id": t.id,
        "building": t.building,
        "room": t.room,
        "category": t.category,
        "priority": t.priority,
        "status": t.status,
        "description": t.description,
        "reported_by": t.reported_by,
        "assigned_to": t.assigned_to,
        "created_at": t.created_at,
        "updated_at": t.updated_at,
        "ai_suggested_category": t.ai_suggested_category,
        "resolution_notes": t.resolution_notes,
    }


def get_all_tickets() -> List[Dict[str, Any]]:
    init_cloud_database()
    db = SessionLocal()
    try:
        rows = db.query(MaintenanceTicketModel).order_by(MaintenanceTicketModel.created_at.desc()).all()
        return [_to_dict(r) for r in rows]
    finally:
        db.close()


def create_ticket(data: Dict[str, Any], actor_role: str = "Faculty") -> Dict[str, Any]:
    init_cloud_database()
    db = SessionLocal()
    try:
        count = db.query(MaintenanceTicketModel).count()
        new_id = f"TICK-{101 + count}"
        while db.query(MaintenanceTicketModel).filter_by(id=new_id).first():
            count += 1
            new_id = f"TICK-{101 + count}"

        desc = data.get("description", "").strip()
        cat = data.get("category")
        if not cat:
            low = desc.lower()
            if any(w in low for w in ["projector", "screen", "mic", "speaker", "display", "hdmi"]):
                cat = "Projector"
            elif any(w in low for w in ["ac", "air condition", "cooling", "heat", "fan"]):
                cat = "AC / Fan"
            elif any(w in low for w in ["light", "power", "socket", "switch", "wire"]):
                cat = "Lights"
            else:
                cat = "Other"

        now_iso = datetime.utcnow().isoformat()
        ticket = MaintenanceTicketModel(
            id=new_id,
            building=data.get("building", "Academic Block A"),
            room=data.get("room", "A202"),
            category=cat,
            priority=data.get("priority", "MEDIUM"),
            status=data.get("status", "Open"),
            description=desc or "—",
            reported_by=data.get("reported_by", "Campus Staff"),
            assigned_to=data.get("assigned_to", "Facilities Queue"),
            created_at=now_iso,
            updated_at=now_iso,
            ai_suggested_category=cat,
            resolution_notes="",
        )
        db.add(ticket)
        db.commit()
        db.refresh(ticket)

        log_cloud_event(
            event_type="MAINTENANCE_CREATED",
            cloud_service="Cloud DB Sync",
            actor_role=actor_role,
            resource=f"{ticket.room} ({ticket.id})",
            message=f"Reported {ticket.category} issue in room {ticket.room}.",
        )
        return _to_dict(ticket)
    finally:
        db.close()


def update_ticket(
    ticket_id: str,
    updates: Dict[str, Any],
    actor_role: str = "Facilities Staff",
) -> Optional[Dict[str, Any]]:
    init_cloud_database()
    db = SessionLocal()
    try:
        ticket = db.query(MaintenanceTicketModel).filter_by(id=ticket_id).first()
        if not ticket:
            return None

        old_status = ticket.status
        for k, v in updates.items():
            if v is not None and hasattr(ticket, k):
                setattr(ticket, k, v)
        ticket.updated_at = datetime.utcnow().isoformat()
        db.commit()
        db.refresh(ticket)

        log_cloud_event(
            event_type="MAINTENANCE_UPDATED",
            cloud_service="Cloud DB Sync",
            actor_role=actor_role,
            resource=f"{ticket.room} ({ticket.id})",
            message=f"Ticket {ticket.id} transitioned {old_status} -> {ticket.status}.",
        )
        return _to_dict(ticket)
    finally:
        db.close()
