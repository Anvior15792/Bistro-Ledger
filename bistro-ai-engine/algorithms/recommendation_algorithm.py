"""Content-Based Filtering & Co-Occurrence Menu Recommendation Algorithm."""

from __future__ import annotations

from collections import Counter, defaultdict
from typing import Any, Dict, List, Optional, Tuple
import numpy as np
from sklearn.feature_extraction.text import TfidfVectorizer
from sklearn.metrics.pairwise import cosine_similarity


class MenuRecommender:
    """Recommends dishes and pairings via TF-IDF content similarity and order co-occurrence."""

    COMPLEMENTARY_CATEGORIES: Dict[str, List[str]] = {
        "Mains": ["Appetizers", "Sides", "Desserts", "Beverages"],
        "Appetizers": ["Mains", "Beverages"],
        "Sides": ["Mains", "Beverages"],
        "Desserts": ["Beverages", "Mains"],
        "Beverages": ["Mains", "Appetizers", "Desserts"],
    }

    def recommend(
        self,
        menu_items: List[Dict[str, Any]],
        orders: List[Dict[str, Any]],
        customers: List[Dict[str, Any]],
        customer_id: Optional[int] = None,
        top_k: int = 5,
    ) -> Dict[str, Any]:
        available_items = [m for m in menu_items if bool(m.get("is_available", True))]
        if len(available_items) < 2:
            return {
                "mode": "insufficient_catalog",
                "customer_context": None,
                "recommendations": [],
                "complementary_pairings": [],
            }

        item_by_id = {int(m["item_id"]): m for m in available_items}
        valid_orders = [o for o in orders if o.get("status") != "Cancelled"]

        # 1. Build popularity & co-occurrence matrices from real historical orders
        item_units: Counter[int] = Counter()
        pair_counts: Counter[Tuple[int, int]] = Counter()
        customer_history: Dict[int, Counter[int]] = defaultdict(Counter)

        for order in valid_orders:
            lines = order.get("items") or []
            order_item_ids: List[int] = []
            cust_id = order.get("customer_id")
            for line in lines:
                iid = int(line["item_id"])
                qty = int(line.get("quantity") or 1)
                if iid in item_by_id:
                    item_units[iid] += qty
                    order_item_ids.append(iid)
                    if cust_id is not None:
                        customer_history[int(cust_id)][iid] += qty

            unique_ids = sorted(set(order_item_ids))
            for i in range(len(unique_ids)):
                for j in range(i + 1, len(unique_ids)):
                    pair_counts[(unique_ids[i], unique_ids[j])] += 1

        # 2. Content-Based TF-IDF Feature Matrix (category + dietary_tag + description + name)
        corpus = [
            f"{m.get('category', '')} {m.get('dietary_tag', '')} {m.get('name', '')} {m.get('description', '')}"
            for m in available_items
        ]
        vectorizer = TfidfVectorizer(stop_words="english")
        tfidf_matrix = vectorizer.fit_transform(corpus)
        sim_matrix = cosine_similarity(tfidf_matrix)
        idx_by_id = {int(m["item_id"]): idx for idx, m in enumerate(available_items)}

        max_units = max(item_units.values(), default=1)

        # 3. Determine personalization profile if customer_id provided (or pick highest-activity guest)
        target_customer: Optional[Dict[str, Any]] = None
        if customer_id is not None:
            target_customer = next(
                (c for c in customers if int(c["customer_id"]) == customer_id),
                None,
            )

        cust_counts = customer_history.get(customer_id, Counter()) if customer_id is not None else Counter()

        recommendations: List[Dict[str, Any]] = []
        if len(cust_counts) > 0:
            # Customer-personalized Content-Based Filtering
            fav_ids = [iid for iid, _ in cust_counts.most_common(3) if iid in idx_by_id]
            fav_categories = {item_by_id[iid]["category"] for iid in fav_ids}

            for idx, item in enumerate(available_items):
                iid = int(item["item_id"])
                content_sim = float(
                    np.mean([sim_matrix[idx, idx_by_id[fid]] for fid in fav_ids])
                ) if fav_ids else 0.0
                popularity_score = item_units[iid] / max_units
                co_score = sum(
                    pair_counts[(min(iid, fid), max(iid, fid))]
                    for fid in fav_ids
                )
                novelty_bonus = 0.2 if iid not in cust_counts else 0.0
                comp_bonus = 0.15 if item["category"] not in fav_categories else 0.0

                total_score = round(
                    0.45 * content_sim + 0.25 * popularity_score + 0.15 * min(co_score / 3.0, 1.0) + novelty_bonus + comp_bonus,
                    3,
                )
                anchor_name = item_by_id[fav_ids[0]]["name"] if fav_ids else None
                reason = (
                    f"Matches {target_customer['full_name'] if target_customer else 'guest'}'s "
                    f"taste profile ({item['dietary_tag']} {item['category']}) and pairs well with {anchor_name}."
                    if anchor_name
                    else f"Popular {item['category']} selection ({item_units[iid]} historical orders)."
                )
                recommendations.append(
                    {
                        "item_id": iid,
                        "name": str(item["name"]),
                        "category": str(item["category"]),
                        "price": float(item["price"]),
                        "dietary_tag": str(item.get("dietary_tag") or "Standard"),
                        "score": total_score,
                        "paired_with": anchor_name,
                        "reason": reason,
                    }
                )
            mode = "personalized_content_filtering"
        else:
            # Restaurant-wide popularity + complementary category balance
            top_anchor_id = item_units.most_common(1)[0][0] if item_units else int(available_items[0]["item_id"])
            anchor_item = item_by_id[top_anchor_id]
            comp_cats = set(self.COMPLEMENTARY_CATEGORIES.get(anchor_item["category"], []))

            for idx, item in enumerate(available_items):
                iid = int(item["item_id"])
                popularity_score = item_units[iid] / max_units
                sim_to_anchor = float(sim_matrix[idx, idx_by_id[top_anchor_id]])
                co_with_anchor = pair_counts[(min(iid, top_anchor_id), max(iid, top_anchor_id))]
                comp_bonus = 0.25 if item["category"] in comp_cats else 0.0
                total_score = round(
                    0.45 * popularity_score + 0.25 * min(co_with_anchor / 3.0, 1.0) + 0.15 * sim_to_anchor + comp_bonus,
                    3,
                )
                if co_with_anchor > 0:
                    reason = (
                        f"Co-ordered {co_with_anchor}x alongside bestseller {anchor_item['name']} "
                        f"({item_units[iid]} total units sold)."
                    )
                elif item["category"] in comp_cats:
                    reason = (
                        f"Complementary {item['category']} pairing for {anchor_item['name']} "
                        f"({item['dietary_tag']} profile)."
                    )
                else:
                    reason = f"High-performing {item['category']} dish ({item_units[iid]} units sold)."

                recommendations.append(
                    {
                        "item_id": iid,
                        "name": str(item["name"]),
                        "category": str(item["category"]),
                        "price": float(item["price"]),
                        "dietary_tag": str(item.get("dietary_tag") or "Standard"),
                        "score": total_score,
                        "paired_with": anchor_item["name"] if iid != top_anchor_id else None,
                        "reason": reason,
                    }
                )
            mode = "catalog_content_and_cooccurrence"

        recommendations.sort(key=lambda x: x["score"], reverse=True)

        # 4. Build top complementary pairings across categories
        complementary_pairings: List[Dict[str, Any]] = []
        seen_pairs: set[Tuple[int, int]] = set()
        for (id_a, id_b), cnt in pair_counts.most_common(10):
            if id_a not in item_by_id or id_b not in item_by_id:
                continue
            item_a, item_b = item_by_id[id_a], item_by_id[id_b]
            if item_a["category"] == item_b["category"]:
                continue
            seen_pairs.add((id_a, id_b))
            complementary_pairings.append(
                {
                    "primary_item_id": id_a,
                    "primary_name": item_a["name"],
                    "paired_item_id": id_b,
                    "paired_name": item_b["name"],
                    "co_occurrence_count": cnt,
                    "bundle_price": round(float(item_a["price"]) + float(item_b["price"]), 2),
                    "reason": f"Ordered together {cnt} times across {item_a['category']} + {item_b['category']}.",
                }
            )
            if len(complementary_pairings) >= 4:
                break

        return {
            "mode": mode,
            "customer_context": (
                {
                    "customer_id": int(target_customer["customer_id"]),
                    "full_name": str(target_customer["full_name"]),
                    "loyalty_tier": str(target_customer["loyalty_tier"]),
                    "past_items_ordered": sum(cust_counts.values()),
                }
                if target_customer
                else None
            ),
            "recommendations": recommendations[:top_k],
            "complementary_pairings": complementary_pairings,
        }
