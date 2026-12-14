// Keep source material in view while reading, asking, and practicing.
let activeFlashcard = 0;
let flashcardBack = false;
let studyCards = [];
let studyResult = null;
let readerSource = { url: null, name: '', text: '', mode: 'text' };
let mediaSourceUrl = null;
let meetingBookmarks = [];

function notifyUser(message, type = 'info') {
    if (typeof showToast === 'function') {
        showToast(message, type);
    }
}

function setSourceText(text, name = '') {
    readerSource.text = text || '';
    if (name) readerSource.name = name;
    renderSourceReader();
}

function resetReaderSource() {
    if (readerSource.url) URL.revokeObjectURL(readerSource.url);
    readerSource = { url: null, name: '', text: '', mode: 'text' };
    renderSourceReader();
}

function renderSourceReader() {
    const stage = document.getElementById('source-reader-stage');
    if (!stage) return;
    document.getElementById('reader-source-name').textContent = readerSource.name || 'Your source document';
    document.getElementById('reader-pdf-button').disabled = !readerSource.url;
    document.getElementById('reader-word-count').textContent = readerSource.text.trim()
        ? `${readerSource.text.trim().split(/\s+/).length.toLocaleString()} words` : 'Source preview';
    document.querySelectorAll('[data-reader-mode]').forEach(button => {
        button.setAttribute('aria-pressed', String(button.dataset.readerMode === readerSource.mode));
    });
    if (readerSource.mode === 'pdf' && readerSource.url) {
        if (stage.firstElementChild?.getAttribute('src') === readerSource.url) return;
        const frame = workspaceNode('iframe', 'pdf-source-frame');
        frame.src = readerSource.url;
        frame.title = `PDF preview: ${readerSource.name}`;
        stage.replaceChildren(frame);
        return;
    }
    const paper = workspaceNode('article', 'reader-paper');
    paper.append(workspaceNode('div', 'reader-paper-kicker', readerSource.text ? 'SOURCE TEXT' : 'A PLACE TO READ & THINK'));
    paper.append(workspaceNode('h2', '', readerSource.name || 'Keep the source in sight.'));
    if (readerSource.text) {
        paper.append(workspaceNode('div', 'reader-text', readerSource.text));
    } else {
        paper.append(workspaceNode('p', 'reader-placeholder', readerSource.url
            ? 'Select Document to preview the PDF. Its extracted text will appear here after you create notes.'
            : 'Add a PDF or paste your material in Sources. Read it here while your notes, questions, and study tools stay alongside.'));
    }
    stage.replaceChildren(paper);
}

function createSourceReader() {
    const reader = workspaceNode('section', 'source-reader');
    reader.setAttribute('aria-label', 'Source document reader');
    const toolbar = workspaceNode('div', 'reader-toolbar');
    [['pdf', 'Document'], ['text', 'Source text']].forEach(([mode, label]) => {
        const button = workspaceNode('button', 'reader-mode-button', label);
        button.type = 'button';
        button.dataset.readerMode = mode;
        if (mode === 'pdf') button.id = 'reader-pdf-button';
        button.addEventListener('click', () => { readerSource.mode = mode; renderSourceReader(); });
        toolbar.append(button);
    });
    const count = workspaceNode('span', 'reader-word-count');
    count.id = 'reader-word-count';
    toolbar.append(count);
    const title = workspaceNode('div', 'reader-source-name', 'Your source document');
    title.id = 'reader-source-name';
    const stage = workspaceNode('div', 'source-reader-stage');
    stage.id = 'source-reader-stage';
    reader.append(toolbar, title, stage);
    return reader;
}

function formatStudyNotesMarkdown(result) {
    const lines = [`# ${result.title || 'Document Notes'}`, '', '## Summary', result.summary || '', ''];
    for (const section of result.notes || []) {
        lines.push(`### ${section.heading}`, ...section.points.map(point => `- ${point}`), '');
    }
    if ((result.key_terms || []).length) {
        lines.push('## Key Terms', ...result.key_terms.map(t => `- **${t.term}**: ${t.definition}`), '');
    }
    if ((result.revision_questions || []).length) {
        lines.push('## Revision Questions', ...result.revision_questions.map((q, idx) => `${idx + 1}. ${q}`), '');
    }
    return lines.join('\n');
}

