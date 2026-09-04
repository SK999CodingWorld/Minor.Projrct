/**
 * LectureLens — Clean Vanilla JS Controller & AI Test Generator
 * Empty Frontend Structure • Ready for User Uploads & Backend Integration
 * Zero Build Steps • Pure HTML5 & CSS3
 */

// ==========================================================================
// 1. Initial State (Empty Frontend Structure)
// ==========================================================================
const AppState = {
  sessions: [], // Empty initially
  activeSessionId: null,
  currentView: 'dashboard', // 'dashboard' | 'detail' | 'test' | 'export'
  activeTab: 'summary', // 'summary' | 'concepts' | 'decisions' | 'actions' | 'questions' | 'transcript'
  
  // Dashboard Filters
  filterType: 'all', // 'all' | 'class' | 'meeting'
  selectedSubject: 'All',
  searchQuery: '',
  sortOption: 'newest',

  // Detail view summary mode
  summaryMode: '1min', // '1min' | 'detailed'
  examOnlyConcepts: false,

  // Practice Test & Quiz State
  testMode: 'quiz', // 'quiz' | 'flashcards'
  currentQuiz: null,
  currentQuestionIndex: 0,
  selectedOptionIndex: null,
  isQuestionSubmitted: false,
  quizScore: 0,
  userAnswers: [],
  isQuizCompleted: false,

  // Flashcards state
  currentCardIndex: 0,
  isCardFlipped: false,

  // Q&A Chat State
  isQADrawerOpen: false,
  isGlobalQAMode: false,
  chatMessages: [
    {
      sender: 'assistant',
      text: 'Welcome to LectureLens! Upload a lecture audio, meeting video, or paste a transcript to begin generating notes, practice quizzes, and study flashcards.',
      timestamp: 'Just now'
    }
  ]
};

// ==========================================================================
// 2. UI Helpers & Toast Notifications
// ==========================================================================
function showToast(type, title, message = '') {
  const container = document.getElementById('toastContainer');
  if (!container) return;

  const toast = document.createElement('div');
  toast.className = `toast ${type}`;
  toast.innerHTML = `
    <div style="font-size: 16px;">${type === 'success' ? '✓' : type === 'warning' ? '⚠' : 'ℹ'}</div>
    <div style="flex: 1;">
      <div style="font-weight: 700;">${title}</div>
      ${message ? `<div style="font-size: 11px; opacity: 0.8; margin-top: 2px;">${message}</div>` : ''}
    </div>
  `;

  container.appendChild(toast);
  setTimeout(() => {
    toast.style.opacity = '0';
    toast.style.transform = 'translateY(10px)';
    toast.style.transition = 'all 0.3s ease';
    setTimeout(() => toast.remove(), 300);
  }, 3500);
}

// ==========================================================================
// 3. View Navigation
// ==========================================================================
function navigateTo(viewName, sessionId = null) {
  AppState.currentView = viewName;
  if (sessionId) {
    AppState.activeSessionId = sessionId;
  } else if (!AppState.activeSessionId && AppState.sessions.length > 0) {
    AppState.activeSessionId = AppState.sessions[0].id;
  }

  // Update navbar breadcrumb
  const breadcrumb = document.getElementById('navBreadcrumb');
  const activeSession = AppState.sessions.find(s => s.id === AppState.activeSessionId);

  if (viewName !== 'dashboard' && activeSession) {
    breadcrumb.style.display = 'flex';
    document.getElementById('breadcrumbTitle').textContent = activeSession.title;
  } else {
    breadcrumb.style.display = 'none';
  }

  // Hide all views
  document.getElementById('dashboardView').style.display = 'none';
  document.getElementById('detailView').style.display = 'none';
  document.getElementById('testView').style.display = 'none';
  document.getElementById('exportView').style.display = 'none';

  // Show target view
  if (viewName === 'dashboard') {
    document.getElementById('dashboardView').style.display = 'block';
    renderDashboard();
  } else if (viewName === 'detail') {
    document.getElementById('detailView').style.display = 'block';
    renderSessionDetail();
  } else if (viewName === 'test') {
    document.getElementById('testView').style.display = 'block';
    initTestGenerator();
  } else if (viewName === 'export') {
    document.getElementById('exportView').style.display = 'block';
    renderExportView();
  }

  window.scrollTo({ top: 0, behavior: 'smooth' });
}

