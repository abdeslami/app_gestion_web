import fs from 'node:fs';
import path from 'node:path';
import * as XLSXNamespace from 'xlsx';

const XLSX =
  (XLSXNamespace as unknown as { default?: typeof XLSXNamespace }).default ?? XLSXNamespace;

export interface ExtractedCandidate {
  factCode: string;
  sourceLabel: string;
  rawText: string;
  normalizedValue: number | null;
  currency: string;
  unit: string;
  pageNumber: number;
  extractionMethod: 'TEXT_TABLE' | 'OCR_NEEDED' | 'SPREADSHEET';
  confidence: number;
}

export interface DocumentExtractionResult {
  pageCount: number;
  ocrRequired: boolean;
  rawTextExcerpt: string;
  candidates: ExtractedCandidate[];
}

const FACT_MATCHERS: Array<{ code: string; patterns: RegExp[]; label: string }> = [
  { code: 'revenue', label: "Chiffre d'affaires", patterns: [/chiffre\s*d['’]?affaires/i, /\bCA\b/i, /\brevenue\b/i, /\bsales\b/i, /ventes/i] },
  { code: 'cogs', label: 'Coût des ventes / Achats', patterns: [/co[uû]t\s*des\s*ventes/i, /\bCOGS\b/i, /achats\s*consomm[ée]s/i, /cost\s*of\s*goods/i] },
  { code: 'operating_expenses', label: 'Charges opérationnelles', patterns: [/charges\s*op[ée]rationnelles/i, /operating\s*expenses/i, /\bOPEX\b/i, /autres\s*charges\s*externes/i] },
  { code: 'ebitda', label: 'EBITDA / EBE', patterns: [/\bEBITDA\b/i, /\bEBE\b/i, /exc[ée]dent\s*brut\s*d['’]?exploitation/i] },
  { code: 'ebit', label: "Résultat d'exploitation / EBIT", patterns: [/\bEBIT\b/i, /r[ée]sultat\s*d['’]?exploitation/i, /operating\s*income/i] },
  { code: 'interest_expense', label: "Charges d'intérêts", patterns: [/charges\s*d['’]?int[ée]r[êe]ts/i, /charges\s*financi[èe]res/i, /interest\s*expense/i] },
  { code: 'net_income', label: 'Résultat net', patterns: [/r[ée]sultat\s*net/i, /net\s*income/i, /net\s*profit/i] },
  { code: 'cash', label: 'Trésorerie disponible', patterns: [/tr[ée]sorerie/i, /\bcash\b/i, /disponibilit[ée]s/i] },
  { code: 'receivables', label: 'Créances clients', patterns: [/cr[ée]ances\s*clients/i, /clients\s*et\s*comptes/i, /receivables/i] },
  { code: 'inventory', label: 'Stocks', patterns: [/\bstocks?\b/i, /inventory/i] },
  { code: 'payables', label: 'Dettes fournisseurs', patterns: [/dettes\s*fournisseurs/i, /fournisseurs\s*et\s*comptes/i, /payables/i] },
  { code: 'total_debt', label: 'Dette financière totale', patterns: [/dette\s*financi[èe]re/i, /dettes\s*de\s*financement/i, /total\s*debt/i] },
  { code: 'equity', label: 'Capitaux propres', patterns: [/capitaux\s*propres/i, /total\s*equity/i, /shareholders?\s*equity/i] },
  { code: 'capex', label: 'Investissements (CAPEX)', patterns: [/\bCAPEX\b/i, /investissements/i, /capital\s*expenditure/i, /acquisitions\s*d['’]?immobilisations/i] },
];

export function parseFinancialNumber(raw: string): number | null {
  const cleaned = raw.trim();
  if (!cleaned) return null;
  const isParenNegative = cleaned.startsWith('(') && cleaned.endsWith(')');
  let s = cleaned.replace(/[()]/g, '').replace(/[\s\u00A0\u202F]/g, '');
  // Strip currency or unit suffixes
  s = s.replace(/(MAD|KMAD|MMAD|EUR|USD|DH|Dhs)/gi, '');

  // Handle French decimal comma vs English dot
  const commaCount = (s.match(/,/g) || []).length;
  const dotCount = (s.match(/\./g) || []).length;

  if (commaCount === 1 && dotCount === 0) {
    // e.g. 125000,50 -> 125000.50 (unless 3 digits after comma and looks like thousand sep? check)
    const parts = s.split(',');
    if (parts[1].length === 3 && parts[0].length <= 3) {
      s = parts.join('');
    } else {
      s = parts.join('.');
    }
  } else if (commaCount > 1 && dotCount === 0) {
    s = s.replace(/,/g, '');
  } else if (commaCount >= 1 && dotCount === 1) {
    // e.g. 1,250,000.50 -> 1250000.50
    s = s.replace(/,/g, '');
  } else if (dotCount > 1 && commaCount <= 1) {
    // e.g. 1.250.000,50
    s = s.replace(/\./g, '').replace(',', '.');
  }

  const n = Number(s);
  if (!Number.isFinite(n)) return null;
  return isParenNegative ? -Math.abs(n) : n;
}

function extractCandidatesFromTextLines(
  lines: string[],
  pageNumber: number,
  method: ExtractedCandidate['extractionMethod']
): ExtractedCandidate[] {
  const results: ExtractedCandidate[] = [];
  const seenCodes = new Set<string>();

  for (const line of lines) {
    const trimmed = line.trim();
    if (!trimmed) continue;

    for (const matcher of FACT_MATCHERS) {
      if (seenCodes.has(matcher.code)) continue;
      if (matcher.patterns.some((p) => p.test(trimmed))) {
        // Look for numbers on the same line
        const numMatches = trimmed.match(/\(?\-?\d[\d\s\u00A0.,]*\d\)?|\b\d+\b/g);
        if (numMatches && numMatches.length > 0) {
          // Pick the last numeric token on the line (typical tabular column)
          const rawNum = numMatches[numMatches.length - 1];
          const val = parseFinancialNumber(rawNum);
          if (val !== null) {
            seenCodes.add(matcher.code);
            results.push({
              factCode: matcher.code,
              sourceLabel: trimmed.slice(0, 80),
              rawText: rawNum,
              normalizedValue: val,
              currency: /EUR/i.test(trimmed) ? 'EUR' : /USD/i.test(trimmed) ? 'USD' : 'MAD',
              unit: /MMAD/i.test(trimmed) ? 'MMAD' : 'KMAD',
              pageNumber,
              extractionMethod: method,
              confidence: 0.88,
            });
          }
        }
      }
    }
  }

  return results;
}

export async function extractDocumentFile(filePath: string, mimeType: string, fileName: string): Promise<DocumentExtractionResult> {
  const ext = path.extname(fileName).toLowerCase();

  // CSV / XLSX extraction
  if (ext === '.csv' || ext === '.xlsx' || ext === '.xls' || mimeType.includes('spreadsheet') || mimeType.includes('csv')) {
    const wb =
      ext === '.csv' || mimeType.includes('csv')
        ? XLSX.read(fs.readFileSync(filePath, 'utf-8'), { type: 'string' })
        : XLSX.read(fs.readFileSync(filePath), { type: 'buffer' });
    const allLines: string[] = [];
    const candidates: ExtractedCandidate[] = [];
    let sheetIdx = 0;
    for (const sheetName of wb.SheetNames) {
      sheetIdx++;
      const sheet = wb.Sheets[sheetName];
      const rows = XLSX.utils.sheet_to_json<unknown[]>(sheet, { header: 1 });
      const lines = rows.map((r) => (Array.isArray(r) ? r.map((c) => String(c ?? '')).join('  ') : ''));
      allLines.push(...lines);
      candidates.push(...extractCandidatesFromTextLines(lines, sheetIdx, 'SPREADSHEET'));
    }
    return {
      pageCount: Math.max(1, wb.SheetNames.length),
      ocrRequired: false,
      rawTextExcerpt: allLines.filter(Boolean).slice(0, 12).join(' | ').slice(0, 600),
      candidates,
    };
  }

  // PDF extraction using pdfjs-dist legacy Node build
  if (ext === '.pdf' || mimeType === 'application/pdf') {
    try {
      const pdfjs = await import('pdfjs-dist/legacy/build/pdf.mjs');
      const dataBuffer = new Uint8Array(fs.readFileSync(filePath));
      const loadingTask = pdfjs.getDocument({ data: dataBuffer, verbosity: 0 });
      const pdfDoc = await loadingTask.promise;
      const pageCount = pdfDoc.numPages;

      const allCandidates: ExtractedCandidate[] = [];
      const seenGlobal = new Set<string>();
      const excerpts: string[] = [];
      let totalChars = 0;

      for (let p = 1; p <= pageCount; p++) {
        const page = await pdfDoc.getPage(p);
        const textContent = await page.getTextContent();
        // Reconstruct lines by Y coordinate grouping
        const rowsByY = new Map<number, string[]>();
        for (const item of textContent.items as Array<{ str?: string; transform?: number[] }>) {
          const str = item.str ?? '';
          if (!str.trim()) continue;
          const y = item.transform ? Math.round(item.transform[5] / 4) * 4 : 0;
          const list = rowsByY.get(y) ?? [];
          list.push(str);
          rowsByY.set(y, list);
        }

        const lines = Array.from(rowsByY.entries())
          .sort((a, b) => b[0] - a[0])
          .map(([, tokens]) => tokens.join(' '));

        const pageText = lines.join('\n');
        totalChars += pageText.trim().length;
        if (excerpts.length < 3 && pageText.trim().length > 0) {
          excerpts.push(`[p.${p}] ${pageText.trim().slice(0, 200)}`);
        }

        const pageCandidates = extractCandidatesFromTextLines(lines, p, 'TEXT_TABLE');
        for (const c of pageCandidates) {
          if (!seenGlobal.has(c.factCode)) {
            seenGlobal.add(c.factCode);
            allCandidates.push(c);
          }
        }
      }

      const ocrRequired = totalChars < 30;
      return {
        pageCount,
        ocrRequired,
        rawTextExcerpt: ocrRequired
          ? 'PDF numérisé détecté (aucune couche texte exploitable — OCR local requis).'
          : excerpts.join(' | ').slice(0, 600),
        candidates: allCandidates,
      };
    } catch {
      // Fallback: inspect raw UTF-8 text if someone uploaded a lightweight test PDF or plain text
      const rawText = fs.readFileSync(filePath, 'utf-8');
      const lines = rawText.split(/\r?\n/);
      const candidates = extractCandidatesFromTextLines(lines, 1, 'TEXT_TABLE');
      return {
        pageCount: 1,
        ocrRequired: candidates.length === 0,
        rawTextExcerpt: rawText.replace(/[^\x20-\x7E\u00C0-\u024F\s]/g, ' ').trim().slice(0, 500),
        candidates,
      };
    }
  }

  // Fallback text extraction for .txt / .docx XML
  const raw = fs.readFileSync(filePath, 'utf-8');
  const lines = raw.split(/\r?\n/);
  return {
    pageCount: 1,
    ocrRequired: false,
    rawTextExcerpt: raw.slice(0, 500),
    candidates: extractCandidatesFromTextLines(lines, 1, 'TEXT_TABLE'),
  };
}
