import { PDFDocument, rgb, degrees, StandardFonts } from "pdf-lib";
import { query } from "../../db/pool";
import { getEnvelopeOrThrow } from "../envelopes/envelopeService";

// ─── Formatting helpers ───────────────────────────────────────────────────────

function escapeCsv(val: unknown): string {
  const s = val == null ? "" : String(val);
  return s.includes(",") || s.includes('"') || s.includes("\n")
    ? `"${s.replace(/"/g, '""')}"` : s;
}

function fmtDT(iso: string): string {
  return new Date(iso).toLocaleString("en-GB", {
    day: "2-digit", month: "short", year: "numeric",
    hour: "2-digit", minute: "2-digit", hour12: false,
  });
}

function fmtDTSec(iso: string): string {
  return new Date(iso).toLocaleString("en-GB", {
    day: "2-digit", month: "short", year: "numeric",
    hour: "2-digit", minute: "2-digit", second: "2-digit", hour12: false,
  });
}

function titleCase(s: string): string {
  return (s ?? "").split("_").map(w => w.charAt(0).toUpperCase() + w.slice(1)).join(" ");
}

function trunc(s: string, n: number): string {
  return s.length > n ? s.slice(0, n) + "…" : s;
}

/** Human-readable details: IP address + key metadata fields */
function buildDetails(e: any): string {
  const parts: string[] = [];
  if (e.ip_address) parts.push(`IP: ${e.ip_address}`);
  for (const [k, v] of Object.entries(e.metadata ?? {})) {
    const val = String(v);
    // Truncate long values like SHA-256 hashes
    parts.push(`${titleCase(k)}: ${val.length > 32 ? val.slice(0, 28) + "…" : val}`);
  }
  return parts.join("  ·  ");
}

/** CSV-friendly metadata: key=value pairs on one line */
function buildMetaCsv(meta: unknown): string {
  if (!meta || typeof meta !== "object") return "";
  return Object.entries(meta as Record<string, unknown>)
    .map(([k, v]) => `${k}=${String(v).slice(0, 100)}`)
    .join("; ");
}

// ─── Column spec ─────────────────────────────────────────────────────────────

interface Col {
  label: string;
  width: number;
  get: (e: any, i: number) => string;
}

// ─── Per-envelope CSV ─────────────────────────────────────────────────────────

export async function exportAuditCsv(envelopeId: string, userId: string): Promise<string> {
  await getEnvelopeOrThrow(envelopeId, userId);

  const { rows: envRows } = await query<any>(
    `SELECT e.subject, e.status, e.created_at, e.completed_at,
            u.full_name AS sender_name, u.email AS sender_email
     FROM envelopes e JOIN users u ON e.sender_id = u.id WHERE e.id = $1`,
    [envelopeId],
  );
  const env = envRows[0];

  const { rows: events } = await query<any>(
    "SELECT * FROM audit_events WHERE envelope_id = $1 ORDER BY created_at ASC",
    [envelopeId],
  );

  const rows: string[] = [];

  // ── Section 1: Envelope summary ──────────────────────────────────────────
  rows.push(["Field", "Value"].map(escapeCsv).join(","));
  rows.push(["Envelope ID",  envelopeId].map(escapeCsv).join(","));
  rows.push(["Subject",      env?.subject ?? ""].map(escapeCsv).join(","));
  rows.push(["Sender",       `${env?.sender_name ?? ""} <${env?.sender_email ?? ""}>`].map(escapeCsv).join(","));
  rows.push(["Status",       env?.status ?? ""].map(escapeCsv).join(","));
  rows.push(["Created At",   env?.created_at   ? fmtDTSec(env.created_at)   : ""].map(escapeCsv).join(","));
  if (env?.completed_at) {
    rows.push(["Completed At", fmtDTSec(env.completed_at)].map(escapeCsv).join(","));
  }
  rows.push(["Total Events", String(events.length)].map(escapeCsv).join(","));
  rows.push(["Exported At",  fmtDTSec(new Date().toISOString())].map(escapeCsv).join(","));
  rows.push(""); // blank separator between sections

  // ── Section 2: Audit events table ────────────────────────────────────────
  rows.push([
    "#", "Timestamp", "Event Type", "Actor Email",
    "IP Address", "User Agent", "Details", "Event ID",
  ].map(escapeCsv).join(","));

  events.forEach((e: any, i: number) => {
    rows.push([
      String(i + 1),
      e.created_at     ? fmtDTSec(e.created_at) : "",
      titleCase(e.event_type ?? ""),
      e.recipient_email ?? "",
      e.ip_address      ?? "",
      e.user_agent      ?? "",
      buildMetaCsv(e.metadata),
      e.id,
    ].map(escapeCsv).join(","));
  });

  return rows.join("\r\n");
}