// ==========================================================================
// 4. Sessions Dashboard Controller
// ==========================================================================
function renderDashboard() {
  const container = document.getElementById('sessionsGrid');
  if (!container) return;

  // Compute metrics
  const totalMins = AppState.sessions.reduce((acc, s) => acc + s.duration_minutes, 0);
  const totalHours = (totalMins / 60).toFixed(1);
  const totalExam = AppState.sessions.reduce((acc, s) => acc + (s.key_concepts ? s.key_concepts.filter(k => k.exam_flagged).length : 0), 0);
  const pendingTasks = AppState.sessions.reduce((acc, s) => acc + (s.action_items ? s.action_items.filter(a => !a.completed).length : 0), 0);

  document.getElementById('kpiHours').textContent = totalHours + 'h';
  document.getElementById('kpiExam').textContent = totalExam;
  document.getElementById('kpiTasks').textContent = pendingTasks;

  // If completely empty (no sessions uploaded yet)
  if (AppState.sessions.length === 0) {
    container.innerHTML = `
      <div style="grid-column: 1 / -1; padding: 64px 24px; text-align: center; background: rgba(18, 22, 32, 0.4); border: 2px dashed var(--border-subtle); border-radius: var(--radius-xl); max-width: 680px; margin: 20px auto;">
        <div style="width: 56px; height: 56px; background: var(--bg-surface-elevated); border: 1px solid var(--border-medium); border-radius: var(--radius-full); display: flex; align-items: center; justify-content: center; margin: 0 auto 16px auto; font-size: 24px;">
          📚
        </div>
        <h3 style="font-size: 18px; font-weight: 700; color: var(--text-bright);">No study sessions uploaded yet</h3>
        <p style="font-size: 13px; color: var(--text-muted); margin-top: 6px; line-height: 1.6; max-width: 440px; margin-left: auto; margin-right: auto;">
          Upload lecture or meeting audio, video, or PDF slides to automatically generate structured notes, interactive practice quizzes, and exam cheat sheets.
        </p>
        <div style="display: flex; justify-content: center; gap: 12px; margin-top: 24px;">
          <button onclick="openUploadModal()" class="nav-btn nav-btn-primary" style="padding: 10px 20px; font-size: 13px;">
            + Upload Your First Session
          </button>
        </div>
      </div>
    `;
    return;
  }

  // Filter sessions
  const filtered = AppState.sessions.filter(s => {
    if (AppState.filterType !== 'all' && s.session_type !== AppState.filterType) return false;
    if (AppState.selectedSubject !== 'All' && s.subject_or_department !== AppState.selectedSubject) return false;
    if (AppState.searchQuery.trim()) {
      const q = AppState.searchQuery.toLowerCase();
      const matchTitle = s.title.toLowerCase().includes(q);
      const matchTldr = s.tldr ? s.tldr.toLowerCase().includes(q) : false;
      const matchSubj = s.subject_or_department ? s.subject_or_department.toLowerCase().includes(q) : false;
      if (!matchTitle && !matchTldr && !matchSubj) return false;
    }
    return true;
  });

  // Sort
  filtered.sort((a, b) => {
    if (AppState.sortOption === 'newest') return new Date(b.date) - new Date(a.date);
    if (AppState.sortOption === 'oldest') return new Date(a.date) - new Date(b.date);
    if (AppState.sortOption === 'duration_desc') return b.duration_minutes - a.duration_minutes;
    if (AppState.sortOption === 'duration_asc') return a.duration_minutes - b.duration_minutes;
    if (AppState.sortOption === 'title') return a.title.localeCompare(b.title);
    return 0;
  });

  if (filtered.length === 0) {
    container.innerHTML = `
      <div style="grid-column: 1 / -1; padding: 48px 24px; text-align: center; background: var(--bg-surface); border: 1px dashed var(--border-subtle); border-radius: var(--radius-xl);">
        <div style="font-size: 32px; margin-bottom: 12px;">🔍</div>
        <h3 style="font-size: 16px; font-weight: 700; color: var(--text-bright);">No matching sessions found</h3>
        <p style="font-size: 12px; color: var(--text-muted); margin-top: 4px;">Try adjusting your filter or search terms.</p>
        <button onclick="resetFilters()" class="nav-btn nav-btn-subtle" style="margin-top: 14px;">Reset Filters</button>
      </div>
    `;
    return;
  }

  container.innerHTML = filtered.map(s => {
    const isClass = s.session_type === 'class';
    const examCount = s.key_concepts ? s.key_concepts.filter(k => k.exam_flagged).length : 0;
    const taskCount = s.action_items ? s.action_items.filter(a => !a.completed).length : 0;
    const decisionsCount = s.decisions ? s.decisions.length : 0;

    return `
      <div class="session-card" onclick="navigateTo('detail', '${s.id}')">
        <div>
          <div class="card-top">
            <div style="display: flex; align-items: center; gap: 8px;">
              <span class="badge-type ${s.session_type}">${isClass ? '🎓 ' : '👥 '}${s.session_type}</span>
              <span style="color: var(--text-subtle); font-size: 11px;">•</span>
              <span style="font-size: 11px; color: var(--text-muted); font-weight: 500;">${s.subject_or_department || 'General'}</span>
            </div>
            <div class="card-meta-right">
              <span>⏱ ${s.duration_minutes || 30}m</span>
              <span>📅 ${s.date}</span>
            </div>
          </div>

          <h3 class="card-title">${s.title}</h3>
          
          <div class="card-details-line">
            <span>${isClass ? 'Instructor:' : 'Host:'} <strong style="color: var(--text-main);">${s.instructor_or_host || 'Lead'}</strong></span>
          </div>

          <div class="card-tldr">
            <strong>TL;DR:</strong> ${s.tldr || 'No summary available.'}
          </div>

          <div class="card-chips-row">
            ${isClass && examCount > 0 ? `<span class="chip-stat exam">★ ${examCount} Exam Concepts</span>` : ''}
            ${!isClass && decisionsCount > 0 ? `<span class="chip-stat decision">⚡ ${decisionsCount} Decisions</span>` : ''}
            ${taskCount > 0 ? `<span class="chip-stat task">☑ ${taskCount} Open Tasks</span>` : ''}
          </div>
        </div>

        <div class="card-footer">
          <div style="display: flex; align-items: center; gap: 8px;">
            <button onclick="event.stopPropagation(); navigateTo('test', '${s.id}');" class="nav-btn nav-btn-subtle" style="font-size: 11px; padding: 4px 8px;" title="Generate practice quiz">
              📝 Practice Test
            </button>
            <button onclick="event.stopPropagation(); navigateTo('export', '${s.id}');" class="nav-btn nav-btn-subtle" style="font-size: 11px; padding: 4px 8px;" title="Export notes">
              📄 Export
            </button>
          </div>

          <span class="card-btn-link">View Notes →</span>
        </div>
      </div>
    `;
  }).join('');
}

function resetFilters() {
  AppState.filterType = 'all';
  AppState.selectedSubject = 'All';
  AppState.searchQuery = '';
  const input = document.getElementById('navSearchInput');
  if (input) input.value = '';
  document.querySelectorAll('.tag-pill').forEach(pill => {
    pill.classList.toggle('active', pill.textContent.trim() === 'All');
  });
  document.querySelectorAll('.segmented-btn').forEach(btn => {
    btn.classList.toggle('active', btn.dataset.type === 'all');
  });
  renderDashboard();
}

