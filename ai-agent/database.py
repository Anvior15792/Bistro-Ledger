"""MySQL database layer for Bistro AI Agent (parameterized SQL & transactions)."""

from __future__ import annotations

from contextlib import contextmanager
from decimal import Decimal
import logging
import os
from pathlib import Path
from typing import Any, Dict, Generator, List, Optional
from dotenv import load_dotenv
import pymysql
from pymysql.cursors import DictCursor

logger = logging.getLogger("bistro_nemotron.database")

ROOT_ENV_PATH = Path(__file__).resolve().parents[1] / ".env"
_last_env_mtime: Optional[float] = None


def reload_root_env(force: bool = False) -> Optional[Path]:
    """Load root .env with override=True on startup or whenever the file changes."""
    global _last_env_mtime
    if not ROOT_ENV_PATH.exists():
        return None
    current_mtime = ROOT_ENV_PATH.stat().st_mtime
    if force or _last_env_mtime is None or current_mtime != _last_env_mtime:
        load_dotenv(ROOT_ENV_PATH, override=True)
        _last_env_mtime = current_mtime
        logger.info("Loaded MySQL/AI environment from %s", ROOT_ENV_PATH)
    return ROOT_ENV_PATH


reload_root_env(force=True)


class DatabaseUnavailableError(RuntimeError):
    """Raised when MySQL cannot be reached or rejects authentication."""


def _sanitize_mysql_error(exc: Exception) -> str:
    msg = str(exc)
    pw = os.getenv("MYSQL_PASSWORD", "")
    if pw:
        msg = msg.replace(pw, "***")
    return f"MySQL unavailable: {msg}"


def _serialize_row(row: Dict[str, Any]) -> Dict[str, Any]:
    out: Dict[str, Any] = {}
    for k, v in row.items():
        if isinstance(v, Decimal):
            out[k] = float(v)
        elif hasattr(v, "isoformat"):
            out[k] = v.isoformat(sep=" ", timespec="seconds") if hasattr(v, "hour") else v.isoformat()
        else:
            out[k] = v
    return out


