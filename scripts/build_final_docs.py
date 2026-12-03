#!/usr/bin/env python3
"""Build final SiteSync diagrams and DOCX artifacts from the checked-in Markdown."""

from __future__ import annotations

import re
import textwrap
from pathlib import Path

from PIL import Image, ImageDraw, ImageFont
from docx import Document
from docx.enum.section import WD_ORIENT
from docx.enum.style import WD_STYLE_TYPE
from docx.enum.table import WD_CELL_VERTICAL_ALIGNMENT, WD_TABLE_ALIGNMENT
from docx.enum.text import WD_ALIGN_PARAGRAPH
from docx.oxml import OxmlElement
from docx.oxml.ns import qn
from docx.shared import Inches, Pt, RGBColor


ROOT = Path(__file__).resolve().parents[1]
FIGURES = ROOT / "docs" / "figures"
FINAL = ROOT / "docs" / "final"
NAVY = "17365D"
BLUE = "2F75B5"
LIGHT_BLUE = "D9EAF7"
LIGHT_GRAY = "EEF1F4"
DARK = "1F2937"


def font(size: int, bold: bool = False) -> ImageFont.FreeTypeFont:
    candidates = [
        "/System/Library/Fonts/Supplemental/Arial Bold.ttf" if bold else "/System/Library/Fonts/Supplemental/Arial.ttf",
        "/System/Library/Fonts/Supplemental/Helvetica.ttc",
    ]
    for candidate in candidates:
        try:
            return ImageFont.truetype(candidate, size=size)
        except OSError:
            pass
    return ImageFont.load_default()


def wrapped(draw: ImageDraw.ImageDraw, xy: tuple[int, int], text: str, width: int, *, size: int = 30,
            fill: str = "#1F2937", bold: bool = False, spacing: int = 8) -> int:
    fnt = font(size, bold)
    approx = max(8, int(width / (size * 0.57)))
    lines = textwrap.wrap(text, approx)
    y = xy[1]
    for line in lines:
        draw.text((xy[0], y), line, font=fnt, fill=fill)
        y += size + spacing
    return y


def rounded_box(draw: ImageDraw.ImageDraw, box: tuple[int, int, int, int], title: str, body: str,
                *, fill: str, outline: str = "#2F75B5") -> None:
    draw.rounded_rectangle(box, radius=24, fill=fill, outline=outline, width=4)
    x1, y1, x2, _ = box
    wrapped(draw, (x1 + 24, y1 + 20), title, x2 - x1 - 48, size=30, bold=True, fill="#17365D")
    wrapped(draw, (x1 + 24, y1 + 68), body, x2 - x1 - 48, size=23, fill="#1F2937", spacing=6)


def arrow(draw: ImageDraw.ImageDraw, start: tuple[int, int], end: tuple[int, int], color: str = "#4B6073") -> None:
    draw.line((start, end), fill=color, width=6)
    x2, y2 = end
    x1, y1 = start
    dx, dy = x2 - x1, y2 - y1
    length = max((dx * dx + dy * dy) ** 0.5, 1)
    ux, uy = dx / length, dy / length
    px, py = -uy, ux
    tip = (x2, y2)
    left = (int(x2 - 24 * ux + 12 * px), int(y2 - 24 * uy + 12 * py))
    right = (int(x2 - 24 * ux - 12 * px), int(y2 - 24 * uy - 12 * py))
    draw.polygon([tip, left, right], fill=color)