// ==========================================================================
// 5. Session Detail & Notes View Controller
// ==========================================================================
function renderSessionDetail() {
  const session = AppState.sessions.find(s => s.id === AppState.activeSessionId);
  if (!session) {
    document.getElementById('detailHeading').textContent = 'No session selected';
    document.getElementById('detailTldrText').textContent = 'Upload or create a session to see structured notes.';
    document.getElementById('summaryContent').innerHTML = '<div style="padding: 24px; text-align: center; color: var(--text-muted);">No notes available. <button onclick="openUploadModal()" class="nav-btn nav-btn-primary" style="margin-left: 8px;">Upload Session</button></div>';
    document.getElementById('conceptsGrid').innerHTML = '';
    document.getElementById('actionItemsList').innerHTML = '';
    document.getElementById('transcriptDialogue').innerHTML = '';
    return;
  }

  const isClass = session.session_type === 'class';

  document.getElementById('detailTypeBadge').className = `badge-type ${session.session_type}`;
  document.getElementById('detailTypeBadge').textContent = (isClass ? '🎓 ' : '👥 ') + session.session_type;
  document.getElementById('detailSubjectBadge').textContent = session.subject_or_department || 'General';
  document.getElementById('detailDurationBadge').textContent = `⏱ ${session.duration_minutes || 30} mins`;
  document.getElementById('detailDateBadge').textContent = `📅 ${session.date}`;
  document.getElementById('detailHeading').textContent = session.title;
  document.getElementById('detailInstructor').textContent = session.instructor_or_host || 'Speaker';
  document.getElementById('detailAttendees').textContent = (session.participants || []).join(', ');

  document.getElementById('detailTldrText').textContent = session.tldr || 'Summary generated from uploaded notes.';
  const quoteContainer = document.getElementById('detailTldrQuote');
  if (session.quotable_statements && session.quotable_statements.length > 0) {
    const q = session.quotable_statements[0];
    quoteContainer.style.display = 'flex';
    quoteContainer.innerHTML = `<span>“</span><div>${q.quote} <span style="display:block; font-size: 10px; opacity: 0.8; font-style: normal; margin-top: 2px;">— ${q.speaker}</span></div>`;
  } else {
    quoteContainer.style.display = 'none';
  }

  renderSummarySection(session);
  renderKeyConceptsSection(session);

  const decisionsWrapper = document.getElementById('decisionsSectionWrapper');
  if (!isClass && session.decisions && session.decisions.length > 0) {
    decisionsWrapper.style.display = 'block';
    renderDecisionsSection(session);
  } else {
    decisionsWrapper.style.display = 'none';
  }

  renderActionItemsSection(session);
  renderOpenQuestionsSection(session);
  renderTranscriptSection(session);
}

function renderSummarySection(session) {
  const container = document.getElementById('summaryContent');
  if (!container) return;

  const summary1min = session.summary_1min || [];
  const summaryDetailed = session.summary_detailed || [];

  if (AppState.summaryMode === '1min') {
    container.innerHTML = `
      <div class="summary-bullets-card">
        <ul class="bullet-list">
          ${summary1min.map((pt, idx) => `
            <li class="bullet-item">
              <span class="bullet-num">${idx + 1}</span>
              <span>${pt}</span>
            </li>
          `).join('')}
        </ul>
      </div>
    `;
  } else {
    container.innerHTML = `
      <div style="display: flex; flex-direction: column; gap: 14px;">
        ${summaryDetailed.map(sec => `
          <div class="summary-bullets-card">
            <h4 style="font-size: 14px; font-weight: 700; color: var(--text-bright); margin-bottom: 8px;">
              ${sec.title}
            </h4>
            <p style="font-size: 13px; color: var(--text-main); line-height: 1.6;">${sec.content}</p>
            ${sec.key_takeaway ? `
              <div style="margin-top: 10px; padding: 8px 12px; background: rgba(245, 158, 11, 0.08); border-left: 3px solid var(--accent-amber); border-radius: 4px; font-size: 12px; color: #fde68a;">
                <strong>Takeaway:</strong> ${sec.key_takeaway}
              </div>
            ` : ''}
          </div>
        `).join('')}
      </div>
    `;
  }
}

function renderKeyConceptsSection(session) {
  const container = document.getElementById('conceptsGrid');
  if (!container) return;

  const keyConcepts = session.key_concepts || [];
  const concepts = AppState.examOnlyConcepts 
    ? keyConcepts.filter(k => k.exam_flagged)
    : keyConcepts;

  document.getElementById('conceptsCount').textContent = `(${concepts.length})`;

  if (concepts.length === 0) {
    container.innerHTML = '<div style="grid-column: 1 / -1; padding: 20px; text-align: center; color: var(--text-muted); font-size: 12px;">No concepts found.</div>';
    return;
  }

  container.innerHTML = concepts.map(kc => `
    <div class="concept-card ${kc.exam_flagged ? 'exam-flagged' : ''}">
      <div>
        <div class="concept-card-top">
          <span style="font-family: var(--font-mono); font-size: 10px; text-transform: uppercase; color: var(--text-subtle);">${kc.category || 'Concept'}</span>
          ${kc.exam_flagged ? '<span class="chip-stat exam">★ EXAM FLAGGED</span>' : ''}
        </div>
        <h4 class="concept-term">${kc.term}</h4>
        <p class="concept-def">${kc.definition}</p>
        ${kc.explained_simply ? `
          <div class="concept-simple">
            <strong>Plain English:</strong> ${kc.explained_simply}
          </div>
        ` : ''}
      </div>
      ${kc.example_or_formula ? `
        <div class="concept-formula">${kc.example_or_formula}</div>
      ` : ''}
    </div>
  `).join('');
}

