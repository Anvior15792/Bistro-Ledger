# Bistro AI Agent (`ai-agent/`) — NVIDIA Nemotron 3.5 Super VL

Python FastAPI multi-tool AI agent backend for **Bistro Ledger**, powered by **NVIDIA Nemotron 3.5 Super VL (`nvidia/nemotron-3.5-super-vl-120b-a12b`)** via the OpenAI-compatible API and connected to **MySQL (`bistro_ledger_live`)**.

---

## Folder Structure

```text
ai-agent/
├── main.py                  # FastAPI entrypoint, CORS, /health, /health/db, SSE /chat/stream, /confirm
├── agent.py                 # Bounded Nemotron tool-calling loop + human confirmation workflow
├── nemotron_client.py       # NVIDIA Nemotron 3.5 Super VL client (reads NVIDIA_API_KEY from env)
├── database.py              # Parameterized PyMySQL connection, transactions, and inventory bootstrap
├── schemas.py               # Pydantic request/response, stage event, and confirmation models
├── requirements.txt         # Python package dependencies
├── .env.example             # Placeholder environment variables (never commit .env)
├── tools/
│   ├── __init__.py          # Tool schema registry, dispatcher, and confirmation executor
│   ├── orders.py            # Order intelligence & confirmation-gated status updates
│   ├── inventory.py         # Inventory checks, low-stock restock plan, and confirmed updates
│   ├── sales.py             # Daily/weekly/monthly sales analytics & period comparisons
│   └── recommendations.py   # Inventory-aware dish recommendations & underperformer detection
└── tests/
    └── test_nemotron_agent.py
```

---

## Prerequisites & Setup

1. **Python 3.10+** and a running **MySQL 8.0+** instance (`bistro_ledger_live` schema initialized via root `mysql_schema_live.sql`).
2. **Create and activate a virtual environment (recommended):**
   ```bash
   cd ai-agent
   python -m venv .venv
   # Windows PowerShell:
   .venv\Scripts\Activate.ps1
   # macOS / Linux:
   source .venv/bin/activate
   ```
3. **Install Python dependencies:**
   ```bash
   pip install -r requirements.txt
   ```
4. **Configure environment variables:**
   Copy `.env.example` into the project root `.env` (`Bistro-Ledger-main/.env`) and set your real credentials locally (never commit `.env`):
   ```env
   NVIDIA_API_KEY="YOUR_NVIDIA_API_KEY"
   NVIDIA_MODEL="nvidia/nemotron-3.5-super-vl-120b-a12b"
   NEMOTRON_AGENT_PORT="8002"

   MYSQL_HOST="127.0.0.1"
   MYSQL_PORT="3306"
   MYSQL_USER="root"
   MYSQL_PASSWORD="YOUR_MYSQL_PASSWORD"
   MYSQL_DATABASE="bistro_ledger_live"
   ```

---

## Running the Agent Server

```bash
cd ai-agent
python main.py
```

- **FastAPI Server:** `http://127.0.0.1:8002`
- **Health Check:** `GET /health` and `GET /health/db`
- **Chat Endpoint:** `POST /api/nemotron/chat`
- **Streaming Agent Stages (SSE):** `POST /api/nemotron/chat/stream`
- **Authorized Write Confirmation:** `POST /api/nemotron/confirm`

---

## Running Tests

```bash
cd ai-agent
python -m unittest discover -s tests -v
```
