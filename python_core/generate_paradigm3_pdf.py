from __future__ import annotations

import hashlib
import os
import sys
from pathlib import Path
from typing import Any, Dict, List, Sequence, Tuple

PAGE_W = 612.0
PAGE_H = 792.0
MARGIN_L = 42.0
MARGIN_R = 42.0
CONTENT_W = PAGE_W - MARGIN_L - MARGIN_R
MIN_BODY_Y = 56.0


def _esc_pdf(text: str) -> str:
    for ch in text:
        if ord(ch) > 127 or ord(ch) < 32:
            raise ValueError(f"Non-ASCII or control char in PDF string: {repr(ch)}")
    return text.replace("\\", "\\\\").replace("(", "\\(").replace(")", "\\)")


def _wrap_ascii(text: str, max_chars: int) -> List[str]:
    words = text.split()
    lines: List[str] = []
    cur = ""
    for w in words:
        candidate = w if not cur else f"{cur} {w}"
        if len(candidate) <= max_chars:
            cur = candidate
        else:
            if cur:
                lines.append(cur)
            cur = w
    if cur:
        lines.append(cur)
    return lines


def _build_pdf_document(stream_bytes: bytes) -> bytes:
    header = b"%PDF-1.4\n"
    objs: List[bytes] = [
        b"1 0 obj\n<< /Type /Catalog /Pages 2 0 R >>\nendobj\n",
        b"2 0 obj\n<< /Type /Pages /Kids [3 0 R] /Count 1 >>\nendobj\n",
        (
            b"3 0 obj\n<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] "
            b"/Resources << /Font << /F1 4 0 R /F2 5 0 R >> >> /Contents 6 0 R >>\nendobj\n"
        ),
        b"4 0 obj\n<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>\nendobj\n",
        b"5 0 obj\n<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold /Encoding /WinAnsiEncoding >>\nendobj\n",
        (
            f"6 0 obj\n<< /Length {len(stream_bytes)} >>\nstream\n".encode("ascii")
            + stream_bytes
            + b"\nendstream\nendobj\n"
        ),
    ]
    out = bytearray(header)
    offsets: List[int] = [0]
    for obj in objs:
        offsets.append(len(out))
        out.extend(obj)
    xref_pos = len(out)
    out.extend(f"xref\n0 {len(objs) + 1}\n".encode("ascii"))
    out.extend(b"0000000000 65535 f \n")
    for off in offsets[1:]:
        out.extend(f"{off:010d} 00000 n \n".encode("ascii"))
    out.extend(
        (
            f"trailer\n<< /Size {len(objs) + 1} /Root 1 0 R >>\n"
            f"startxref\n{xref_pos}\n%%EOF\n"
        ).encode("ascii")
    )
    pdf_bytes = bytes(out)
    if any(b > 127 for b in pdf_bytes):
        raise ValueError("Generated PDF contains non-ASCII bytes")
    return pdf_bytes