async function copyStudyNotes(button) {
    if (!studyResult) {
        document.getElementById('study-output-label').textContent = 'Create document notes to copy or export.';
        return;
    }
    const lines = [studyResult.title, '', studyResult.summary, ''];
    for (const section of studyResult.notes || []) lines.push(section.heading, ...section.points.map(point => `• ${point}`), '');
    for (const term of studyResult.key_terms || []) lines.push(`${term.term}: ${term.definition}`);
    try {
        await navigator.clipboard.writeText(lines.join('\n'));
        button.textContent = 'Copied';
        notifyUser('Study notes copied to clipboard', 'success');
        setTimeout(() => { button.textContent = 'Copy notes'; }, 2000);
    } catch {
        button.textContent = 'Copy unavailable';
    }
}

async function copyStudyMarkdown(button) {
    if (!studyResult) {
        document.getElementById('study-output-label').textContent = 'Create document notes to copy or export.';
        return;
    }
    try {
        await navigator.clipboard.writeText(formatStudyNotesMarkdown(studyResult));
        button.textContent = 'Copied MD';
        notifyUser('Markdown copied to clipboard', 'success');
        setTimeout(() => { button.textContent = 'Copy MD'; }, 2000);
    } catch {
        button.textContent = 'Copy unavailable';
    }
}

function transcriptTime(seconds) {
    const whole = Math.floor(seconds);
    const minutes = Math.floor(whole / 60);
    const remainder = String(whole % 60).padStart(2, '0');
    if (minutes < 60) return `${minutes}:${remainder}`;
    return `${Math.floor(minutes / 60)}:${String(minutes % 60).padStart(2, '0')}:${remainder}`;
}

function renderBookmarksPanel() {
    const panel = document.getElementById('media-bookmarks-panel');
    const list = document.getElementById('media-bookmarks-list');
    if (!panel || !list) return;
    if (!meetingBookmarks.length) {
        panel.hidden = true;
        list.replaceChildren();
        return;
    }
    panel.hidden = false;
    const items = meetingBookmarks.map((bm, index) => {
        const li = workspaceNode('li', 'flex items-center justify-between gap-2 text-xs py-1');
        const label = workspaceNode('span', '', `[${bm.timestamp}] ${bm.note}${bm.text ? ` — ${bm.text}` : ''}`);
        const removeBtn = workspaceNode('button', 'copy-mini-btn', 'Remove');
        removeBtn.type = 'button';
        removeBtn.addEventListener('click', () => {
            meetingBookmarks.splice(index, 1);
            renderBookmarksPanel();
            persistBookmarks();
        });
        li.append(label, removeBtn);
        return li;
    });
    list.replaceChildren(...items);
}

async function persistBookmarks() {
    if (typeof currentNoteIds === 'undefined' || !currentNoteIds.meetings) return;
    try {
        await fetch(`${API_URL}/history/${currentNoteIds.meetings}`, {
            method: 'PATCH',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ result: { bookmarks: meetingBookmarks } })
        });
    } catch {
        // Non-fatal local bookmark save
    }
}