function renderDecisionsSection(session) {
  const container = document.getElementById('decisionsList');
  if (!container || !session.decisions) return;

  container.innerHTML = session.decisions.map(d => `
    <div style="background: var(--bg-surface); border: 1px solid var(--border-subtle); border-radius: var(--radius-md); padding: 14px 16px; display: flex; flex-direction: column; gap: 6px;">
      <div style="display: flex; align-items: flex-start; justify-content: space-between; gap: 8px;">
        <div style="font-size: 14px; font-weight: 700; color: var(--text-bright);">${d.text}</div>
        ${d.timestamp ? `<span style="font-family: var(--font-mono); font-size: 10px; color: var(--text-subtle); padding: 2px 6px; background: var(--bg-canvas); border-radius: 4px;">⏱ ${d.timestamp}</span>` : ''}
      </div>
      <div style="font-size: 12px; color: var(--text-muted);">Decided by: <strong style="color: var(--text-main);">${d.made_by}</strong></div>
      ${d.rationale ? `<div style="font-size: 11px; color: var(--text-subtle); background: rgba(12, 14, 20, 0.4); padding: 6px 10px; border-radius: 4px;">Rationale: ${d.rationale}</div>` : ''}
    </div>
  `).join('');
}

function renderActionItemsSection(session) {
  const container = document.getElementById('actionItemsList');
  if (!container) return;

  const items = session.action_items || [];
  if (items.length === 0) {
    container.innerHTML = '<div style="padding: 16px; color: var(--text-muted); font-size: 12px;">No action items recorded for this session.</div>';
    return;
  }

  container.innerHTML = items.map(item => `
    <div class="checklist-item ${item.completed ? 'completed' : ''}" onclick="toggleTask('${session.id}', '${item.id}')">
      <div class="checklist-left">
        <div class="custom-checkbox">${item.completed ? '✓' : ''}</div>
        <div>
          <div class="task-text">${item.text}</div>
          <div class="task-meta">
            <span class="avatar-badge">${item.owner_avatar || (item.owner ? item.owner.substring(0, 2).toUpperCase() : 'ME')}</span>
            <span>${item.owner || 'You'}</span>
          </div>
        </div>
      </div>
      <div style="display: flex; align-items: center; gap: 8px;">
        <span class="deadline-pill ${item.deadline_status || 'normal'}">${item.deadline || 'Upcoming'}</span>
      </div>
    </div>
  `).join('');
}

function toggleTask(sessionId, itemId) {
  const session = AppState.sessions.find(s => s.id === sessionId);
  if (!session || !session.action_items) return;
  const item = session.action_items.find(a => a.id === itemId);
  if (!item) return;

  item.completed = !item.completed;
  showToast('success', item.completed ? 'Task completed' : 'Task reopened', item.text);
  renderActionItemsSection(session);
}

function renderOpenQuestionsSection(session) {
  const container = document.getElementById('openQuestionsList');
  if (!container) return;

  const questions = session.open_questions || [];
  if (questions.length === 0) {
    container.innerHTML = '<div style="padding: 16px; color: var(--text-muted); font-size: 12px;">No unresolved open questions.</div>';
    return;
  }

  container.innerHTML = questions.map(q => `
    <div style="background: var(--bg-surface); border: 1px solid var(--border-subtle); border-radius: var(--radius-md); padding: 14px 16px; display: flex; flex-direction: column; gap: 6px;">
      <div style="display: flex; align-items: flex-start; justify-content: space-between; gap: 8px;">
        <div style="font-size: 13px; font-weight: 700; color: var(--text-bright);">${q.question}</div>
        <span class="chip-stat" style="background: var(--accent-amber-subtle); color: var(--accent-amber); border: 1px solid var(--accent-amber-border);">
          ${q.status === 'partially_answered' ? 'Partially Answered' : 'Unresolved'}
        </span>
      </div>
      <div style="font-size: 11px; color: var(--text-muted);">Asked by: <strong>${q.asked_by}</strong></div>
      ${q.notes ? `<div style="font-size: 11px; color: var(--text-subtle); font-style: italic;">Context: ${q.notes}</div>` : ''}
    </div>
  `).join('');
}

function renderTranscriptSection(session) {
  const container = document.getElementById('transcriptDialogue');
  if (!container) return;

  const transcript = session.transcript || [];
  if (transcript.length === 0) {
    container.innerHTML = '<div style="padding: 16px; color: var(--text-muted); font-size: 12px;">No transcript logs available.</div>';
    return;
  }

  container.innerHTML = transcript.map(tr => `
    <div style="padding: 10px 12px; background: rgba(12, 14, 20, 0.4); border: 1px solid var(--border-subtle); border-radius: var(--radius-md);">
      <div style="display: flex; align-items: center; justify-content: space-between; margin-bottom: 4px;">
        <div style="display: flex; align-items: center; gap: 6px;">
          <span style="font-family: var(--font-mono); font-size: 10px; color: var(--accent-amber); background: var(--accent-amber-subtle); padding: 2px 6px; border-radius: 4px;">⏱ ${tr.timestamp}</span>
          <strong style="font-size: 12px; color: var(--text-bright);">${tr.speaker}</strong>
        </div>
      </div>
      <p style="font-size: 13px; color: var(--text-main); line-height: 1.5;">${tr.text}</p>
    </div>
  `).join('');
}

// ==========================================================================
// 6. [NEW] Practice Test & Quiz Generator Engine
// ==========================================================================
function generatePracticeTest(session) {
  const questions = [];
  const keyConcepts = session.key_concepts || [];

  if (keyConcepts.length > 0) {
    const c1 = keyConcepts[0];
    questions.push({
      id: 'q1',
      concept: c1.term,
      question: `What is the core definition or objective of "${c1.term}"?`,
      options: [
        c1.definition,
        "A deprecated technique with negative performance impacts.",
        "An unrelated hardware cache configuration parameter.",
        "A mechanism that resets model parameters at each epoch."
      ],
      correctIndex: 0,
      explanation: `"${c1.term}" is defined as: ${c1.definition}`,
      source: `from Key Concepts: ${c1.term}`
    });
  }

  if (keyConcepts.length > 1) {
    const c2 = keyConcepts[1];
    questions.push({
      id: 'q2',
      concept: c2.term,
      question: `In the context of this session, how is "${c2.term}" applied?`,
      options: [
        "It is disabled by default in production.",
        c2.explained_simply || c2.definition,
        "It only applies to linear algebra matrices.",
        "It is replaced by manual random guessing."
      ],
      correctIndex: 1,
      explanation: `${c2.term}: ${c2.definition}`,
      source: `from Key Concepts: ${c2.term}`
    });
  }

  if (session.action_items && session.action_items.length > 0) {
    const ai = session.action_items[0];
    questions.push({
      id: 'q3',
      concept: 'Deliverables',
      question: `Which critical deliverable was assigned during this session?`,
      options: [
        "No assignments were designated.",
        ai.text,
        "Delete all local repositories.",
        "Submit an essay on unrelated topics."
      ],
      correctIndex: 1,
      explanation: `Deliverable confirmed: "${ai.text}" assigned to ${ai.owner}.`,
      source: `from Action Items`
    });
  }

  return {
    sessionId: session.id,
    sessionTitle: session.title,
    questions,
    flashcards: keyConcepts.map(k => ({
      front: k.term,
      back: k.definition + (k.example_or_formula ? `\n\nFormula: ${k.example_or_formula}` : ''),
      category: k.category,
      exam: k.exam_flagged
    }))
  };
}

