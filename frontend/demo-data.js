/* Sample content used only while the visitor has enabled Demo workspace. */
(function () {
    const DEMO_FLAG = 'notesAgentDemoWorkspaceV1';
    const now = Date.now();
    const day = 86400000;

    function demoSessions() {
        return [
            {
                id: 'demo_machine_learning', is_demo: true, mode: 'class',
                title: 'Machine Learning: a quick field guide',
                created_at: new Date(now - 2 * 3600000).toISOString(),
                tags: ['machine-learning', 'revision'],
                summary_snippet: 'A compact overview of supervised, unsupervised, and reinforcement learning.',
                transcript: 'Machine learning systems identify patterns from examples. Supervised learning uses labeled examples to predict a known target. Unsupervised learning groups or summarizes unlabeled data. Reinforcement learning improves a policy through actions, rewards, and feedback from an environment. A useful first choice is to ask whether examples include the answer you want the model to learn.',
                result: {
                    title: 'Machine Learning: a quick field guide',
                    summary: 'Machine learning lets a system learn patterns from examples. Choose supervised learning when training examples include labels, unsupervised learning when you want to discover structure without labels, and reinforcement learning when an agent learns from actions and rewards.',
                    key_terms: [
                        { term: 'Supervised learning', definition: 'Learning a mapping from labeled examples to a target.' },
                        { term: 'Unsupervised learning', definition: 'Finding structure in data that has no supplied labels.' },
                        { term: 'Reinforcement learning', definition: 'Improving actions through rewards and feedback from an environment.' },
                    ],
                    revision_questions: ['How do labeled examples change the learning task?', 'When would clustering be more useful than classification?', 'What role does reward play in reinforcement learning?'],
                },
            },
            {
                id: 'demo_project_sync', is_demo: true, mode: 'meeting',
                title: 'Project sync: decisions and next steps',
                created_at: new Date(now - 5 * 3600000).toISOString(),
                tags: ['project-sync', 'actions'],
                summary_snippet: 'The team agreed to ship a smaller onboarding test and review results next week.',
                transcript: 'The team reviewed onboarding feedback. Everyone agreed to test a shorter first-run flow with a small group before changing the full product. Maya will prepare the test screens by Thursday. Dev will confirm analytics events. The team will review completion rate and user comments at next Tuesday’s sync.',
                result: {
                    title: 'Project sync: decisions and next steps',
                    summary: 'The team will test a shorter onboarding flow with a small group before making a wider change. At the next sync, they will review completion rate and participant feedback.',
                    decisions: ['Run a small onboarding test before changing the full product.'],
                    action_items: [
                        { task: 'Prepare the test screens', owner: 'Maya', deadline: 'Thursday', priority: 'High' },
                        { task: 'Confirm analytics events', owner: 'Dev', deadline: 'Before launch', priority: 'Medium' },
                        { task: 'Review results and feedback', owner: 'Team', deadline: 'Next Tuesday', priority: 'Medium' },
                    ],
                    notes: [
                        { heading: 'What we learned', points: ['People want a shorter first-run flow.', 'Small tests can catch friction before a full rollout.'] },
                        { heading: 'What to measure', points: ['Onboarding completion rate', 'Participant comments and points of confusion'] },
                    ],
                },
            },
        ];
    }

    function attempt(id, topic, createdAt, score, questions) {
        return { id, topic, source: 'topic', created_at: new Date(createdAt).toISOString(), score, total: questions.length, questions, is_demo: true };
    }

    function question(questionText, options, correct, picked, explanation) {
        return {
            question: questionText,
            options,
            correct_index: correct,
            user_answer: picked,
            explanation,
            option_explanations: options.map((option, index) => index === correct ? explanation : `${option} does not match the concept described in the study notes.`),
        };
    }

    function demoQuizAttempts() {
        return [
            attempt('demo_quiz_ml_yesterday', 'Machine Learning Basics', now - day, 2, [
                question('Which approach learns from labeled examples?', ['Supervised learning', 'Clustering', 'Reinforcement learning', 'Dimensionality reduction'], 0, 0, 'Supervised learning uses input examples paired with known labels.'),
                question('What does reinforcement learning use as feedback?', ['Labels for every output', 'Rewards from actions', 'A fixed cluster count', 'Only handwritten rules'], 1, 1, 'An agent receives rewards or penalties after actions in its environment.'),
                question('Which task commonly uses unlabeled data?', ['Classification', 'Regression', 'Clustering', 'Next-step prediction'], 2, 0, 'Clustering groups data by similarity without requiring target labels.'),
            ]),
            attempt('demo_quiz_ml_today', 'Machine Learning Basics', now, 1, [
                question('Which approach learns from labeled examples?', ['Supervised learning', 'Clustering', 'Reinforcement learning', 'Dimensionality reduction'], 0, 2, 'Supervised learning uses input examples paired with known labels.'),
                question('What does reinforcement learning use as feedback?', ['Labels for every output', 'Rewards from actions', 'A fixed cluster count', 'Only handwritten rules'], 1, 1, 'An agent receives rewards or penalties after actions in its environment.'),
            ]),
        ];
    }

    window.isDemoWorkspaceActive = function () {
        try { return localStorage.getItem(DEMO_FLAG) === 'on'; } catch { return false; }
    };
    window.getDemoSessions = demoSessions;
    window.getDemoQuizAttempts = demoQuizAttempts;
    window.toggleDemoWorkspace = function (enabled = !window.isDemoWorkspaceActive()) {
        try { localStorage.setItem(DEMO_FLAG, enabled ? 'on' : 'off'); } catch {}
        const button = document.getElementById('demo-workspace-toggle');
        const message = document.getElementById('demo-workspace-state');
        if (button) button.textContent = enabled ? 'Remove demo data' : 'Load demo workspace';
        if (message) {
            message.classList.toggle('hidden', !enabled);
            message.textContent = enabled ? 'Demo workspace active · sample notes and quiz attempts are labeled Demo and stay separate from your saved work.' : '';
        }
        if (typeof loadRecentWork === 'function') loadRecentWork();
        if (typeof renderQuizHistory === 'function') renderQuizHistory();
        if (typeof showToast === 'function') showToast(enabled ? 'Demo workspace loaded. Your saved work was not changed.' : 'Demo data removed. Your saved work was kept.', 'info');
    };

    document.addEventListener('DOMContentLoaded', () => {
        const active = window.isDemoWorkspaceActive();
        const button = document.getElementById('demo-workspace-toggle');
        const message = document.getElementById('demo-workspace-state');
        if (button) button.textContent = active ? 'Remove demo data' : 'Load demo workspace';
        if (active && message) {
            message.classList.remove('hidden');
            message.textContent = 'Demo workspace active · sample notes and quiz attempts are labeled Demo and stay separate from your saved work.';
            if (typeof loadRecentWork === 'function') loadRecentWork();
            if (typeof renderQuizHistory === 'function') renderQuizHistory();
        }
    });
})();
