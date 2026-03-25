/**
 * Document parser — extracts plain text from uploaded files.
 *
 * Supported formats:
 *   .txt / .md  — read as UTF-8 text directly
 *   .csv        — parse rows and join with headers as readable text
 *   .json       — pretty-print with JSON.stringify
 *   .pdf        — extract printable ASCII/UTF-8 text from raw bytes
 *   .docx       — extract text from raw XML inside the ZIP container
 *
 * Production note: For robust PDF parsing install `pdf-parse` and for DOCX
 * install `mammoth`. The fallback implementations below cover the MVP but may
 * miss complex formatting, embedded fonts, or binary-encoded content.
 */

/** Result of parsing a document buffer. */
export interface ParsedDocument {
  /** Extracted plain-text content. */
  content: string;
  /** Additional metadata extracted during parsing (page count, row count, etc.). */
  metadata: Record<string, unknown>;
}

// ---------------------------------------------------------------------------
// Public API
// ---------------------------------------------------------------------------

/**
 * Parse a document buffer into plain text.
 *
 * @param buffer   - Raw file bytes.
 * @param fileType - File extension including leading dot (e.g. ".pdf", ".txt").
 * @returns Parsed content and metadata.
 * @throws Error for unsupported file types.
 */
export async function parseDocument(
  buffer: Buffer,
  fileType: string,
): Promise<ParsedDocument> {
  const ext = fileType.toLowerCase();

  switch (ext) {
    case '.txt':
    case '.md':
      return parsePlainText(buffer);

    case '.csv':
      return parseCsv(buffer);

    case '.json':
      return parseJson(buffer);

    case '.pdf':
      return parsePdf(buffer);

    case '.docx':
      return parseDocx(buffer);

    default:
      throw new Error(`Unsupported file type: ${fileType}`);
  }
}

// ---------------------------------------------------------------------------
// Parsers
// ---------------------------------------------------------------------------

/**
 * Plain text / Markdown: read the buffer as UTF-8 directly.
 */
function parsePlainText(buffer: Buffer): ParsedDocument {
  const content = buffer.toString('utf-8');
  return {
    content,
    metadata: { charCount: content.length },
  };
}

/**
 * CSV: parse rows, join each row's fields with a tab, separate rows with
 * newlines, and prepend a human-readable header line.
 *
 * This avoids adding an external CSV library for the MVP.
 * Handles quoted fields containing commas and newlines via a simple state machine.
 */
function parseCsv(buffer: Buffer): ParsedDocument {
  const raw = buffer.toString('utf-8');
  const rows = parseCsvRows(raw);

  if (rows.length === 0) {
    return { content: '', metadata: { rowCount: 0, columnCount: 0 } };
  }

  const headers = rows[0];
  const dataRows = rows.slice(1);

  // Build readable text: "Header1: value1 | Header2: value2" per row
  const lines = dataRows.map((row) =>
    headers!
      .map((header, i) => `${header}: ${row[i] ?? ''}`)
      .join(' | '),
  );

  const content = [headers!.join(', '), ...lines].join('\n');

  return {
    content,
    metadata: {
      rowCount: dataRows.length,
      columnCount: headers!.length,
    },
  };
}

/**
 * Minimal CSV row parser — handles double-quoted fields with embedded commas.
 * Does not handle multi-line quoted fields (sufficient for MVP).
 */
function parseCsvRows(raw: string): string[][] {
  const rows: string[][] = [];

  for (const line of raw.split('\n')) {
    const trimmed = line.trimEnd();
    if (!trimmed) continue;

    const fields: string[] = [];
    let field = '';
    let inQuotes = false;

    for (let i = 0; i < trimmed.length; i++) {
      const ch = trimmed[i];

      if (ch === '"') {
        // Escaped quote inside quoted field: ""
        if (inQuotes && trimmed[i + 1] === '"') {
          field += '"';
          i++;
        } else {
          inQuotes = !inQuotes;
        }
      } else if (ch === ',' && !inQuotes) {
        fields.push(field);
        field = '';
      } else {
        field += ch;
      }
    }
    fields.push(field);
    rows.push(fields);
  }

  return rows;
}

/**
 * JSON: pretty-print the entire payload so embeddings capture key names
 * and values in a human-readable form.
 */