function initTestGenerator() {
  const session = AppState.sessions.find(s => s.id === AppState.activeSessionId) || AppState.sessions[0];
  
  if (!session) {
    document.getElementById('testSessionTitle').textContent = 'No session available';
    document.getElementById('testQuestionCount').textContent = '0 Questions';
    document.getElementById('testCardCount').textContent = '0 Flashcards';
    document.getElementById('quizQuestionCard').innerHTML = `
      <div style="text-align: center; padding: 48px 16px;">
        <div style="font-size: 36px; margin-bottom: 12px;">📝</div>
        <h3 style="font-size: 18px; font-weight: 700; color: var(--text-bright);">No notes to generate tests from</h3>
        <p style="font-size: 13px; color: var(--text-muted); margin-top: 6px;">Upload your first lecture or meeting notes to automatically generate practice quizzes.</p>
        <button onclick="openUploadModal()" class="nav-btn nav-btn-primary" style="margin-top: 18px;">+ Upload Session</button>
      </div>
    `;
    return;
  }

  AppState.currentQuiz = generatePracticeTest(session);
  AppState.currentQuestionIndex = 0;
  AppState.selectedOptionIndex = null;
  AppState.isQuestionSubmitted = false;
  AppState.quizScore = 0;
  AppState.isQuizCompleted = false;

  AppState.currentCardIndex = 0;
  AppState.isCardFlipped = false;

  document.getElementById('testSessionTitle').textContent = session.title;
  document.getElementById('testQuestionCount').textContent = `${AppState.currentQuiz.questions.length} Questions Generated`;
  document.getElementById('testCardCount').textContent = `${AppState.currentQuiz.flashcards.length} Flashcards Available`;

  renderActiveTestView();
}

function renderActiveTestView() {
  const quizModeView = document.getElementById('quizModeContainer');
  const flashcardModeView = document.getElementById('flashcardModeContainer');

  if (AppState.testMode === 'quiz') {
    quizModeView.style.display = 'block';
    flashcardModeView.style.display = 'none';
    renderQuizQuestion();
  } else {
    quizModeView.style.display = 'none';
    flashcardModeView.style.display = 'block';
    renderFlashcard();
  }
}

function renderQuizQuestion() {
  const quiz = AppState.currentQuiz;
  if (!quiz) return;

  const card = document.getElementById('quizQuestionCard');
  if (!card) return;

  if (quiz.questions.length === 0) {
    card.innerHTML = '<div style="text-align: center; padding: 32px; color: var(--text-muted);">No questions available for this session yet.</div>';
    return;
  }

  if (AppState.isQuizCompleted) {
    const pct = Math.round((AppState.quizScore / quiz.questions.length) * 100);
    card.innerHTML = `
      <div style="text-align: center; padding: 24px 12px;">
        <div style="font-size: 48px; margin-bottom: 12px;">${pct >= 80 ? '🏆' : pct >= 50 ? '📚' : '💡'}</div>
        <h3 style="font-size: 24px; font-weight: 800; color: var(--text-bright);">Quiz Completed!</h3>
        <p style="font-size: 14px; color: var(--text-muted); margin-top: 6px;">
          You scored <strong style="color: var(--accent-amber); font-size: 18px;">${AppState.quizScore} / ${quiz.questions.length}</strong> (${pct}%)
        </p>

        <div style="display: flex; justify-content: center; gap: 12px; margin-top: 24px;">
          <button onclick="initTestGenerator()" class="nav-btn nav-btn-primary">Retake Practice Test</button>
          <button onclick="setTestMode('flashcards')" class="nav-btn nav-btn-subtle">Review Flashcards</button>
          <button onclick="navigateTo('detail')" class="nav-btn nav-btn-subtle">Back to Notes</button>
        </div>
      </div>
    `;
    return;
  }

  const q = quiz.questions[AppState.currentQuestionIndex];
  const progressPct = ((AppState.currentQuestionIndex) / quiz.questions.length) * 100;

  card.innerHTML = `
    <div class="quiz-progress-bar">
      <div class="quiz-progress-fill" style="width: ${progressPct}%;"></div>
    </div>

    <div class="quiz-question-header">
      <span>QUESTION ${AppState.currentQuestionIndex + 1} OF ${quiz.questions.length}</span>
      <span style="color: var(--accent-amber); font-weight: 600;">TOPIC: ${q.concept}</span>
    </div>

    <div class="quiz-question-text">${q.question}</div>

    <div class="quiz-options-list">
      ${q.options.map((opt, idx) => {
        let optClass = 'quiz-option';
        if (AppState.selectedOptionIndex === idx) optClass += ' selected';
        if (AppState.isQuestionSubmitted) {
          if (idx === q.correctIndex) optClass += ' correct';
          else if (AppState.selectedOptionIndex === idx) optClass += ' incorrect';
        }

        const letters = ['A', 'B', 'C', 'D'];
        return `
          <div class="${optClass}" onclick="selectQuizOption(${idx})">
            <span class="option-indicator">${letters[idx]}</span>
            <span style="flex: 1;">${opt}</span>
            ${AppState.isQuestionSubmitted && idx === q.correctIndex ? '<span style="color: var(--status-emerald); font-weight: 700;">✓ Correct</span>' : ''}
            ${AppState.isQuestionSubmitted && AppState.selectedOptionIndex === idx && idx !== q.correctIndex ? '<span style="color: var(--status-rose); font-weight: 700;">✗ Missed</span>' : ''}
          </div>
        `;
      }).join('')}
    </div>

    ${AppState.isQuestionSubmitted ? `
      <div class="quiz-explanation-box ${AppState.selectedOptionIndex === q.correctIndex ? 'correct' : 'incorrect'}">
        <div style="font-weight: 700; color: var(--text-bright); margin-bottom: 4px;">
          ${AppState.selectedOptionIndex === q.correctIndex ? '✓ Correct Understanding!' : '⚠ Concept Review Needed'}
        </div>
        <div>${q.explanation}</div>
        <div style="margin-top: 6px; font-family: var(--font-mono); font-size: 10px; color: var(--accent-amber);">
          ${q.source}
        </div>
      </div>
    ` : ''}

    <div style="display: flex; align-items: center; justify-content: space-between; margin-top: 10px;">
      <span style="font-size: 12px; color: var(--text-subtle);">
        Score: <strong>${AppState.quizScore}</strong> correct
      </span>

      ${!AppState.isQuestionSubmitted ? `
        <button onclick="submitQuizAnswer()" ${AppState.selectedOptionIndex === null ? 'disabled' : ''} class="nav-btn nav-btn-primary" style="${AppState.selectedOptionIndex === null ? 'opacity: 0.4; cursor: not-allowed;' : ''}">
          Check Answer
        </button>
      ` : `
        <button onclick="nextQuizQuestion()" class="nav-btn nav-btn-primary">
          ${AppState.currentQuestionIndex + 1 < quiz.questions.length ? 'Next Question →' : 'View Results 🏆'}
        </button>
      `}
    </div>
  `;
}

