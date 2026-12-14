const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

class Element {
    constructor(tag = 'div') {
        this.tag = tag; this.children = []; this.textContent = '';
        this.style = {}; this.disabled = false; this.handlers = {};
        this.classList = { add() {} };
    }
    append(...children) { this.children.push(...children); }
    replaceChildren(...children) { this.children = children; }
    setAttribute() {}
    focus() {}
    scrollIntoView() {}
    addEventListener(event, handler) { this.handlers[event] = handler; }
    querySelectorAll(tag) {
        return this.children.flatMap(child => [
            ...(child.tag === tag ? [child] : []), ...child.querySelectorAll(tag)
        ]);
    }
}

const nodes = new Map();
const document = {
    createElement: tag => new Element(tag),
    getElementById: id => {
        if (!nodes.has(id)) nodes.set(id, new Element());
        return nodes.get(id);
    }
};
const context = vm.createContext({ document });
const source = fs.readFileSync(path.join(__dirname, '../frontend/quiz.js'), 'utf8');
vm.runInContext(source, context);
const evaluate = code => vm.runInContext(code, context);
evaluate(`studyQuiz = {
    questions: [
        { question: '<em>Literal question</em>', options: ['A', 'B', 'C', 'D'], correct_index: 1, explanation: 'B is correct.' },
        { question: 'Second question', options: ['A', 'B', 'C', 'D'], correct_index: 2, explanation: 'C is correct.' }
    ], index: 0, answers: []
}; renderQuizQuestion();`);
const stage = document.getElementById('quiz-stage');
assert.equal(stage.children[1].textContent, '<em>Literal question</em>');
assert.equal(stage.querySelectorAll('button').length, 4);
evaluate('answerQuizQuestion(1); answerQuizQuestion(0);');
assert.equal(evaluate('studyQuiz.answers[0]'), 1, 'An answer cannot be changed after feedback');
assert.ok(stage.querySelectorAll('button').slice(0, 4).every(button => button.disabled));
stage.querySelectorAll('button').at(-1).handlers.click();
assert.equal(evaluate('studyQuiz.index'), 1);
evaluate('answerQuizQuestion(0);');
stage.querySelectorAll('button').at(-1).handlers.click();
assert.match(stage.children[0].textContent, /1 out of 2 \(50%\)/);
assert.equal(stage.children.filter(child => child.tag === 'details').length, 2);
stage.querySelectorAll('button').at(-1).handlers.click();
assert.equal(evaluate('studyQuiz.index'), 0);
assert.equal(evaluate('studyQuiz.answers.length'), 0);

const html = fs.readFileSync(path.join(__dirname, '../frontend/index.html'), 'utf8');
for (const match of html.matchAll(/<script\b[^>]*>([\s\S]*?)<\/script>/gi)) {
    new vm.Script(match[1]);
}
const escaping = html.slice(html.indexOf('        function escapeHtml('), html.indexOf('        function renderMeetingResults('));
vm.runInContext(escaping, context);
assert.equal(evaluate(`escapeHtml('<b>"A" & B</b>')`), '&lt;b&gt;&quot;A&quot; &amp; B&lt;/b&gt;');
console.log('Passed quiz navigation, locked answers, feedback, scoring, review, retry, safe text rendering, and frontend syntax checks.');

// Exercise the source-derived flashcard flow without a browser or AI calls.
const workspace = fs.readFileSync(path.join(__dirname, '../frontend/workspace.js'), 'utf8');
new vm.Script(workspace);
document.querySelectorAll = () => [];
document.querySelector = () => document.getElementById('flashcard-stage').querySelectorAll('button')[0];
vm.runInContext(workspace.replace(/initializeStudyWorkspace\(\);\s*initializeLocalMedia\(\);/, ''), context);
evaluate(`updateStudyMaterials({title: 'Lecture', key_terms: [
    {term: '<b>Round Robin</b>', definition: 'Processes receive a time slice.'},
    {term: 'FCFS', definition: 'First come, first served.'}
]}); openStudyTab('cards');`);
const cards = document.getElementById('flashcard-stage');
assert.equal(document.getElementById('study-card-count').textContent, '2');
assert.equal(cards.querySelectorAll('button')[0].children[1].textContent, '<b>Round Robin</b>');
cards.querySelectorAll('button')[0].handlers.click();
assert.equal(cards.querySelectorAll('button')[0].children[1].textContent, 'Processes receive a time slice.');
cards.querySelectorAll('button').at(-1).handlers.click();
assert.equal(evaluate('activeFlashcard'), 1);
assert.equal(evaluate('flashcardBack'), false);
assert.equal(cards.querySelectorAll('button').at(-1).disabled, true);
evaluate("updateStudyMaterials({title:'New source',key_terms:[]}); openStudyTab('cards');");
assert.match(cards.children[0].textContent, /Create document notes first/);
assert.equal(document.getElementById('source-context-label').textContent, 'New source');
console.log('Passed source-derived flashcard reveal, navigation, boundaries, safe text, and source reset checks.');

// The reader shows source content as literal text and clears it when the source changes.
evaluate(`setSourceText('<b>Source text</b>', 'Lecture notes')`);
const reader = document.getElementById('source-reader-stage');
assert.equal(reader.children[0].children[2].textContent, '<b>Source text</b>');
assert.equal(document.getElementById('reader-source-name').textContent, 'Lecture notes');
assert.equal(document.getElementById('reader-pdf-button').disabled, true);
evaluate(`readerSource.url = 'blob:fixture'; readerSource.mode = 'pdf'; renderSourceReader()`);
assert.equal(reader.children[0].tag, 'iframe');
assert.equal(reader.children[0].src, 'blob:fixture');
assert.equal(document.getElementById('reader-pdf-button').disabled, false);
context.URL = { revokeObjectURL(url) { assert.equal(url, 'blob:fixture'); } };
evaluate('resetReaderSource()');
assert.equal(reader.children[0].tag, 'article');
assert.equal(document.getElementById('reader-source-name').textContent, 'Your source document');
console.log('Passed source text, PDF preview, and source reset checks.');

const transcript = document.getElementById('media-transcript-text');
context.player = { currentTime: 0, paused: true };
const rows = evaluate(`renderTranscriptRows(document.getElementById('media-transcript-text'), 'fallback', [
    {start: 0, end: 4, text: 'First line'}, {start: 61, end: 65, text: '<b>Second line</b>'}
], player)`);
assert.equal(rows[1].row.children[0].textContent, '1:01');
assert.equal(rows[1].row.children[1].textContent, '<b>Second line</b>');
rows[1].row.handlers.click();
assert.equal(context.player.currentTime, 61);
evaluate(`renderTranscriptRows(document.getElementById('media-transcript-text'), 'Untimed source')`);
assert.equal(transcript.textContent, 'Untimed source');
evaluate(`renderMeetingKeyPoints({decisions:['Use the library'],action_items:[{task:'Email attendees',owner:'Meera',deadline:'Thursday'}]})`);
assert.equal(document.getElementById('meeting-key-points-list').children[1].children[1].textContent, 'Email attendees · Owner: Meera · Due: Thursday');
console.log('Passed transcript seeking, plain-text fallback, and summary highlight checks.');
