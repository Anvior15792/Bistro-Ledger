# Bistro AI Engine (Python + FastAPI)

Multi-agent intelligence engine for **Bistro Ledger → Bistro AI**.

## Architecture

- **Express remains the sole owner of SQLite (`data/restaurant.db`).**
- This engine retrieves read-only restaurant snapshots via `GET /api/internal/ai/snapshot` authenticated with `X-Bistro-Internal-Key`.
- Four specialized agents + a Central Agent Orchestrator evaluate live restaurant data and emit structured `ProposedAction` items.
- Database-mutating actions are executed **only** by Express after explicit staff approval in the UI.

## Agents & Algorithms

1. **Order Management Agent (`agents/order_agent.py`)** — *Greedy Priority Scheduling* (`algorithms/greedy_scheduling.py`)
2. **Table Allocation Agent (`agents/table_agent.py`)** — *Constraint Satisfaction + Greedy Best-Fit* (`algorithms/constraint_satisfaction.py`)
3. **Demand Prediction Agent (`agents/demand_agent.py`)** — *Decision Tree Regressor (`scikit-learn`)* (`algorithms/decision_tree.py`)
4. **Menu Recommendation Agent (`agents/recommendation_agent.py`)** — *Content-Based Filtering (`TF-IDF` + Co-occurrence)* (`algorithms/recommendation_algorithm.py`)

## Setup & Startup

```bash
cd bistro-ai-engine
pip install -r requirements.txt
python main.py
```

Default endpoint: `http://127.0.0.1:8001` (configurable via `BISTRO_AI_PORT`).

## Run Unit Tests

```bash
cd bistro-ai-engine
python -m unittest discover -s tests -v
```