def architecture_figure() -> None:
    img = Image.new("RGB", (2200, 1250), "white")
    d = ImageDraw.Draw(img)
    d.text((70, 45), "SiteSync Release-Candidate Architecture", font=font(48, True), fill="#17365D")
    d.text((70, 108), "Single-origin web delivery with user-scoped Supabase access", font=font(28), fill="#4B6073")

    rounded_box(d, (90, 250, 570, 620), "Browser", "React 19 SPA\nRoutes and guards\nDrawing viewer\nTickets, markups, media\nOpaque HttpOnly cookie", fill="#EAF3FA")
    rounded_box(d, (820, 215, 1390, 665), "SiteSync Web Service", "Express 4 + TypeScript\n/api and /health\nSession memory\nValidation and authorization\nPDFKit reports\nSharp thumbnails\nStatic SPA assets", fill="#E7F2FF")
    rounded_box(d, (1640, 120, 2110, 400), "Supabase Auth", "Email/password identity\nConfirmation and reset\nShort-lived user JWT", fill="#EAF7EE", outline="#4F8A5B")
    rounded_box(d, (1640, 480, 2110, 780), "PostgreSQL", "Domain tables\nRLS and grants\nTriggers and audit\nAdmin RPCs", fill="#F1ECFA", outline="#7057A3")
    rounded_box(d, (1640, 860, 2110, 1140), "Private Storage", "drawings\nmedia\ndocuments\nreports\n15-minute signed URLs", fill="#FFF2E5", outline="#C56E22")
    rounded_box(d, (610, 900, 1040, 1140), "GitHub Actions", "Tests and builds\nDaily report retention", fill="#F4F4F4", outline="#666666")
    rounded_box(d, (1120, 900, 1515, 1140), "Render", "One web service\nBuild and start\nHealth check", fill="#F4F4F4", outline="#666666")

    arrow(d, (570, 430), (820, 430))
    d.text((590, 370), "same origin\n/api + cookie", font=font(22, True), fill="#4B6073")
    arrow(d, (1390, 300), (1640, 260))
    arrow(d, (1390, 465), (1640, 610))
    arrow(d, (1390, 590), (1640, 960))
    d.text((1420, 435), "publishable key +\nuser JWT", font=font(21, True), fill="#4B6073")
    arrow(d, (825, 900), (990, 665))
    arrow(d, (1315, 900), (1210, 665))
    img.save(FIGURES / "architecture.png", optimize=True)


def workflows_figure() -> None:
    img = Image.new("RGB", (2200, 1250), "white")
    d = ImageDraw.Draw(img)
    d.text((70, 45), "Primary Role Workflows", font=font(48, True), fill="#17365D")
    d.text((70, 108), "Implemented routes and handoffs in the Sprint 3 release candidate", font=font(28), fill="#4B6073")
    lanes = [
        ("Visitor / Pending", "Sign up -> confirm email -> sign in -> Pending status", "#F7F1E5"),
        ("Admin", "Approve role -> create project -> add members -> audit log", "#F0EAF8"),
        ("Project Manager", "Sheets -> upload revision -> place/assign ticket -> review -> report", "#EAF3FA"),
        ("Contractor", "My Tasks -> progress -> comment/media -> Review", "#EAF7EE"),
    ]
    top = 200
    for i, (role, flow, color) in enumerate(lanes):
        y = top + i * 240
        d.rounded_rectangle((90, y, 2110, y + 175), radius=25, fill=color, outline="#627D98", width=3)
        d.rounded_rectangle((115, y + 25, 500, y + 150), radius=18, fill="#17365D")
        wrapped(d, (145, y + 60), role, 325, size=28, bold=True, fill="white")
        steps = [x.strip() for x in flow.split("->")]
        start_x = 550
        step_w = int((1510 - 45 * (len(steps) - 1)) / len(steps))
        for j, step in enumerate(steps):
            x1 = start_x + j * (step_w + 45)
            d.rounded_rectangle((x1, y + 35, x1 + step_w, y + 140), radius=16, fill="white", outline="#2F75B5", width=3)
            wrapped(d, (x1 + 16, y + 55), step, step_w - 32, size=20, bold=True)
            if j < len(steps) - 1:
                arrow(d, (x1 + step_w + 5, y + 87), (x1 + step_w + 40, y + 87))
    d.text((90, 1180), "Shared result: project-scoped data persists in PostgreSQL and private Storage; every role is checked by API and RLS.", font=font(25, True), fill="#17365D")
    img.save(FIGURES / "workflows.png", optimize=True)


