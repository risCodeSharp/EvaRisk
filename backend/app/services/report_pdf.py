"""Cached HTML-to-PDF renderer for AI Business Validation Reports (Phase 12)."""
from __future__ import annotations

import html
import json
import os
import shutil
import subprocess
import tempfile
from pathlib import Path
from typing import Any, Optional

from app.config import UPLOAD_DIR
from app.models import AiReport
from app.services.standout import format_inr

_BROWSER_CANDIDATES = [
    r"C:\Program Files\Google\Chrome\Application\chrome.exe",
    r"C:\Program Files (x86)\Google\Chrome\Application\chrome.exe",
    r"C:\Program Files (x86)\Microsoft\Edge\Application\msedge.exe",
    r"C:\Program Files\Microsoft\Edge\Application\msedge.exe",
]


def _find_headless_browser() -> Optional[str]:
    if os.getenv("DISABLE_BROWSER_PDF", "").lower() in ("1", "true", "yes"):
        return None
    for candidate in _BROWSER_CANDIDATES:
        if os.path.isfile(candidate):
            return candidate
    for cmd in ("google-chrome", "chromium", "chromium-browser", "msedge", "chrome"):
        found = shutil.which(cmd)
        if found:
            return found
    return None


def _esc(val: Any) -> str:
    return html.escape(str(val if val is not None else ""))


def _verdict_colors(label: str) -> tuple[str, str, str]:
    low = (label or "").lower()
    if low == "go":
        return "#DCFCE7", "#166534", "#16A34A"
    if "conditional" in low:
        return "#FEF3C7", "#92400E", "#D97706"
    return "#FEE2E2", "#991B1B", "#DC2626"


def _render_dimensions_svg(dimensions: list[dict[str, Any]]) -> str:
    if not dimensions:
        return ""
    rows_svg: list[str] = []
    bar_max_w = 155
    y = 10
    for d in dimensions[:6]:
        name = _esc(str(d.get("name", "")).capitalize())
        val = float(d.get("value") or 0)
        w = max(4.0, min(bar_max_w, (val / 100.0) * bar_max_w))
        wt = int(round(float(d.get("weight") or 0) * 100))
        fill = "#DC2626" if val >= 65 else ("#EF4444" if val >= 45 else "#991B1B")
        rows_svg.append(
            f'<text x="0" y="{y + 11}" font-size="10.5" fill="#171717" font-weight="600">{name} ({wt}%)</text>'
            f'<rect x="128" y="{y + 2}" width="{bar_max_w}" height="10" rx="5" fill="#F3F4F6"/>'
            f'<rect x="128" y="{y + 2}" width="{w:.1f}" height="10" rx="5" fill="{fill}"/>'
            f'<text x="{128 + bar_max_w + 8}" y="{y + 11}" font-size="10.5" fill="#171717" font-weight="600">{val:.0f}/100</text>'
        )
        y += 22
    h = y + 4
    return f'<svg viewBox="0 0 340 {h}" style="display:block;width:100%;height:auto;" xmlns="http://www.w3.org/2000/svg">{"".join(rows_svg)}</svg>'


def _render_sensitivity_svg(
    sensitivity: list[dict[str, Any]],
    budget_cap: Optional[float] = None,
) -> str:
    valid = [s for s in sensitivity if s.get("cash_needed") is not None]
    if not valid:
        return ""
    max_cash = max([float(s["cash_needed"]) for s in valid] + [float(budget_cap or 0), 1.0])
    rows_svg: list[str] = []
    bar_x = 178
    bar_max_w = 270
    y = 10
    if budget_cap and budget_cap > 0:
        bx = bar_x + max(4.0, min(bar_max_w, (float(budget_cap) / max_cash) * bar_max_w))
        rows_svg.append(
            f'<text x="{bar_x}" y="{y + 8}" font-size="9.5" fill="#166534" font-weight="700">'
            f'Stated Budget Cap: ₹{_esc(format_inr(budget_cap))}</text>'
        )
        y += 16
        cap_top = y
    else:
        bx = None
        cap_top = y

    for s in sensitivity[:5]:
        lbl = _esc(s.get("label") or s.get("key"))
        cash = s.get("cash_needed")
        if cash is None:
            rows_svg.append(
                f'<text x="0" y="{y + 11}" font-size="10.5" fill="#171717" font-weight="600">{lbl}</text>'
                f'<text x="{bar_x}" y="{y + 11}" font-size="10.5" fill="#DC2626" font-weight="600">Impossible (price &lt;= cost)</text>'
            )
        else:
            w = max(6.0, min(bar_max_w, (float(cash) / max_cash) * bar_max_w))
            fill = "#16A34A" if s.get("key") == "best" else ("#DC2626" if s.get("key") == "worst" else "#525252")
            rows_svg.append(
                f'<text x="0" y="{y + 11}" font-size="10.5" fill="#171717" font-weight="600">{lbl}</text>'
                f'<rect x="{bar_x}" y="{y + 2}" width="{bar_max_w}" height="10" rx="5" fill="#F3F4F6"/>'
                f'<rect x="{bar_x}" y="{y + 2}" width="{w:.1f}" height="10" rx="5" fill="{fill}"/>'
                f'<text x="{bar_x + bar_max_w + 10}" y="{y + 11}" font-size="10.5" fill="#171717">₹{_esc(format_inr(cash))}</text>'
            )
        y += 20
    if bx is not None:
        rows_svg.append(
            f'<line x1="{bx:.1f}" y1="{cap_top - 2}" x2="{bx:.1f}" y2="{y - 4}" stroke="#16A34A" stroke-width="1.5" stroke-dasharray="3 2"/>'
        )
    h = y + 4
    return f'<svg viewBox="0 0 540 {h}" style="display:block;width:100%;height:auto;" xmlns="http://www.w3.org/2000/svg">{"".join(rows_svg)}</svg>'


