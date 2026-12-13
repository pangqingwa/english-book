"""Smart Ebbinghaus Spaced-Repetition Review Algorithm Interface."""

from __future__ import annotations

from abc import ABC, abstractmethod
from dataclasses import dataclass
from datetime import datetime, timezone
from typing import Dict, List


@dataclass
class ReviewItemState:
    """Represents a vocabulary or knowledge item scheduled for smart review."""

    item_id: str
    category: str
    stage: int = 0  # 0..5 mastery stage
    interval_days: int = 1
    ease_factor: float = 2.5
    wrong_count: int = 0
    last_reviewed_at: float = 0.0
    next_review_at: float = 0.0

    def to_dict(self) -> Dict[str, object]:
        return {
            "item_id": self.item_id,
            "category": self.category,
            "stage": self.stage,
            "interval_days": self.interval_days,
            "ease_factor": self.ease_factor,
            "wrong_count": self.wrong_count,
            "last_reviewed_at": self.last_reviewed_at,
            "next_review_at": self.next_review_at,
        }


class ReviewScheduler(ABC):
    """Abstract interface for pluggable intelligent review algorithms."""

    @abstractmethod
    def schedule_next(
        self, state: ReviewItemState, quality: int, now_ts: float | None = None
    ) -> ReviewItemState:
        """Updates review interval based on recall quality (0=forgot, 3=hard, 4=good, 5=easy)."""
        raise NotImplementedError

    @abstractmethod
    def prioritize_due_items(
        self, items: List[ReviewItemState], now_ts: float | None = None, limit: int = 20
    ) -> List[ReviewItemState]:
        raise NotImplementedError


class EbbinghausReviewScheduler(ReviewScheduler):
    """Ebbinghaus + SM-2 inspired spaced-repetition scheduler for middle-school English."""

    INTERVAL_LADDER_DAYS = (1, 2, 4, 7, 15, 30)

    def schedule_next(
        self, state: ReviewItemState, quality: int, now_ts: float | None = None
    ) -> ReviewItemState:
        ts = now_ts if now_ts is not None else datetime.now(timezone.utc).timestamp()
        clamped_q = max(0, min(5, int(quality)))

        if clamped_q < 3:
            next_stage = 0
            next_interval = 1
            wrong_count = state.wrong_count + 1
            ease = max(1.3, round(state.ease_factor - 0.2, 2))
        else:
            next_stage = min(len(self.INTERVAL_LADDER_DAYS) - 1, state.stage + 1)
            base_days = self.INTERVAL_LADDER_DAYS[next_stage]
            bonus = 1.2 if clamped_q == 5 else 1.0
            next_interval = max(1, round(base_days * bonus))
            wrong_count = state.wrong_count
            ease = min(2.8, round(state.ease_factor + (0.05 if clamped_q == 5 else 0.0), 2))

        return ReviewItemState(
            item_id=state.item_id,
            category=state.category,
            stage=next_stage,
            interval_days=next_interval,
            ease_factor=ease,
            wrong_count=wrong_count,
            last_reviewed_at=ts,
            next_review_at=ts + next_interval * 86400,
        )

    def prioritize_due_items(
        self, items: List[ReviewItemState], now_ts: float | None = None, limit: int = 20
    ) -> List[ReviewItemState]:
        ts = now_ts if now_ts is not None else datetime.now(timezone.utc).timestamp()
        due = [item for item in items if item.next_review_at <= ts]
        # Highest urgency: most overdue and highest wrong_count first
        due.sort(key=lambda item: (-(ts - item.next_review_at), -item.wrong_count, item.stage))
        return due[:limit]


def schedule_knowledge_review(
    knowledge_id: str,
    feedback: str,
    *,
    current_stage: int = 0,
    ease_factor: float = 2.5,
    forget_count: int = 0,
    exam_weight: int = 3,
    now_ts: float | None = None,
) -> Dict[str, object]:
    """Computes updated review priority (0..100) and next recommended review timestamp
    from a student's mastery feedback ('掌握', '模糊', '遗忘')."""
    ts = now_ts if now_ts is not None else datetime.now(timezone.utc).timestamp()
    normalized = feedback.strip()
    exam_bonus = (max(1, min(5, exam_weight)) - 1) * 2.5

    if normalized in ("遗忘", "forgotten"):
        next_stage = 0
        interval_days = 0.5
        next_forget = forget_count + 1
        next_ease = max(1.3, round(ease_factor - 0.25, 2))
        priority = min(100.0, 82.0 + next_forget * 4.0 + exam_bonus)
    elif normalized in ("模糊", "vague"):
        next_stage = current_stage - 1 if current_stage > 1 else 0
        interval_days = 1.0 if next_stage == 0 else 2.0
        next_forget = forget_count
        next_ease = max(1.5, round(ease_factor - 0.1, 2))
        priority = min(92.0, 62.0 + next_forget * 3.0 + exam_bonus)
    else:
        next_stage = min(5, current_stage + 1)
        next_forget = forget_count
        next_ease = min(2.8, round(ease_factor + 0.08, 2))
        base_days = EbbinghausReviewScheduler.INTERVAL_LADDER_DAYS[next_stage]
        interval_days = float(max(1, round(base_days * (next_ease / 2.5))))
        priority = max(12.0, 42.0 - next_stage * 5.0 + exam_bonus * 0.5)

    next_review_ts = ts + interval_days * 86400.0
    return {
        "knowledge_id": knowledge_id,
        "feedback": normalized,
        "updated_priority": round(priority, 1),
        "recommended_interval_days": interval_days,
        "recommended_review_at": next_review_ts,
        "recommended_review_iso": datetime.fromtimestamp(next_review_ts, tz=timezone.utc).isoformat(),
        "next_stage": next_stage,
        "updated_ease_factor": next_ease,
        "updated_forget_count": next_forget,
    }

