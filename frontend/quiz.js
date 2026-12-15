// Each practice view keeps its own session while sharing safe rendering logic.
let studyQuiz = null;
let quizGeneration = 0;
let standaloneQuiz = null;
let standaloneQuizGeneration = 0;
const QUIZ_HISTORY_KEY = 'notesAgentQuizHistoryV1';
const QUIZ_HISTORY_LIMIT = 30;

function localDayKey(value) {
    const date = value instanceof Date ? value : new Date(value);
    if (Number.isNaN(date.getTime())) return '';
    return [date.getFullYear(), String(date.getMonth() + 1).padStart(2, '0'), String(date.getDate()).padStart(2, '0')].join('-');
}

function calculateQuizStreaks(attempts) {
    const days = [...new Set(attempts.map(attempt => localDayKey(attempt.created_at)).filter(Boolean))].sort().reverse();
    const byDay = new Set(days);
    const today = new Date();
    const yesterday = new Date(today);
    yesterday.setDate(yesterday.getDate() - 1);
    const start = localDayKey(today);
    const currentStart = byDay.has(start) ? today : byDay.has(localDayKey(yesterday)) ? yesterday : null;
    let current = 0;
    if (currentStart) {
        const cursor = new Date(currentStart);
        while (byDay.has(localDayKey(cursor))) {
            current += 1;
            cursor.setDate(cursor.getDate() - 1);
        }
    }
    let longest = 0;
    let run = 0;
    let previous = null;
    for (const day of [...days].reverse()) {
        const date = new Date(`${day}T12:00:00`);
        if (previous) {
            const gap = Math.round((date - previous) / 86400000);
            run = gap === 1 ? run + 1 : 1;
        } else run = 1;
        longest = Math.max(longest, run);
        previous = date;
    }
    return { current, longest };
}

function renderQuizAnalytics(attempts) {
    const streakRoot = document.getElementById('quiz-streak-summary');
    const topicsRoot = document.getElementById('quiz-topic-progress');
    if (!streakRoot || !topicsRoot) return;
    streakRoot.replaceChildren();
    topicsRoot.replaceChildren();
    if (!attempts.length) {
        streakRoot.append(quizElement('p', 'Complete a quiz to start your study streak.', 'text-xs text-ink-muted'));
        topicsRoot.append(quizElement('p', 'Progress by topic will appear after your first quiz.', 'text-xs text-ink-muted'));
        return;
    }
    const streaks = calculateQuizStreaks(attempts);
    streakRoot.append(
        quizElement('p', 'STUDY STREAK', 'eyebrow'),
        quizElement('p', `${streaks.current} ${streaks.current === 1 ? 'day' : 'days'}`, 'text-2xl font-semibold text-ink mt-2'),
        quizElement('p', `Longest: ${streaks.longest} ${streaks.longest === 1 ? 'day' : 'days'}`, 'text-xs text-ink-muted mt-1')
    );

    const groups = new Map();
    for (const attempt of attempts) {
        const label = String(attempt.topic || 'Untitled topic').trim() || 'Untitled topic';
        const key = label.toLocaleLowerCase();
        const group = groups.get(key) || { label, score: 0, total: 0, attempts: 0 };
        group.score += Number(attempt.score) || 0;
        group.total += Number(attempt.total) || attempt.questions.length || 0;
        group.attempts += 1;
        groups.set(key, group);
    }
    topicsRoot.append(quizElement('h3', 'PROGRESS BY TOPIC', 'eyebrow'));
    [...groups.values()].sort((a, b) => (b.attempts - a.attempts) || a.label.localeCompare(b.label)).slice(0, 5).forEach(group => {
        const percent = group.total ? Math.round(group.score / group.total * 100) : 0;
        const row = quizElement('div', '', 'space-y-1.5');
        const labels = quizElement('div', '', 'flex items-center justify-between gap-2 text-xs');
        labels.append(
            quizElement('span', group.label, 'text-ink truncate'),
            quizElement('span', `${percent}% · ${group.attempts} ${group.attempts === 1 ? 'attempt' : 'attempts'}`, 'text-ink-muted shrink-0')
        );
        const track = quizElement('div', '', 'h-1.5 rounded-full bg-canvas overflow-hidden');
        track.setAttribute('aria-label', `${group.label}: ${percent}% average correct`);
        const fill = quizElement('span', '', 'block h-full rounded-full bg-accent');
        fill.style.width = `${percent}%`;
        track.append(fill);
        row.append(labels, track);
        topicsRoot.append(row);
    });
}

