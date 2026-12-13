"""Modular Flask Blueprints and Application Factory."""

from __future__ import annotations

from typing import Any, Dict, List
import uuid

try:
    from flask import Blueprint, Flask, jsonify, request
    FLASK_AVAILABLE = True
except ImportError:  # Allows pure-Python OOP testing in environments without Flask installed
    Blueprint = None  # type: ignore[assignment]
    Flask = None  # type: ignore[assignment]
    jsonify = None  # type: ignore[assignment]
    request = None  # type: ignore[assignment]
    FLASK_AVAILABLE = False

from .analytics import LearningAnalyticsEngine
from .models import AccountProgressRepository, AttemptRecord, StudentAccount
from .question_bank import (
    DictTextbookImporter,
    QuestionBank,
    QuestionType,
    build_seed_question_bank,
)
from .review_engine import EbbinghausReviewScheduler, ReviewItemState


class LearningSystemContainer:
    """Dependency container wiring modular services cleanly for routes and unit tests."""

    def __init__(self) -> None:
        self.accounts_repo = AccountProgressRepository()
        self.question_bank: QuestionBank = build_seed_question_bank()
        self.review_scheduler = EbbinghausReviewScheduler()
        self.analytics_engine = LearningAnalyticsEngine(self.accounts_repo)
        self.review_states: Dict[str, Dict[str, ReviewItemState]] = {}

        # Default demo student account
        self.accounts_repo.create_or_update_account(
            StudentAccount(
                user_id="student-demo",
                student_name="初二同学",
                grade_level="8A",
                daily_goal_minutes=25,
            )
        )


def create_learning_blueprint(container: LearningSystemContainer) -> Any:
    if not FLASK_AVAILABLE:
        raise RuntimeError("Flask is not installed. Run `pip install -r python_backend/requirements.txt`.")

    bp = Blueprint("english_learning_api", __name__, url_prefix="/api/py")

    @bp.route("/accounts/<user_id>", methods=["GET"])
    def get_account(user_id: str) -> Any:
        account = container.accounts_repo.get_account(user_id)
        if not account:
            return jsonify({"error": "Account not found"}), 404
        return jsonify({"account": account.to_dict()})

    @bp.route("/accounts", methods=["POST"])
    def upsert_account() -> Any:
        body = request.get_json(silent=True) or {}
        user_id = str(body.get("user_id") or f"stu-{uuid.uuid4().hex[:8]}").strip()
        student_name = str(body.get("student_name") or "初中生").strip()
        grade_level = str(body.get("grade_level") or "7A").strip()
        daily_goal = int(body.get("daily_goal_minutes", 25))
        account = container.accounts_repo.create_or_update_account(
            StudentAccount(
                user_id=user_id,
                student_name=student_name,
                grade_level=grade_level,
                daily_goal_minutes=daily_goal,
            )
        )
        return jsonify({"account": account.to_dict()}), 201

    @bp.route("/questions/categories", methods=["GET"])
    def list_question_categories() -> Any:
        return jsonify({"categories": container.question_bank.list_categories()})

    @bp.route("/questions/import", methods=["POST"])
    def import_textbook_questions() -> Any:
        body = request.get_json(silent=True) or {}
        raw_questions = body.get("questions", [])
        if not isinstance(raw_questions, list) or not raw_questions:
            return jsonify({"error": "questions array is required"}), 400
        imported_count = container.question_bank.import_with(
            DictTextbookImporter(), raw_questions
        )
        return jsonify({
            "imported_count": imported_count,
            "categories": container.question_bank.list_categories(),
        }), 201

    @bp.route("/questions/draw", methods=["GET"])
    def draw_questions() -> Any:
        category = request.args.get("category")
        book_id = request.args.get("book_id")
        raw_diff = request.args.get("difficulty")
        raw_type = request.args.get("type")
        count = int(request.args.get("count", 5))
        seed_raw = request.args.get("seed")

        difficulty = int(raw_diff) if raw_diff else None
        q_type = QuestionType(raw_type) if raw_type in ("single_choice", "fill_blank") else None
        seed = int(seed_raw) if seed_raw else None

        drawn = container.question_bank.draw_random_questions(
            category=category,
            book_id=book_id,
            difficulty=difficulty,
            question_type=q_type,
            count=count,
            seed=seed,
        )
        return jsonify({
            "count": len(drawn),
            "questions": [q.to_public_dict() for q in drawn],
        })

    @bp.route("/questions/evaluate", methods=["POST"])
    def evaluate_answers() -> Any:
        body = request.get_json(silent=True) or {}
        user_id = str(body.get("user_id") or "student-demo").strip()
        category = str(body.get("category") or "mixed").strip()
        duration_sec = int(body.get("duration_sec", 0))
        answers = body.get("answers", {})
        if not isinstance(answers, dict) or not answers:
            return jsonify({"error": "answers mapping {question_id: answer} is required"}), 400

        summary = container.question_bank.evaluate_submission(answers)
        if summary.total_count == 0:
            return jsonify({"error": "No matching question_ids found"}), 404

        for item in summary.items:
            container.accounts_repo.update_knowledge_progress(
                user_id=user_id,
                knowledge_id=item.knowledge_id,
                category=item.category,
                is_correct=item.is_correct,
            )

        container.accounts_repo.record_attempt(
            AttemptRecord(
                attempt_id=f"att-{uuid.uuid4().hex[:8]}",
                user_id=user_id,
                category=category,
                total_questions=summary.total_count,
                correct_count=summary.correct_count,
                score=summary.earned_points,
                max_score=summary.total_points,
                accuracy_pct=summary.accuracy_pct,
                duration_sec=duration_sec,
            )
        )
        return jsonify(summary.to_dict())

    @bp.route("/review/schedule", methods=["POST"])
    def schedule_review() -> Any:
        body = request.get_json(silent=True) or {}
        user_id = str(body.get("user_id") or "student-demo").strip()
        item_id = str(body.get("item_id") or "").strip()
        category = str(body.get("category") or "vocabulary").strip()
        quality = int(body.get("quality", 4))
        if not item_id:
            return jsonify({"error": "item_id is required"}), 400

        user_items = container.review_states.setdefault(user_id, {})
        current = user_items.get(item_id, ReviewItemState(item_id=item_id, category=category))
        updated = container.review_scheduler.schedule_next(current, quality=quality)
        user_items[item_id] = updated
        return jsonify({"review_item": updated.to_dict()})

    @bp.route("/review/due", methods=["GET"])
    def get_due_reviews() -> Any:
        user_id = request.args.get("user_id", "student-demo")
        limit = int(request.args.get("limit", 20))
        items: List[ReviewItemState] = list(container.review_states.get(user_id, {}).values())
        due = container.review_scheduler.prioritize_due_items(items, limit=limit)
        return jsonify({"due_count": len(due), "items": [i.to_dict() for i in due]})

    @bp.route("/analytics/<user_id>", methods=["GET"])
    def get_analytics_summary(user_id: str) -> Any:
        summary = container.analytics_engine.build_summary(user_id)
        return jsonify(summary.to_dict())

    return bp


def create_app() -> Any:
    if not FLASK_AVAILABLE:
        raise RuntimeError("Flask is not installed. Run `pip install -r python_backend/requirements.txt`.")
    app = Flask(__name__)
    container = LearningSystemContainer()
    app.register_blueprint(create_learning_blueprint(container))
    return app


if __name__ == "__main__":
    flask_app = create_app()
    flask_app.run(host="0.0.0.0", port=5000, debug=True)
