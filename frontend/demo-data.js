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

    const sampleQuestions = [
        { text: 'Which learning approach uses labeled examples?', choices: ['Supervised learning', 'Clustering', 'Reinforcement learning'], answer: 0, why: 'Supervised learning learns from examples paired with known labels.', wrong: ['','Clustering discovers structure without supplied labels.','Reinforcement learning learns through actions and rewards.'] },
        { text: 'What feedback helps a reinforcement learning agent improve?', choices: ['Rewards from actions', 'A list of labels', 'A fixed cluster count'], answer: 0, why: 'The agent uses rewards or penalties after actions in its environment.', wrong: ['','A list of labels is used for supervised learning.','A cluster count can configure a clustering task, but it is not feedback.'] },
        { text: 'Which task can reveal groups in unlabeled data?', choices: ['Classification', 'Clustering', 'Regression'], answer: 1, why: 'Clustering groups similar examples without requiring target labels.', wrong: ['Classification predicts a known category for each example.','','Regression estimates a numeric target value.'] },
    ];
    let quizIndex = 0;
    let quizScore = 0;
    let quizAnswered = false;

    function renderDemoQuestion() {
        const question = sampleQuestions[quizIndex];
        const progress = document.getElementById('demo-quiz-progress');
        const title = document.getElementById('demo-quiz-question');
        const options = document.getElementById('demo-quiz-options');
        const feedback = document.getElementById('demo-quiz-feedback');
        const next = document.getElementById('demo-quiz-next');
        const restart = document.getElementById('demo-quiz-restart');
        const whyButton = document.getElementById('demo-quiz-why-button');
        const whyPanel = document.getElementById('demo-quiz-why-panel');
        if (!title || !options) return;
        quizAnswered = false;
        progress.textContent = `Question ${quizIndex + 1} of ${sampleQuestions.length}`;
        title.textContent = question.text;
        feedback.textContent = '';
        next.classList.remove('hidden'); next.disabled = true; restart.classList.add('hidden');
        whyButton.classList.add('hidden'); whyButton.setAttribute('aria-expanded', 'false');
        whyPanel.classList.add('hidden'); whyPanel.replaceChildren();
        options.replaceChildren();
        question.choices.forEach((choice, index) => {
            const button = document.createElement('button');
            button.type = 'button'; button.className = 'demo-quiz-option'; button.textContent = choice;
            button.addEventListener('click', () => {
                if (quizAnswered) return;
                quizAnswered = true;
                const correct = index === question.answer;
                if (correct) quizScore += 1;
                Array.from(options.children).forEach((item, itemIndex) => {
                    item.disabled = true;
                    if (itemIndex === question.answer) item.classList.add('is-correct');
                    else if (itemIndex === index) item.classList.add('is-incorrect');
                });
                feedback.textContent = `${correct ? 'Correct.' : 'Not quite.'} ${question.why}`;
                question.choices.forEach((choice, choiceIndex) => {
                    if (choiceIndex === question.answer) return;
                    const line = document.createElement('p');
                    line.textContent = `${choice}: ${question.wrong[choiceIndex]}`;
                    whyPanel.appendChild(line);
                });
                whyButton.classList.remove('hidden');
                next.disabled = false;
            });
            options.appendChild(button);
        });
    }

    window.startDemoQuiz = function () {
        quizIndex = 0; quizScore = 0;
        const panel = document.getElementById('demo-quiz-panel');
        panel?.classList.remove('hidden');
        renderDemoQuestion();
    };
    window.nextDemoQuizQuestion = function () {
        if (!quizAnswered) return;
        quizIndex += 1;
        if (quizIndex >= sampleQuestions.length) {
            document.getElementById('demo-quiz-progress').textContent = 'Sample complete';
            document.getElementById('demo-quiz-question').textContent = `You got ${quizScore} of ${sampleQuestions.length} right.`;
            document.getElementById('demo-quiz-options').replaceChildren();
            document.getElementById('demo-quiz-feedback').textContent = 'Try again to review the concepts. This sample score is not saved.';
            document.getElementById('demo-quiz-next').classList.add('hidden');
            document.getElementById('demo-quiz-restart').classList.remove('hidden');
            return;
        }
        renderDemoQuestion();
    };
    window.closeDemoQuiz = function () { document.getElementById('demo-quiz-panel')?.classList.add('hidden'); };
    window.toggleDemoQuizWhy = function () {
        const button = document.getElementById('demo-quiz-why-button');
        const panel = document.getElementById('demo-quiz-why-panel');
        const expanded = button.getAttribute('aria-expanded') !== 'true';
        button.setAttribute('aria-expanded', String(expanded));
        button.querySelector('span').textContent = expanded ? '−' : '＋';
        panel.classList.toggle('hidden', !expanded);
    };

    window.loadDemoWorkflow = async function (kind) {
        if (!window.isDemoWorkspaceActive()) window.toggleDemoWorkspace(true);
        if (kind === 'meeting') {
            const sample = window.getDemoSessions().find(note => note.id === 'demo_project_sync');
            await viewHistoricalNote(sample.id);
            document.getElementById('meeting-text-input').value = sample.transcript;
            showToast('Sample meeting transcript and finished notes are ready to explore.', 'info');
        } else if (kind === 'document') {
            const sample = window.getDemoSessions().find(note => note.id === 'demo_machine_learning');
            await viewHistoricalNote(sample.id);
            document.getElementById('doc-text-input').value = sample.transcript;
            document.getElementById('doc-text-input').dispatchEvent(new Event('input', { bubbles: true }));
            showToast('Sample document and finished study notes are ready to explore.', 'info');
        } else if (kind === 'flashcards') {
            enterWorkspace('docs'); await viewHistoricalNote('demo_machine_learning'); openStudyTab('cards');
        } else if (kind === 'quiz') {
            enterWorkspace('quiz'); window.startDemoQuiz();
        } else if (kind === 'writing') {
            enterWorkspace('writing'); setZeroGptTool('paraphrase'); loadZeroGptSample();
            document.getElementById('zg-output-content').textContent = 'Clear documentation and open feedback help teams stay aligned and deliver lasting results.';
            document.getElementById('zg-extra-meta').textContent = 'Built-in example · This preview is static and was not generated by AI.';
            document.getElementById('zg-extra-meta').classList.remove('hidden');
            document.getElementById('zg-results-card').classList.remove('hidden');
            showToast('Loaded a sample writing input and example output.', 'info');
        } else if (kind === 'insight') {
            enterWorkspace('insight');
            document.getElementById('teachback-input').value = 'Supervised learning finds a relationship between labeled examples and a target. Reinforcement learning instead improves actions using rewards.';
            if (typeof renderMisconceptionRadar === 'function') renderMisconceptionRadar();
            if (typeof renderConceptMap === 'function') renderConceptMap();
            showToast('Learning Lab opened with sample quiz history and a teach-back example.', 'info');
        } else {
            showToast('Choose a demo feature from the tour panel.', 'info');
        }
    };

    window.isDemoWorkspaceActive = function () {
        try { return localStorage.getItem(DEMO_FLAG) === 'on'; } catch { return false; }
    };
    window.getDemoSessions = demoSessions;
    window.getDemoQuizAttempts = demoQuizAttempts;
    window.toggleDemoWorkspace = function (enabled = !window.isDemoWorkspaceActive()) {
        try { localStorage.setItem(DEMO_FLAG, enabled ? 'on' : 'off'); } catch {}
        const button = document.getElementById('demo-workspace-toggle');
        const message = document.getElementById('demo-workspace-state');
        const actions = document.getElementById('demo-workspace-actions');
        if (button) button.innerHTML = enabled ? 'Hide demo data <span aria-hidden="true">×</span>' : 'Explore the demo <span aria-hidden="true">→</span>';
        if (actions) actions.classList.toggle('hidden', !enabled);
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
        const actions = document.getElementById('demo-workspace-actions');
        if (button) button.innerHTML = active ? 'Hide demo data <span aria-hidden="true">×</span>' : 'Explore the demo <span aria-hidden="true">→</span>';
        if (actions) actions.classList.toggle('hidden', !active);
        if (active && message) {
            message.classList.remove('hidden');
            message.textContent = 'Demo workspace active · sample notes and quiz attempts are labeled Demo and stay separate from your saved work.';
            if (typeof loadRecentWork === 'function') loadRecentWork();
            if (typeof renderQuizHistory === 'function') renderQuizHistory();
        }
    });
})();
