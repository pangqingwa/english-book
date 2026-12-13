"""Object-oriented Question Bank, Textbook Importer, Random Draw & Evaluation Engine."""

from __future__ import annotations

from abc import ABC, abstractmethod
from dataclasses import dataclass, field
from enum import Enum
import random
import re
from typing import Any, Dict, List, Optional, Sequence, Tuple


class QuestionType(str, Enum):
    SINGLE_CHOICE = "single_choice"
    FILL_BLANK = "fill_blank"


@dataclass
class AnswerEvaluationItem:
    """Result of evaluating a single student answer."""

    question_id: str
    category: str
    knowledge_id: str
    user_answer: str
    expected_answer: str
    is_correct: bool
    earned_points: int
    max_points: int
    explanation_zh: str

    def to_dict(self) -> Dict[str, Any]:
        return {
            "question_id": self.question_id,
            "category": self.category,
            "knowledge_id": self.knowledge_id,
            "user_answer": self.user_answer,
            "expected_answer": self.expected_answer,
            "is_correct": self.is_correct,
            "earned_points": self.earned_points,
            "max_points": self.max_points,
            "explanation_zh": self.explanation_zh,
        }


@dataclass
class QuizEvaluationSummary:
    """Aggregated evaluation result including total score and accuracy rate."""

    total_count: int
    answered_count: int
    correct_count: int
    earned_points: int
    total_points: int
    accuracy_pct: float
    items: List[AnswerEvaluationItem]

    def to_dict(self) -> Dict[str, Any]:
        return {
            "total_count": self.total_count,
            "answered_count": self.answered_count,
            "correct_count": self.correct_count,
            "earned_points": self.earned_points,
            "total_points": self.total_points,
            "accuracy_pct": self.accuracy_pct,
            "items": [item.to_dict() for item in self.items],
        }


@dataclass
class BaseQuestion(ABC):
    """Abstract base class for all junior-high English question types."""

    question_id: str
    category: str  # e.g. 'vocabulary', 'grammar', 'reading', 'cloze', 'zhongkao'
    book_id: str  # e.g. '7a', '7b', '8a', '8b', '9a', '9b'
    unit_id: str
    knowledge_id: str
    prompt: str
    explanation_zh: str
    difficulty: int = 1  # 1=基础, 2=进阶, 3=中考压轴
    points: int = 5
    tags: List[str] = field(default_factory=list)

    @property
    @abstractmethod
    def question_type(self) -> QuestionType:
        raise NotImplementedError

    @abstractmethod
    def expected_answer_display(self) -> str:
        raise NotImplementedError

    @abstractmethod
    def check_answer(self, user_answer: Any) -> bool:
        raise NotImplementedError

    def evaluate(self, user_answer: Any) -> AnswerEvaluationItem:
        normalized_user = "" if user_answer is None else str(user_answer).strip()
        is_correct = self.check_answer(normalized_user)
        return AnswerEvaluationItem(
            question_id=self.question_id,
            category=self.category,
            knowledge_id=self.knowledge_id,
            user_answer=normalized_user,
            expected_answer=self.expected_answer_display(),
            is_correct=is_correct,
            earned_points=self.points if is_correct else 0,
            max_points=self.points,
            explanation_zh=self.explanation_zh,
        )

    def to_public_dict(self) -> Dict[str, Any]:
        """Serializes question without leaking the answer key to the client."""
        return {
            "question_id": self.question_id,
            "type": self.question_type.value,
            "category": self.category,
            "book_id": self.book_id,
            "unit_id": self.unit_id,
            "knowledge_id": self.knowledge_id,
            "prompt": self.prompt,
            "difficulty": self.difficulty,
            "points": self.points,
            "tags": list(self.tags),
        }


@dataclass
class SingleChoiceQuestion(BaseQuestion):
    """Multiple-choice question with 2-4 options; accepts letter ('A') or full option text."""

    options: List[str] = field(default_factory=list)
    correct_option: str = ""

    @property
    def question_type(self) -> QuestionType:
        return QuestionType.SINGLE_CHOICE

    def expected_answer_display(self) -> str:
        return self.correct_option

    def check_answer(self, user_answer: Any) -> bool:
        raw = "" if user_answer is None else str(user_answer).strip()
        if not raw:
            return False
        expected = self.correct_option.strip()
        if raw.lower() == expected.lower():
            return True
        # Support submitting option index letter like 'A', 'B', 'C', 'D'
        if len(raw) == 1 and raw.upper() in "ABCD":
            idx = ord(raw.upper()) - ord("A")
            if 0 <= idx < len(self.options):
                return self.options[idx].strip().lower() == expected.lower()
        return False

    def to_public_dict(self) -> Dict[str, Any]:
        payload = super().to_public_dict()
        payload["options"] = list(self.options)
        return payload


