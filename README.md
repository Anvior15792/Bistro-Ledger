# Bistro Ledger — AI-Powered Restaurant Management System

Bistro Ledger is a full-stack restaurant operations platform combining a React + TypeScript + Tailwind CSS UI, Node.js/Express REST API, SQLite runtime with MySQL live mirroring, and a **Python FastAPI AI Agent Engine powered by NVIDIA Nemotron 3.5 Super VL (`nvidia/nemotron-3.5-super-vl-120b-a12b`)**.

---

## Architecture

- **Frontend (`src/`)**: React 19, TypeScript, Tailwind CSS v4, Framer Motion (`motion/react`). Includes Overview, Orders & POS, Menu Catalog, Tables & Reservations, Customers, Payments & Billing, Daily Income & Profit, AI Command Center, and **BISTRO AI – Intelligent Restaurant Assistant**.
- **Express Backend (`server.ts`, `src/db/`, `src/routes/`)**: Owns SQLite (`data/restaurant.db`), mirrors operational tables to MySQL (`bistro_ledger_live`), and securely proxies `/api/nemotron/*` and `/api/ai/*` to the Python backends.
- **NVIDIA Nemotron AI Agent (`ai-agent/`)**: Python FastAPI server (`port 8002`) executing a bounded multi-step tool-calling loop (`PERCEPTION → REASONING → TOOL_SELECTION → EXECUTION → OBSERVATION → RESPONSE`) with live SSE streaming and confirmation-gated MySQL writes.

---

## Environment Configuration

Copy `.env.example` to `.env` in the project root (`Bistro-Ledger-main/.env`) and populate your local values (never commit `.env` to GitHub):

```env
MYSQL_SYNC_ENABLED="true"
MYSQL_HOST="127.0.0.1"
MYSQL_PORT="3306"
MYSQL_USER="root"
MYSQL_PASSWORD="YOUR_MYSQL_ROOT_PASSWORD"
MYSQL_DATABASE="bistro_ledger_live"

NVIDIA_API_KEY="YOUR_NVIDIA_API_KEY"
NVIDIA_MODEL="nvidia/nemotron-3.5-super-vl-120b-a12b"
NEMOTRON_AGENT_PORT="8002"
NEMOTRON_AGENT_URL="http://127.0.0.1:8002"
```

1. In MySQL Workbench, execute [`mysql_schema_live.sql`](mysql_schema_live.sql) to initialize `bistro_ledger_live` (including `ingredients` and `menu_item_ingredients`).
2. Keep `NVIDIA_API_KEY` exclusively in root `.env` — it is read only by the Python backend (`ai-agent/nemotron_client.py`) and never exposed to the browser.

---

## Startup Instructions

### 1. Install Dependencies

```bash
# Node.js / Frontend dependencies
npm install

# Python AI Agent dependencies
cd ai-agent
pip install -r requirements.txt
```

### 2. Start the NVIDIA Nemotron Python AI Backend

```bash
cd ai-agent
python main.py
```

Runs on `http://127.0.0.1:8002` with `/health`, `/api/nemotron/chat`, `/api/nemotron/chat/stream`, and `/api/nemotron/confirm`.

### 3. Start the Express + React Frontend

```bash
npm run dev
```

Open `http://localhost:3000` and select **Bistro AI Assistant** in the sidebar.

---

## Implemented Nemotron AI Tools (`ai-agent/tools/`)

| Category | Tool Name | Purpose |
| --- | --- | --- |
| Order Intelligence | `get_recent_orders` | Retrieve recent orders with itemized dishes, customer, and table details |
| Order Intelligence | `analyze_order_performance` | Status breakdown, channel mix, delayed (>20m) active tickets, cancellations |
| Inventory Intelligence | `check_inventory` | Check available ingredient stock, low-stock flags, and affected menu items |
| Inventory Intelligence | `get_low_stock_restock_plan` | Calculate recommended restock quantities for at-risk ingredients |
| Sales Intelligence | `analyze_sales_period` | Revenue, order counts, AOV, and top-selling dishes (`today`, `yesterday`, `week`, `month`) |
| Sales Intelligence | `compare_sales_periods` | Compare two periods (e.g., `today` vs `yesterday`) and explain deltas |
| Recommendations | `get_inventory_aware_recommendations` | Suggest dishes with healthy stock, flag impacted dishes, and surface underperformers |
| Authorized Writes | `propose_inventory_update` | Propose ingredient quantity update requiring explicit user confirmation |
| Authorized Writes | `propose_order_status_update` | Propose order status transition requiring explicit user confirmation |

---

## Verification

```bash
npm run lint
npm run build
```