// ─── Per-envelope PDF ─────────────────────────────────────────────────────────

export async function exportAuditPdf(envelopeId: string, userId: string): Promise<Buffer> {
  await getEnvelopeOrThrow(envelopeId, userId);

  const { rows: envRows } = await query<any>(
    `SELECT e.subject, e.status, e.created_at, e.completed_at,
            u.full_name AS sender_name, u.email AS sender_email
     FROM envelopes e JOIN users u ON e.sender_id = u.id WHERE e.id = $1`,
    [envelopeId],
  );
  const env = envRows[0];

  const { rows: events } = await query<any>(
    "SELECT * FROM audit_events WHERE envelope_id = $1 ORDER BY created_at ASC",
    [envelopeId],
  );

  const infoRows: [string, string][] = [
    ["Envelope ID",  envelopeId],
    ["Subject",      env?.subject ?? ""],
    ["Sender",       `${env?.sender_name ?? ""} <${env?.sender_email ?? ""}>`],
    ["Status",       env?.status ?? ""],
    ["Created At",   env?.created_at   ? fmtDTSec(env.created_at)   : ""],
    ...(env?.completed_at
      ? [["Completed At", fmtDTSec(env.completed_at)] as [string, string]]
      : []),
    ["Total Events", String(events.length)],
    ["Exported At",  fmtDTSec(new Date().toISOString())],
  ];

  // PW=595, MARGIN=35 → tableW=525
  const cols: Col[] = [
    { label: "#",            width: 22,  get: (_, i) => String(i + 1) },
    { label: "Date & Time",  width: 100, get: e => e.created_at ? fmtDT(e.created_at) : "" },
    { label: "Event",        width: 128, get: e => titleCase(e.event_type ?? "") },
    { label: "Actor",        width: 115, get: e => trunc(e.recipient_email ?? "", 24) },
    { label: "IP / Details", width: 160, get: e => trunc(buildDetails(e), 42) },
  ];

  return buildPdf({
    reportTitle: "AUDIT TRAIL REPORT",
    docSubject: env?.subject ?? envelopeId,
    infoRows,
    events,
    cols,
  });
}

// ─── Admin bulk CSV ───────────────────────────────────────────────────────────

export async function exportBulkAuditCsv(from: Date, to: Date): Promise<string> {
  const { rows: events } = await query<any>(
    `SELECT ae.*, e.subject
     FROM audit_events ae
     JOIN envelopes e ON ae.envelope_id = e.id
     WHERE ae.created_at BETWEEN $1 AND $2
     ORDER BY ae.created_at ASC`,
    [from.toISOString(), to.toISOString()],
  );

  const rows: string[] = [];

  rows.push(["Field", "Value"].map(escapeCsv).join(","));
  rows.push(["Report Type",   "Bulk Audit Export"].map(escapeCsv).join(","));
  rows.push(["Period From",   fmtDTSec(from.toISOString())].map(escapeCsv).join(","));
  rows.push(["Period To",     fmtDTSec(to.toISOString())].map(escapeCsv).join(","));
  rows.push(["Total Events",  String(events.length)].map(escapeCsv).join(","));
  rows.push(["Exported At",   fmtDTSec(new Date().toISOString())].map(escapeCsv).join(","));
  rows.push("");

  rows.push([
    "#", "Timestamp", "Envelope ID", "Subject", "Event Type",
    "Actor Email", "IP Address", "User Agent", "Details", "Event ID",
  ].map(escapeCsv).join(","));

  events.forEach((e: any, i: number) => {
    rows.push([
      String(i + 1),
      e.created_at     ? fmtDTSec(e.created_at) : "",
      e.envelope_id,
      e.subject         ?? "",
      titleCase(e.event_type ?? ""),
      e.recipient_email ?? "",
      e.ip_address      ?? "",
      e.user_agent      ?? "",
      buildMetaCsv(e.metadata),
      e.id,
    ].map(escapeCsv).join(","));
  });

  return rows.join("\r\n");
}