@dataclass
class FillBlankQuestion(BaseQuestion):
    """Fill-in-the-blank question supporting multiple valid answers & punctuation tolerance."""

    accepted_answers: List[str] = field(default_factory=list)
    case_sensitive: bool = False

    @property
    def question_type(self) -> QuestionType:
        return QuestionType.FILL_BLANK

    @staticmethod
    def _normalize_text(value: str, case_sensitive: bool) -> str:
        collapsed = re.sub(r"\s+", " ", value.strip())
        return collapsed if case_sensitive else collapsed.lower()

    def expected_answer_display(self) -> str:
        return " / ".join(self.accepted_answers)

    def check_answer(self, user_answer: Any) -> bool:
        raw = "" if user_answer is None else str(user_answer)
        normalized_user = self._normalize_text(raw, self.case_sensitive)
        if not normalized_user:
            return False
        return any(
            normalized_user == self._normalize_text(ans, self.case_sensitive)
            for ans in self.accepted_answers
        )


class TextbookImporter(ABC):
    """Extensible interface for parsing future textbook volumes (7A-9B) into Question objects."""

    @abstractmethod
    def parse(self, raw_payload: Any) -> List[BaseQuestion]:
        raise NotImplementedError


class DictTextbookImporter(TextbookImporter):
    """Default structured JSON/dict importer supporting single_choice and fill_blank schemas."""

    def parse(self, raw_payload: Sequence[Dict[str, Any]]) -> List[BaseQuestion]:
        parsed: List[BaseQuestion] = []
        for idx, row in enumerate(raw_payload):
            q_type = str(row.get("type", "single_choice")).strip().lower()
            common = dict(
                question_id=str(row.get("question_id") or row.get("id") or f"q-import-{idx + 1}"),
                category=str(row.get("category") or row.get("module") or "grammar").strip(),
                book_id=str(row.get("book_id") or row.get("bookId") or "8a").strip(),
                unit_id=str(row.get("unit_id") or row.get("unitId") or "u1").strip(),
                knowledge_id=str(row.get("knowledge_id") or row.get("knowledgeId") or "general").strip(),
                prompt=str(row.get("prompt") or "").strip(),
                explanation_zh=str(row.get("explanation_zh") or row.get("explanationZh") or "").strip(),
                difficulty=int(row.get("difficulty", 1)),
                points=int(row.get("points", 5)),
                tags=list(row.get("tags", [])),
            )
            if not common["prompt"]:
                continue

            if q_type == QuestionType.FILL_BLANK.value:
                raw_ans = row.get("accepted_answers", row.get("correctAnswer", []))
                if isinstance(raw_ans, str):
                    accepted = [raw_ans.strip()] if raw_ans.strip() else []
                else:
                    accepted = [str(a).strip() for a in raw_ans if str(a).strip()]
                if not accepted:
                    continue
                parsed.append(
                    FillBlankQuestion(
                        **common,
                        accepted_answers=accepted,
                        case_sensitive=bool(row.get("case_sensitive", False)),
                    )
                )
            else:
                options = [str(o).strip() for o in row.get("options", []) if str(o).strip()]
                correct_option = str(row.get("correct_option") or row.get("correctAnswer") or "").strip()
                if not options or not correct_option:
                    continue
                parsed.append(
                    SingleChoiceQuestion(
                        **common,
                        options=options,
                        correct_option=correct_option,
                    )
                )
        return parsed


