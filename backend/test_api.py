import pytest
from fastapi.testclient import TestClient
from app.main import app

client = TestClient(app)


def test_health():
    res = client.get("/api/health")
    assert res.status_code == 200
    data = res.json()
    assert data["status"] == "HEALTHY"
    assert "database_mode" in data


def test_sections():
    res = client.get("/api/timetable/sections")
    assert res.status_code == 200
    data = res.json()
    assert data["count"] == 42
    assert "5CSE01" in data["sections"]
    assert "5CSE42" in data["sections"]


def test_timetable_grid():
    res = client.get("/api/timetable?section=5CSE01")
    assert res.status_code == 200
    data = res.json()
    assert data["metadata"]["section"] == "5CSE01"
    assert len(data["entries"]) > 0


def test_rooms():
    res = client.get("/api/rooms")
    assert res.status_code == 200
    rooms = res.json()
    assert len(rooms) > 10


def test_analytics_utilization():
    res = client.get("/api/analytics/utilization")
    assert res.status_code == 200
    data = res.json()
    assert "overall_utilization_rate" in data
    assert "energy_insights" in data


def test_conflicts():
    res = client.get("/api/conflicts")
    assert res.status_code == 200
    data = res.json()
    assert "summary" in data
    assert len(data["conflicts"]) > 0


def test_chat_assistant():
    res = client.post("/api/ai/chat", json={"message": "What is my next class?", "section": "5CSE01"})
    assert res.status_code == 200
    data = res.json()
    assert "answer" in data
    assert len(data["sources"]) > 0


def test_chat_cloud_architecture():
    res = client.post("/api/ai/chat", json={"message": "Explain the Cloud Computing architecture", "section": "5CSE01"})
    assert res.status_code == 200
    data = res.json()
    assert "Cloud Computing Architecture" in data["answer"]


def test_maintenance_tickets_and_rbac():
    res = client.get("/api/maintenance")
    assert res.status_code == 200
    tickets = res.json()
    assert len(tickets) >= 3

    # Student cannot progress tickets
    denied = client.patch(
        f"/api/maintenance/{tickets[0]['id']}",
        json={"status": "In progress"},
        headers={"X-Campus-Role": "Student"},
    )
    assert denied.status_code == 403


def test_cloud_telemetry_and_elasticity():
    st = client.get("/api/cloud/status")
    assert st.status_code == 200
    sdata = st.json()
    assert "architecture" in sdata
    assert sdata["security"]["iam_rbac_enforced"] is True

    el = client.get("/api/cloud/elasticity")
    assert el.status_code == 200
    edata = el.json()
    assert edata["idle_compute_saved_percent"] > 0
    assert len(edata["profile"]) >= 7

    ev = client.get("/api/cloud/events")
    assert ev.status_code == 200
    assert "events" in ev.json()


def test_room_occupy_and_release():
    # Student is denied
    denied = client.post(
        "/api/rooms/occupy",
        json={"day": "THUR", "period": 6, "room": "A203", "section": "5CSE01", "subject": "ML"},
        headers={"X-Campus-Role": "Student"},
    )
    assert denied.status_code == 403

    # Faculty can occupy and release
    occ = client.post(
        "/api/rooms/occupy",
        json={"day": "THUR", "period": 6, "room": "A203", "section": "5CSE01", "subject": "ML"},
        headers={"X-Campus-Role": "Faculty"},
    )
    assert occ.status_code == 200
    assert occ.json()["success"] is True

    ov = client.get("/api/rooms/overrides")
    assert ov.status_code == 200
    assert "THUR_6_A203" in ov.json()["overrides"]

    rel = client.delete(
        "/api/rooms/occupy?day=THUR&period=6&room=A203",
        headers={"X-Campus-Role": "Faculty"},
    )
    assert rel.status_code == 200
    assert rel.json()["success"] is True