function selectQuizOption(index) {
  if (AppState.isQuestionSubmitted) return;
  AppState.selectedOptionIndex = index;
  renderQuizQuestion();
}

function submitQuizAnswer() {
  if (AppState.selectedOptionIndex === null || AppState.isQuestionSubmitted) return;
  const q = AppState.currentQuiz.questions[AppState.currentQuestionIndex];
  AppState.isQuestionSubmitted = true;

  if (AppState.selectedOptionIndex === q.correctIndex) {
    AppState.quizScore += 1;
    showToast('success', 'Correct Answer! +1 point');
  } else {
    showToast('warning', 'Incorrect answer', 'Review the explanation below');
  }

  renderQuizQuestion();
}

function nextQuizQuestion() {
  const quiz = AppState.currentQuiz;
  if (!quiz) return;

  if (AppState.currentQuestionIndex + 1 < quiz.questions.length) {
    AppState.currentQuestionIndex += 1;
    AppState.selectedOptionIndex = null;
    AppState.isQuestionSubmitted = false;
  } else {
    AppState.isQuizCompleted = true;
  }

  renderQuizQuestion();
}

// Flashcards Controller
function renderFlashcard() {
  const quiz = AppState.currentQuiz;
  if (!quiz || !quiz.flashcards || quiz.flashcards.length === 0) return;

  const card = quiz.flashcards[AppState.currentCardIndex];
  const inner = document.getElementById('flashcardInner');
  if (!inner) return;

  inner.classList.toggle('flipped', AppState.isCardFlipped);

  document.getElementById('cardFrontCategory').textContent = (card.exam ? '★ EXAM CONCEPT • ' : '') + (card.category || 'Term');
  document.getElementById('cardFrontTerm').textContent = card.front;
  document.getElementById('cardBackDef').textContent = card.back;
  document.getElementById('cardCounter').textContent = `Card ${AppState.currentCardIndex + 1} of ${quiz.flashcards.length}`;
}

function toggleFlashcardFlip() {
  AppState.isCardFlipped = !AppState.isCardFlipped;
  const inner = document.getElementById('flashcardInner');
  if (inner) inner.classList.toggle('flipped', AppState.isCardFlipped);
}

function nextFlashcard() {
  const quiz = AppState.currentQuiz;
  if (!quiz || quiz.flashcards.length === 0) return;
  AppState.currentCardIndex = (AppState.currentCardIndex + 1) % quiz.flashcards.length;
  AppState.isCardFlipped = false;
  renderFlashcard();
}

function prevFlashcard() {
  const quiz = AppState.currentQuiz;
  if (!quiz || quiz.flashcards.length === 0) return;
  AppState.currentCardIndex = (AppState.currentCardIndex - 1 + quiz.flashcards.length) % quiz.flashcards.length;
  AppState.isCardFlipped = false;
  renderFlashcard();
}

function setTestMode(mode) {
  AppState.testMode = mode;
  document.getElementById('modeBtnQuiz').classList.toggle('active', mode === 'quiz');
  document.getElementById('modeBtnCards').classList.toggle('active', mode === 'flashcards');
  renderActiveTestView();
}

