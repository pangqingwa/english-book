"""Learning Analytics Module for Accuracy Trends, Weak Knowledge Points & Study Progress."""

from __future__ import annotations

from collections import defaultdict
from dataclasses import dataclass
from typing import Any, Dict, List

from .models import AccountProgressRepository


@dataclass
class LearningAnalyticsSummary:
    user_id: str
    total_attempts: int
    overall_accuracy_pct: float
    total_study_minutes: float
    weak_knowledge_points: List[Dict[str, Any]]
    category_breakdown: Dict[str, Dict[str, Any]]

    def to_dict(self) -> Dict[str, Any]:
        return {
            "user_id": self.user_id,
            "total_attempts": self.total_attempts,
            "overall_accuracy_pct": self.overall_accuracy_pct,
            "total_study_minutes": self.total_study_minutes,
            "weak_knowledge_points": self.weak_knowledge_points,
            "category_breakdown": self.category_breakdown,
        }


class LearningAnalyticsEngine:
    """Aggregates student attempts and knowledge mastery into actionable study insights."""

    def __init__(self, repo: AccountProgressRepository) -> None:
        self.repo = repo

    def build_summary(self, user_id: str) -> LearningAnalyticsSummary:
        attempts = self.repo.get_user_attempts(user_id)
        knowledge_map = self.repo.get_user_knowledge_map(user_id)

        total_questions = sum(a.total_questions for a in attempts)
        total_correct = sum(a.correct_count for a in attempts)
        overall_acc = round((total_correct / total_questions) * 100.0, 2) if total_questions else 0.0
        total_minutes = round(sum(a.duration_sec for a in attempts) / 60.0, 1)

        cat_stats: Dict[str, Dict[str, int]] = defaultdict(
            lambda: {"attempts": 0, "questions": 0, "correct": 0}
        )
        for att in attempts:
            entry = cat_stats[att.category]
            entry["attempts"] += 1
            entry["questions"] += att.total_questions
            entry["correct"] += att.correct_count

        category_breakdown: Dict[str, Dict[str, Any]] = {}
        for cat, raw in cat_stats.items():
            q_cnt = raw["questions"]
            category_breakdown[cat] = {
                "attempts": raw["attempts"],
                "questions": q_cnt,
                "correct": raw["correct"],
                "accuracy_pct": round((raw["correct"] / q_cnt) * 100.0, 2) if q_cnt else 0.0,
            }

        weak_points = [
            {
                "knowledge_id": kp.knowledge_id,
                "category": kp.category,
                "mastery_pct": kp.mastery_pct,
                "attempts": kp.attempts,
            }
            for kp in knowledge_map.values()
            if kp.attempts > 0 and kp.mastery_pct < 75.0
        ]
        weak_points.sort(key=lambda item: (item["mastery_pct"], -item["attempts"]))

        return LearningAnalyticsSummary(
            user_id=user_id,
            total_attempts=len(attempts),
            overall_accuracy_pct=overall_acc,
            total_study_minutes=total_minutes,
            weak_knowledge_points=weak_points,
            category_breakdown=category_breakdown,
        )
