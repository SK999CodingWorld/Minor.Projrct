"""Quiz validation and API tests with the AI provider replaced by a fixture."""
import sys
import tempfile
import unittest
from pathlib import Path
from unittest.mock import patch

sys.path.insert(0, str(Path(__file__).resolve().parent.parent))
from backend.core import quiz, storage
from backend.schemas import QuizOutput
from backend.core.llm_client import LLMError
from pydantic import ValidationError


def sample_quiz(count=3):
    return {"title": "Scheduling practice", "questions": [
        {"question": f"Which algorithm uses a time quantum? ({index + 1})",
         "options": ["Round Robin", "FCFS", "SJF", "Priority"],
         "correct_index": 0,
         "explanation": "Round Robin assigns a bounded time slice to each ready process.",
         "option_explanations": [
             "Round Robin cycles through ready processes using a time quantum.",
             "FCFS orders processes by arrival and does not use a rotating quantum.",
             "SJF selects the shortest next burst rather than rotating by quantum.",
             "Priority scheduling chooses by priority value, not a time quantum.",
         ]}
        for index in range(count)
    ]}


class QuizTests(unittest.TestCase):
    def test_topic_quiz_and_schema(self):
        with patch.object(quiz, "generate_structured_notes", return_value=sample_quiz()) as provider:
            result = quiz.generate_quiz(topic="CPU scheduling", count=3)
        self.assertEqual(result["source"], "topic")
        self.assertEqual(len(result["questions"]), 3)
        self.assertIs(provider.call_args.kwargs["schema_model"], QuizOutput)

    def test_document_context_limit_is_disclosed(self):
        with patch.object(quiz, "generate_structured_notes", return_value=sample_quiz()) as provider:
            result = quiz.generate_quiz("x" * 50000, count=3)
        self.assertTrue(result["context_truncated"])
        self.assertEqual(result["source"], "document")
        self.assertLess(len(provider.call_args.args[1]), 41000)

    def test_invalid_answers_and_options_fail_validation(self):
        for change in [{"correct_index": 4}, {"correct_index": True}, {"options": ["A", "B"]}]:
            value = sample_quiz()
            value["questions"][0].update(change)
            with self.subTest(change=change), self.assertRaises(ValidationError):
                QuizOutput.model_validate(value)

    def test_duplicate_options_and_wrong_count_rejected(self):
        for value in [sample_quiz(2), sample_quiz(3)]:
            if len(value["questions"]) == 3:
                value["questions"][0]["options"] = ["A", "a", "C", "D"]
            with patch.object(quiz, "generate_structured_notes", return_value=value):
                with self.assertRaises(ValueError):
                    quiz.generate_quiz(topic="Scheduling", count=3)

    def test_api_validation_success_and_service_failure(self):
        # App initialization must never touch the user's stored notes.
        with tempfile.TemporaryDirectory() as folder, patch.object(storage, "DB_PATH", Path(folder) / "test.db"):
            from backend.app import app
            client = app.test_client()
            for body in [[], {}, {"topic": []}, {"topic": "CPU", "count": True},
                         {"topic": "CPU", "count": 11}, {"topic": "CPU", "difficulty": "unknown"}]:
                with self.subTest(body=body):
                    self.assertEqual(client.post('/api/docs/quiz', json=body).status_code, 400)
            with patch('backend.app.generate_quiz', return_value=sample_quiz()):
                response = client.post('/api/docs/quiz', json={"topic": "CPU", "count": 3})
                self.assertEqual(response.status_code, 200)
                self.assertEqual(len(response.get_json()["questions"]), 3)
            with patch('backend.app.generate_quiz', side_effect=LLMError("private diagnostic")), patch.object(app.logger, "exception"):
                response = client.post('/api/docs/quiz', json={"topic": "CPU"})
                self.assertEqual(response.status_code, 502)
                self.assertNotIn("private diagnostic", response.get_json()["error"])
            with client.get('/quiz.js') as asset_response:
                self.assertEqual(asset_response.status_code, 200)


if __name__ == '__main__':
    unittest.main(verbosity=2)
