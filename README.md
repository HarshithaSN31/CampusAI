# CampusAI — Smart Campus Intelligence Platform

A cloud-ready smart-campus platform built for **Cloud Computing and Technology (24BECSE501)** using **React**, **TypeScript**, **FastAPI**, **SQLAlchemy (SQLite / Cloud SQL PostgreSQL)**, **Docker**, and **Google Cloud Run / Cloud Storage / Vertex AI**.

---

## Key Features & Screens

- **Dashboard (`Campus at a glance`)**: Live cloud API latency indicator, dynamic room reallocations, open maintenance count, non-PE2 clash tracker, and busiest rooms ranking.
- **Timetable (`Weekly schedule`)**: Interactive weekly and daily schedule across all 42 CSE sections (`5CSE01`–`5CSE42`) with **Courses & faculty** catalog, class provenance modal, and automatic edge-cached fallback.
- **Room Finder (`Classroom utilisation`)**: 47-room grid across `Mon`–`Fri` and `P1`–`P7`, non-PE2 clash detection banner, and IAM-protected `Tick Occupied` clash reallocation synced to the cloud database.
- **Energy Insights**: Idle room-hours (`667 hrs/wk`), `1668 kWh/wk` savings model, and least-used rooms auto-off policy list.
- **Maintenance**: Cloud-persisted facility issue reporting form and status progression workflow (`Open` → `In progress` → `Fixed`).
- **Ask CampusAI**: Evidence-grounded RAG assistant answering schedule, lab, room availability, and Cloud Computing architecture queries with cited worksheet provenance.
- **Cloud Ops (`Cloud & Serverless Ops`)**: Live `/api/cloud/status` telemetry, serverless container elasticity vs. campus schedule load (scale-to-zero savings), Object Storage `.xlsx` workbook versioning with SHA-256 checksums, IAM RBAC guard, and Pub/Sub-style cloud event stream.

---

## Project Structure

```
CampusAI/
├── backend/
│   ├── app/
│   │   ├── db/              # SQLAlchemy engine & relational models (SQLite / PostgreSQL)
│   │   ├── ingestion/       # Excel parser (openpyxl / pandas)
│   │   ├── services/        # Cloud telemetry, conflict, analytics, AI & maintenance services
│   │   └── main.py          # FastAPI application with IAM RBAC headers
│   ├── test_api.py          # Automated pytest suite (11 tests)
│   ├── Dockerfile           # Cloud Run container image (build from repo root)
│   └── requirements.txt     # Python dependencies
├── frontend/
│   ├── src/
│   │   ├── components/      # AppSidebar with IAM Role Switcher
│   │   ├── data/            # Edge-cached timetable, room lookup & clash datasets
│   │   ├── pages/           # Dashboard, Timetable, RoomFinder, Energy, Maintenance, AskAI, CloudOps
│   │   ├── services/        # Typed API client with edge fallback
│   │   └── types/           # TypeScript interfaces
│   ├── Dockerfile           # Multi-stage Nginx SPA image
│   └── package.json
├── data/                    # Source Excel workbook & reconciled JSON artifacts
├── docs/                    # Architecture, API, ingestion & Google Cloud deployment docs
├── docker-compose.yml       # Unified multi-container execution
└── README.md
```

---

## Quickstart Guide (Windows PowerShell)

### 1. Backend Setup & Run
```powershell
cd "c:\Users\HP ZBOOK I7-9TH\OneDrive\Desktop\CampusAI"
python -m pip install -r backend/requirements.txt

# Run automated tests (11 tests)
python -m pytest backend/test_api.py -v

# Start FastAPI server on port 8000
cd backend
python -m uvicorn app.main:app --host 0.0.0.0 --port 8000 --reload
```
API docs: `http://localhost:8000/docs`

### 2. Frontend Setup & Run
Open a second PowerShell terminal:
```powershell
cd "c:\Users\HP ZBOOK I7-9TH\OneDrive\Desktop\CampusAI\frontend"
npm install
npm run dev
```
Open `http://localhost:5173` in your browser.

---

## Docker & Google Cloud Run Deployment
```powershell
docker-compose up --build
```
- Deploy backend to Cloud Run from repo root:
```powershell
gcloud builds submit --tag gcr.io/<PROJECT_ID>/campus-ai-backend -f backend/Dockerfile .
gcloud run deploy campus-ai-backend --image gcr.io/<PROJECT_ID>/campus-ai-backend --region us-central1 --allow-unauthenticated
```
See [`docs/google-cloud-deployment.md`](docs/google-cloud-deployment.md) for Cloud Storage, Cloud SQL, and Vertex AI setup.