// ==========================================================================
// 7. Study Notes & Cheat Sheet Export
// ==========================================================================
function renderExportView() {
  const session = AppState.sessions.find(s => s.id === AppState.activeSessionId);
  if (!session) {
    document.getElementById('exportDocTitle').textContent = 'No session selected';
    document.getElementById('exportDocMeta').textContent = '';
    document.getElementById('exportDocTldr').textContent = 'Upload or select a session to export notes.';
    document.getElementById('exportDocConcepts').innerHTML = '';
    return;
  }

  const isClass = session.session_type === 'class';
  document.getElementById('exportDocTitle').textContent = session.title;
  document.getElementById('exportDocMeta').textContent = `${isClass ? 'Instructor:' : 'Host:'} ${session.instructor_or_host || 'Speaker'} • ${session.subject_or_department || 'General'} • ${session.duration_minutes || 30} mins`;
  document.getElementById('exportDocTldr').textContent = session.tldr;

  const conceptsContainer = document.getElementById('exportDocConcepts');
  const keyConcepts = session.key_concepts || [];
  const concepts = AppState.examOnlyConcepts ? keyConcepts.filter(k => k.exam_flagged) : keyConcepts;

  conceptsContainer.innerHTML = concepts.map(kc => `
    <div style="background: var(--bg-surface); border: 1px solid var(--border-subtle); border-radius: var(--radius-md); padding: 14px 16px;">
      <div style="display: flex; justify-content: space-between; align-items: center; margin-bottom: 6px;">
        <h4 style="font-size: 14px; font-weight: 700; color: var(--text-bright);">${kc.term}</h4>
        ${kc.exam_flagged ? '<span class="chip-stat exam" style="font-size: 9px;">EXAM</span>' : ''}
      </div>
      <p style="font-size: 12px; color: var(--text-main); line-height: 1.5;">${kc.definition}</p>
      ${kc.example_or_formula ? `<div class="concept-formula" style="margin-top: 8px;">${kc.example_or_formula}</div>` : ''}
    </div>
  `).join('');
}

function copyMarkdownExport() {
  const session = AppState.sessions.find(s => s.id === AppState.activeSessionId);
  if (!session) return;

  let md = `# ${session.title}\n\n`;
  md += `**Date:** ${session.date} | **Duration:** ${session.duration_minutes || 30} mins\n`;
  md += `**Host:** ${session.instructor_or_host || 'Lead'}\n\n`;
  md += `## TL;DR\n${session.tldr}\n\n`;
  md += `## 1-Minute Summary\n`;
  (session.summary_1min || []).forEach(pt => md += `- ${pt}\n`);
  md += `\n## Key Concepts\n`;
  (session.key_concepts || []).forEach(kc => {
    md += `### ${kc.term} ${kc.exam_flagged ? '*(Exam Flagged)*' : ''}\n${kc.definition}\n\n`;
    if (kc.example_or_formula) md += `\`\`\`\n${kc.example_or_formula}\n\`\`\`\n\n`;
  });

  navigator.clipboard.writeText(md);
  showToast('success', 'Markdown copied to clipboard!');
}

