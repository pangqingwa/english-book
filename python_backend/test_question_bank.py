"""Unit tests for the OOP Question Bank, Review Engine, Analytics, and Flask Blueprints."""

import unittest

from python_backend.analytics import LearningAnalyticsEngine
from python_backend.models import AccountProgressRepository, AttemptRecord, StudentAccount
from python_backend.question_bank import (
    DictTextbookImporter,
    FillBlankQuestion,
    QuestionBank,
    QuestionType,
    SingleChoiceQuestion,
    build_seed_question_bank,
)
from python_backend.review_engine import (
    EbbinghausReviewScheduler,
    ReviewItemState,
    schedule_knowledge_review,
)


class TestQuestionBankAndModules(unittest.TestCase):
    def test_oop_question_evaluation_and_accuracy(self) -> None:
        bank = QuestionBank()
        q1 = SingleChoiceQuestion(
            question_id="t1",
            category="grammar",
            book_id="8a",
            unit_id="u1",
            knowledge_id="tenses",
            prompt="She ____ to school every day.",
            options=["go", "goes", "going", "went"],
            correct_option="goes",
            explanation_zh="第三人称单数一般现在时用 goes。",
            points=5,
        )
        q2 = FillBlankQuestion(
            question_id="t2",
            category="vocabulary",
            book_id="8a",
            unit_id="u2",
            knowledge_id="nouns",
            prompt="Reading good books brings us great ____ (知识).",
            accepted_answers=["knowledge"],
            explanation_zh="knowledge 为不可数名词。",
            points=5,
        )
        bank.add_question(q1)
        bank.add_question(q2)

        # Supports both option letter ('B') and case/whitespace-normalized fill-blank answer
        summary = bank.evaluate_submission({"t1": "B", "t2": " Knowledge "})
        self.assertEqual(summary.total_count, 2)
        self.assertEqual(summary.correct_count, 2)
        self.assertEqual(summary.accuracy_pct, 100.0)
        self.assertEqual(summary.earned_points, 10)

        # Partial correctness yields 50% accuracy
        partial = bank.evaluate_submission({"t1": "go", "t2": "knowledge"})
        self.assertEqual(partial.correct_count, 1)
        self.assertEqual(partial.accuracy_pct, 50.0)

    def test_textbook_importer_and_random_draw(self) -> None:
        bank = build_seed_question_bank()
        extra_count = bank.import_with(
            DictTextbookImporter(),
            [
                {
                    "id": "imp-1",
                    "type": "fill_blank",
                    "category": "grammar",
                    "book_id": "7b",
                    "unit_id": "7b-u3",
                    "knowledge_id": "transport",
                    "difficulty": 1,
                    "prompt": "It takes me 15 minutes ____ (walk) to school.",
                    "accepted_answers": ["to walk"],
                    "explanation_zh": "It takes sb. time to do sth. 固定句型。",
                }
            ],
        )
        self.assertEqual(extra_count, 1)
        drawn = bank.draw_random_questions(category="grammar", count=2, seed=42)
        self.assertEqual(len(drawn), 2)
        self.assertTrue(all(q.category == "grammar" for q in drawn))

        fill_only = bank.draw_random_questions(question_type=QuestionType.FILL_BLANK, count=5)
        self.assertGreaterEqual(len(fill_only), 2)
        self.assertTrue(all(q.question_type == QuestionType.FILL_BLANK for q in fill_only))

    def test_ebbinghaus_review_scheduler_and_analytics(self) -> None:
        scheduler = EbbinghausReviewScheduler()
        state = ReviewItemState(item_id="word-memory", category="vocabulary")
        good_next = scheduler.schedule_next(state, quality=4, now_ts=1000.0)
        self.assertEqual(good_next.stage, 1)
        self.assertEqual(good_next.interval_days, 2)
        self.assertGreater(good_next.next_review_at, 1000.0)

        forgot_next = scheduler.schedule_next(good_next, quality=1, now_ts=2000.0)
        self.assertEqual(forgot_next.stage, 0)
        self.assertEqual(forgot_next.interval_days, 1)
        self.assertEqual(forgot_next.wrong_count, 1)

        repo = AccountProgressRepository()
        repo.create_or_update_account(
            StudentAccount(user_id="stu-1", student_name="小明", grade_level="8A")
        )
        repo.update_knowledge_progress("stu-1", "tenses", "grammar", is_correct=False)
        repo.update_knowledge_progress("stu-1", "tenses", "grammar", is_correct=True)
        repo.record_attempt(
            AttemptRecord(
                attempt_id="a1",
                user_id="stu-1",
                category="grammar",
                total_questions=2,
                correct_count=1,
                score=5,
                max_score=10,
                accuracy_pct=50.0,
                duration_sec=120,
            )
        )
        analytics = LearningAnalyticsEngine(repo).build_summary("stu-1")
        self.assertEqual(analytics.overall_accuracy_pct, 50.0)
        self.assertEqual(len(analytics.weak_knowledge_points), 1)
        self.assertEqual(analytics.weak_knowledge_points[0]["knowledge_id"], "tenses")

        forgotten = schedule_knowledge_review("kp_passive", "遗忘", current_stage=2, exam_weight=5, now_ts=1000.0)
        self.assertGreaterEqual(forgotten["updated_priority"], 90.0)
        self.assertEqual(forgotten["recommended_interval_days"], 0.5)
        mastered = schedule_knowledge_review("kp_passive", "掌握", current_stage=2, exam_weight=5, now_ts=1000.0)
        self.assertLess(mastered["updated_priority"], forgotten["updated_priority"])
        self.assertGreater(mastered["recommended_interval_days"], 1.0)


if __name__ == "__main__":
    unittest.main()