// ─── Admin bulk PDF ───────────────────────────────────────────────────────────

export async function exportBulkAuditPdf(from: Date, to: Date): Promise<Buffer> {
  const { rows: events } = await query<any>(
    `SELECT ae.*, e.subject
     FROM audit_events ae
     JOIN envelopes e ON ae.envelope_id = e.id
     WHERE ae.created_at BETWEEN $1 AND $2
     ORDER BY ae.created_at ASC`,
    [from.toISOString(), to.toISOString()],
  );

  const infoRows: [string, string][] = [
    ["Report Type",   "Bulk Audit Export"],
    ["Period From",   fmtDTSec(from.toISOString())],
    ["Period To",     fmtDTSec(to.toISOString())],
    ["Total Events",  String(events.length)],
    ["Exported At",   fmtDTSec(new Date().toISOString())],
  ];

  const cols: Col[] = [
    { label: "#",            width: 22,  get: (_, i) => String(i + 1) },
    { label: "Date & Time",  width: 95,  get: e => e.created_at ? fmtDT(e.created_at) : "" },
    { label: "Envelope",     width: 82,  get: e => trunc(e.subject ?? e.envelope_id?.slice(0, 8) ?? "", 16) },
    { label: "Event",        width: 118, get: e => titleCase(e.event_type ?? "") },
    { label: "Actor",        width: 108, get: e => trunc(e.recipient_email ?? "", 22) },
    { label: "IP / Details", width: 100, get: e => trunc(buildDetails(e), 22) },
  ];

  return buildPdf({
    reportTitle: "BULK AUDIT REPORT",
    docSubject: `${fmtDT(from.toISOString())} → ${fmtDT(to.toISOString())}`,
    infoRows,
    events,
    cols,
  });
}

// ─── Core PDF renderer ────────────────────────────────────────────────────────

interface PdfOptions {
  reportTitle: string;
  docSubject: string;
  infoRows: [string, string][];
  events: any[];
  cols: Col[];
}

