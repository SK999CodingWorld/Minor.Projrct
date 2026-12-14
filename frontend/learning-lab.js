/* Learning Lab: local-first companion views for quiz history and self-reflection. */
(function () {
    const confidenceKey = 'notesAgentConfidenceV1';
    const safeHistory = () => typeof readQuizHistory === 'function' ? readQuizHistory() : [];

    window.renderMisconceptionRadar = function () {
        const root = document.getElementById('radar-content');
        if (!root) return;
        const misses = new Map();
        safeHistory().forEach(attempt => (attempt.questions || []).forEach(question => {
            if (question.user_answer !== question.correct_index) {
                const topic = String(attempt.topic || 'Untitled topic').trim();
                misses.set(topic, (misses.get(topic) || 0) + 1);
            }
        }));
        const ranked = [...misses].sort((a, b) => b[1] - a[1]).slice(0, 3);
        root.replaceChildren();
        if (!ranked.length) {
            root.textContent = safeHistory().length ? 'No missed answers in your saved quizzes. Keep practicing to build a useful signal.' : 'Complete a quiz first; missed answers will surface here by topic.';
            return;
        }
        const list = document.createElement('ul');
        ranked.forEach(([topic, count]) => {
            const item = document.createElement('li');
            item.textContent = `${topic} · ${count} to revisit`;
            list.append(item);
        });
        root.append('Review signals from your quiz history:', list);
    };

    window.reviewTeachback = function () {
        const input = document.getElementById('teachback-input');
        const result = document.getElementById('teachback-result');
        const text = input && input.value.trim();
        if (!result) return;
        result.textContent = text
            ? 'Self-check: Did you define the idea, explain how or why it works, and give an example? Reopen your source notes to verify the details. This local preview does not send your explanation to AI.'
            : 'Write a short explanation first, then check it against the source. Try to include a definition, how it works, and one example.';
    };

    window.setConfidence = function (level, button) {
        document.querySelectorAll('.confidence-demo button').forEach(item => {
            item.classList.remove('is-selected');
            item.setAttribute('aria-pressed', 'false');
        });
        button.classList.add('is-selected');
        button.setAttribute('aria-pressed', 'true');
        let ratings = [];
        try { ratings = JSON.parse(localStorage.getItem(confidenceKey) || '[]'); } catch {}
        ratings.unshift({ level, at: new Date().toISOString() });
        try { localStorage.setItem(confidenceKey, JSON.stringify(ratings.slice(0, 30))); } catch {}
        const count = ratings.filter(item => item.level === level).length;
        const label = ['','guessing','fairly sure','certain'][level] || 'unsure';
        const output = document.getElementById('confidence-result');
        if (output) output.textContent = `Saved: ${label}. You’ve made this check-in ${count} ${count === 1 ? 'time' : 'times'}; compare confidence with quiz results as you go.`;
    };

    window.renderConceptMap = function () {
        const root = document.getElementById('concept-map');
        if (!root) return;
        const counts = new Map();
        safeHistory().forEach(attempt => {
            const topic = String(attempt.topic || '').trim();
            if (topic) counts.set(topic, (counts.get(topic) || 0) + 1);
        });
        const topics = [...counts].sort((a, b) => b[1] - a[1]).slice(0, 4).map(([topic]) => topic);
        root.replaceChildren();
        if (!topics.length) {
            root.textContent = 'Complete quizzes on a few topics to start your map.';
            return;
        }
        const center = document.createElement('span');
        center.className = 'concept-node concept-node--center';
        center.textContent = 'Your study topics';
        root.append(center);
        topics.forEach(topic => {
            const link = document.createElement('span');
            link.className = 'concept-link';
            link.setAttribute('aria-hidden', 'true');
            link.textContent = '↔';
            const node = document.createElement('span');
            node.className = 'concept-node';
            node.textContent = topic;
            root.append(link, node);
        });
    };

    document.addEventListener('DOMContentLoaded', () => {
        window.renderMisconceptionRadar();
        window.renderConceptMap();
    });
})();