def _render_burn_svg(exp: dict[str, Any]) -> str:
    if not exp.get("has_saved"):
        return ""
    buckets = [
        ("Team & Payroll", float(exp.get("team_total") or 0), "#DC2626"),
        ("Rent & Space", float(exp.get("rent_total") or 0), "#525252"),
        ("Servers & Tools", float(exp.get("server_total") or 0), "#737373"),
        ("Other Fixed", float(exp.get("other_total") or 0), "#A3A3A3"),
    ]
    max_v = max([v for _, v, _ in buckets] + [1.0])
    bar_max_w = 145
    rows_svg: list[str] = []
    y = 10
    for lbl, val, color in buckets:
        w = max(4.0, min(bar_max_w, (val / max_v) * bar_max_w)) if val > 0 else 2.0
        rows_svg.append(
            f'<text x="0" y="{y + 11}" font-size="10.5" fill="#171717" font-weight="600">{_esc(lbl)}</text>'
            f'<rect x="112" y="{y + 2}" width="{bar_max_w}" height="10" rx="5" fill="#F3F4F6"/>'
            f'<rect x="112" y="{y + 2}" width="{w:.1f}" height="10" rx="5" fill="{color}"/>'
            f'<text x="{112 + bar_max_w + 8}" y="{y + 11}" font-size="10.5" fill="#171717">₹{_esc(format_inr(val))}</text>'
        )
        y += 22
    h = y + 4
    return f'<svg viewBox="0 0 340 {h}" style="display:block;width:100%;height:auto;" xmlns="http://www.w3.org/2000/svg">{"".join(rows_svg)}</svg>'


def _render_cash_curve_svg(
    cash_curve: list[dict[str, Any]],
    first_profit_month: Optional[int] = None,
    payback_month: Optional[int] = None,
) -> str:
    if not cash_curve:
        return ""
    vals = [float(pt.get("cumulative_net") or 0) for pt in cash_curve]
    min_v = min(vals + [0.0])
    max_v = max(vals + [0.0])
    span = max(max_v - min_v, 1.0)
    pad_l, pad_r, pad_t, pad_b = 58, 18, 18, 26
    w, h = 540, 165
    plot_w = w - pad_l - pad_r
    plot_h = h - pad_t - pad_b
    n = len(cash_curve)

    def x_at(idx: int) -> float:
        return pad_l + (idx / max(1, n - 1)) * plot_w

    def y_at(val: float) -> float:
        return pad_t + ((max_v - val) / span) * plot_h

    zero_y = y_at(0.0)
    pts_str = " ".join(f"{x_at(i):.1f},{y_at(v):.1f}" for i, v in enumerate(vals))
    min_idx = vals.index(min(vals))
    end_v = vals[-1]

    markers = [
        f'<circle cx="{x_at(0):.1f}" cy="{y_at(vals[0]):.1f}" r="3" fill="#525252"/>',
        f'<circle cx="{x_at(min_idx):.1f}" cy="{y_at(vals[min_idx]):.1f}" r="3.5" fill="#DC2626"/>',
        f'<circle cx="{x_at(n - 1):.1f}" cy="{y_at(end_v):.1f}" r="3.5" fill="{"#16A34A" if end_v >= 0 else "#DC2626"}"/>',
    ]
    labels = [
        f'<text x="{pad_l - 6}" y="{zero_y + 3:.1f}" text-anchor="end" font-size="9" fill="#525252" font-weight="600">₹0</text>',
        f'<text x="{pad_l - 6}" y="{pad_t + 7}" text-anchor="end" font-size="8.5" fill="#166534">₹{_esc(format_inr(max_v))}</text>',
        f'<text x="{pad_l - 6}" y="{pad_t + plot_h:.1f}" text-anchor="end" font-size="8.5" fill="#991B1B">₹{_esc(format_inr(min_v))}</text>',
        f'<text x="{x_at(0):.1f}" y="{h - 6}" text-anchor="middle" font-size="8.5" fill="#737373">M1</text>',
        f'<text x="{x_at(11):.1f}" y="{h - 6}" text-anchor="middle" font-size="8.5" fill="#737373">M12</text>' if n >= 12 else "",
        f'<text x="{x_at(23):.1f}" y="{h - 6}" text-anchor="middle" font-size="8.5" fill="#737373">M24</text>' if n >= 24 else "",
        f'<text x="{x_at(n - 1):.1f}" y="{h - 6}" text-anchor="middle" font-size="8.5" fill="#737373">M{n}</text>',
    ]
    if payback_month and 1 <= payback_month <= n:
        pi = payback_month - 1
        px, py = x_at(pi), y_at(vals[pi])
        markers.append(f'<circle cx="{px:.1f}" cy="{py:.1f}" r="4" fill="#16A34A" stroke="#FFFFFF" stroke-width="1"/>')
        labels.append(f'<text x="{px:.1f}" y="{max(pad_t + 8, py - 7):.1f}" text-anchor="middle" font-size="8.5" fill="#166534" font-weight="700">Payback M{payback_month}</text>')
    if first_profit_month and 1 <= first_profit_month <= n:
        fi = first_profit_month - 1
        fx, fy = x_at(fi), y_at(vals[fi])
        labels.append(f'<text x="{fx:.1f}" y="{min(h - 14, fy + 12):.1f}" text-anchor="middle" font-size="8.5" fill="#92400E" font-weight="600">1st Profit M{first_profit_month}</text>')

    return (
        f'<svg viewBox="0 0 {w} {h}" style="display:block;width:100%;height:auto;" xmlns="http://www.w3.org/2000/svg">'
        f'<line x1="{pad_l}" y1="{zero_y:.1f}" x2="{w - pad_r}" y2="{zero_y:.1f}" stroke="#A3A3A3" stroke-width="1" stroke-dasharray="3 2"/>'
        f'<polyline fill="none" stroke="#DC2626" stroke-width="2" points="{pts_str}"/>'
        + "".join(markers)
        + "".join(labels)
        + "</svg>"
    )