def render_paradigm3_proposal_pdf_bytes() -> Tuple[bytes, Dict[str, Any]]:
    ops: List[str] = []

    def rect_fill(x: float, y: float, w: float, h: float, rgb: Tuple[float, float, float]) -> None:
        r, g, b = rgb
        ops.append(f"{r:.3f} {g:.3f} {b:.3f} rg {x:.1f} {y:.1f} {w:.1f} {h:.1f} re f")

    def rect_stroke(x: float, y: float, w: float, h: float, rgb: Tuple[float, float, float], lw: float = 0.7) -> None:
        r, g, b = rgb
        ops.append(f"{lw:.2f} w {r:.3f} {g:.3f} {b:.3f} RG {x:.1f} {y:.1f} {w:.1f} {h:.1f} re S")

    def line(x1: float, y1: float, x2: float, y2: float, rgb: Tuple[float, float, float], lw: float = 0.7) -> None:
        r, g, b = rgb
        ops.append(f"{lw:.2f} w {r:.3f} {g:.3f} {b:.3f} RG {x1:.1f} {y1:.1f} m {x2:.1f} {y2:.1f} l S")

    def text(x: float, y: float, s: str, font: str = "F1", size: float = 8.6, rgb: Tuple[float, float, float] = (0.09, 0.13, 0.21)) -> None:
        r, g, b = rgb
        ops.append(f"BT /{font} {size:.1f} Tf {r:.3f} {g:.3f} {b:.3f} rg {x:.1f} {y:.1f} Td ({_esc_pdf(s)}) Tj ET")

    navy = (0.078, 0.153, 0.306)
    teal = (0.059, 0.463, 0.431)
    slate = (0.278, 0.333, 0.412)
    ink = (0.067, 0.094, 0.153)
    card_bg = (0.969, 0.980, 0.992)
    border = (0.796, 0.835, 0.882)
    white = (1.0, 1.0, 1.0)
    light_blue = (0.816, 0.878, 0.953)

    # Top Navy Banner (y = 708..768)
    rect_fill(MARGIN_L, 706.0, CONTENT_W, 62.0, navy)
    text(MARGIN_L + 14.0, 747.0, "CentaurDecomp-MCP: 4-Bucket Eval Decomposition & Centaur Lift Engine", "F2", 12.6, white)
    text(MARGIN_L + 14.0, 731.0, "Grant Proposal for Paradigm 3 Research Grants (hi@paradigm3.org)  |  $30,000 USD / 6 Months ($15k Phase-1 Opt)", "F1", 8.4, light_blue)
    text(MARGIN_L + 14.0, 717.0, "PI: Nguyen Quang Huy (Independent, Vietnam)  |  duongynhi000005@gmail.com  |  MIT Code: centaurdecomp-mcp.pages.dev", "F1", 8.0, light_blue)

    # 4 KPI Cards (y = 656..696)
    card_gap = 8.0
    card_w = (CONTENT_W - 3.0 * card_gap) / 4.0
    kpis = [
        ("$30,000 / 6m", "Vietnam-COL unit rates", "$15k 3m Phase-1 option"),
        ("4-BUCKET MATH", "A_raw = C + M + S + O", "+ regression incidence"),
        ("3-ARM CENTAUR", "Solo vs Auto vs Centaur", "Synergy, t-test, Hedges g"),
        ("14 AST RULES", "CD-01..CD-14 + SARIF", "5 live stateless MCP tools"),
    ]
    for i, (k_top, k_mid, k_bot) in enumerate(kpis):
        cx = MARGIN_L + i * (card_w + card_gap)
        rect_fill(cx, 654.0, card_w, 42.0, card_bg)
        rect_stroke(cx, 654.0, card_w, 42.0, border, 0.7)
        text(cx + 8.0, 682.0, k_top, "F2", 9.4, navy)
        text(cx + 8.0, 670.5, k_mid, "F1", 7.6, ink)
        text(cx + 8.0, 660.0, k_bot, "F1", 7.3, slate)

    y = 638.0

    def section_heading(title: str) -> None:
        nonlocal y
        text(MARGIN_L, y, title, "F2", 9.6, navy)
        line(MARGIN_L, y - 3.0, MARGIN_L + CONTENT_W, y - 3.0, teal, 0.9)
        y -= 14.5

    def paragraph(body: str, max_chars: int = 114, size: float = 8.6, step: float = 11.4, indent: float = 0.0) -> None:
        nonlocal y
        for ln in _wrap_ascii(body, max_chars):
            text(MARGIN_L + indent, y, ln, "F1", size, ink)
            y -= step

    def bullet(prefix: str, body: str, max_chars: int = 110) -> None:
        nonlocal y
        wrapped = _wrap_ascii(f"{prefix} {body}", max_chars)
        for idx, ln in enumerate(wrapped):
            marker = "- " if idx == 0 else "  "
            text(MARGIN_L + 4.0, y, marker + ln, "F1", 8.5, ink)
            y -= 11.2

    # Section 1: Problem & Fit to Paradigm 3 /research/fund
    section_heading("1. Problem Statement & Direct Alignment with Paradigm 3 (/research/fund)")
    paragraph(
        "Aggregate benchmark scores conflate harness leakage, verbatim recall, and genuine generalization, while autonomous "
        "agent benchmarks ignore whether interactive human-AI ('centaur') tools outperform set-and-forget automation once "
        "verification and rework friction are priced in. CentaurDecomp-MCP delivers an open MIT statistical and static-audit "
        "workbench directly targeting three Paradigm 3 funding priorities: (a) decomposing benchmark gains into Cheating, "
        "Memorization, Shallow Generalization, and OOD Generalization; (b) standardized 3-arm Centaur Evals; and "
        "(c) tracking how the generalization gap and stratum-level regressions evolve across successive model releases."
    )
    y -= 3.5

    # Section 2: Working v1.0.0 Artifact & Formal Mathematical Core
    section_heading("2. Working v1.0.0 Open Engine (MIT, Zero External Deps, Dual Python + Web-Standard JS)")
    bullet(
        "4-Bucket Exact Telescoping & Regression Engine:",
        "Enforces A_raw = C(raw-clean) + M(clean-paraphrase) + S(paraphrase-ood) + O(ood) with |err| < 1e-12, spurious gain "
        "share (C+M)/A_raw, OOD retention ratio, and paired M0->M1 stratum regression incidence rate & median drop."
    )
    bullet(
        "3-Arm Centaur Lift & Marginal Product Engine:",
        "Compares Human Solo (H), Set-and-Forget AI (A), and Interactive Centaur (C) via Synergy Index q_C - max(q_H, q_A), "
        "exact Student-t p-value & 95% CI (regularized incomplete beta), Hedges' g, OLS skill-equalization slope "
        "(novice compression vs expert amplification), and friction-adjusted Quality-Adjusted Throughput (QAT) & net utility."
    )
    bullet(
        "14-Rule Centaur Protocol Confounder Verifier (CD-01..CD-14 + SARIF 2.1.0):",
        "Python ast.NodeVisitor + string-aware JS engine catching missing control arms, unrandomized order effects, "
        "unblinded graders, post-hoc survivor filtering, missing rework telemetry, unseeded RNG, and unsafe exec/eval."
    )
    y -= 3.5

    # Section 3: 6-Month Deliverables, Milestones & Unit-Rate Budget
    section_heading("3. Six-Month Deliverables, Milestones & Vietnam-COL Unit-Rate Budget ($30,000 USD)")

    # Compact Budget Table
    cols = [MARGIN_L, MARGIN_L + 160.0, MARGIN_L + 425.0, MARGIN_L + CONTENT_W]
    row_h = 14.0
    table_top = y + 3.0
    rect_fill(MARGIN_L, table_top - row_h, CONTENT_W, row_h, navy)
    text(cols[0] + 5.0, table_top - 10.2, "Budget Line Item", "F2", 7.8, white)
    text(cols[1] + 5.0, table_top - 10.2, "Transparent Unit Basis & Scope ($0 Upfront, $0 Overhead)", "F2", 7.8, white)
    text(cols[2] + 8.0, table_top - 10.2, "Amount (USD)", "F2", 7.8, white)

    rows = [
        ("PI Researcher Labor (M1-M6)", "Nguyen Quang Huy: 720 hrs @ $25/hr (Vietnam COL independent rate)", "$18,000"),
        ("Blinded Human-Centaur Pilots", "30 participants x 3 tasks + double-blind rubric grading stipends", "$6,000"),
        ("API Eval & Perturbation Compute", "Matched raw/clean/paraphrase/OOD + autonomous vs centaur runs", "$4,000"),
        ("Open Replication & CI Hosting", "Public dataset mirrors, FORRT-style replication bundle, CF Pages", "$2,000"),
        ("TOTAL (6 Months Full / Phase-1)", "Modular 3-month Phase-1 option available at $15,000 USD", "$30,000"),
    ]
    cur_y = table_top - row_h
    for idx, (c0, c1, c2) in enumerate(rows):
        cur_y -= row_h
        bg = card_bg if idx % 2 == 0 else white
        if idx == len(rows) - 1:
            bg = (0.910, 0.945, 0.976)
        rect_fill(MARGIN_L, cur_y, CONTENT_W, row_h, bg)
        rect_stroke(MARGIN_L, cur_y, CONTENT_W, row_h, border, 0.5)
        fnt = "F2" if idx == len(rows) - 1 else "F1"
        text(cols[0] + 5.0, cur_y + 4.0, c0, fnt, 7.6, ink)
        text(cols[1] + 5.0, cur_y + 4.0, c1, fnt, 7.5, ink)
        text(cols[2] + 22.0, cur_y + 4.0, c2, fnt, 7.7, navy if idx == len(rows) - 1 else ink)

    y = cur_y - 12.5
    bullet(
        "M1-M2 ($10k, Phase-1 core):",
        "Open 4-bucket perturbation suite across 3 public coding/reasoning benchmarks + model-pair regression tracker."
    )
    bullet(
        "M3-M4 ($10k):",
        "Pre-registered 3-arm blinded Centaur pilot (n=30, Latin-square counterbalanced, full rework & auth friction logs)."
    )
    bullet(
        "M5-M6 ($10k):",
        "Open replication package, negative-result audit report, and live stateless MCP reference server for external labs."
    )
    y -= 2.5

    # Section 4: Pre-Registered Falsification Criteria & Honest Scope
    section_heading("4. Pre-Registered Quantitative Falsification Rules (P3-F1..P3-F3) & Honest Scope")
    bullet(
        "P3-F1 (Decomposition Stability):",
        "If 4-bucket OOD retention rank correlation across two independent paraphrase generators falls below rho = 0.85, "
        "publish the instability finding and halt expansion into downstream benchmarks."
    )
    bullet(
        "P3-F2 (Confounder Detector Recall):",
        "If CD-01..CD-14 achieves < 95% recall or > 5% false-positive rate on 40 blinded real-world evaluation harnesses, "
        "revise the AST rules before releasing v2.0."
    )
    bullet(
        "P3-F3 (Centaur Power & Neutrality):",
        "All 3-arm pilot hypotheses (including null or negative centaur synergy where friction > lift) will be published in full "
        "with paired Student-t CIs and raw anonymized logs, preventing publication bias."
    )

    if y < MIN_BODY_Y:
        raise ValueError(f"PDF layout overflow: final body y={y:.1f} < MIN_BODY_Y={MIN_BODY_Y}")

    # Hairline Footer (y = 26..42)
    line(MARGIN_L, 42.0, MARGIN_L + CONTENT_W, 42.0, border, 0.6)
    text(
        MARGIN_L,
        31.5,
        "Honest Pre-Grant Provenance: v1.0.0 engines are verified strictly on 5 deterministic synthetic calibration fixtures (CD-FIX-01..05).",
        "F1",
        7.3,
        slate,
    )
    text(
        MARGIN_L,
        22.5,
        "Zero live human-subject or frontier LLM rollout numbers are claimed prior to funding.  |  github.com/duongynhi000006-tech/centaurdecomp-mcp",
        "F1",
        7.3,
        slate,
    )

    stream_str = "\n".join(ops)
    stream_bytes = stream_str.encode("ascii")
    pdf_bytes = _build_pdf_document(stream_bytes)
    meta = {
        "pages": 1,
        "bytes": len(pdf_bytes),
        "final_body_y": round(y, 2),
        "min_body_y": MIN_BODY_Y,
        "non_ascii_bytes": sum(1 for b in pdf_bytes if b > 127),
        "sha256": hashlib.sha256(pdf_bytes).hexdigest(),
    }
    return pdf_bytes, meta