function renderTranscriptRows(container, text, segments = [], player = null) {
    container.replaceChildren();
    const timed = (segments || []).filter(segment => Number.isFinite(segment.start) &&
        Number.isFinite(segment.end) && segment.start >= 0 && segment.end > segment.start && segment.text);
    if (!timed.length) {
        container.textContent = text || 'Create meeting notes to see the transcript here.';
        return [];
    }
    const list = workspaceNode('ol', 'timed-transcript');
    const rows = timed.map(segment => {
        const item = workspaceNode('li', '');
        const row = workspaceNode(player ? 'button' : 'div', 'transcript-row');
        const tsLabel = transcriptTime(segment.start);
        row.append(workspaceNode('span', 'transcript-timestamp', tsLabel),
            workspaceNode('span', 'transcript-line', segment.text));
        if (segment.speaker) {
            const badge = workspaceNode('span', 'speaker-badge', segment.speaker);
            badge.dataset.speaker = segment.speaker;
            row.append(badge);
        }
        if (player) {
            row.type = 'button';
            row.addEventListener('click', () => { player.currentTime = segment.start; });
            if (typeof window !== 'undefined' && typeof document.getElementById === 'function') {
                const wrap = workspaceNode('div', 'transcript-row-wrap');
                const bmBtn = workspaceNode('button', 'bookmark-row-btn', 'Bookmark');
                bmBtn.type = 'button';
                bmBtn.title = `Bookmark ${tsLabel}`;
                bmBtn.addEventListener('click', () => {
                    const note = typeof window.prompt === 'function'
                        ? window.prompt(`Bookmark note at ${tsLabel}:`, 'Important point')
                        : 'Important point';
                    if (note && note.trim()) {
                        meetingBookmarks.push({ timestamp: tsLabel, start: segment.start, note: note.trim(), text: segment.text.slice(0, 80) });
                        bmBtn.classList.add('is-bookmarked');
                        renderBookmarksPanel();
                        persistBookmarks();
                        notifyUser(`Bookmarked ${tsLabel}`, 'success');
                    }
                });
                wrap.append(row, bmBtn);
                item.append(wrap);
            } else {
                item.append(row);
            }
        } else {
            item.append(row);
        }
        list.append(item);
        return { row, start: segment.start, end: segment.end };
    });
    container.append(list);
    return rows;
}

let mediaTranscriptRows = [];
let activeTranscriptRow = null;

function syncTranscriptTime(player) {
    const current = mediaTranscriptRows.find(segment =>
        segment.start <= player.currentTime && player.currentTime < segment.end);
    const next = current?.row || null;
    if (next === activeTranscriptRow) return;
    activeTranscriptRow?.removeAttribute('aria-current');
    activeTranscriptRow = next;
    if (!next) return;
    next.setAttribute('aria-current', 'true');
    const panel = document.getElementById('media-transcript-panel');
    if (!panel.hidden && !player.paused) {
        const rowBounds = next.getBoundingClientRect();
        const panelBounds = panel.getBoundingClientRect();
        if (rowBounds.top < panelBounds.top || rowBounds.bottom > panelBounds.bottom) {
            panel.scrollTop += rowBounds.top - panelBounds.top - 8;
        }
    }
}

function updateMediaTranscript(text, segments) {
    const player = document.querySelector('#media-native-player audio, #media-native-player video');
    activeTranscriptRow = null;
    mediaTranscriptRows = renderTranscriptRows(document.getElementById('media-transcript-text'), text, segments, player);
    if (player) syncTranscriptTime(player);
}

function setTranscriptionStage(status, hasRecording) {
    const progress = document.getElementById('transcription-progress');
    progress.hidden = status === 'done';
    progress.dataset.status = status;
    const labels = ['queued', 'transcribing', 'summarizing'];
    const index = labels.indexOf(status);
    for (const step of progress.querySelectorAll('[data-transcription-stage]')) {
        const stage = step.dataset.transcriptionStage;
        step.hidden = stage === 'transcribing' && !hasRecording;
        step.classList.toggle('is-complete', index > labels.indexOf(stage));
        if (stage === status) step.setAttribute('aria-current', 'step');
        else step.removeAttribute('aria-current');
    }
}

