import sys
if sys.platform == "win32":
    sys.stdout.reconfigure(encoding="utf-8", errors="replace")
    sys.stderr.reconfigure(encoding="utf-8", errors="replace")

import subprocess
from pathlib import Path

SAMPLES_DIR = Path(__file__).resolve().parent / "samples"
SAMPLES_DIR.mkdir(exist_ok=True)

MEETING_SCRIPT = (
    "Welcome everyone to the Q4 Product Engineering Sync. "
    "Let's review our launch checklist and database migration progress. "
    "After evaluating both PostgreSQL and SQLite for our local desktop distribution, "
    "we have officially decided to use SQLite in WAL mode so students require zero external database setup. "
    "For our action items this week: first, Rohan must complete the REST API rate-limiting middleware by Thursday evening, "
    "and this is high priority. "
    "Second, Ananya will finalize the PDF export styling and run cross-browser tests by Friday at 5 PM. "
    "One open question we still need to resolve next week is whether we should support multilingual audio transcription in version two."
)

CLASS_SCRIPT = (
    "Good morning class. Today's lecture covers Operating System CPU Scheduling and Process Synchronization. "
    "Let's begin by defining two foundational key terms. "
    "First, Turnaround Time is the total elapsed time from when a process is submitted to the ready queue until its execution completes. "
    "Second, Waiting Time is the cumulative time a process spends waiting in the ready queue without executing on the CPU. "
    "We classify scheduling algorithms into two categories: Non-Preemptive and Preemptive. "
    "In Non-Preemptive scheduling, such as First-Come First-Served, once the CPU is allocated to a process, "
    "it holds the CPU until it terminates or switches to a waiting state for input-output. "
    "For example, if a CPU-bound process with a burst time of 50 milliseconds arrives before three short interactive tasks of 2 milliseconds each, "
    "all short tasks suffer from the Convoy Effect. "
    "In contrast, Preemptive Round Robin assigns a fixed time quantum, such as 4 milliseconds, ensuring fair response times. "
    "For your assignment before next Wednesday, solve the Gantt chart practice problems in Chapter 5 and revise starvation and aging."
)

LONG_TRANSCRIPT_PARAGRAPH = (
    "During this phase of the seminar on Distributed Artificial Intelligence Systems, we examine how large language model agents "
    "process extended documents that exceed standard token windows. When a lecture or corporate town hall runs for sixty minutes, "
    "passing the entire raw transcript in a single prompt degrades attention recall in the middle sections, a phenomenon known as "
    "lost-in-the-middle. To overcome this, we partition the transcript into overlapping windows of two thousand five hundred words "
    "with a two-hundred-word boundary buffer. In the Map phase, each chunk is independently analyzed to extract topic headings, "
    "key definitions, decisions, and assigned action items. In the Reduce phase, the orchestrator deduplicates action items, "
    "consolidates topic notes, and synthesizes a unified executive summary. "
    "Action item: Vikram will benchmark chunk overlap latency by Monday. "
    "Decision: Standardize chunk size at 2500 words with a 200-word overlap across all long-form pipelines. "
)


def synthesize_wav(text: str, out_path: Path):
    escaped = text.replace("'", "''")
    safe_path = str(out_path).replace('/', '\\')
    ps_cmd = (
        "Add-Type -AssemblyName System.Speech; "
        "$s = New-Object System.Speech.Synthesis.SpeechSynthesizer; "
        f"$s.SetOutputToWaveFile('{safe_path}'); "
        f"$s.Speak('{escaped}'); "
        "$s.Dispose();"
    )
    subprocess.run(["powershell", "-Command", ps_cmd], check=True)


def generate_sample_pdf(out_path: Path):
    from reportlab.lib.pagesizes import letter
    from reportlab.platypus import SimpleDocTemplate, Paragraph, Spacer
    from reportlab.lib.styles import getSampleStyleSheet

    doc = SimpleDocTemplate(str(out_path), pagesize=letter)
    styles = getSampleStyleSheet()
    story = [
        Paragraph("Operating Systems — CPU Scheduling Lecture Notes", styles["Title"]),
        Spacer(1, 12),
        Paragraph(CLASS_SCRIPT, styles["Normal"]),
    ]
    doc.build(story)


def main():
    meeting_wav = SAMPLES_DIR / "1_sample_meeting.wav"
    class_wav = SAMPLES_DIR / "2_sample_class_lecture.wav"
    long_txt = SAMPLES_DIR / "3_sample_long_transcript.txt"
    sample_pdf = SAMPLES_DIR / "4_sample_lecture_notes.pdf"

    print("Generating 1_sample_meeting.wav...")
    synthesize_wav(MEETING_SCRIPT, meeting_wav)

    print("Generating 2_sample_class_lecture.wav...")
    synthesize_wav(CLASS_SCRIPT, class_wav)

    print("Generating 3_sample_long_transcript.txt (~3,600 words for Map-Reduce test)...")
    long_txt.write_text((LONG_TRANSCRIPT_PARAGRAPH + "\n\n") * 32, encoding="utf-8")

    print("Generating 4_sample_lecture_notes.pdf...")
    generate_sample_pdf(sample_pdf)

    print("✅ All 4 evaluation samples generated in /samples!")


if __name__ == "__main__":
    main()