async function buildPdf(opts: PdfOptions): Promise<Buffer> {
  const GREEN      = rgb(0.07,  0.53,  0.07);
  const DK_GREEN   = rgb(0.04,  0.35,  0.04);
  const DK_GRAY    = rgb(0.15,  0.15,  0.15);
  const MID_GRAY   = rgb(0.40,  0.40,  0.40);
  const LT_GRAY    = rgb(0.65,  0.65,  0.65);
  const ALT_ROW    = rgb(0.961, 0.973, 0.961); // very faint green tint
  const BORDER_CLR = rgb(0.80,  0.88,  0.80);
  const WATERMARK  = rgb(0.87,  0.87,  0.87);

  const PW     = 595;
  const PH     = 842;
  const MARGIN = 35;
  const TABLE_W = opts.cols.reduce((s, c) => s + c.width, 0);

  const pdfDoc   = await PDFDocument.create();
  const font     = await pdfDoc.embedFont(StandardFonts.Helvetica);
  const boldFont = await pdfDoc.embedFont(StandardFonts.HelveticaBold);

  // ── Page 1: Cover ──────────────────────────────────────────────────────────
  {
    const p = pdfDoc.addPage([PW, PH]);
    watermark(p, font, WATERMARK, PW, PH);

    // Green header band
    p.drawRectangle({ x: 0, y: PH - 100, width: PW, height: 100, color: GREEN });
    p.drawText(opts.reportTitle, {
      x: MARGIN, y: PH - 55, size: 24, font: boldFont, color: rgb(1, 1, 1),
    });
    p.drawText("InfoSign — Digital Document Signing Platform", {
      x: MARGIN, y: PH - 76, size: 10, font, color: rgb(0.78, 0.95, 0.78),
    });
    // CONFIDENTIAL badge top-right
    p.drawText("CONFIDENTIAL", {
      x: PW - MARGIN - 82, y: PH - 60, size: 8.5, font: boldFont, color: rgb(0.78, 0.95, 0.78),
    });

    // Document subject line
    let cy = PH - 130;
    p.drawText(trunc(opts.docSubject, 68), {
      x: MARGIN, y: cy, size: 14, font: boldFont, color: DK_GRAY, maxWidth: PW - MARGIN * 2,
    });
    cy -= 8;

    // Thin divider
    p.drawLine({ start: { x: MARGIN, y: cy }, end: { x: PW - MARGIN, y: cy }, thickness: 0.5, color: BORDER_CLR });
    cy -= 20;

    // Info rows (label left, value right)
    for (const [label, value] of opts.infoRows) {
      p.drawText(label + ":", { x: MARGIN, y: cy, size: 9, font: boldFont, color: DK_GRAY });
      p.drawText(value,       { x: MARGIN + 112, y: cy, size: 9, font, color: MID_GRAY, maxWidth: PW - MARGIN - 118 });
      cy -= 18;
    }

    cy -= 6;
    p.drawLine({ start: { x: MARGIN, y: cy }, end: { x: PW - MARGIN, y: cy }, thickness: 0.5, color: BORDER_CLR });
    cy -= 15;

    // Legal notice
    p.drawText(
      "This document is an official audit trail generated by InfoSign. All event timestamps are in UTC.",
      { x: MARGIN, y: cy, size: 8, font, color: LT_GRAY, maxWidth: PW - MARGIN * 2 },
    );
    cy -= 13;
    p.drawText(
      "CONFIDENTIAL — Authorised recipients only. Not for distribution outside your organisation.",
      { x: MARGIN, y: cy, size: 8, font, color: LT_GRAY, maxWidth: PW - MARGIN * 2 },
    );

    // Cover footer
    p.drawLine({ start: { x: MARGIN, y: 38 }, end: { x: PW - MARGIN, y: 38 }, thickness: 0.4, color: LT_GRAY });
    p.drawText(opts.reportTitle, { x: MARGIN, y: 24, size: 7.5, font, color: LT_GRAY });
    p.drawText("Page 1", { x: PW - MARGIN - 28, y: 24, size: 7.5, font, color: LT_GRAY });
  }

  // ── Pages 2+: Event table ──────────────────────────────────────────────────
  if (opts.events.length === 0) {
    const p = pdfDoc.addPage([PW, PH]);
    watermark(p, font, WATERMARK, PW, PH);
    p.drawText("No events recorded.", { x: MARGIN, y: PH / 2, size: 11, font, color: LT_GRAY });
  } else {
    const HDR_H    = 24;  // column header band height
    const ROW_H    = 20;  // data row height
    const PAGE_TOP = PH - 55;   // table starts here (below the page header band)
    const PAGE_BTM = 50;         // rows must not go below this (footer zone)
    const ROWS_PP  = Math.floor((PAGE_TOP - PAGE_BTM - HDR_H) / ROW_H);

    const totalEventPgs = Math.ceil(opts.events.length / ROWS_PP);
    const totalPages    = 1 + totalEventPgs; // cover + event pages

    for (let pg = 0; pg < totalEventPgs; pg++) {
      const pageNum = pg + 2;
      const slice   = opts.events.slice(pg * ROWS_PP, (pg + 1) * ROWS_PP);
      const p       = pdfDoc.addPage([PW, PH]);
      watermark(p, font, WATERMARK, PW, PH);

      // ── Page header band ─────────────────────────────────────────────────
      p.drawRectangle({ x: 0, y: PH - 45, width: PW, height: 45, color: DK_GREEN });
      p.drawText(opts.reportTitle, {
        x: MARGIN, y: PH - 29, size: 11, font: boldFont, color: rgb(1, 1, 1),
      });
      p.drawText("— Audit Events", {
        x: MARGIN + 145, y: PH - 29, size: 9, font, color: rgb(0.65, 0.90, 0.65),
      });
      p.drawText(trunc(opts.docSubject, 32), {
        x: MARGIN + 240, y: PH - 29, size: 8.5, font, color: rgb(0.55, 0.82, 0.55),
      });
      p.drawText(`Page ${pageNum} of ${totalPages}`, {
        x: PW - MARGIN - 64, y: PH - 29, size: 9, font: boldFont, color: rgb(1, 1, 1),
      });

      // ── Column header row ─────────────────────────────────────────────────
      p.drawRectangle({ x: MARGIN, y: PAGE_TOP - HDR_H, width: TABLE_W, height: HDR_H, color: GREEN });
      let hx = MARGIN;
      for (let ci = 0; ci < opts.cols.length; ci++) {
        const col = opts.cols[ci];
        p.drawText(col.label, {
          x: hx + 5, y: PAGE_TOP - HDR_H + 7,
          size: 8, font: boldFont, color: rgb(1, 1, 1), maxWidth: col.width - 8,
        });
        // Vertical divider between columns (except last)
        if (ci < opts.cols.length - 1) {
          p.drawLine({
            start: { x: hx + col.width, y: PAGE_TOP },
            end:   { x: hx + col.width, y: PAGE_TOP - HDR_H },
            thickness: 0.4, color: rgb(0.4, 0.75, 0.4),
          });
        }
        hx += col.width;
      }

      // ── Data rows ─────────────────────────────────────────────────────────
      let ry = PAGE_TOP - HDR_H;

      for (let ri = 0; ri < slice.length; ri++) {
        const e           = slice[ri];
        const globalIdx   = pg * ROWS_PP + ri;
        const isEven      = globalIdx % 2 === 0;

        // Row background
        p.drawRectangle({
          x: MARGIN, y: ry - ROW_H, width: TABLE_W, height: ROW_H,
          color: isEven ? rgb(1, 1, 1) : ALT_ROW,
        });

        // Row bottom divider
        p.drawLine({
          start: { x: MARGIN, y: ry - ROW_H },
          end:   { x: MARGIN + TABLE_W, y: ry - ROW_H },
          thickness: 0.3, color: BORDER_CLR,
        });

        // Cell text + column dividers
        let cx = MARGIN;
        for (let ci = 0; ci < opts.cols.length; ci++) {
          const col      = opts.cols[ci];
          const cellText = col.get(e, globalIdx);

          p.drawText(cellText, {
            x: cx + 5, y: ry - ROW_H + 6,
            size: 7.5, font,
            color: ci === 0 ? MID_GRAY : DK_GRAY,
            maxWidth: col.width - 8,
          });

          // Vertical column divider (except after last column)
          if (ci < opts.cols.length - 1) {
            p.drawLine({
              start: { x: cx + col.width, y: ry },
              end:   { x: cx + col.width, y: ry - ROW_H },
              thickness: 0.3, color: BORDER_CLR,
            });
          }
          cx += col.width;
        }

        ry -= ROW_H;
      }

      // Outer table border
      const tableTop    = PAGE_TOP - HDR_H + HDR_H;
      const tableBottom = ry;
      p.drawLine({ start: { x: MARGIN, y: tableTop },          end: { x: MARGIN + TABLE_W, y: tableTop }, thickness: 0.5, color: BORDER_CLR });
      p.drawLine({ start: { x: MARGIN, y: tableBottom },       end: { x: MARGIN + TABLE_W, y: tableBottom }, thickness: 0.5, color: BORDER_CLR });
      p.drawLine({ start: { x: MARGIN, y: tableTop },          end: { x: MARGIN, y: tableBottom }, thickness: 0.5, color: BORDER_CLR });
      p.drawLine({ start: { x: MARGIN + TABLE_W, y: tableTop }, end: { x: MARGIN + TABLE_W, y: tableBottom }, thickness: 0.5, color: BORDER_CLR });

      // ── Page footer ───────────────────────────────────────────────────────
      p.drawLine({ start: { x: MARGIN, y: 38 }, end: { x: PW - MARGIN, y: 38 }, thickness: 0.4, color: LT_GRAY });
      p.drawText("CONFIDENTIAL — InfoSign Audit Trail", { x: MARGIN, y: 24, size: 7.5, font, color: LT_GRAY });
      p.drawText(`Exported: ${fmtDT(new Date().toISOString())}`, {
        x: PW - MARGIN - 108, y: 24, size: 7.5, font, color: LT_GRAY,
      });
    }
  }

  return Buffer.from(await pdfDoc.save());
}

function watermark(page: any, font: any, color: ReturnType<typeof rgb>, w: number, h: number): void {
  page.drawText("CONFIDENTIAL", {
    x: w / 2 - 100, y: h / 2 - 15,
    size: 60, font, color, rotate: degrees(45), opacity: 0.22,
  });
}
