"""User account, textbook curriculum metadata, and learning progress models."""

from __future__ import annotations

from dataclasses import dataclass, field
from datetime import datetime, timezone
from typing import Dict, List, Optional


@dataclass
class StudentAccount:
    """Represents a junior-high student account and target study preferences."""

    user_id: str
    student_name: str
    grade_level: str  # e.g. '7A', '8B', '9A'
    daily_goal_minutes: int = 25
    target_exam_label: str = "2027 中考英语"
    created_at: float = field(default_factory=lambda: datetime.now(timezone.utc).timestamp())

    def to_dict(self) -> Dict[str, object]:
        return {
            "user_id": self.user_id,
            "student_name": self.student_name,
            "grade_level": self.grade_level,
            "daily_goal_minutes": self.daily_goal_minutes,
            "target_exam_label": self.target_exam_label,
            "created_at": self.created_at,
        }


@dataclass
class AttemptRecord:
    """Stores a single evaluated practice attempt for analytics and weak-point tracking."""

    attempt_id: str
    user_id: str
    category: str
    total_questions: int
    correct_count: int
    score: int
    max_score: int
    accuracy_pct: float
    duration_sec: int = 0
    timestamp: float = field(default_factory=lambda: datetime.now(timezone.utc).timestamp())


@dataclass
class KnowledgeProgress:
    """Tracks mastery level and error frequency on a knowledge point or unit."""

    knowledge_id: str
    category: str
    attempts: int = 0
    correct: int = 0
    mastery_pct: float = 0.0
    last_practiced_at: float = 0.0

    def record(self, is_correct: bool, now_ts: Optional[float] = None) -> None:
        self.attempts += 1
        if is_correct:
            self.correct += 1
        self.mastery_pct = round((self.correct / self.attempts) * 100.0, 2) if self.attempts else 0.0
        self.last_practiced_at = now_ts or datetime.now(timezone.utc).timestamp()


class AccountProgressRepository:
    """In-memory repository (drop-in interface for SQLAlchemy/SQLite/PostgreSQL)."""

    def __init__(self) -> None:
        self._accounts: Dict[str, StudentAccount] = {}
        self._attempts: Dict[str, List[AttemptRecord]] = {}
        self._knowledge_progress: Dict[str, Dict[str, KnowledgeProgress]] = {}

    def create_or_update_account(self, account: StudentAccount) -> StudentAccount:
        self._accounts[account.user_id] = account
        self._attempts.setdefault(account.user_id, [])
        self._knowledge_progress.setdefault(account.user_id, {})
        return account

    def get_account(self, user_id: str) -> Optional[StudentAccount]:
        return self._accounts.get(user_id)

    def record_attempt(self, attempt: AttemptRecord) -> None:
        self._attempts.setdefault(attempt.user_id, []).append(attempt)

    def update_knowledge_progress(
        self, user_id: str, knowledge_id: str, category: str, is_correct: bool
    ) -> KnowledgeProgress:
        user_map = self._knowledge_progress.setdefault(user_id, {})
        record = user_map.get(knowledge_id)
        if record is None:
            record = KnowledgeProgress(knowledge_id=knowledge_id, category=category)
            user_map[knowledge_id] = record
        record.record(is_correct=is_correct)
        return record

    def get_user_attempts(self, user_id: str) -> List[AttemptRecord]:
        return list(self._attempts.get(user_id, []))

    def get_user_knowledge_map(self, user_id: str) -> Dict[str, KnowledgeProgress]:
        return dict(self._knowledge_progress.get(user_id, {}))