def _render_block_html(
    block: dict[str, Any],
    ref_index_map: dict[str, int],
    cited_nums: Optional[set[int]] = None,
) -> str:
    btype = block.get("type")
    fids = (block.get("fact_ids") or [])[:3]
    nums_int = [ref_index_map[fid] for fid in fids if fid in ref_index_map]
    if cited_nums is not None:
        cited_nums.update(nums_int)
    nums = [str(n) for n in nums_int]
    sup_html = f'<sup class="ref-sup">[{", ".join(nums)}]</sup>' if nums else ""

    if btype == "paragraph":
        return f'<p class="para">{_esc(block.get("text"))}{sup_html}</p>'

    if btype == "bullets":
        lis = "".join(f"<li>{_esc(it)}</li>" for it in (block.get("items") or []))
        return f'<ul class="bullets">{lis}{f"<li class=\'ref-note\'>Verified references: {sup_html}</li>" if sup_html else ""}</ul>'

    if btype == "table":
        ths = "".join(f"<th>{_esc(h)}</th>" for h in (block.get("headers") or []))
        trs = []
        for row in block.get("rows") or []:
            tds = "".join(f"<td>{_esc(c)}</td>" for c in row)
            trs.append(f"<tr>{tds}</tr>")
        title_html = f'<div class="table-title">{_esc(block["title"])}</div>' if block.get("title") else ""
        note_html = f'<div class="table-note">{_esc(block["note"])}</div>' if block.get("note") else ""
        tw_html = ""
        if block.get("takeaway"):
            tw_fids = (block.get("takeaway_fact_ids") or [])[:3]
            tw_nums_int = [ref_index_map[fid] for fid in tw_fids if fid in ref_index_map]
            if cited_nums is not None:
                cited_nums.update(tw_nums_int)
            tw_sup = f'<sup class="ref-sup">[{", ".join(str(x) for x in tw_nums_int)}]</sup>' if tw_nums_int else ""
            tw_html = f'<div class="table-takeaway"><strong>Takeaway:</strong> {_esc(block["takeaway"])}{tw_sup}</div>'
        return (
            '<div class="table-wrap">'
            + title_html
            + "<table><thead><tr>"
            + ths
            + "</tr></thead><tbody>"
            + "".join(trs)
            + f'</tbody></table>{note_html}{tw_html}{f"<div class=\'table-ref\'>Source refs: {sup_html}</div>" if sup_html else ""}</div>'
        )

    if btype == "callout":
        tone = block.get("tone") or "info"
        return (
            f'<div class="callout callout-{_esc(tone)}">'
            f'<div class="callout-title">{_esc(block.get("title"))}{sup_html}</div>'
            f'<div class="callout-body">{_esc(block.get("text"))}</div>'
            f'</div>'
        )
    return ""