class QuestionBank:
    """Categorized question storage with textbook importing, random drawing, and scoring."""

    def __init__(self) -> None:
        self._by_id: Dict[str, BaseQuestion] = {}
        self._by_category: Dict[str, List[str]] = {}
        self._by_book: Dict[str, List[str]] = {}

    def add_question(self, question: BaseQuestion) -> None:
        if question.question_id not in self._by_id:
            self._by_category.setdefault(question.category, []).append(question.question_id)
            self._by_book.setdefault(question.book_id, []).append(question.question_id)
        self._by_id[question.question_id] = question

    def import_with(self, importer: TextbookImporter, raw_payload: Any) -> int:
        questions = importer.parse(raw_payload)
        for q in questions:
            self.add_question(q)
        return len(questions)

    def list_categories(self) -> Dict[str, int]:
        return {cat: len(ids) for cat, ids in self._by_category.items()}

    def get_question(self, question_id: str) -> Optional[BaseQuestion]:
        return self._by_id.get(question_id)

    def draw_random_questions(
        self,
        *,
        category: Optional[str] = None,
        book_id: Optional[str] = None,
        difficulty: Optional[int] = None,
        question_type: Optional[QuestionType] = None,
        count: int = 5,
        seed: Optional[int] = None,
    ) -> List[BaseQuestion]:
        candidates = list(self._by_id.values())
        if category and category != "all":
            candidates = [q for q in candidates if q.category == category]
        if book_id and book_id != "all":
            candidates = [q for q in candidates if q.book_id == book_id]
        if difficulty is not None:
            candidates = [q for q in candidates if q.difficulty == difficulty]
        if question_type is not None:
            candidates = [q for q in candidates if q.question_type == question_type]

        if not candidates or count <= 0:
            return []

        rng = random.Random(seed)
        sample_size = min(count, len(candidates))
        return rng.sample(candidates, sample_size)

    def evaluate_submission(
        self, submitted_answers: Dict[str, Any]
    ) -> QuizEvaluationSummary:
        """Evaluates a mapping of {question_id: user_answer} and computes accuracy."""
        items: List[AnswerEvaluationItem] = []
        correct_count = 0
        answered_count = 0
        earned_points = 0
        total_points = 0

        for qid, raw_ans in submitted_answers.items():
            question = self._by_id.get(qid)
            if question is None:
                continue
            item = question.evaluate(raw_ans)
            items.append(item)
            total_points += item.max_points
            if item.user_answer != "":
                answered_count += 1
            if item.is_correct:
                correct_count += 1
                earned_points += item.earned_points

        total_count = len(items)
        accuracy_pct = round((correct_count / total_count) * 100.0, 2) if total_count > 0 else 0.0
        return QuizEvaluationSummary(
            total_count=total_count,
            answered_count=answered_count,
            correct_count=correct_count,
            earned_points=earned_points,
            total_points=total_points,
            accuracy_pct=accuracy_pct,
            items=items,
        )


def build_seed_question_bank() -> QuestionBank:
    """Populates starter junior-high English questions across categories and textbook volumes."""
    bank = QuestionBank()
    seed_rows = [
        {
            "id": "py-q1",
            "type": "single_choice",
            "category": "grammar",
            "book_id": "8a",
            "unit_id": "8a-u1",
            "knowledge_id": "indefinite_pronouns",
            "difficulty": 1,
            "points": 5,
            "prompt": "Did you buy ____ special for your mother on Mother's Day?",
            "options": ["anything", "something", "nothing", "everything"],
            "correct_option": "anything",
            "explanation_zh": "一般疑问句中表示“某物/任何东西”通常用 anything。",
        },
        {
            "id": "py-q2",
            "type": "single_choice",
            "category": "grammar",
            "book_id": "8b",
            "unit_id": "8b-u5",
            "knowledge_id": "past_continuous",
            "difficulty": 2,
            "points": 5,
            "prompt": "My sister ____ her homework when the rainstorm suddenly began.",
            "options": ["was doing", "did", "is doing", "does"],
            "correct_option": "was doing",
            "explanation_zh": "when 引导过去时间点动作时，主句表示当时正在进行的动作，用过去进行时 was/were + doing。",
        },
        {
            "id": "py-q3",
            "type": "fill_blank",
            "category": "vocabulary",
            "book_id": "8a",
            "unit_id": "8a-u6",
            "knowledge_id": "future_career",
            "difficulty": 1,
            "points": 5,
            "prompt": "Yuan Longping was a famous Chinese ____ (科学家) who helped feed millions.",
            "accepted_answers": ["scientist"],
            "explanation_zh": "scientist 意为“科学家”，前面有不定冠词 a，用单数形式。",
        },
        {
            "id": "py-q4",
            "type": "fill_blank",
            "category": "reading",
            "book_id": "9a",
            "unit_id": "9a-u1",
            "knowledge_id": "learning_methods",
            "difficulty": 2,
            "points": 5,
            "prompt": "You can improve your reading speed by reading in word groups instead of word ____ word.",
            "accepted_answers": ["by"],
            "explanation_zh": "固定短语 word by word 意为“逐词地”。",
        },
        {
            "id": "py-q5",
            "type": "single_choice",
            "category": "zhongkao",
            "book_id": "9b",
            "unit_id": "9b-review",
            "knowledge_id": "object_clause",
            "difficulty": 3,
            "points": 10,
            "prompt": "— Could you tell me ____? — Next Friday morning.",
            "options": [
                "when the science fair will start",
                "when will the science fair start",
                "where the science fair will start",
                "how will the science fair start",
            ],
            "correct_option": "when the science fair will start",
            "explanation_zh": "宾语从句必须使用陈述语序，且由答语 Next Friday morning 可知询问时间，用 when。",
        },
    ]
    bank.import_with(DictTextbookImporter(), seed_rows)
    return bank
