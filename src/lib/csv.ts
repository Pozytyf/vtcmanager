/**
 * CSV helpers with protection against spreadsheet formula injection
 * (OWASP "CSV Injection"). Any text cell whose first meaningful character
 * is one of = + - @ (optionally preceded by spaces / control characters),
 * or that starts with a tab / carriage return, is prefixed with a single
 * quote so Excel, LibreOffice and Google Sheets display it as text.
 */

export type CsvCell = string | number | null | undefined;

// Leading whitespace and C0 control characters that spreadsheets skip before
// deciding whether a cell is a formula.
const LEADING_IGNORED = /^[\s\u0000-\u001f]*/;
const FORMULA_TRIGGERS = new Set(["=", "+", "-", "@"]);

export function neutralizeCsvFormula(value: string): string {
  if (value.length === 0) return value;
  const first = value.charAt(0);
  if (first === "\t" || first === "\r") return `'${value}`;
  const meaningful = value.replace(LEADING_IGNORED, "");
  if (meaningful.length > 0 && FORMULA_TRIGGERS.has(meaningful.charAt(0))) {
    return `'${value}`;
  }
  return value;
}

export function escapeCsvCell(cell: CsvCell): string {
  if (cell === null || cell === undefined) return '""';
  // Real numbers (including negative amounts) are data, not formulas.
  if (typeof cell === "number") {
    return Number.isFinite(cell) ? `"${cell}"` : '""';
  }
  const safe = neutralizeCsvFormula(String(cell));
  return `"${safe.replace(/"/g, '""')}"`;
}

export function toCsv(rows: CsvCell[][]): string {
  return rows.map((row) => row.map(escapeCsvCell).join(",")).join("\r\n");
}