function parseJson(buffer: Buffer): ParsedDocument {
  const raw = buffer.toString('utf-8');
  let parsed: unknown;

  try {
    parsed = JSON.parse(raw);
  } catch {
    // If it's not valid JSON, return the raw text
    return { content: raw, metadata: { valid: false } };
  }

  const content = JSON.stringify(parsed, null, 2);
  const isArray = Array.isArray(parsed);

  return {
    content,
    metadata: {
      valid: true,
      type: isArray ? 'array' : typeof parsed,
      ...(isArray ? { itemCount: (parsed as unknown[]).length } : {}),
    },
  };
}

/**
 * PDF: extract printable text from raw bytes using a simple regex approach.
 *
 * This scans the PDF byte stream for BT/ET (Begin/End Text) operator blocks
 * and extracts string literals from Tj / TJ / ' / " operators.
 *
 * Production upgrade: replace with `pdf-parse` npm package for full fidelity:
 *   import pdfParse from 'pdf-parse';
 *   const data = await pdfParse(buffer);
 *   return { content: data.text, metadata: { pages: data.numpages } };
 */
function parsePdf(buffer: Buffer): ParsedDocument {
  const raw = buffer.toString('latin1'); // latin1 preserves byte values

  const textPieces: string[] = [];

  // Extract text from BT ... ET blocks (PDF text operators)
  const btEtPattern = /BT\s([\s\S]*?)ET/g;
  let match: RegExpExecArray | null;

  while ((match = btEtPattern.exec(raw)) !== null) {
    const block = match[1]!;

    // Match string literals: (text)Tj or [(text)]TJ
    const stringPattern = /\(([^)\\]*(?:\\.[^)\\]*)*)\)\s*(?:Tj|'|")/g;
    let strMatch: RegExpExecArray | null;

    while ((strMatch = stringPattern.exec(block)) !== null) {
      const decoded = decodePdfString(strMatch[1]!);
      if (decoded.trim()) {
        textPieces.push(decoded);
      }
    }

    // Match array form: [(str1)(str2)...]TJ
    const arrayPattern = /\[((?:\([^)]*\)|-?\d+\.?\d*\s*)*)\]\s*TJ/g;
    let arrMatch: RegExpExecArray | null;

    while ((arrMatch = arrayPattern.exec(block)) !== null) {
      const inner = arrMatch[1]!;
      const innerStrings = inner.match(/\(([^)]*)\)/g) ?? [];
      for (const s of innerStrings) {
        const decoded = decodePdfString(s.slice(1, -1));
        if (decoded.trim()) {
          textPieces.push(decoded);
        }
      }
    }
  }

  // Fallback: if no BT/ET blocks found, extract any printable ASCII text runs
  if (textPieces.length === 0) {
    const printable = raw.replace(/[^\x20-\x7E\n\r\t]/g, ' ').replace(/\s{3,}/g, '\n');
    const lines = printable
      .split('\n')
      .map((l) => l.trim())
      .filter((l) => l.length > 10); // keep meaningful lines only
    textPieces.push(...lines);
  }

  const content = textPieces.join('\n');

  return {
    content,
    metadata: {
      extractionMethod: 'regex-btEt',
      pieceCount: textPieces.length,
    },
  };
}

/** Decode common PDF string escapes (\n, \r, \t, \\, octal). */
function decodePdfString(s: string): string {
  return s
    .replace(/\\n/g, '\n')
    .replace(/\\r/g, '\r')
    .replace(/\\t/g, '\t')
    .replace(/\\\\/g, '\\')
    .replace(/\\\(/g, '(')
    .replace(/\\\)/g, ')')
    .replace(/\\([0-7]{3})/g, (_, oct) =>
      String.fromCharCode(parseInt(oct, 8)),
    );
}

/**
 * DOCX: extract text from the word/document.xml entry inside the ZIP container.
 *
 * A DOCX file is a ZIP archive. The main text lives in `word/document.xml` as
 * `<w:t>` elements. We parse those with a simple regex.
 *
 * Production upgrade: replace with `mammoth` npm package for full fidelity:
 *   import mammoth from 'mammoth';
 *   const result = await mammoth.extractRawText({ buffer });
 *   return { content: result.value, metadata: { messages: result.messages } };
 */