def build_report_html(
    report: AiReport,
    report_payload: dict[str, Any],
    fact_pack: dict[str, Any],
    *,
    public_mode: bool = False,
) -> str:
    """Build print-grade multi-page HTML from saved report JSON and Fact Pack."""
    ip = fact_pack.get("idea_profile") or {}
    v = fact_pack.get("verdict") or {}
    dc = fact_pack.get("derived_cross_checks") or {}
    pr = fact_pack.get("pricing") or {}
    assess = fact_pack.get("assessment") or {}
    exp = fact_pack.get("expenses") or {}
    sources = fact_pack.get("sources") or []
    facts_dict = fact_pack.get("facts") or {}
    sections = report_payload.get("sections") or []

    # Assign clean numeric superscript reference IDs [1], [2]... in reading order
    ref_index_map: dict[str, int] = {}
    ordered_ref_fids: list[str] = []
    for sec in sections:
        for blk in sec.get("blocks") or []:
            for fid in list((blk.get("fact_ids") or [])[:3]) + list((blk.get("takeaway_fact_ids") or [])[:3]):
                if fid in facts_dict and fid not in ref_index_map:
                    ref_index_map[fid] = len(ordered_ref_fids) + 1
                    ordered_ref_fids.append(fid)

    v_label = v.get("label") or "Conditional Go"
    v_bg, v_fg, v_border = _verdict_colors(v_label)
    title = _esc(ip.get("title") or "Startup Feasibility Report")
    reach_str = str(ip.get("reach") or "")
    city = _esc(ip.get("city") or ("Online anywhere" if "online" in reach_str.lower() else "India"))
    btype = _esc(ip.get("business_type") or "Business Venture")
    gen_date = report.generated_at.strftime("%d %b %Y") if report.generated_at else "2026"

    dim_svg = _render_dimensions_svg(assess.get("dimensions") or [])
    burn_svg = _render_burn_svg(exp)
    sens_svg = _render_sensitivity_svg(pr.get("sensitivity") or [], dc.get("budget_cap"))
    cash_curve_svg = (
        _render_cash_curve_svg(
            pr.get("cash_curve_36") or [],
            first_profit_month=pr.get("first_profit_month"),
            payback_month=pr.get("payback_month"),
        )
        if pr.get("cash_curve_36")
        else ""
    )

    has_ch11 = any(int(s.get("chapter_number") or 0) == 11 for s in sections)
    cited_nums: set[int] = set()
    chapters_html: list[str] = []
    for idx, sec in enumerate(sections, start=1):
        ch_num = int(sec.get("chapter_number") or 0)
        blocks_html = "".join(_render_block_html(b, ref_index_map, cited_nums) for b in (sec.get("blocks") or []))
        if cash_curve_svg and ((has_ch11 and ch_num == 11) or (not has_ch11 and ch_num == 6)):
            blocks_html += (
                '<div class="chart-card"><div class="chart-title">'
                "36-Month Cumulative Net Cash Trajectory (Months 1–36)</div>"
                + cash_curve_svg
                + "</div>"
            )
        gaps = sec.get("data_gaps") or []
        gaps_html = (
            '<div class="gaps-box"><strong>Consolidated Data Gaps:</strong> '
            + "; ".join(_esc(g) for g in gaps)
            + "</div>"
            if (ch_num == 1 and gaps)
            else ""
        )
        next_act = sec.get("next_action")
        act_html = (
            f'<div class="next-action"><strong>Priority Action:</strong> {_esc(next_act)}</div>'
            if (ch_num in {1, 10, 12} and next_act)
            else ""
        )
        chapters_html.append(
            f"""
            <section class="chapter">
              <div class="chapter-top">
                <div class="chapter-kicker">Chapter {idx}</div>
                <h2>{_esc(sec.get("title") or "Analysis")}</h2>
                <div class="chapter-headline">{_esc(sec.get("headline") or "")}</div>
              </div>
              {blocks_html}
              {gaps_html}
              {act_html}
            </section>
            """
        )

    appendix_nums = {ref_index_map[fid] for fid in ordered_ref_fids}
    if not cited_nums.issubset(appendix_nums):
        missing = sorted(cited_nums - appendix_nums)
        raise ValueError(f"Report appendix missing cited reference numbers: {missing}")

    fact_ref_rows_html = "".join(
        f'<tr><td><strong>[{ref_index_map[fid]}]</strong></td><td><code>{_esc(fid)}</code></td>'
        f'<td>{_esc(facts_dict[fid].get("label"))}</td><td>{_esc(facts_dict[fid].get("display"))}</td>'
        f'<td>{_esc(facts_dict[fid].get("source_step"))}</td></tr>'
        for fid in ordered_ref_fids
    ) or '<tr><td colspan="5">All metrics sourced from verified Steps 1–7 records.</td></tr>'

    src_rows_html = "".join(
        f'<tr><td><strong>S{s.get("number")}</strong></td><td>{_esc(s.get("kind"))}</td><td>{_esc(s.get("title"))}</td>'
        f'<td>{_esc(s.get("url") or "Internal Step Record")}</td></tr>'
        for s in sources[:12]
    )

    hc = int(exp.get("team_headcount") or 0)
    hc_lbl = f"{hc} person" if hc == 1 else f"{hc} people"
    exp_line = (
        f"₹{format_inr(exp.get('grand_monthly_burn') or 0)}/mo ({hc_lbl})"
        if exp.get("has_saved")
        else "Unavailable (Step 6 not entered)"
    )

    share_notice = (
        "<p class='cover-note'>Read-Only Investor & Partner Snapshot — Personal contacts & API telemetry omitted.</p>"
        if public_mode
        else f"<p class='cover-note'>Report Version v{report.report_version} • Depth: {_esc(report.depth).title()} • Generated {gen_date}</p>"
    )

    return f"""<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="utf-8"/>
<title>EvaRisk Report — {title}</title>
<style>
  @page {{
    size: A4;
    margin: 16mm 14mm 18mm 14mm;
    @top-right {{
      content: "EvaRisk Business Validation Report — {title}";
      font-family: "Inter", "Nirmala UI", "Segoe UI", Arial, sans-serif;
      font-size: 8pt;
      color: #737373;
    }}
    @bottom-left {{
      content: "Generated {gen_date} • Confidential Feasibility Dossier";
      font-family: "Inter", "Nirmala UI", "Segoe UI", Arial, sans-serif;
      font-size: 8pt;
      color: #737373;
    }}
    @bottom-right {{
      content: "Page " counter(page) " of " counter(pages);
      font-family: "Inter", "Nirmala UI", "Segoe UI", Arial, sans-serif;
      font-size: 8pt;
      color: #171717;
      font-weight: 600;
    }}
  }}
  @page :first {{
    @top-right {{ content: ""; }}
  }}
  * {{ box-sizing: border-box; }}
  body {{
    font-family: "Inter", "Nirmala UI", "Noto Sans Devanagari", "Segoe UI", Arial, sans-serif;
    color: #171717;
    background: #FFFFFF;
    margin: 0;
    font-size: 10pt;
    line-height: 1.55;
  }}
  .cover {{
    border: 1px solid #E5E5E5;
    border-top: 6px solid #DC2626;
    border-radius: 12px;
    padding: 16px 20px;
    background: #FAFAFA;
    margin-bottom: 12px;
    page-break-after: always;
    break-inside: avoid;
  }}
  .brand-row {{
    display: flex;
    justify-content: space-between;
    align-items: center;
    margin-bottom: 10px;
  }}
  .brand-tag {{
    color: #DC2626;
    font-weight: 800;
    font-size: 12pt;
    letter-spacing: 0.04em;
    text-transform: uppercase;
  }}
  .verdict-pill {{
    display: inline-block;
    padding: 6px 14px;
    border-radius: 999px;
    font-weight: 700;
    font-size: 10pt;
    background: {v_bg};
    color: {v_fg};
    border: 1px solid {v_border};
  }}
  h1 {{
    font-size: 20pt;
    line-height: 1.18;
    margin: 0 0 6px 0;
    color: #171717;
  }}
  .subtitle {{
    font-size: 10pt;
    color: #525252;
    margin: 0 0 12px 0;
  }}
  .cover-note {{
    font-size: 8.5pt;
    color: #737373;
    margin: 8px 0 0 0;
  }}
  .kpi-grid {{
    display: grid;
    grid-template-columns: repeat(4, 1fr);
    gap: 8px;
    margin-top: 10px;
  }}
  .kpi-card {{
    background: #FFFFFF;
    border: 1px solid #E5E5E5;
    border-radius: 8px;
    padding: 7px 10px;
  }}
  .kpi-label {{
    font-size: 7.2pt;
    text-transform: uppercase;
    letter-spacing: 0.04em;
    color: #737373;
    margin-bottom: 2px;
  }}
  .kpi-val {{
    font-size: 11.5pt;
    font-weight: 700;
    color: #171717;
  }}
  .chart-grid {{
    display: grid;
    grid-template-columns: 1fr 1fr;
    gap: 10px;
    margin-top: 10px;
  }}
  .chart-card {{
    background: #FFFFFF;
    border: 1px solid #E5E5E5;
    border-radius: 8px;
    padding: 10px 12px;
    margin-top: 10px;
    break-inside: avoid;
  }}
  .chart-grid .chart-card {{
    margin-top: 0;
  }}
  .chart-card svg {{
    display: block;
    width: 100%;
    height: auto;
  }}
  .chart-title {{
    font-size: 9pt;
    font-weight: 700;
    color: #991B1B;
    margin-bottom: 8px;
    text-transform: uppercase;
    letter-spacing: 0.03em;
  }}
  .chapter {{
    margin-bottom: 18px;
    padding-bottom: 14px;
    border-bottom: 1px solid #E5E5E5;
  }}
  .chapter-top {{
    break-inside: avoid;
    page-break-inside: avoid;
    break-after: avoid;
    page-break-after: avoid;
  }}
  .chapter-kicker {{
    font-size: 8pt;
    font-weight: 700;
    color: #DC2626;
    text-transform: uppercase;
    letter-spacing: 0.06em;
  }}
  h2 {{
    font-size: 14.5pt;
    margin: 2px 0 6px 0;
    color: #171717;
    break-after: avoid;
    page-break-after: avoid;
  }}
  .chapter-headline {{
    font-size: 10.5pt;
    font-weight: 600;
    color: #991B1B;
    background: #FEE2E2;
    border-left: 4px solid #DC2626;
    padding: 7px 10px;
    border-radius: 4px;
    margin-bottom: 10px;
    break-after: avoid;
    page-break-after: avoid;
  }}
  .para {{
    margin: 0 0 8px 0;
    color: #262626;
    orphans: 3;
    widows: 3;
  }}
  .bullets {{
    margin: 0 0 8px 18px;
    padding: 0;
    break-inside: avoid;
    page-break-inside: avoid;
  }}
  .bullets li {{
    margin-bottom: 4px;
  }}
  .ref-sup {{
    font-size: 7pt;
    color: #991B1B;
    font-weight: 600;
    margin-left: 2px;
  }}
  .ref-note {{
    list-style: none;
    margin-left: -14px;
    font-size: 7.5pt;
    color: #737373;
  }}
  .table-ref {{
    font-size: 7.5pt;
    color: #737373;
    margin-top: 3px;
  }}
  .table-wrap {{
    margin: 10px 0;
  }}
  .table-title {{
    font-size: 9.2pt;
    font-weight: 700;
    color: #171717;
    margin: 0 0 4px 0;
  }}
  .table-note {{
    font-size: 8pt;
    color: #737373;
    font-style: italic;
    margin-top: 4px;
  }}
  .table-takeaway {{
    margin-top: 5px;
    padding: 5px 8px;
    border-left: 3px solid #DC2626;
    background: #FEF2F2;
    font-size: 8.6pt;
    color: #171717;
    border-radius: 0 4px 4px 0;
  }}
  table {{
    width: 100%;
    border-collapse: collapse;
    font-size: 8.8pt;
  }}
  thead {{ display: table-header-group; }}
  tr {{ break-inside: avoid; }}
  th {{
    background: #171717;
    color: #FFFFFF;
    text-align: left;
    padding: 6px 8px;
    font-weight: 600;
  }}
  td {{
    padding: 6px 8px;
    border-bottom: 1px solid #E5E5E5;
    vertical-align: top;
  }}
  tbody tr:nth-child(even) td {{
    background: #FAFAFA;
  }}
  .callout {{
    border: 1px solid #E5E5E5;
    border-left: 4px solid #DC2626;
    background: #FAFAFA;
    border-radius: 6px;
    padding: 9px 12px;
    margin: 8px 0;
    break-inside: avoid;
  }}
  .callout-positive {{ border-left-color: #16A34A; background: #F0FDF4; }}
  .callout-warning {{ border-left-color: #D97706; background: #FFFBEB; }}
  .callout-critical {{ border-left-color: #DC2626; background: #FEF2F2; }}
  .callout-title {{ font-weight: 700; font-size: 9.5pt; margin-bottom: 3px; }}
  .callout-body {{ font-size: 9.2pt; color: #262626; }}
  .fact-row {{ margin: 3px 0 8px 0; }}
  .fact-chip {{
    display: inline-block;
    font-size: 7pt;
    color: #737373;
    background: #F5F5F5;
    border: 1px solid #E5E5E5;
    border-radius: 4px;
    padding: 1px 5px;
    margin-right: 4px;
  }}
  .gaps-box {{
    margin-top: 8px;
    font-size: 8.5pt;
    color: #737373;
    background: #FAFAFA;
    border: 1px dashed #D4D4D4;
    padding: 6px 10px;
    border-radius: 6px;
  }}
  .next-action {{
    margin-top: 6px;
    font-size: 9pt;
    color: #991B1B;
    background: #FEF2F2;
    padding: 6px 10px;
    border-radius: 6px;
  }}
  .sev {{ font-weight: 700; font-size: 8pt; padding: 2px 6px; border-radius: 4px; }}
  .sev-high {{ background: #FEE2E2; color: #991B1B; }}
  .sev-medium {{ background: #FEF3C7; color: #92400E; }}
  .sev-low {{ background: #DCFCE7; color: #166534; }}
  .appendix {{ page-break-before: always; }}
  .disclaimer {{
    margin-top: 14px;
    font-size: 8pt;
    color: #737373;
    border-top: 1px solid #E5E5E5;
    padding-top: 8px;
  }}
</style>
</head>
<body>
  <div class="cover">
    <div class="brand-row">
      <span class="brand-tag">EvaRisk • Business Validation Dossier</span>
      <span class="verdict-pill">{_esc(v_label)} ({_esc(v.get("success_rate"))}% Feasibility)</span>
    </div>
    <h1>{title}</h1>
    <p class="subtitle">{btype} • Target Market: {city} • Customer: {_esc(ip.get("who_for") or "Indian local & digital buyers")}</p>

    <div class="kpi-grid">
      <div class="kpi-card"><div class="kpi-label">Potential Score</div><div class="kpi-val">{_esc(v.get("potential_score"))}/100</div></div>
      <div class="kpi-card"><div class="kpi-label">Success Rate</div><div class="kpi-val">{_esc(v.get("success_rate"))}% ({_esc(v.get("confidence"))})</div></div>
      <div class="kpi-card"><div class="kpi-label">Selling Price</div><div class="kpi-val">₹{_esc(format_inr(pr.get("final_price") or 0))}</div></div>
      <div class="kpi-card"><div class="kpi-label">Unit Margin</div><div class="kpi-val">{_esc(pr.get("gross_margin_percent"))}% (₹{_esc(format_inr(pr.get("profit_per_unit") or 0))})</div></div>
      <div class="kpi-card"><div class="kpi-label">Start-Up Cost</div><div class="kpi-val">₹{_esc(format_inr(pr.get("startup_total") or 0))}</div></div>
      <div class="kpi-card"><div class="kpi-label">Cash Needed</div><div class="kpi-val">₹{_esc(format_inr(pr.get("cash_needed") or 0))}</div></div>
      <div class="kpi-card"><div class="kpi-label">Break-Even / Mo</div><div class="kpi-val">{_esc(pr.get("break_even_units")) if not pr.get("impossible") else "Impossible"} units</div></div>
      <div class="kpi-card"><div class="kpi-label">Full Payback</div><div class="kpi-val">{f"Month {pr.get('payback_month')}" if pr.get("payback_month") else ">36 months"}</div></div>
    </div>

    <div class="chart-grid">
      <div class="chart-card">
        <div class="chart-title">Step 2 Potential Dimensions</div>
        {dim_svg or "<p class='para'>No dimensions recorded.</p>"}
      </div>
      <div class="chart-card">
        <div class="chart-title">Monthly Operating Burn ({_esc(exp_line)})</div>
        {burn_svg or "<p class='para'>No monthly expenses recorded.</p>"}
      </div>
    </div>

    <div class="chart-card">
      <div class="chart-title">Step 5 Sensitivity Cash Exposure vs Stated Budget Cap</div>
      {sens_svg or "<p class='para'>Sensitivity scenarios unavailable.</p>"}
    </div>

    {share_notice}
  </div>

  {"".join(chapters_html)}

  <div class="appendix">
    <h2>Sources, Confidence &amp; Audit Reference Appendix</h2>
    <div class="chapter-headline">Fact Traceability Key, Data Sources &amp; Confidence Definitions</div>
    <p class="para">
      <strong>Confidence definitions:</strong> Input completeness ({_esc(v.get("input_completeness") or v.get("confidence"))}) measures filled Step 2 fields;
      Evidence strength ({_esc(v.get("evidence_strength") or "Low")}) measures real buyer proof;
      Overall confidence ({_esc(v.get("confidence"))}) governs the {_esc(v_label)} verdict.
      {"" if public_mode else f" Narrative synthesized with {_esc(report.model_name)} (v{report.report_version}, {_esc(report.depth)})."}
    </p>
    <table>
      <thead><tr><th>Ref</th><th>Kind</th><th>Source Title</th><th>Reference / URL</th></tr></thead>
      <tbody>{src_rows_html}</tbody>
    </table>
    <br/>
    <table>
      <thead><tr><th>#</th><th>Fact ID</th><th>Metric</th><th>Verified Value</th><th>Step</th></tr></thead>
      <tbody>{fact_ref_rows_html}</tbody>
    </table>
    <br/>
    <table>
      <thead><tr><th>AI / ML Technique</th><th>Plain-English Meaning (Easy to Understand)</th></tr></thead>
      <tbody>
        <tr><td><strong>Monte Carlo Risk Simulation</strong></td><td>Tests 1,000 random &ldquo;what-if&rdquo; futures where monthly demand and costs move up or down, showing your odds of turning profitable and the cash buffer needed.</td></tr>
        <tr><td><strong>Semantic Concept Embeddings</strong></td><td>Compares the real meaning of your features against rivals (not just exact words) to score how unique your offer is.</td></tr>
        <tr><td><strong>Bayesian Proof Scoring</strong></td><td>Prevents tiny or friend-biased surveys from skewing results by blending answers with a cautious baseline and giving a 95% confidence range.</td></tr>
        <tr><td><strong>Feedback Theme Clustering</strong></td><td>Automatically groups written customer comments into clear topics (like Price, Delivery, or Quality) and detects positive vs concern signals.</td></tr>
        <tr><td><strong>Grounded Gemini Synthesis + Validator</strong></td><td>Drafts narrative insights strictly from your verified Fact Pack and rejects any unverified numbers.</td></tr>
      </tbody>
    </table>
    <div class="disclaimer">
      {_esc(report_payload.get("methodology_disclaimer") or "")}
    </div>
  </div>
</body>
</html>"""