function renderMeetingKeyPoints(result) {
    const list = document.getElementById('meeting-key-points-list');
    const decisions = (result.decisions || []).map(text => ['Decision', text]);
    const actions = (result.action_items || []).map(item => ['Next step',
        [item.task, item.owner && `Owner: ${item.owner}`, item.deadline && `Due: ${item.deadline}`].filter(Boolean).join(' · ')]);
    const topics = (result.notes || []).filter(note => note.heading !== 'Raw Input')
        .flatMap(note => (note.points || []).slice(0, 1).map(text => [note.heading, text]));
    const unique = new Set();
    const rows = [];
    for (const [label, text] of [...decisions, ...actions, ...topics]) {
        const key = text.trim().toLowerCase();
        if (!key || unique.has(key)) continue;
        unique.add(key);
        const item = workspaceNode('li', '');
        item.append(workspaceNode('span', 'key-point-label', label), workspaceNode('span', 'key-point-text', text));
        rows.push(item);
        if (rows.length === 4) break;
    }
    list.replaceChildren(...rows);
    document.getElementById('meeting-key-points').hidden = rows.length === 0;
}

function syncMediaDock(view) {
    const dock = document.getElementById('local-media-dock');
    dock.hidden = view !== 'meetings' || !mediaSourceUrl;
    if (dock.hidden) dock.querySelector('audio, video')?.pause();
}

function clearLocalMedia() {
    if (mediaSourceUrl) URL.revokeObjectURL(mediaSourceUrl);
    mediaSourceUrl = null;
    mediaTranscriptRows = [];
    activeTranscriptRow = null;
    meetingBookmarks = [];
    renderBookmarksPanel();
    document.getElementById('media-native-player').replaceChildren();
    document.getElementById('meeting-file').value = '';
    document.getElementById('meeting-file-name').classList.add('hidden');
    syncMediaDock('meetings');
}

function initializeLocalMedia() {
    const toggle = document.getElementById('media-transcript-toggle');
    const panel = document.getElementById('media-transcript-panel');
    toggle.addEventListener('click', () => {
        panel.hidden = !panel.hidden;
        toggle.setAttribute('aria-expanded', String(!panel.hidden));
    });
    document.getElementById('meeting-file').addEventListener('change', event => {
        const file = event.target.files[0];
        if (!file) { clearLocalMedia(); return; }
        if (mediaSourceUrl) URL.revokeObjectURL(mediaSourceUrl);
        mediaSourceUrl = URL.createObjectURL(file);
        const holder = document.getElementById('media-native-player');
        const player = document.createElement(/\.mp4$/i.test(file.name) ? 'video' : 'audio');
        player.controls = true;
        player.preload = 'metadata';
        player.src = mediaSourceUrl;
        player.addEventListener('timeupdate', () => syncTranscriptTime(player));
        player.addEventListener('seeked', () => syncTranscriptTime(player));
        player.setAttribute('aria-label', 'Local recording playback');
        holder.replaceChildren(player);
        document.getElementById('media-file-title').textContent = file.name;
        updateMediaTranscript('Create meeting notes to see the transcript for this recording.');
        panel.hidden = true;
        toggle.setAttribute('aria-expanded', 'false');
        syncMediaDock('meetings');
    });
}

function workspaceNode(tag, className, text = '') {
    const node = document.createElement(tag);
    node.className = className;
    node.textContent = text;
    return node;
}

function openStudyTab(name) {
    document.querySelectorAll('[data-study-tab]').forEach(button => {
        const selected = button.dataset.studyTab === name;
        button.setAttribute('aria-selected', String(selected));
        button.tabIndex = selected ? 0 : -1;
    });
    document.querySelectorAll('[data-study-pane]').forEach(panel => {
        panel.hidden = panel.dataset.studyPane !== name;
    });
    if (name === 'cards') renderStudyCard();
}

function updateStudyMaterials(result) {
    studyResult = result;
    if (typeof currentLoadedDocText !== 'undefined') {
        setSourceText(currentLoadedDocText, readerSource.name || result.title);
    }
    studyCards = (result.key_terms || []).filter(item => item.term && item.definition);
    activeFlashcard = 0;
    flashcardBack = false;
    document.getElementById('study-empty').hidden = true;
    document.getElementById('source-context-label').textContent = result.title || 'Current document';
    document.getElementById('study-output-label').textContent = 'Your study materials';
    document.getElementById('study-card-count').textContent = String(studyCards.length);
    document.getElementById('doc-qa-answer-box').classList.add('hidden');
    openStudyTab('notes');
}

