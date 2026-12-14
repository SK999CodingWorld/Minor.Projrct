import io
import html
from reportlab.lib.pagesizes import letter
from reportlab.platypus import SimpleDocTemplate, Paragraph, Spacer, ListFlowable, ListItem
from reportlab.lib.styles import getSampleStyleSheet, ParagraphStyle
from reportlab.lib import colors


def to_markdown(result: dict) -> str:
    """Converts the structured JSON result into a formatted Markdown string."""
    title = result.get('title', 'Session Notes')
    mode = result.get('mode', 'meeting').capitalize()
    md = f"# {title}\n\n"
    md += f"**Mode:** {mode}\n\n"
    md += f"## Executive Summary\n\n{result.get('summary', '')}\n\n"

    decisions = result.get('decisions', [])
    if decisions:
        md += "---\n\n## Key Decisions\n\n"
        for d in decisions:
            md += f"- 🎯 {d}\n"
        md += "\n"

    actions = result.get('action_items', [])
    if actions:
        md += "---\n\n## Action Items\n\n"
        for ai in actions:
            task = ai.get('task', '')
            owner = ai.get('owner') or 'Unassigned'
            deadline = ai.get('deadline') or 'No deadline'
            priority = ai.get('priority') or 'normal'
            md += f"- [ ] **{task}** (Owner: {owner} | Due: {deadline} | Priority: {priority})\n"
        md += "\n"

    questions = result.get('open_questions', [])
    if questions:
        md += "---\n\n## Open Questions\n\n"
        for question in questions:
            md += f"- {question}\n"
        md += "\n"

    notes = result.get('notes', [])
    if notes:
        md += "---\n\n## Detailed Notes\n\n"
        for section in notes:
            md += f"### {section.get('heading', 'Topic')}\n"
            for pt in section.get('points', []):
                md += f"- {pt}\n"
            md += "\n"

    key_terms = result.get('key_terms', [])
    if key_terms:
        md += "---\n\n## Key Terms & Concepts\n\n"
        for kt in key_terms:
            md += f"- **{kt.get('term', '')}**: {kt.get('definition', '')}\n"
        md += "\n"

    rev_questions = result.get('revision_questions', [])
    if rev_questions:
        md += "---\n\n## Revision & Study Questions\n\n"
        for i, q in enumerate(rev_questions, 1):
            md += f"{i}. {q}\n"
        md += "\n"

    bookmarks = result.get('bookmarks', [])
    if bookmarks:
        md += "---\n\n## Audio Bookmarks\n\n"
        for bm in bookmarks:
            ts = bm.get('timestamp', '0:00')
            note = bm.get('note', '')
            excerpt = bm.get('text', '')
            md += f"- **[{ts}]** {note}" + (f" — _{excerpt}_" if excerpt else "") + "\n"
        md += "\n"

    return md