def _pdf_escape_ascii(txt: str) -> str:
    safe = (txt or "").replace("₹", "Rs. ").replace("—", "-").replace("–", "-").replace("•", "-")
    safe = safe.encode("latin-1", "replace").decode("latin-1")
    return safe.replace("\\", "\\\\").replace("(", "\\(").replace(")", "\\)")


def _fallback_multipage_pdf(report_payload: dict[str, Any], fact_pack: dict[str, Any]) -> bytes:
    """Zero-dependency pure-Python multi-page PDF generator used if headless Chromium/Edge is unavailable."""
    ip = fact_pack.get("idea_profile") or {}
    v = fact_pack.get("verdict") or {}
    pr = fact_pack.get("pricing") or {}

    lines: list[str] = [
        f"EVARISK AI BUSINESS VALIDATION REPORT - {ip.get('title', 'Startup')}",
        f"Verdict: {v.get('label')} | Success Rate: {v.get('success_rate')}% | Confidence: {v.get('confidence')}",
        f"City: {ip.get('city') or 'India'} | Category: {ip.get('business_type')}",
        f"Price: Rs. {format_inr(pr.get('final_price') or 0)} | Cash Needed: Rs. {format_inr(pr.get('cash_needed') or 0)} | Payback: Month {pr.get('payback_month') or '>36'}",
        "=" * 78,
    ]
    for idx, sec in enumerate(report_payload.get("sections") or [], start=1):
        lines.append("")
        lines.append(f"CHAPTER {idx}: {sec.get('title')}")
        lines.append(f"Headline: {sec.get('headline')}")
        for b in sec.get("blocks") or []:
            if b.get("type") == "paragraph":
                lines.append(str(b.get("text") or ""))
            elif b.get("type") == "bullets":
                for it in b.get("items") or []:
                    lines.append(f" * {it}")
            elif b.get("type") == "table":
                lines.append(" | ".join(b.get("headers") or []))
                for row in b.get("rows") or []:
                    lines.append(" | ".join(row))
            elif b.get("type") == "callout":
                lines.append(f"[{b.get('tone', 'info').upper()}] {b.get('title')}: {b.get('text')}")
        if sec.get("next_action"):
            lines.append(f"Next Action: {sec['next_action']}")

    # Wrap lines cleanly to max 86 chars per line, 44 lines per page
    wrapped: list[str] = []
    for raw in lines:
        s = raw.strip()
        if not s:
            wrapped.append("")
            continue
        while len(s) > 86:
            cut = s.rfind(" ", 0, 86)
            if cut <= 20:
                cut = 86
            wrapped.append(s[:cut])
            s = s[cut:].lstrip()
        if s:
            wrapped.append(s)

    pages_lines = [wrapped[i : i + 44] for i in range(0, max(1, len(wrapped)), 44)]
    objects: list[bytes] = []

    # Obj 1: Catalog, Obj 2: Pages (placeholder, updated once kids known), Obj 3: Helvetica font
    objects.append(b"1 0 obj\n<< /Type /Catalog /Pages 2 0 R >>\nendobj\n")
    objects.append(b"")  # placeholder for 2 0 obj
    objects.append(b"3 0 obj\n<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>\nendobj\n")

    page_ids: list[int] = []
    next_id = 4
    for p_lines in pages_lines:
        stream_cmds = ["BT", "/F1 10 Tf", "45 770 Td", "15 TL"]
        for ln in p_lines:
            stream_cmds.append(f"({_pdf_escape_ascii(ln)}) Tj T*")
        stream_cmds.append("ET")
        stream_bytes = ("\n".join(stream_cmds) + "\n").encode("latin-1")

        content_id = next_id
        page_id = next_id + 1
        next_id += 2
        page_ids.append(page_id)

        objects.append(
            f"{content_id} 0 obj\n<< /Length {len(stream_bytes)} >>\nstream\n".encode("latin-1")
            + stream_bytes
            + b"endstream\nendobj\n"
        )
        objects.append(
            f"{page_id} 0 obj\n<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595 842] "
            f"/Resources << /Font << /F1 3 0 R >> >> /Contents {content_id} 0 R >>\nendobj\n".encode("latin-1")
        )

    kids_str = " ".join(f"{pid} 0 R" for pid in page_ids)
    objects[1] = f"2 0 obj\n<< /Type /Pages /Kids [{kids_str}] /Count {len(page_ids)} >>\nendobj\n".encode("latin-1")

    pdf = bytearray(b"%PDF-1.4\n")
    offsets: list[int] = [0]
    for obj in objects:
        offsets.append(len(pdf))
        pdf.extend(obj)

    xref_pos = len(pdf)
    pdf.extend(f"xref\n0 {len(objects) + 1}\n0000000000 65535 f \n".encode("latin-1"))
    for off in offsets[1:]:
        pdf.extend(f"{off:010d} 00000 n \n".encode("latin-1"))
    pdf.extend(
        f"trailer\n<< /Size {len(objects) + 1} /Root 1 0 R >>\nstartxref\n{xref_pos}\n%%EOF\n".encode("latin-1")
    )
    return bytes(pdf)