def main(argv: Sequence[str]) -> int:
    stage_root = Path(__file__).resolve().parent.parent
    out_path = stage_root / "public" / "CentaurDecomp_MCP_Paradigm3_1Page_Proposal.pdf"
    if len(argv) >= 2 and argv[1] == "--check":
        pdf_bytes, meta = render_paradigm3_proposal_pdf_bytes()
        if not out_path.is_file():
            sys.stderr.write(f"MISSING_PDF:{out_path}\n")
            return 2
        disk_bytes = out_path.read_bytes()
        if disk_bytes != pdf_bytes:
            sys.stderr.write("PDF_DRIFT_DETECTED\n")
            return 2
        sys.stdout.write(f"PDF_CHECK_OK bytes={meta['bytes']} sha256={meta['sha256']} final_y={meta['final_body_y']}\n")
        return 0

    pdf_bytes, meta = render_paradigm3_proposal_pdf_bytes()
    out_path.parent.mkdir(parents=True, exist_ok=True)
    tmp_path = out_path.with_suffix(".pdf.tmp")
    tmp_path.write_bytes(pdf_bytes)
    os.replace(tmp_path, out_path)
    sys.stdout.write(f"PDF_WRITTEN path={out_path} bytes={meta['bytes']} sha256={meta['sha256']} final_y={meta['final_body_y']}\n")
    return 0


if __name__ == "__main__":
    raise SystemExit(main(sys.argv))