function renderStudyCard() {
    const stage = document.getElementById('flashcard-stage');
    if (!stage) return;
    stage.replaceChildren();
    if (!studyCards.length) {
        stage.append(workspaceNode('p', 'study-placeholder', 'Create document notes first. Key terms from your material will become flashcards here.'));
        return;
    }
    const item = studyCards[activeFlashcard];
    stage.append(workspaceNode('p', 'eyebrow', `CARD ${activeFlashcard + 1} OF ${studyCards.length}`));
    const card = workspaceNode('button', 'revision-card');
    card.type = 'button';
    card.setAttribute('aria-label', flashcardBack ? 'Definition. Activate to show term.' : 'Term. Activate to reveal definition.');
    card.append(workspaceNode('span', 'revision-side', flashcardBack ? 'THE EXPLANATION' : 'THE CONCEPT'));
    card.append(workspaceNode('span', 'revision-content', flashcardBack ? item.definition : item.term));
    card.append(workspaceNode('span', 'revision-hint', flashcardBack ? 'Click to see the term' : 'Think of the answer, then click to reveal'));
    card.addEventListener('click', () => {
        flashcardBack = !flashcardBack;
        renderStudyCard();
        document.querySelector('.revision-card').focus();
    });
    stage.append(card);
    const controls = workspaceNode('div', 'flashcard-controls');
    ['Previous card', 'Next card'].forEach((label, position) => {
        const button = workspaceNode('button', 'quiet-button', label);
        button.type = 'button';
        button.disabled = position === 0 ? activeFlashcard === 0 : activeFlashcard === studyCards.length - 1;
        button.addEventListener('click', () => {
            activeFlashcard += position === 0 ? -1 : 1;
            flashcardBack = false;
            renderStudyCard();
        });
        controls.append(button);
    });
    stage.append(controls);
}

function createComparePane() {
    const wrap = workspaceNode('div', 'space-y-4');
    wrap.append(workspaceNode('p', 'study-context-note', 'Compare two documents side-by-side to highlight similarities, differences, and a combined summary.'));

    const docALabel = workspaceNode('label', 'text-xs font-medium text-ink block', 'Document A');
    const docAInput = document.createElement('textarea');
    docAInput.id = 'compare-doc-a';
    docAInput.rows = 4;
    docAInput.placeholder = 'Paste Document A text (or click "Use current document")...';
    docAInput.className = 'w-full text-xs';

    const useCurrentBtn = workspaceNode('button', 'copy-mini-btn', 'Use loaded document as A');
    useCurrentBtn.type = 'button';
    useCurrentBtn.addEventListener('click', () => {
        const text = (typeof currentLoadedDocText !== 'undefined' && currentLoadedDocText)
            ? currentLoadedDocText : (document.getElementById('doc-text-input')?.value || '');
        if (!text.trim()) {
            notifyUser('Load or paste a document first.', 'warning');
            return;
        }
        docAInput.value = text;
        notifyUser('Loaded current document into Document A', 'info');
    });

    const docBLabel = workspaceNode('label', 'text-xs font-medium text-ink block', 'Document B');
    const docBInput = document.createElement('textarea');
    docBInput.id = 'compare-doc-b';
    docBInput.rows = 4;
    docBInput.placeholder = 'Paste Document B text to compare against...';
    docBInput.className = 'w-full text-xs';

    const compareBtn = workspaceNode('button', 'bg-accent text-white rounded-tight px-4 py-2 text-xs font-medium', 'Compare documents');
    compareBtn.type = 'button';
    const compareOut = workspaceNode('div', 'space-y-3 hidden');
    compareOut.id = 'compare-results-box';

    compareBtn.addEventListener('click', async () => {
        const a = docAInput.value.trim();
        const b = docBInput.value.trim();
        if (!a || !b) {
            notifyUser('Please provide text for both Document A and Document B.', 'warning');
            return;
        }
        compareBtn.disabled = true;
        compareBtn.textContent = 'Comparing…';
        try {
            const res = await fetch(`${API_URL}/docs/compare`, {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ doc_a: a, doc_b: b })
            });
            const data = await res.json();
            if (!res.ok) throw new Error(data.error || 'Comparison failed');

            compareOut.replaceChildren();
            const addCard = (heading, content, isList = false) => {
                const card = workspaceNode('div', 'bg-canvas border border-line rounded-card p-4 space-y-1.5');
                card.append(workspaceNode('h4', 'text-xs font-bold text-ink', heading));
                if (isList) {
                    const ul = workspaceNode('ul', 'list-disc pl-4 text-xs text-ink-muted space-y-1');
                    (content || []).forEach(item => ul.append(workspaceNode('li', '', item)));
                    card.append(ul);
                } else {
                    card.append(workspaceNode('p', 'text-xs text-ink-muted leading-relaxed', content || ''));
                }
                compareOut.append(card);
            };
            addCard('Verdict', data.verdict);
            addCard('Merged Summary', data.merged_summary);
            addCard('Similarities', data.similarities, true);
            addCard('Differences', data.differences, true);
            compareOut.classList.remove('hidden');
            notifyUser('Document comparison ready', 'success');
        } catch (err) {
            notifyUser(err.message, 'error');
        } finally {
            compareBtn.disabled = false;
            compareBtn.textContent = 'Compare documents';
        }
    });

    wrap.append(docALabel, useCurrentBtn, docAInput, docBLabel, docBInput, compareBtn, compareOut);
    return wrap;
}