def render_ai_report_pdf(
    report: AiReport,
    *,
    public_mode: bool = False,
) -> bytes:
    """Render and cache PDF strictly from saved `AiReport` data (zero Gemini calls)."""
    upd_ts = int(report.updated_at.timestamp()) if report.updated_at else 0
    cache_dir = Path(UPLOAD_DIR) / "report_pdfs"
    cache_dir.mkdir(parents=True, exist_ok=True)
    mode_tag = "pub" if public_mode else "own"
    cache_file = cache_dir / f"report_{report.id}_{report.data_hash[:12]}_{upd_ts}_{mode_tag}_r4.pdf"

    if cache_file.is_file() and cache_file.stat().st_size > 100:
        data = cache_file.read_bytes()
        if data.startswith(b"%PDF-"):
            return data

    report_payload = json.loads(report.report_json or "{}")
    fact_pack = json.loads(report.fact_pack_json or "{}")
    html_str = build_report_html(report, report_payload, fact_pack, public_mode=public_mode)

    browser = _find_headless_browser()
    pdf_bytes: Optional[bytes] = None
    if browser:
        try:
            with tempfile.TemporaryDirectory() as tmpdir:
                html_path = Path(tmpdir) / "report.html"
                out_path = Path(tmpdir) / "report.pdf"
                html_path.write_text(html_str, encoding="utf-8")
                cmd = [
                    browser,
                    "--headless=new",
                    "--disable-gpu",
                    "--no-sandbox",
                    "--disable-dev-shm-usage",
                    "--allow-file-access-from-files",
                    "--no-pdf-header-footer",
                    f"--print-to-pdf={out_path}",
                    html_path.as_uri(),
                ]
                proc = subprocess.run(cmd, capture_output=True, timeout=45, check=False)
                if proc.returncode == 0 and out_path.is_file() and out_path.stat().st_size > 200:
                    candidate = out_path.read_bytes()
                    if candidate.startswith(b"%PDF-"):
                        pdf_bytes = candidate
        except Exception:
            pdf_bytes = None

    if not pdf_bytes:
        pdf_bytes = _fallback_multipage_pdf(report_payload, fact_pack)

    cache_file.write_bytes(pdf_bytes)
    return pdf_bytes
