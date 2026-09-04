# 🎓 LectureLens — AI Study & Meeting Notes + Practice Test Engine

> An AI-powered web app that transforms lecture and meeting audio, video, or PDF uploads into structured, searchable notes, exam cheat sheets, and interactive practice tests. Designed with a dark, focused **study tool aesthetic** (Notion × Otter.ai).

---

## ⚡ Instant Local Deployment

LectureLens is configured to run locally across your PC and your local Wi-Fi network with **zero build steps or compilation**.

### Option 1: One-Click Windows Launcher (Easiest)
Simply double-click the included batch launcher:
📁 **`start-lecturelens.bat`**
It starts the server and opens `http://localhost:5000/` automatically in your default browser.

### Option 2: Run via Terminal
```bash
npm start
# or
node server.js
```

### Option 3: Direct File Access (100% Offline, Zero Server)
Double-click **`index.html`** in File Explorer to open the entire app directly in any web browser without needing any server running.

---

## 🌐 Live Local URLs

| Device / Access | URL | Description |
| :--- | :--- | :--- |
| **This Computer** | [http://localhost:5000/](http://localhost:5000/) | Full dashboard and study tools |
| **Phones / Tablets on Same Wi-Fi** | `http://192.168.0.101:5000/` | Access on mobile while studying |

---

## 🌟 Core Features

1. **Sessions Dashboard**:
   - Filter by All, 🎓 Classes, or 👥 Meetings.
   - Filter by subject tags (*Computer Science*, *Economics*, *Product & Engineering*).
   - Real-time search by keywords, concepts, or speakers.
   - KPI metrics (Hours recorded, Exam concepts identified, Open tasks).

2. **Session Detail / Notes View**:
   - Single scrollable page with sticky left sidebar navigation.
   - **Executive TL;DR Card**: Amber highlighted callout with speaker quotes.
   - **Summary**: Toggle between **"1-Min Takeaways"** and **"Detailed Breakdown"**.
   - **Key Concepts & Math**: Cards with definitions, plain-English translations, formulas, and **Exam Flagged** badges.
   - **Action Items**: Interactive checklist with toggleable completion states and overdue/due soon status pills.
   - **Decisions Log**: Meeting decisions with rationale and timestamps.
   - **Open Questions**: Unresolved queries and assigned follow-ups.
   - **Full Transcript**: Collapsible speech logs with speaker tags and timestamps.

3. **📝 AI Practice Test & Exam Simulator (NEW)**:
   - **🎯 Multiple Choice Quiz Mode**: Questions generated directly from lecture notes, with instant grading, green/red feedback, and explanations citing the exact lecture concept.
   - **🗂 3D Flip Flashcards Mode**: Interactive card flips with Spacebar and arrow key navigation for rapid memory retention.

4. **✨ Ask Your Notes AI Q&A**:
   - Floating chat drawer grounded in notes.
   - Prompt chips and responses with citation tags (e.g. `✓ from Key Concepts`).

5. **🖨 Study Notes & Cheat Sheet Export**:
   - Clean printable layout with `@media print` paper styling.
   - One-click Markdown copy and `.md` file download.

---

## 🛠 Tech Stack

- **HTML5 & CSS3**: Pure modern CSS using CSS Custom Properties, CSS Grid, Flexbox, and 3D perspective transforms.
- **JavaScript**: Zero-dependency vanilla ES module controller (`app.js`).
- **Server**: Zero-dependency Node.js HTTP server (`server.js`) with SPA routing fallback and local network binding.