async function parseDocx(buffer: Buffer): Promise<ParsedDocument> {
  // Locate the word/document.xml entry in the ZIP by searching for its local
  // file header signature (PK\x03\x04) followed by the filename.
  const xmlContent = extractZipEntry(buffer, 'word/document.xml');

  if (!xmlContent) {
    return {
      content: '',
      metadata: { error: 'Could not locate word/document.xml in DOCX archive' },
    };
  }

  // Extract text from <w:t> elements (preserving whitespace attribute)
  const pieces: string[] = [];
  const wtPattern = /<w:t(?:\s[^>]*)?>([^<]*)<\/w:t>/g;
  let m: RegExpExecArray | null;

  while ((m = wtPattern.exec(xmlContent)) !== null) {
    if (m[1]) {
      pieces.push(m[1]);
    }
  }

  // Paragraph breaks: insert newline at each </w:p>
  const withBreaks = xmlContent.replace(/<\/w:p>/g, '\n');
  const textWithBreaks: string[] = [];
  const wtPatternWithBreaks = /<w:t(?:\s[^>]*)?>([^<]*)<\/w:t>/g;

  while ((m = wtPatternWithBreaks.exec(withBreaks)) !== null) {
    if (m[1]) {
      textWithBreaks.push(m[1]);
    }
  }

  const content = textWithBreaks.join('').replace(/\n{3,}/g, '\n\n').trim();

  return {
    content: content || pieces.join(' '),
    metadata: { pieceCount: pieces.length },
  };
}

/**
 * Extract a named entry from a ZIP buffer by scanning local file headers.
 * Returns the decompressed content as a UTF-8 string, or null if not found.
 *
 * This handles the STORE (method=0) compression method only, which is how
 * Word stores the XML files. For production use a proper ZIP library.
 */
function extractZipEntry(buffer: Buffer, entryName: string): string | null {
  // ZIP local file header signature: PK\x03\x04
  const sig = Buffer.from([0x50, 0x4b, 0x03, 0x04]);
  let offset = 0;

  while (offset < buffer.length - 30) {
    const idx = buffer.indexOf(sig, offset);
    if (idx === -1) break;

    // Local file header layout (offsets from start of signature):
    //   4  version needed           2 bytes
    //   6  general purpose flags    2 bytes
    //   8  compression method       2 bytes  (0=store, 8=deflate)
    //  10  last mod time            2 bytes
    //  12  last mod date            2 bytes
    //  14  crc-32                   4 bytes
    //  18  compressed size          4 bytes
    //  22  uncompressed size        4 bytes
    //  26  file name length         2 bytes
    //  28  extra field length       2 bytes
    //  30  file name                (variable)
    //  30+fnLen+extraLen  file data (variable)

    if (idx + 30 > buffer.length) break;

    const compressionMethod = buffer.readUInt16LE(idx + 8);
    const compressedSize = buffer.readUInt32LE(idx + 18);
    const fileNameLength = buffer.readUInt16LE(idx + 26);
    const extraFieldLength = buffer.readUInt16LE(idx + 28);

    const fileNameStart = idx + 30;
    const fileNameEnd = fileNameStart + fileNameLength;

    if (fileNameEnd > buffer.length) break;

    const fileName = buffer.toString('utf-8', fileNameStart, fileNameEnd);
    const dataStart = fileNameEnd + extraFieldLength;
    const dataEnd = dataStart + compressedSize;

    if (fileName === entryName) {
      if (compressionMethod === 0) {
        // STORE — data is uncompressed
        if (dataEnd <= buffer.length) {
          return buffer.toString('utf-8', dataStart, dataEnd);
        }
      } else if (compressionMethod === 8) {
        // DEFLATE — use zlib
        try {
          const zlib = require('zlib') as typeof import('zlib');
          const compressed = buffer.slice(dataStart, dataEnd);
          const decompressed = zlib.inflateRawSync(compressed);
          return decompressed.toString('utf-8');
        } catch {
          return null;
        }
      }
      break;
    }

    offset = dataStart + compressedSize;
    if (offset <= idx) break; // prevent infinite loop on malformed data
  }

  return null;
}
