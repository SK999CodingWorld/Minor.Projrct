"""Deterministic quality checks for long-input handling and provider failures."""
import sys
import unittest
from pathlib import Path
from types import SimpleNamespace
from unittest.mock import Mock, patch

sys.path.insert(0, str(Path(__file__).resolve().parent.parent))
from backend.core import agent, ai_service, llm_client
from backend.core.chunker import chunk_transcript
from backend.core.docs import select_document_context
from backend.core.exporter import to_markdown, to_pdf
from backend.schemas import SummaryOutput


class ProviderError(Exception):
    def __init__(self, code):
        self.code = code


def output():
    return {'title': 'Review', 'mode': 'meeting', 'summary': 'Summary',
            'notes': [{'heading': 'Budget', 'points': ['Review cost', 'Review cost']}],
            'action_items': [{'task': 'Review budget', 'owner': 'A'}, {'task': 'Review budget', 'owner': 'B'}],
            'decisions': ['Proceed', ' proceed '], 'open_questions': ['Who approves?'],
            'key_terms': [{'term': 'Budget', 'definition': 'Cost plan'}], 'revision_questions': []}


class QualityTests(unittest.TestCase):
    def test_chunk_boundaries_and_coverage(self):
        for length in [1, 2500, 2501, 3000, 4800, 5200, 10000]:
            words = [f'w{i}' for i in range(length)]
            chunks = chunk_transcript(' '.join(words))
            self.assertTrue(all(len(chunk.split()) <= 2500 for chunk in chunks))
            rebuilt = chunks[0].split()
            for chunk in chunks[1:]:
                self.assertEqual(rebuilt[-200:], chunk.split()[:200])
                rebuilt.extend(chunk.split()[200:])
            self.assertEqual(words, rebuilt)
        for maximum, overlap in [(0, 0), (10, 10), (10, -1), (True, 0)]:
            with self.assertRaises(ValueError):
                chunk_transcript('input', maximum, overlap)

    def test_long_summary_deduplicates_preserves_assignments_and_order(self):
        def provider(prompt, text, schema_model):
            if schema_model is SummaryOutput:
                return output()
            return {'title': 'Merged review', 'summary': 'Combined summary'}
        with patch.object(agent, 'generate_structured_notes', side_effect=provider):
            result = agent.run_pipeline('word ' * 5200, mode='meeting')
        self.assertEqual(result['decisions'], ['Proceed'])
        self.assertEqual(len(result['notes']), 1)
        self.assertEqual(result['notes'][0]['points'], ['Review cost'])
        self.assertEqual([task['owner'] for task in result['action_items']], ['A', 'B'])
        self.assertEqual(len(result['key_terms']), 1)
        self.assertEqual(result['open_questions'], ['Who approves?'])

    def test_open_questions_survive_exports(self):
        self.assertIn('Who approves?', to_markdown(output()))
        import io
        from pypdf import PdfReader
        reader = PdfReader(io.BytesIO(to_pdf(output())))
        self.assertIn('Who approves?', ''.join(page.extract_text() for page in reader.pages))

    def test_qa_retrieves_relevant_passage_near_document_end(self):
        document = 'General introduction. ' * 5000 + 'Photosynthesis converts sunlight to chemical energy.'
        context = select_document_context(document, 'Explain photosynthesis and sunlight')
        self.assertIn('Photosynthesis converts sunlight', context)
        self.assertLessEqual(len(context), 20000)
        self.assertIn('[Excerpt at character', context)

    def test_auth_failure_does_not_retry(self):
        client = Mock()
        client.models.generate_content.side_effect = ProviderError(403)
        with patch.object(ai_service.time, 'sleep') as sleep:
            with self.assertRaises(ai_service.AIServiceError):
                ai_service.generate_text('text', client=client)
        self.assertEqual(client.models.generate_content.call_count, 1)
        sleep.assert_not_called()

    def test_transient_failure_retries_and_passes_schema(self):
        client = Mock()
        client.models.generate_content.side_effect = [ProviderError(503), SimpleNamespace(text='{}')]
        with patch.object(ai_service.time, 'sleep'):
            self.assertEqual(ai_service.generate_text('text', schema=SummaryOutput, client=client), '{}')
        self.assertEqual(client.models.generate_content.call_count, 2)
        config = client.models.generate_content.call_args.kwargs['config']
        self.assertIs(config.response_schema, SummaryOutput)

    def test_not_found_moves_to_one_configured_fallback(self):
        client = Mock()
        client.models.generate_content.side_effect = [ProviderError(404), SimpleNamespace(text='OK')]
        with patch.dict('os.environ', {'GEMINI_FALLBACK_MODELS': 'test-fallback'}):
            self.assertEqual(ai_service.generate_text('text', client=client), 'OK')
        self.assertEqual(client.models.generate_content.call_count, 2)

    def test_invalid_structured_response_is_repaired_once(self):
        import json
        with patch.object(llm_client, 'generate_text', side_effect=['invalid json', json.dumps(output())]) as call:
            self.assertEqual(llm_client.generate_structured_notes('instructions', 'input')['title'], 'Review')
        self.assertEqual(call.call_count, 2)


if __name__ == '__main__':
    unittest.main(verbosity=2)