function initializeStudyWorkspace() {
    const root = document.getElementById('doc-card-container');
    const quiz = document.getElementById('study-quiz');
    const results = document.getElementById('doc-results');
    const qa = document.getElementById('doc-qa-question').closest('.space-y-3');
    const source = workspaceNode('aside', 'source-panel');
    source.setAttribute('aria-label', 'Document source');
    const sourceHeading = workspaceNode('div', 'source-panel-heading');
    sourceHeading.append(workspaceNode('p', 'eyebrow', 'SOURCES'));
    const sourceLabel = workspaceNode('h3', '', 'Start with your material');
    sourceLabel.id = 'source-context-label';
    sourceHeading.append(sourceLabel);
    source.append(sourceHeading);
    // Move existing controls, preserving their IDs and event listeners.
    while (root.firstElementChild && root.firstElementChild !== quiz) source.append(root.firstElementChild);
    source.append(workspaceNode('p', 'source-privacy', 'Audio is transcribed on your device. Document text is sent to Gemini for AI features.'));
    const output = workspaceNode('section', 'study-output');
    const toolbar = workspaceNode('div', 'study-toolbar');
    const outputLabel = workspaceNode('h3', '', 'Read. Understand. Remember.');
    outputLabel.id = 'study-output-label';
    toolbar.append(outputLabel);
    const actions = workspaceNode('div', 'study-output-actions');
    const copy = workspaceNode('button', 'quiet-button', 'Copy notes');
    copy.type = 'button';
    copy.addEventListener('click', () => copyStudyNotes(copy));
    const copyMd = workspaceNode('button', 'quiet-button', 'Copy MD');
    copyMd.type = 'button';
    copyMd.addEventListener('click', () => copyStudyMarkdown(copyMd));
    const pdf = workspaceNode('button', 'quiet-button', 'Export PDF');
    pdf.type = 'button';
    pdf.addEventListener('click', () => downloadCurrentNote('pdf'));
    actions.append(copy, copyMd, pdf);
    toolbar.append(actions);
    const tablist = workspaceNode('div', 'study-tabs');
    tablist.setAttribute('role', 'tablist');
    tablist.setAttribute('aria-label', 'Study tools');
    const tabs = [['notes', 'Summary'], ['ask', 'Ask'], ['cards', 'Flashcards'], ['quiz', 'Quiz'], ['compare', 'Compare']];
    tabs.forEach(([name, label], index) => {
        const button = workspaceNode('button', 'study-tab', label);
        button.type = 'button';
        button.id = `study-tab-${name}`;
        button.dataset.studyTab = name;
        button.setAttribute('role', 'tab');
        button.setAttribute('aria-controls', `study-pane-${name}`);
        if (name === 'cards') {
            const count = workspaceNode('span', 'tab-count', '0');
            count.id = 'study-card-count';
            button.append(count);
        }
        button.addEventListener('click', () => openStudyTab(name));
        button.addEventListener('keydown', event => {
            if (!['ArrowRight', 'ArrowLeft', 'Home', 'End'].includes(event.key)) return;
            event.preventDefault();
            let next = event.key === 'Home' ? 0 : event.key === 'End' ? tabs.length - 1
                : (index + (event.key === 'ArrowRight' ? 1 : -1) + tabs.length) % tabs.length;
            openStudyTab(tabs[next][0]);
            document.getElementById(`study-tab-${tabs[next][0]}`).focus();
        });
        tablist.append(button);
    });
    output.append(toolbar, tablist);
    tabs.forEach(([name]) => {
        const panel = workspaceNode('div', 'study-pane');
        panel.id = `study-pane-${name}`;
        panel.dataset.studyPane = name;
        panel.setAttribute('role', 'tabpanel');
        panel.setAttribute('aria-labelledby', `study-tab-${name}`);
        if (name === 'notes') {
            const empty = workspaceNode('div', 'study-empty');
            empty.id = 'study-empty';
            empty.append(workspaceNode('span', 'empty-page-mark', 'Aa'));
            empty.append(workspaceNode('h3', '', 'Your next lightbulb moment starts here.'));
            empty.append(workspaceNode('p', '', 'Add a PDF or paste your notes on the left. Your summary, key concepts, and revision questions will arrive here.'));
            panel.append(empty, results);
        } else if (name === 'ask') {
            panel.append(workspaceNode('p', 'study-context-note', 'Ask about your loaded document. Supporting excerpt labels help you check the answer against your material.'), qa);
            const suggestions = workspaceNode('div', 'question-suggestions');
            ['Explain the main argument', 'Compare the key concepts', 'What should I revise for my exam?'].forEach(question => {
                const button = workspaceNode('button', 'question-chip', question);
                button.type = 'button';
                button.addEventListener('click', () => {
                    document.getElementById('doc-qa-question').value = question;
                    document.getElementById('doc-qa-question').focus();
                });
                suggestions.append(button);
            });
            panel.append(suggestions);
        } else if (name === 'cards') {
            const stage = workspaceNode('div', 'flashcard-stage');
            stage.id = 'flashcard-stage';
            panel.append(stage);
        } else if (name === 'quiz') {
            panel.append(quiz);
        } else {
            panel.append(createComparePane());
        }
        output.append(panel);
    });
    root.replaceChildren(source, createSourceReader(), output);
    root.classList.add('document-workspace');
    openStudyTab('notes');
    renderSourceReader();
    document.getElementById('doc-text-input').addEventListener('input', event => {
        document.getElementById('doc-file').value = '';
        document.getElementById('doc-file-name').classList.add('hidden');
        currentLoadedDocText = '';
        if (readerSource.url) URL.revokeObjectURL(readerSource.url);
        readerSource.url = null;
        readerSource.mode = 'text';
        setSourceText(event.target.value, 'Pasted material');
    });
    document.getElementById('doc-file').addEventListener('change', async event => {
        const file = event.target.files[0];
        if (!file) return;
        const input = document.getElementById('doc-text-input');
        input.value = '';
        currentLoadedDocText = '';
        resetReaderSource();
        readerSource.name = file.name;
        if (/\.pdf$/i.test(file.name)) {
            readerSource.url = URL.createObjectURL(file.slice(0, file.size, 'application/pdf'));
            readerSource.mode = 'pdf';
            renderSourceReader();
        } else {
            try {
                const text = await file.text();
                if (document.getElementById('doc-file').files[0] === file && !currentLoadedDocText) {
                    setSourceText(text, file.name);
                }
            } catch {
                renderSourceReader();
            }
        }
    });
}

initializeStudyWorkspace();
initializeLocalMedia();