function downloadMarkdownExport() {
  const session = AppState.sessions.find(s => s.id === AppState.activeSessionId);
  if (!session) return;

  let md = `# ${session.title}\n\n${session.tldr}\n\n`;
  (session.summary_1min || []).forEach(pt => md += `- ${pt}\n`);

  const blob = new Blob([md], { type: 'text/markdown;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `${session.title.toLowerCase().replace(/[^a-z0-9]/g, '_')}_notes.md`;
  a.click();
  showToast('success', 'Downloaded Markdown file');
}

// ==========================================================================
// 8. Upload & New Session Controller
// ==========================================================================
function openUploadModal() {
  document.getElementById('uploadModal').style.display = 'flex';
  document.getElementById('uploadFormContainer').style.display = 'block';
  document.getElementById('uploadProgressContainer').style.display = 'none';
}

function closeUploadModal() {
  document.getElementById('uploadModal').style.display = 'none';
}

function startUploadProcessing() {
  const title = document.getElementById('uploadTitleInput').value.trim() || 'New Session Notes';
  const instructor = document.getElementById('uploadInstructorInput').value.trim() || 'Instructor / Speaker';
  const subject = document.getElementById('uploadSubjectInput').value.trim() || 'Academics';
  const type = document.querySelector('input[name="uploadSessionType"]:checked')?.value || 'class';

  document.getElementById('uploadFormContainer').style.display = 'none';
  document.getElementById('uploadProgressContainer').style.display = 'block';

  const stages = [
    'Uploading audio/video chunks...',
    'Transcribing speech & speaker diarization...',
    'Extracting key concepts & formulas...',
    'Generating practice test & summary notes...'
  ];

  let step = 0;
  const progressText = document.getElementById('pipelineStatusText');
  const progressBar = document.getElementById('pipelineProgressBar');

  const interval = setInterval(() => {
    step += 1;
    if (step < stages.length) {
      progressText.textContent = stages[step];
      progressBar.style.width = `${(step + 1) * 25}%`;
    } else {
      clearInterval(interval);
      
      // Create new session
      const newSession = {
        id: 'session-' + Date.now(),
        title: title,
        session_type: type,
        source_type: 'audio',
        date: new Date().toISOString().split('T')[0],
        duration_minutes: 45,
        instructor_or_host: instructor,
        participants: [instructor, 'You'],
        subject_or_department: subject,
        tldr: `Structured notes generated for "${title}". Analyzed core principles, identified action items, and drafted practice test questions.`,
        summary_1min: [
          `Key themes centered around ${title}.`,
          'Synthesized primary definitions and analytical takeaways.',
          'Assigned follow-up tasks and deadlines.'
        ],
        summary_detailed: [
          {
            title: '1. Executive Synthesis',
            content: `In-depth analysis of concepts and discussion items from ${title}.`,
            key_takeaway: 'All deliverables documented and verified.'
          }
        ],
        topics: [subject, 'Generated Notes'],
        key_concepts: [
          {
            id: 'kc-new-1',
            term: type === 'class' ? 'Core Analytical Principle' : 'Operational Objective',
            definition: 'Foundational framework introduced during the session review.',
            explained_simply: 'The main concept you need to remember.',
            exam_flagged: true,
            category: 'Core Knowledge',
            example_or_formula: type === 'class' ? 'f(x) = E[Y | X = x]' : undefined
          },
          {
            id: 'kc-new-2',
            term: 'Methodology Framework',
            definition: 'Structured approach used to evaluate outcomes and next steps.',
            category: 'Application',
            importance: 'high'
          }
        ],
        action_items: [
          {
            id: 'ai-new-1',
            text: `Review generated notes and quiz for ${title}`,
            owner: 'You',
            owner_avatar: 'YO',
            deadline: 'In 2 days',
            deadline_status: 'due_soon',
            completed: false,
            priority: 'high'
          }
        ],
        open_questions: [
          {
            id: 'oq-new-1',
            question: 'Are there additional follow-up materials required for this topic?',
            asked_by: 'You',
            status: 'unresolved'
          }
        ],
        transcript: [
          { id: 'tr-new-1', timestamp: '00:10', speaker: instructor, text: `Welcome to our session on ${title}. Let us get right into the agenda.` },
          { id: 'tr-new-2', timestamp: '15:20', speaker: 'Participant', text: 'Could we verify the deliverable timeline before we wrap up?' }
        ]
      };

      AppState.sessions.unshift(newSession);
      closeUploadModal();
      showToast('success', 'Session notes generated!', title);
      navigateTo('detail', newSession.id);
    }
  }, 750);
}

// ==========================================================================
// 9. Ask Your Notes AI Q&A Panel
// ==========================================================================
function toggleQADrawer() {
  AppState.isQADrawerOpen = !AppState.isQADrawerOpen;
  const drawer = document.getElementById('qaDrawer');
  const trigger = document.getElementById('qaTrigger');
  if (drawer) drawer.style.display = AppState.isQADrawerOpen ? 'flex' : 'none';
  if (trigger) trigger.style.display = AppState.isQADrawerOpen ? 'none' : 'flex';
}

function sendQAMessage(queryText = null) {
  const input = document.getElementById('qaInput');
  const query = queryText || input.value.trim();
  if (!query) return;

  const messagesBox = document.getElementById('qaMessages');

  // User message
  messagesBox.innerHTML += `
    <div style="align-self: flex-end; background: var(--accent-amber); color: #0c0e14; padding: 8px 12px; border-radius: 12px; font-size: 12px; font-weight: 600; max-width: 80%;">
      ${query}
    </div>
  `;
  if (!queryText) input.value = '';
  messagesBox.scrollTop = messagesBox.scrollHeight;

  // Bot response simulation
  setTimeout(() => {
    const qLower = query.toLowerCase();
    let reply = "";
    let source = "from Summary";

    const session = AppState.sessions.find(s => s.id === AppState.activeSessionId) || AppState.sessions[0];

    if (!session) {
      reply = "No session has been uploaded yet. Upload a lecture or meeting notes to ground my answers in your content!";
      source = "from System";
    } else if (qLower.includes('assignment') || qLower.includes('due') || qLower.includes('homework')) {
      const items = session.action_items || [];
      reply = items.length > 0
        ? `Active deliverables for **${session.title}**:\n` + items.map(a => `• ${a.text} (${a.owner}, due: ${a.deadline || 'soon'})`).join('\n')
        : `No pending deliverables found for ${session.title}.`;
      source = "from Action Items";
    } else if (qLower.includes('exam') || qLower.includes('midterm') || qLower.includes('formula')) {
      const examItems = (session.key_concepts || []).filter(k => k.exam_flagged);
      reply = examItems.length > 0
        ? `Exam-flagged items for this session:\n` + examItems.map(k => `• **${k.term}**: ${k.definition} (${k.example_or_formula || ''})`).join('\n')
        : `No exam-flagged items recorded for ${session.title}.`;
      source = "from Key Concepts";
    } else {
      reply = `Based on the notes for **${session.title}**:\n${session.tldr || 'Notes recorded.'}\n\nYou can also launch a practice test or review flashcards using the Test tab!`;
      source = "from Summary";
    }

    messagesBox.innerHTML += `
      <div style="align-self: flex-start; background: var(--bg-surface-elevated); border: 1px solid var(--border-subtle); color: var(--text-main); padding: 10px 12px; border-radius: 12px; font-size: 12px; max-width: 88%; line-height: 1.5; white-space: pre-line;">
        ${reply}
        <div style="margin-top: 8px; font-family: var(--font-mono); font-size: 10px; color: var(--accent-amber);">
          ✓ ${source}
        </div>
      </div>
    `;
    messagesBox.scrollTop = messagesBox.scrollHeight;
  }, 400);
}

// ==========================================================================
// 10. Event Listeners & Initialization
// ==========================================================================
document.addEventListener('DOMContentLoaded', () => {
  document.getElementById('navBrand').addEventListener('click', () => navigateTo('dashboard'));
  document.getElementById('navDashboardBtn').addEventListener('click', () => navigateTo('dashboard'));
  document.getElementById('navPracticeTestsBtn').addEventListener('click', () => navigateTo('test'));

  const searchInput = document.getElementById('navSearchInput');
  if (searchInput) {
    searchInput.addEventListener('input', (e) => {
      AppState.searchQuery = e.target.value;
      renderDashboard();
    });
  }

  document.querySelectorAll('.segmented-btn').forEach(btn => {
    btn.addEventListener('click', () => {
      document.querySelectorAll('.segmented-btn').forEach(b => b.classList.remove('active'));
      btn.classList.add('active');
      AppState.filterType = btn.dataset.type;
      renderDashboard();
    });
  });

  document.querySelectorAll('.tag-pill').forEach(pill => {
    pill.addEventListener('click', () => {
      document.querySelectorAll('.tag-pill').forEach(p => p.classList.remove('active'));
      pill.classList.add('active');
      AppState.selectedSubject = pill.textContent.trim();
      renderDashboard();
    });
  });

  const sortSelect = document.getElementById('sortSelect');
  if (sortSelect) {
    sortSelect.addEventListener('change', (e) => {
      AppState.sortOption = e.target.value;
      renderDashboard();
    });
  }

  // Flashcard keyboard controls
  window.addEventListener('keydown', (e) => {
    if (AppState.currentView === 'test' && AppState.testMode === 'flashcards') {
      if (e.code === 'Space') {
        e.preventDefault();
        toggleFlashcardFlip();
      } else if (e.code === 'ArrowRight') {
        nextFlashcard();
      } else if (e.code === 'ArrowLeft') {
        prevFlashcard();
      }
    }
  });

  // Start with clean empty dashboard
  navigateTo('dashboard');
});