def er_figure() -> None:
    img = Image.new("RGB", (2400, 1650), "white")
    d = ImageDraw.Draw(img)
    d.text((70, 45), "SiteSync Entity-Relationship Overview", font=font(48, True), fill="#17365D")
    d.text((70, 108), "Primary keys and selected foreign-key relationships", font=font(28), fill="#4B6073")
    boxes = {
        "roles": (80, 230, 430, 410, ["PK role_id", "name"]),
        "users": (560, 200, 980, 445, ["PK/FK user_id", "FK role_id", "email", "display_name", "is_active"]),
        "projects": (1110, 180, 1580, 450, ["PK project_id", "FK manager_id", "name", "timezone", "archived_at"]),
        "memberships": (1770, 210, 2300, 430, ["PK/FK project_id", "PK/FK user_id", "added_at"]),
        "drawings": (100, 650, 520, 900, ["PK drawing_id", "FK project_id", "sheet_number", "discipline", "title"]),
        "revisions": (680, 620, 1150, 930, ["PK revision_id", "FK drawing_id", "revision_no", "storage_key", "page_count", "uploaded_by"]),
        "tickets": (1320, 590, 1840, 980, ["PK ticket_id", "FK revision_id", "creator_id / assignee_id", "page_no / x_norm / y_norm", "title / status / due_date", "updated_at"]),
        "activity": (1970, 600, 2330, 840, ["PK activity_id", "FK ticket_id", "actor_id", "old/new status"]),
        "comments": (80, 1160, 450, 1390, ["PK comment_id", "FK ticket_id", "FK author_id", "body"]),
        "markups": (570, 1120, 1030, 1450, ["PK markup_id", "FK revision_id", "FK author_id", "page_no", "layer_name", "geometry"]),
        "media": (1160, 1140, 1560, 1440, ["PK media_id", "FK ticket_id", "uploaded_by", "storage_key", "thumbnail_key"]),
        "documents": (1680, 1120, 2050, 1435, ["PK document_id", "FK project_id", "uploaded_by", "storage_key", "size_bytes"]),
        "notifications": (2070, 1070, 2370, 1490, ["PK notification_id", "FK user_id", "project_id", "ticket_id", "kind / read_at"]),
    }
    centers: dict[str, tuple[int, int]] = {}
    for name, (x1, y1, x2, y2, fields) in boxes.items():
        d.rounded_rectangle((x1, y1, x2, y2), radius=18, fill="#F8FBFD", outline="#2F75B5", width=3)
        d.rectangle((x1, y1, x2, y1 + 54), fill="#17365D")
        d.text((x1 + 18, y1 + 12), name.upper(), font=font(25, True), fill="white")
        y = y1 + 72
        for field in fields:
            d.text((x1 + 18, y), field, font=font(19), fill="#1F2937")
            y += 34
        centers[name] = ((x1 + x2) // 2, (y1 + y2) // 2)

    relations = [
        ("roles", "users"), ("users", "projects"), ("users", "memberships"), ("projects", "memberships"),
        ("projects", "drawings"), ("drawings", "revisions"), ("revisions", "tickets"),
        ("tickets", "activity"), ("tickets", "comments"), ("revisions", "markups"),
        ("tickets", "media"), ("projects", "documents"), ("users", "notifications"),
    ]
    for a, b in relations:
        x1, y1 = centers[a]
        x2, y2 = centers[b]
        d.line((x1, y1, x2, y2), fill="#91A4B7", width=4)
    # Redraw boxes so relationship lines stay behind the entity text.
    for name, (x1, y1, x2, y2, fields) in boxes.items():
        d.rounded_rectangle((x1, y1, x2, y2), radius=18, fill="#F8FBFD", outline="#2F75B5", width=3)
        d.rectangle((x1, y1, x2, y1 + 54), fill="#17365D")
        d.text((x1 + 18, y1 + 12), name.upper(), font=font(25, True), fill="white")
        y = y1 + 72
        for field in fields:
            d.text((x1 + 18, y), field, font=font(19), fill="#1F2937")
            y += 34
    d.text((80, 1565), "Additional append-only table: security_audit (actor, action, target, detail, occurred_at). All content is protected by RLS.", font=font(23, True), fill="#17365D")
    img.save(FIGURES / "er-diagram.png", optimize=True)


def set_cell_shading(cell, color: str) -> None:
    tc_pr = cell._tc.get_or_add_tcPr()
    shd = tc_pr.find(qn("w:shd"))
    if shd is None:
        shd = OxmlElement("w:shd")
        tc_pr.append(shd)
    shd.set(qn("w:fill"), color)


def set_repeat_table_header(row) -> None:
    tr_pr = row._tr.get_or_add_trPr()
    tbl_header = OxmlElement("w:tblHeader")
    tbl_header.set(qn("w:val"), "true")
    tr_pr.append(tbl_header)


def set_cell_margins(cell, top=70, start=80, bottom=70, end=80) -> None:
    tc = cell._tc
    tc_pr = tc.get_or_add_tcPr()
    tc_mar = tc_pr.first_child_found_in("w:tcMar")
    if tc_mar is None:
        tc_mar = OxmlElement("w:tcMar")
        tc_pr.append(tc_mar)
    for tag, value in (("top", top), ("start", start), ("bottom", bottom), ("end", end)):
        node = tc_mar.find(qn(f"w:{tag}"))
        if node is None:
            node = OxmlElement(f"w:{tag}")
            tc_mar.append(node)
        node.set(qn("w:w"), str(value))
        node.set(qn("w:type"), "dxa")


def add_page_number(paragraph) -> None:
    paragraph.alignment = WD_ALIGN_PARAGRAPH.RIGHT
    run = paragraph.add_run("Page ")
    run.font.size = Pt(9)
    begin = OxmlElement("w:fldChar")
    begin.set(qn("w:fldCharType"), "begin")
    instr = OxmlElement("w:instrText")
    instr.set(qn("xml:space"), "preserve")
    instr.text = " PAGE "
    separate = OxmlElement("w:fldChar")
    separate.set(qn("w:fldCharType"), "separate")
    end = OxmlElement("w:fldChar")
    end.set(qn("w:fldCharType"), "end")
    run._r.extend([begin, instr, separate, end])


def parse_frontmatter(lines: list[str]) -> tuple[dict[str, str], list[str]]:
    if not lines or lines[0].strip() != "---":
        return {}, lines
    meta: dict[str, str] = {}
    idx = 1
    while idx < len(lines) and lines[idx].strip() != "---":
        if ":" in lines[idx]:
            key, value = lines[idx].split(":", 1)
            meta[key.strip()] = value.strip()
        idx += 1
    return meta, lines[idx + 1 :]


INLINE = re.compile(r"(\*\*.*?\*\*|`.*?`)")


def add_inline(paragraph, value: str) -> None:
    for part in INLINE.split(value):
        if not part:
            continue
        if part.startswith("**") and part.endswith("**"):
            run = paragraph.add_run(part[2:-2])
            run.bold = True
        elif part.startswith("`") and part.endswith("`"):
            run = paragraph.add_run(part[1:-1])
            run.font.name = "Aptos Mono"
            run.font.size = Pt(8.5)
            run.font.color.rgb = RGBColor(55, 65, 81)
        else:
            paragraph.add_run(part)


def style_document(doc: Document, short_title: str) -> None:
    section = doc.sections[0]
    section.orientation = WD_ORIENT.PORTRAIT
    section.page_width = Inches(8.5)
    section.page_height = Inches(11)
    section.top_margin = Inches(0.7)
    section.bottom_margin = Inches(0.65)
    section.left_margin = Inches(0.72)
    section.right_margin = Inches(0.72)

    styles = doc.styles
    normal = styles["Normal"]
    normal.font.name = "Aptos"
    normal.font.size = Pt(9.5)
    normal.font.color.rgb = RGBColor(31, 41, 55)
    normal.paragraph_format.space_after = Pt(5)
    normal.paragraph_format.line_spacing = 1.08
    for name, size, before, after in (("Title", 30, 0, 10), ("Heading 1", 18, 14, 6), ("Heading 2", 13, 10, 4), ("Heading 3", 11, 8, 3)):
        style = styles[name]
        style.font.name = "Aptos Display"
        style.font.size = Pt(size)
        style.font.bold = True
        style.font.color.rgb = RGBColor(23, 54, 93)
        style.paragraph_format.space_before = Pt(before)
        style.paragraph_format.space_after = Pt(after)
        style.paragraph_format.keep_with_next = True
    if "Figure Caption" not in styles:
        caption = styles.add_style("Figure Caption", WD_STYLE_TYPE.PARAGRAPH)
    else:
        caption = styles["Figure Caption"]
    caption.font.name = "Aptos"
    caption.font.size = Pt(8.5)
    caption.font.italic = True
    caption.font.color.rgb = RGBColor(75, 96, 115)
    caption.paragraph_format.space_after = Pt(8)

    header = section.header.paragraphs[0]
    header.text = f"SiteSync  |  {short_title}"
    header.alignment = WD_ALIGN_PARAGRAPH.RIGHT
    header.runs[0].font.size = Pt(8.5)
    header.runs[0].font.color.rgb = RGBColor(75, 96, 115)
    add_page_number(section.footer.paragraphs[0])


def add_cover(doc: Document, meta: dict[str, str]) -> None:
    p = doc.add_paragraph()
    p.alignment = WD_ALIGN_PARAGRAPH.CENTER
    p.paragraph_format.space_before = Pt(120)
    run = p.add_run(meta.get("title", "SiteSync"))
    run.bold = True
    run.font.name = "Aptos Display"
    run.font.size = Pt(38)
    run.font.color.rgb = RGBColor(23, 54, 93)
    p = doc.add_paragraph()
    p.alignment = WD_ALIGN_PARAGRAPH.CENTER
    run = p.add_run(meta.get("subtitle", "Document"))
    run.font.name = "Aptos Display"
    run.font.size = Pt(24)
    run.font.color.rgb = RGBColor(47, 117, 181)
    for key in ("version", "date", "team", "authors"):
        p = doc.add_paragraph()
        p.alignment = WD_ALIGN_PARAGRAPH.CENTER
        p.paragraph_format.space_before = Pt(10 if key == "version" else 2)
        run = p.add_run(meta.get(key, ""))
        run.font.size = Pt(11 if key != "authors" else 10)
        if key == "version":
            run.bold = True
    status = doc.add_paragraph()
    status.alignment = WD_ALIGN_PARAGRAPH.CENTER
    status.paragraph_format.space_before = Pt(70)
    run = status.add_run("Status: " + meta.get("status", "Final"))
    run.bold = True
    run.font.size = Pt(10)
    run.font.color.rgb = RGBColor(75, 96, 115)
    doc.add_page_break()


def add_table(doc: Document, rows: list[list[str]]) -> None:
    cols = max(len(row) for row in rows)
    table = doc.add_table(rows=len(rows), cols=cols)
    table.style = "Table Grid"
    table.alignment = WD_TABLE_ALIGNMENT.CENTER
    table.autofit = True
    for r_idx, row in enumerate(rows):
        for c_idx in range(cols):
            cell = table.cell(r_idx, c_idx)
            cell.vertical_alignment = WD_CELL_VERTICAL_ALIGNMENT.CENTER
            set_cell_margins(cell)
            value = row[c_idx] if c_idx < len(row) else ""
            p = cell.paragraphs[0]
            p.paragraph_format.space_after = Pt(0)
            add_inline(p, value)
            for run in p.runs:
                run.font.size = Pt(8)
                if r_idx == 0:
                    run.bold = True
                    run.font.color.rgb = RGBColor(255, 255, 255)
            set_cell_shading(cell, NAVY if r_idx == 0 else ("F7F9FB" if r_idx % 2 == 0 else "FFFFFF"))
        row_pr = table.rows[r_idx]._tr.get_or_add_trPr()
        cant_split = OxmlElement("w:cantSplit")
        row_pr.append(cant_split)
    set_repeat_table_header(table.rows[0])
    doc.add_paragraph().paragraph_format.space_after = Pt(1)


def build_docx(markdown_path: Path, output_path: Path, short_title: str) -> None:
    lines = markdown_path.read_text(encoding="utf-8").splitlines()
    meta, lines = parse_frontmatter(lines)
    doc = Document()
    style_document(doc, short_title)
    add_cover(doc, meta)
    figure_number = 0
    idx = 0
    while idx < len(lines):
        line = lines[idx].rstrip()
        stripped = line.strip()
        if not stripped:
            idx += 1
            continue
        if stripped.startswith("|") and idx + 1 < len(lines) and re.match(r"^\s*\|?\s*:?-+", lines[idx + 1]):
            raw_rows = []
            while idx < len(lines) and lines[idx].strip().startswith("|"):
                raw_rows.append([cell.strip() for cell in lines[idx].strip().strip("|").split("|")])
                idx += 1
            data_rows = [raw_rows[0]] + raw_rows[2:]
            add_table(doc, data_rows)
            continue
        image_match = re.match(r"!\[(.*?)\]\((.*?)\)", stripped)
        if image_match:
            figure_number += 1
            image_path = (markdown_path.parent / image_match.group(2)).resolve()
            p = doc.add_paragraph()
            p.alignment = WD_ALIGN_PARAGRAPH.CENTER
            p.paragraph_format.keep_with_next = True
            p.add_run().add_picture(str(image_path), width=Inches(6.75))
            caption = doc.add_paragraph(style="Figure Caption")
            caption.alignment = WD_ALIGN_PARAGRAPH.CENTER
            caption.add_run(f"Figure {figure_number}. {image_match.group(1)}")
            idx += 1
            continue
        if stripped.startswith("# "):
            doc.add_heading(stripped[2:], level=1)
            idx += 1
            continue
        if stripped.startswith("## "):
            doc.add_heading(stripped[3:], level=2)
            idx += 1
            continue
        if stripped.startswith("### "):
            doc.add_heading(stripped[4:], level=3)
            idx += 1
            continue
        if stripped.startswith("- "):
            p = doc.add_paragraph(style="List Bullet")
            add_inline(p, stripped[2:])
            idx += 1
            continue
        if re.match(r"^\d+\.\s+", stripped):
            p = doc.add_paragraph(style="List Number")
            add_inline(p, re.sub(r"^\d+\.\s+", "", stripped))
            idx += 1
            continue
        if stripped == "---":
            idx += 1
            continue

        paragraph_lines = [stripped]
        idx += 1
        while idx < len(lines):
            nxt = lines[idx].strip()
            if not nxt or nxt.startswith(("#", "- ", "|", "![")) or re.match(r"^\d+\.\s+", nxt):
                break
            paragraph_lines.append(nxt)
            idx += 1
        p = doc.add_paragraph()
        add_inline(p, " ".join(paragraph_lines))

    doc.core_properties.title = f"{meta.get('title', 'SiteSync')} - {meta.get('subtitle', short_title)}"
    doc.core_properties.subject = "CMSC 447 Sprint 3 final documentation"
    doc.core_properties.author = meta.get("authors", "CMSC 447 Team 10")
    output_path.parent.mkdir(parents=True, exist_ok=True)
    doc.save(output_path)


def main() -> None:
    FIGURES.mkdir(parents=True, exist_ok=True)
    FINAL.mkdir(parents=True, exist_ok=True)
    architecture_figure()
    workflows_figure()
    er_figure()
    build_docx(ROOT / "docs" / "SRS-V3.md", FINAL / "SiteSync_SRS_Version_3.docx", "SRS Version 3")
    build_docx(ROOT / "docs" / "SDD-FINAL.md", FINAL / "SiteSync_SDD_Final.docx", "System Design Document")


if __name__ == "__main__":
    main()
