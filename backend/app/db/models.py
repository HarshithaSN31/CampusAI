from datetime import datetime
from sqlalchemy import Column, String, Integer, Boolean, Text, DateTime
from app.db.database import Base


class MaintenanceTicketModel(Base):
    """Persisted classroom maintenance request ticket."""
    __tablename__ = "maintenance_tickets"

    id = Column(String(32), primary_key=True, index=True)
    building = Column(String(120), default="Academic Block A")
    room = Column(String(32), index=True, nullable=False)
    category = Column(String(80), nullable=False)
    priority = Column(String(24), default="MEDIUM")
    status = Column(String(32), default="Open", index=True)
    description = Column(Text, default="—")
    reported_by = Column(String(120), default="Campus Staff")
    assigned_to = Column(String(120), default="Facilities Queue")
    created_at = Column(String(64), default=lambda: datetime.utcnow().isoformat())
    updated_at = Column(String(64), default=lambda: datetime.utcnow().isoformat())
    ai_suggested_category = Column(String(80), default="")
    resolution_notes = Column(Text, default="")


class RoomOccupancyOverrideModel(Base):
    """Persisted manual room occupancy (Tick Occupied for clash reallocation)."""
    __tablename__ = "room_occupancy_overrides"

    slot_key = Column(String(64), primary_key=True, index=True)  # e.g. THUR_6_A203
    day = Column(String(16), index=True, nullable=False)
    period = Column(Integer, index=True, nullable=False)
    room = Column(String(32), index=True, nullable=False)
    section = Column(String(32), nullable=False)
    subject = Column(String(120), nullable=False)
    occupied_by_role = Column(String(64), default="Faculty")
    note = Column(Text, default="Manually Occupied (Clash Relocated)")
    created_at = Column(String(64), default=lambda: datetime.utcnow().isoformat())


class CloudEventModel(Base):
    """Event stream / Pub-Sub audit log for cloud operations."""
    __tablename__ = "cloud_events"

    id = Column(Integer, primary_key=True, autoincrement=True)
    event_type = Column(String(64), index=True, nullable=False)
    cloud_service = Column(String(64), nullable=False)
    actor_role = Column(String(64), default="System")
    resource = Column(String(120), default="")
    message = Column(Text, nullable=False)
    timestamp = Column(DateTime, default=datetime.utcnow, index=True)


class TimetableVersionModel(Base):
    """Tracks timetable workbook versions stored in Cloud Object Storage / local store."""
    __tablename__ = "timetable_versions"

    version_id = Column(String(64), primary_key=True, index=True)
    name = Column(String(120), nullable=False)
    sheet_source = Column(String(120), nullable=False)
    storage_uri = Column(String(255), default="")
    published_at = Column(String(64), nullable=False)
    status = Column(String(32), default="DRAFT")
    is_current = Column(Boolean, default=False)
    total_sections = Column(Integer, default=42)
    checksum_sha256 = Column(String(64), default="")
    description = Column(Text, default="")