function readStoredQuizHistory() {
    if (typeof localStorage === 'undefined') return [];
    try {
        const saved = JSON.parse(localStorage.getItem(QUIZ_HISTORY_KEY) || '[]');
        return Array.isArray(saved) ? saved.filter(item => item && Array.isArray(item.questions) && item.questions.every(question => question && typeof question === 'object')) : [];
    } catch {
        return [];
    }
}

function readQuizHistory() {
    const saved = readStoredQuizHistory();
    if (typeof window !== 'undefined' && typeof window.isDemoWorkspaceActive === 'function' && window.isDemoWorkspaceActive()
        && typeof window.getDemoQuizAttempts === 'function') {
        return [...window.getDemoQuizAttempts(), ...saved];
    }
    return saved;
}

function saveQuizAttempt(session, quiz) {
    if (!quiz || quiz.historyReview || quiz.historySaved || typeof localStorage === 'undefined') return;
    try {
        const answers = [...quiz.answers];
        const score = quiz.questions.filter((question, index) => question.correct_index === answers[index]).length;
        const attempt = {
            id: `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
            topic: String(quiz.topic || '').trim() || (quiz.source === 'document' ? 'Document quiz' : 'Untitled topic'),
            source: quiz.source || (session === 'study' ? 'document' : 'topic'),
            created_at: new Date().toISOString(),
            score,
            total: quiz.questions.length,
            questions: quiz.questions.map((question, index) => ({
                question: String(question.question || ''),
                options: Array.isArray(question.options) ? question.options.map(option => String(option)) : [],
                correct_index: Number(question.correct_index),
                explanation: String(question.explanation || ''),
                option_explanations: Array.isArray(question.option_explanations) ? question.option_explanations.map(text => String(text)) : [],
                user_answer: Number.isInteger(answers[index]) ? answers[index] : null,
            })),
            time_limit_seconds: quiz.timeLimitSeconds || 0,
            elapsed_seconds: quiz.startedAt ? Math.max(0, Math.round((Date.now() - quiz.startedAt) / 1000)) : 0,
            timed_out: Boolean(quiz.timedOut),
        };
        const attempts = [attempt, ...readStoredQuizHistory()].slice(0, QUIZ_HISTORY_LIMIT);
        localStorage.setItem(QUIZ_HISTORY_KEY, JSON.stringify(attempts));
        quiz.historySaved = true;
        renderQuizHistory();
    } catch {
        // Quiz feedback remains usable when browser storage is unavailable.
    }
}

function renderQuizHistory() {
    const root = document.getElementById('standalone-quiz-history');
    if (!root) return;
    root.replaceChildren();
    const attempts = readQuizHistory();
    renderQuizAnalytics(attempts);
    if (!attempts.length) {
        root.append(quizElement('p', 'Your completed quizzes will appear here.', 'text-xs text-ink-muted'));
        if (typeof window !== 'undefined' && typeof window.renderMisconceptionRadar === 'function') window.renderMisconceptionRadar();
        if (typeof window !== 'undefined' && typeof window.renderConceptMap === 'function') window.renderConceptMap();
        return;
    }
    attempts.forEach(attempt => {
        const card = quizElement('article', '', 'border border-line rounded-tight p-4 space-y-3');
        const heading = quizElement('h3', attempt.topic || 'Untitled topic', 'text-sm font-semibold text-ink');
        if (attempt.is_demo) heading.append(quizElement('span', 'DEMO', 'ml-2 px-2 py-0.5 rounded-full text-[9px] font-mono font-bold bg-amber-100 text-amber-800'));
        const date = new Date(attempt.created_at);
        const dateLabel = Number.isNaN(date.getTime()) ? 'Date unavailable' : date.toLocaleString();
        const meta = quizElement('p', `${attempt.score ?? 0}/${attempt.total ?? attempt.questions.length} correct · ${dateLabel} · ${attempt.source === 'document' ? 'Document' : 'Topic'}`,
            'text-xs text-ink-muted');
        const missedCount = attempt.questions.filter(question => question.user_answer !== question.correct_index).length;
        const action = quizElement('button', missedCount ? `Review ${missedCount} missed ${missedCount === 1 ? 'question' : 'questions'}` : 'No missed questions',
            'border border-line rounded-tight px-3 py-2 text-xs text-ink');
        action.type = 'button';
        action.disabled = missedCount === 0;
        action.addEventListener('click', () => reviewMissedQuizQuestions(attempt.id));
        card.append(heading, meta, action);
        root.append(card);
    });
    if (typeof window !== 'undefined' && typeof window.renderMisconceptionRadar === 'function') window.renderMisconceptionRadar();
    if (typeof window !== 'undefined' && typeof window.renderConceptMap === 'function') window.renderConceptMap();
}

function loadSavedQuizNotes() {
    if (typeof fetch !== 'function' || typeof API_URL === 'undefined') return;
    if (!API_URL) {
        [
            ['quiz-saved-note', 'Backend not configured'],
            ['standalone-quiz-saved-note', 'Backend not configured'],
        ].forEach(([id, label]) => {
            const select = document.getElementById(id);
            if (!select) return;
            const option = document.createElement('option');
            option.value = '';
            option.textContent = label;
            select.replaceChildren(option);
            select.disabled = true;
        });
        return;
    }
    apiFetch('/history').then(async response => {
        if (!response.ok) return [];
        const notes = await response.json();
        return Array.isArray(notes) ? notes : [];
    }).then(notes => {
        [
            ['quiz-saved-note', 'Current document or pasted notes'],
            ['standalone-quiz-saved-note', 'Use general topic knowledge'],
        ].forEach(([id, defaultLabel]) => {
            const select = document.getElementById(id);
            if (!select) return;
            const defaultOption = document.createElement('option');
            defaultOption.value = '';
            defaultOption.textContent = defaultLabel;
            select.replaceChildren(defaultOption);
            notes.forEach(note => {
                const option = document.createElement('option');
                option.value = note.id;
                option.textContent = `${note.title || 'Untitled'} · ${note.mode || 'notes'}`;
                select.append(option);
            });
        });
    }).catch(() => {
        // Topic-only quizzes remain available if the library cannot be loaded.
    });
}

function savedNoteQuizContext(note) {
    const result = note.result || {};
    const parts = [`Saved note: ${note.title || 'Untitled'}`];
    if (result.summary) parts.push(`Summary:\n${result.summary}`);
    if (Array.isArray(result.notes)) {
        for (const section of result.notes) {
            parts.push(`${section.heading || 'Notes'}:\n${(section.points || []).join('\n')}`);
        }
    }
    if (Array.isArray(result.decisions) && result.decisions.length) parts.push(`Decisions:\n${result.decisions.join('\n')}`);
    if (Array.isArray(result.key_terms) && result.key_terms.length) {
        parts.push(`Key terms:\n${result.key_terms.map(item => `${item.term}: ${item.definition}`).join('\n')}`);
    }
    if (note.transcript) parts.push(`Transcript:\n${note.transcript}`);
    return parts.join('\n\n').slice(0, 500000);
}

function reviewMissedQuizQuestions(attemptId) {
    const attempt = readQuizHistory().find(item => item.id === attemptId);
    if (!attempt) return;
    const questions = attempt.questions.filter(question => question.user_answer !== question.correct_index);
    if (!questions.length) return;
    nextQuizGeneration('standalone');
    stopQuizTimer(standaloneQuiz);
    document.getElementById('standalone-quiz-generate-btn').disabled = false;
    standaloneQuiz = {
        questions: questions.map(({ question, options, correct_index, explanation }) => ({ question, options, correct_index, explanation })),
        index: 0,
        answers: [],
        topic: attempt.topic,
        source: attempt.source,
        historyReview: true,
        historySaved: true,
    };
    document.getElementById('standalone-quiz-timer').textContent = 'Untimed review';
    document.getElementById('standalone-quiz-status').textContent = `Reviewing ${questions.length} missed question${questions.length === 1 ? '' : 's'} from ${attempt.topic}.`;
    renderQuizQuestion('standalone');
    document.getElementById('standalone-quiz-stage').scrollIntoView({ behavior: 'smooth', block: 'start' });
}

function quizIds(session) {
    return session === 'standalone'
        ? { topic: 'standalone-quiz-topic', savedNote: 'standalone-quiz-saved-note', count: 'standalone-quiz-count', difficulty: 'standalone-quiz-difficulty', timer: 'standalone-quiz-timer-duration', timerDisplay: 'standalone-quiz-timer', button: 'standalone-quiz-generate-btn', status: 'standalone-quiz-status', stage: 'standalone-quiz-stage' }
        : { topic: 'quiz-topic', savedNote: 'quiz-saved-note', count: 'quiz-count', difficulty: 'quiz-difficulty', timer: 'quiz-timer-duration', timerDisplay: 'quiz-timer', button: 'quiz-generate-btn', status: 'quiz-status', stage: 'quiz-stage' };
}

function getQuiz(session) {
    return session === 'standalone' ? standaloneQuiz : studyQuiz;
}

function setQuiz(session, quiz) {
    if (session === 'standalone') standaloneQuiz = quiz;
    else studyQuiz = quiz;
}

function nextQuizGeneration(session) {
    if (session === 'standalone') return ++standaloneQuizGeneration;
    return ++quizGeneration;
}

function currentQuizGeneration(session) {
    return session === 'standalone' ? standaloneQuizGeneration : quizGeneration;
}

function resetStudyQuiz() {
    stopQuizTimer(studyQuiz);
    nextQuizGeneration('study');
    studyQuiz = null;
    document.getElementById('quiz-stage').replaceChildren();
    document.getElementById('quiz-status').textContent = '';
    document.getElementById('quiz-generate-btn').disabled = false;
    document.getElementById('quiz-timer').textContent = 'Untimed';
}

function stopQuizTimer(quiz) {
    if (quiz?.timerInterval) clearInterval(quiz.timerInterval);
    if (quiz) quiz.timerInterval = null;
}

function formatQuizTime(seconds) {
    const minutes = Math.floor(seconds / 60);
    const remainder = seconds % 60;
    return `${String(minutes).padStart(2, '0')}:${String(remainder).padStart(2, '0')}`;
}

function startQuizTimer(session) {
    const quiz = getQuiz(session);
    const ids = quizIds(session);
    const timerDisplay = document.getElementById(ids.timerDisplay);
    stopQuizTimer(quiz);
    if (!quiz?.timeLimitSeconds) {
        if (timerDisplay) timerDisplay.textContent = 'Untimed';
        return;
    }
    const update = () => {
        const remaining = Math.max(0, Math.ceil((quiz.deadlineAt - Date.now()) / 1000));
        if (timerDisplay) timerDisplay.textContent = `Time left ${formatQuizTime(remaining)}`;
        if (remaining > 0) return;
        stopQuizTimer(quiz);
        quiz.timedOut = true;
        quiz.answers = quiz.questions.map((_, index) => Number.isInteger(quiz.answers[index]) ? quiz.answers[index] : -1);
        quiz.index = quiz.questions.length;
        document.getElementById(ids.status).textContent = 'Time is up. Unanswered questions count as incorrect.';
        renderQuizQuestion(session);
    };
    update();
    if (quiz.index < quiz.questions.length) quiz.timerInterval = setInterval(update, 1000);
}

function quizElement(tag, text, classes = '') {
    const element = document.createElement(tag);
    element.textContent = text;
    element.className = classes;
    return element;
}

async function generateDocumentQuiz(session = 'study') {
    const ids = quizIds(session);
    if (session === 'study' && typeof openStudyTab === 'function') openStudyTab('quiz');
    const topic = document.getElementById(ids.topic).value.trim();
    let source = session === 'study'
        ? (currentLoadedDocText || document.getElementById('doc-text-input').value.trim())
        : '';
    const status = document.getElementById(ids.status);
    const button = document.getElementById(ids.button);
    const stage = document.getElementById(ids.stage);
    const selectedNoteId = document.getElementById(ids.savedNote)?.value || '';
    if (!API_URL) {
        status.textContent = 'This static site needs a configured Flask API endpoint to generate quizzes.';
        return;
    }
    if (!source && !topic && !selectedNoteId) {
        status.textContent = session === 'standalone'
            ? 'Enter a topic to create a quiz.'
            : 'Enter an exam topic, paste notes, or summarize a document first.';
        return;
    }
    const generation = nextQuizGeneration(session);
    stopQuizTimer(getQuiz(session));
    button.disabled = true;
    setQuiz(session, null);
    stage.replaceChildren();
    status.textContent = selectedNoteId ? 'Loading your saved note…' : 'Creating your practice questions…';
    try {
        let resolvedTopic = topic;
        if (selectedNoteId) {
            const noteResponse = await apiFetch(`/history/${encodeURIComponent(selectedNoteId)}`);
            const note = await noteResponse.json();
            if (!noteResponse.ok) throw new Error(note.error || 'Could not load that saved note.');
            source = savedNoteQuizContext(note);
            if (!resolvedTopic) resolvedTopic = note.title || 'Saved note practice';
        }
        if (generation !== currentQuizGeneration(session)) return;
        if (!source && !resolvedTopic) throw new Error('Enter a topic or choose a saved note to create a quiz.');
        status.textContent = 'Creating your practice questions…';
        const response = await apiFetch('/docs/quiz', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
                document_text: source,
                topic: resolvedTopic,
                count: Number(document.getElementById(ids.count).value),
                difficulty: document.getElementById(ids.difficulty).value
            })
        });
        const quiz = await response.json();
        if (!response.ok) throw new Error(quiz.error || 'Could not create a quiz.');
        if (generation !== currentQuizGeneration(session)) return;
        const historyTopic = resolvedTopic || (selectedNoteId ? 'Saved note' : document.getElementById('source-context-label')?.textContent) || 'Document quiz';
        const timeLimitSeconds = Number(document.getElementById(ids.timer).value) || 0;
        const startedAt = timeLimitSeconds ? Date.now() : null;
        setQuiz(session, {
            ...quiz, topic: historyTopic, index: 0, answers: [], timeLimitSeconds, startedAt,
            deadlineAt: startedAt ? startedAt + timeLimitSeconds * 1000 : null,
            timerInterval: null, timedOut: false,
        });
        status.textContent = quiz.context_truncated
            ? 'This quiz uses the first part of your document. AI practice questions may contain mistakes; check your course materials.'
            : `Based on your ${selectedNoteId ? 'saved note' : quiz.source === 'document' ? 'document' : 'topic'}. AI practice questions may contain mistakes; check your course materials.`;
        startQuizTimer(session);
        renderQuizQuestion(session);
        if (session === 'study') {
            document.getElementById('study-quiz').scrollIntoView({ behavior: 'smooth', block: 'start' });
        }
    } catch (error) {
        if (generation === currentQuizGeneration(session)) status.textContent = error.message;
    } finally {
        if (generation === currentQuizGeneration(session)) button.disabled = false;
    }
}

function renderQuizQuestion(session = 'study') {
    const stage = document.getElementById(quizIds(session).stage);
    const quiz = getQuiz(session);
    stage.replaceChildren();
    if (!quiz) return;
    const { questions, index } = quiz;
    if (index >= questions.length) {
        stopQuizTimer(quiz);
        renderQuizScore(session);
        return;
    }
    const item = questions[index];
    stage.append(quizElement('p', `Question ${index + 1} of ${questions.length}`, 'text-xs text-ink-muted'));
    const heading = quizElement('h3', item.question, 'text-sm font-semibold text-ink');
    heading.tabIndex = -1;
    stage.append(heading);
    const choices = quizElement('div', '', 'grid gap-2');
    choices.setAttribute('role', 'group');
    choices.setAttribute('aria-label', 'Answer options');
    item.options.forEach((option, optionIndex) => {
        const button = quizElement('button', `${String.fromCharCode(65 + optionIndex)}. ${option}`,
            'w-full text-left border border-line rounded-tight px-3 py-3 text-xs bg-surface text-ink');
        button.type = 'button';
        button.addEventListener('click', () => answerQuizQuestion(optionIndex, session));
        choices.append(button);
    });
    stage.append(choices);
    heading.focus();
}

function answerQuizQuestion(optionIndex, session = 'study') {
    const quiz = getQuiz(session);
    if (!quiz || quiz.index >= quiz.questions.length || quiz.answers[quiz.index] !== undefined) return;
    const { index, questions } = quiz;
    const item = questions[index];
    quiz.answers[index] = optionIndex;
    const stage = document.getElementById(quizIds(session).stage);
    const buttons = stage.querySelectorAll('button');
    buttons.forEach((button, position) => {
        button.disabled = true;
        if (position === item.correct_index) {
            button.textContent += ' — Correct answer';
            button.style.borderColor = '#059669';
        } else if (position === optionIndex) {
            button.textContent += ' — Your answer';
            button.style.borderColor = '#e11d48';
        }
    });
    const correct = optionIndex === item.correct_index;
    const feedback = quizElement('p', `${correct ? 'Correct!' : 'Not quite.'} ${item.explanation}`,
        'text-xs text-ink leading-relaxed border border-line rounded-tight p-3');
    feedback.setAttribute('role', 'status');
    stage.append(feedback);
    if (Array.isArray(item.option_explanations) && item.option_explanations.length === 4) {
        const otherOptions = quizElement('details', '', 'border border-line rounded-tight p-3 text-xs text-ink');
        otherOptions.append(quizElement('summary', 'Why the other answers are wrong', 'font-medium cursor-pointer'));
        const list = quizElement('ul', '', 'list-disc pl-5 mt-2 space-y-1 text-ink-muted');
        item.option_explanations.forEach((explanation, position) => {
            if (position === item.correct_index) return;
            list.append(quizElement('li', `${String.fromCharCode(65 + position)}. ${item.options[position]} — ${explanation}`));
        });
        otherOptions.append(list);
        stage.append(otherOptions);
    }
    const next = quizElement('button', index === questions.length - 1 ? 'See my score' : 'Next question',
        'bg-accent text-white rounded-tight px-4 py-2 text-xs');
    next.type = 'button';
    next.addEventListener('click', () => {
        quiz.index += 1;
        renderQuizQuestion(session);
    });
    stage.append(next);
    next.focus();
}

function renderQuizScore(session = 'study') {
    const stage = document.getElementById(quizIds(session).stage);
    const quiz = getQuiz(session);
    saveQuizAttempt(session, quiz);
    const { questions, answers } = quiz;
    const score = questions.filter((question, index) => question.correct_index === answers[index]).length;
    stage.append(quizElement('h3', `You scored ${score} out of ${questions.length} (${Math.round(score / questions.length * 100)}%)`,
        'text-sm font-semibold text-ink'));
    stage.append(quizElement('p', score === questions.length
        ? 'Great work. Try a harder quiz to keep practicing.'
        : 'Review these questions, then try again.', 'text-xs text-ink-muted'));
    if (quiz.historyReview) {
        stage.append(quizElement('p', 'Missed-question review complete. This review is not saved as a new attempt.', 'text-xs text-ink-muted'));
    }
    if (quiz.timedOut) {
        stage.append(quizElement('p', 'Time expired. Unanswered questions are included as incorrect.', 'text-xs text-ink-muted'));
    }
    questions.forEach((question, index) => {
        const review = quizElement('details', '', 'border border-line rounded-tight p-3 text-xs text-ink');
        const correct = question.correct_index === answers[index];
        review.append(quizElement('summary', `${index + 1}. ${correct ? 'Correct' : 'Review'} — ${question.question}`));
        review.append(quizElement('p', `Your answer: ${question.options[answers[index]]}`, 'mt-2'));
        review.append(quizElement('p', `Correct answer: ${question.options[question.correct_index]}`, 'mt-2'));
        review.append(quizElement('p', question.explanation, 'mt-2'));
        if (Array.isArray(question.option_explanations) && question.option_explanations.length === 4) {
            const alternatives = question.option_explanations
                .map((explanation, optionIndex) => optionIndex === question.correct_index ? null : `${String.fromCharCode(65 + optionIndex)}. ${question.options[optionIndex]} — ${explanation}`)
                .filter(Boolean).join('\n');
            review.append(quizElement('p', `Why the other answers are wrong:\n${alternatives}`, 'mt-2 whitespace-pre-line'));
        }
        stage.append(review);
    });
    const retry = quizElement('button', 'Retry these questions', 'border border-line rounded-tight px-4 py-2 text-xs text-ink');
    retry.type = 'button';
    retry.addEventListener('click', () => {
        quiz.index = 0;
        quiz.answers = [];
        quiz.historySaved = false;
        quiz.timedOut = false;
        quiz.startedAt = quiz.timeLimitSeconds ? Date.now() : null;
        quiz.deadlineAt = quiz.startedAt ? quiz.startedAt + quiz.timeLimitSeconds * 1000 : null;
        startQuizTimer(session);
        renderQuizQuestion(session);
    });
    stage.append(retry);
}

renderQuizHistory();
loadSavedQuizNotes();