class MySQLDatabase:
    """Thread-safe parameterized PyMySQL access reusing root .env MySQL settings."""

    def __init__(self) -> None:
        self._inventory_bootstrapped = False

    @staticmethod
    def _config() -> Dict[str, Any]:
        reload_root_env(force=False)
        return {
            "host": os.getenv("MYSQL_HOST", "127.0.0.1"),
            "port": int(os.getenv("MYSQL_PORT", "3306")),
            "user": os.getenv("MYSQL_USER", "root"),
            "password": os.getenv("MYSQL_PASSWORD", ""),
            "database": os.getenv("MYSQL_DATABASE", "bistro_ledger_live"),
            "charset": "utf8mb4",
            "cursorclass": DictCursor,
            "autocommit": False,
            "connect_timeout": 4,
            "read_timeout": 10,
            "write_timeout": 10,
        }

    @contextmanager
    def connection(self) -> Generator[pymysql.connections.Connection, None, None]:
        conn: Optional[pymysql.connections.Connection] = None
        try:
            conn = pymysql.connect(**self._config())
            yield conn
        except pymysql.MySQLError as exc:
            sanitized = _sanitize_mysql_error(exc)
            logger.error(sanitized)
            raise DatabaseUnavailableError(sanitized) from exc
        finally:
            if conn is not None:
                try:
                    conn.close()
                except Exception:
                    pass

    def check_health(self) -> Dict[str, Any]:
        cfg = self._config()
        try:
            with self.connection() as conn:
                with conn.cursor() as cur:
                    cur.execute("SELECT DATABASE() AS db_name, VERSION() AS version")
                    info = cur.fetchone() or {}
                    cur.execute("SHOW TABLES")
                    tables = [next(iter(r.values())) for r in cur.fetchall()]
                self.ensure_inventory_schema(conn)
                return {
                    "connected": True,
                    "env_file": str(ROOT_ENV_PATH) if ROOT_ENV_PATH.exists() else None,
                    "host": cfg["host"],
                    "port": cfg["port"],
                    "user": cfg["user"],
                    "database": info.get("db_name") or cfg["database"],
                    "version": info.get("version"),
                    "tables_count": len(tables),
                    "tables": tables,
                    "error": None,
                }
        except DatabaseUnavailableError as exc:
            return {
                "connected": False,
                "env_file": str(ROOT_ENV_PATH) if ROOT_ENV_PATH.exists() else None,
                "host": cfg["host"],
                "port": cfg["port"],
                "user": cfg["user"],
                "database": cfg["database"],
                "version": None,
                "tables_count": 0,
                "tables": [],
                "error": str(exc),
            }

    def ensure_inventory_schema(self, conn: Optional[pymysql.connections.Connection] = None) -> None:
        if self._inventory_bootstrapped:
            return

        def _bootstrap(c: pymysql.connections.Connection) -> None:
            with c.cursor() as cur:
                cur.execute(
                    """
                    CREATE TABLE IF NOT EXISTS ingredients (
                      ingredient_id INT AUTO_INCREMENT PRIMARY KEY,
                      name VARCHAR(120) NOT NULL UNIQUE,
                      unit VARCHAR(32) NOT NULL DEFAULT 'kg',
                      quantity_available DECIMAL(10, 2) NOT NULL DEFAULT 0.00,
                      reorder_level DECIMAL(10, 2) NOT NULL DEFAULT 5.00,
                      recommended_restock_qty DECIMAL(10, 2) NOT NULL DEFAULT 15.00,
                      supplier_name VARCHAR(120) NULL,
                      updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP
                    )
                    """
                )
                cur.execute(
                    """
                    CREATE TABLE IF NOT EXISTS menu_item_ingredients (
                      id INT AUTO_INCREMENT PRIMARY KEY,
                      item_id INT NOT NULL,
                      ingredient_id INT NOT NULL,
                      qty_per_serving DECIMAL(10, 2) NOT NULL DEFAULT 0.25,
                      UNIQUE KEY uq_item_ingredient (item_id, ingredient_id),
                      CONSTRAINT fk_mii_menu FOREIGN KEY (item_id)
                        REFERENCES menu_items(item_id) ON DELETE CASCADE ON UPDATE CASCADE,
                      CONSTRAINT fk_mii_ingredient FOREIGN KEY (ingredient_id)
                        REFERENCES ingredients(ingredient_id) ON DELETE CASCADE ON UPDATE CASCADE
                    )
                    """
                )
                cur.execute("SELECT COUNT(*) AS cnt FROM ingredients")
                cnt = int((cur.fetchone() or {}).get("cnt", 0))
                if cnt == 0:
                    seed_ingredients = [
                        ("Tomatoes", "kg", 2.50, 6.00, 15.00, "Valley Fresh Farms"),
                        ("Arborio Rice", "kg", 14.00, 5.00, 20.00, "Milano Provisions"),
                        ("Black Truffle", "g", 120.00, 150.00, 300.00, "Umbria Imports"),
                        ("Atlantic Salmon", "kg", 3.20, 5.00, 12.00, "Nordic Seafood Co."),
                        ("Wagyu Beef Ribeye", "kg", 8.50, 4.00, 10.00, "Heritage Prime Meats"),
                        ("Fresh Burrata", "units", 6.00, 10.00, 24.00, "Puglia Dairy"),
                        ("Mascarpone Cheese", "kg", 4.50, 3.00, 8.00, "Puglia Dairy"),
                        ("Tender Calamari", "kg", 1.80, 4.00, 10.00, "Nordic Seafood Co."),
                        ("Broccolini", "kg", 5.50, 4.00, 12.00, "Valley Fresh Farms"),
                        ("Sicilian Blood Oranges", "kg", 7.00, 4.00, 12.00, "Citrus Grove Co."),
                    ]
                    cur.executemany(
                        """
                        INSERT INTO ingredients
                          (name, unit, quantity_available, reorder_level, recommended_restock_qty, supplier_name)
                        VALUES (%s, %s, %s, %s, %s, %s)
                        """,
                        seed_ingredients,
                    )

                cur.execute("SELECT COUNT(*) AS cnt FROM menu_item_ingredients")
                mii_cnt = int((cur.fetchone() or {}).get("cnt", 0))
                if mii_cnt == 0:
                    # Link ingredients to menu_items by name matching where available
                    cur.execute("SELECT item_id, name FROM menu_items")
                    menu_rows = cur.fetchall()
                    cur.execute("SELECT ingredient_id, name FROM ingredients")
                    ing_map = {str(r["name"]).lower(): int(r["ingredient_id"]) for r in cur.fetchall()}

                    link_rules = [
                        ("risotto", ["Arborio Rice", "Black Truffle"]),
                        ("salmon", ["Atlantic Salmon", "Tomatoes"]),
                        ("ribeye", ["Wagyu Beef Ribeye"]),
                        ("burrata", ["Fresh Burrata", "Tomatoes"]),
                        ("tiramisu", ["Mascarpone Cheese"]),
                        ("calamari", ["Tender Calamari", "Tomatoes"]),
                        ("broccolini", ["Broccolini"]),
                        ("orange", ["Sicilian Blood Oranges"]),
                    ]
                    links = []
                    for m in menu_rows:
                        m_name = str(m["name"]).lower()
                        for kw, ing_names in link_rules:
                            if kw in m_name:
                                for ing_name in ing_names:
                                    iid = ing_map.get(ing_name.lower())
                                    if iid:
                                        links.append((int(m["item_id"]), iid, 0.25))
                    if links:
                        cur.executemany(
                            """
                            INSERT IGNORE INTO menu_item_ingredients (item_id, ingredient_id, qty_per_serving)
                            VALUES (%s, %s, %s)
                            """,
                            links,
                        )
            c.commit()

        if conn is not None:
            _bootstrap(conn)
            self._inventory_bootstrapped = True
        else:
            with self.connection() as c:
                _bootstrap(c)
                self._inventory_bootstrapped = True

    def query_all(self, sql: str, params: tuple[Any, ...] = ()) -> List[Dict[str, Any]]:
        with self.connection() as conn:
            self.ensure_inventory_schema(conn)
            with conn.cursor() as cur:
                cur.execute(sql, params)
                rows = cur.fetchall()
                return [_serialize_row(r) for r in rows]

    def query_one(self, sql: str, params: tuple[Any, ...] = ()) -> Optional[Dict[str, Any]]:
        rows = self.query_all(sql, params)
        return rows[0] if rows else None

    def execute_in_transaction(
        self,
        write_sql: str,
        write_params: tuple[Any, ...],
        verify_sql: str,
        verify_params: tuple[Any, ...],
    ) -> Optional[Dict[str, Any]]:
        with self.connection() as conn:
            self.ensure_inventory_schema(conn)
            try:
                conn.begin()
                with conn.cursor() as cur:
                    cur.execute(write_sql, write_params)
                    cur.execute(verify_sql, verify_params)
                    verified = cur.fetchone()
                conn.commit()
                return _serialize_row(verified) if verified else None
            except Exception:
                conn.rollback()
                raise


db = MySQLDatabase()