def to_pdf(result: dict) -> bytes:
    """Generates a PDF document from the JSON result and returns it as a byte stream."""
    buffer = io.BytesIO()
    doc = SimpleDocTemplate(
        buffer,
        pagesize=letter,
        rightMargin=54,
        leftMargin=54,
        topMargin=54,
        bottomMargin=36
    )
    styles = getSampleStyleSheet()

    # Custom styles
    title_style = ParagraphStyle(
        'DocTitle',
        parent=styles['Title'],
        fontName='Helvetica-Bold',
        fontSize=20,
        leading=24,
        textColor=colors.HexColor('#1a5c3a'),
        spaceAfter=10
    )
    h2_style = ParagraphStyle(
        'DocH2',
        parent=styles['Heading2'],
        fontName='Helvetica-Bold',
        fontSize=13,
        leading=16,
        textColor=colors.HexColor('#134830'),
        spaceBefore=12,
        spaceAfter=6
    )
    h3_style = ParagraphStyle(
        'DocH3',
        parent=styles['Heading3'],
        fontName='Helvetica-Bold',
        fontSize=11,
        leading=14,
        textColor=colors.HexColor('#1f2937'),
        spaceBefore=8,
        spaceAfter=4
    )
    body_style = ParagraphStyle(
        'DocBody',
        parent=styles['Normal'],
        fontName='Helvetica',
        fontSize=10,
        leading=14,
        textColor=colors.HexColor('#374151')
    )

    flowables = []

    def safe_p(text, style):
        return Paragraph(html.escape(str(text)), style)

    # Title & Summary
    flowables.append(safe_p(result.get('title', 'Session Notes'), title_style))
    flowables.append(Spacer(1, 8))
    flowables.append(safe_p("Executive Summary", h2_style))
    flowables.append(safe_p(result.get('summary', 'No summary provided.'), body_style))
    flowables.append(Spacer(1, 10))

    # Decisions
    decisions = result.get('decisions', [])
    if decisions:
        flowables.append(safe_p("Key Decisions", h2_style))
        points = [ListItem(safe_p(d, body_style)) for d in decisions]
        flowables.append(ListFlowable(points, bulletType='bullet', leftIndent=12))
        flowables.append(Spacer(1, 8))

    # Action Items
    actions = result.get('action_items', [])
    if actions:
        flowables.append(safe_p("Action Items", h2_style))
        action_pts = []
        for a in actions:
            task = a.get('task', '')
            meta = f"Owner: {a.get('owner') or 'Unassigned'} | Due: {a.get('deadline') or 'N/A'}"
            action_pts.append(ListItem(safe_p(f"{task} ({meta})", body_style)))
        flowables.append(ListFlowable(action_pts, bulletType='bullet', leftIndent=12))
        flowables.append(Spacer(1, 8))

    questions = result.get('open_questions', [])
    if questions:
        flowables.append(safe_p("Open Questions", h2_style))
        flowables.append(ListFlowable(
            [ListItem(safe_p(question, body_style)) for question in questions],
            bulletType='bullet', leftIndent=12
        ))
        flowables.append(Spacer(1, 8))

    # Detailed Notes
    notes = result.get('notes', [])
    if notes:
        flowables.append(safe_p("Detailed Notes", h2_style))
        for section in notes:
            flowables.append(safe_p(section.get('heading', 'Topic'), h3_style))
            pts = [ListItem(safe_p(pt, body_style)) for pt in section.get('points', [])]
            if pts:
                flowables.append(ListFlowable(pts, bulletType='bullet', leftIndent=12))
            flowables.append(Spacer(1, 6))

    # Key Terms
    key_terms = result.get('key_terms', [])
    if key_terms:
        flowables.append(safe_p("Key Terms & Concepts", h2_style))
        term_pts = [ListItem(safe_p(f"{kt.get('term', '')}: {kt.get('definition', '')}", body_style)) for kt in key_terms]
        flowables.append(ListFlowable(term_pts, bulletType='bullet', leftIndent=12))
        flowables.append(Spacer(1, 8))

    # Revision Questions
    rev_questions = result.get('revision_questions', [])
    if rev_questions:
        flowables.append(safe_p("Revision & Study Questions", h2_style))
        q_pts = [ListItem(safe_p(q, body_style)) for q in rev_questions]
        flowables.append(ListFlowable(q_pts, bulletType='1', leftIndent=12))
        flowables.append(Spacer(1, 8))

    # Audio Bookmarks
    bookmarks = result.get('bookmarks', [])
    if bookmarks:
        flowables.append(safe_p("Audio Bookmarks", h2_style))
        bm_pts = [
            ListItem(safe_p(
                f"[{bm.get('timestamp', '0:00')}] {bm.get('note', '')}" + (f" ({bm.get('text', '')})" if bm.get('text') else ""),
                body_style
            ))
            for bm in bookmarks
        ]
        flowables.append(ListFlowable(bm_pts, bulletType='bullet', leftIndent=12))
        flowables.append(Spacer(1, 8))

    doc.build(flowables)
    return buffer.getvalue()
