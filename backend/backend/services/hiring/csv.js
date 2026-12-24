/**
 * CSV reading and writing for hiring imports and exports (RFC 4180).
 *
 * Writing guards against spreadsheet formula injection: a text cell that begins with
 * = + - @, a tab or a carriage return is written with a leading apostrophe, so a
 * spreadsheet shows it as text instead of running it. Reading removes that apostrophe
 * again, so an exported file can be imported unchanged.
 */
const ApiError = require("../../utils/ApiError");

const FORMULA_START = /^[=+\-@\t\r]/;

/** One cell as CSV text. Numbers and booleans are written as they are; text, including a list joined with " | ", is guarded. */
const cell = (value) => {
    if (value === null || value === undefined) return "";
    let text;
    if (typeof value === "number" || typeof value === "bigint") text = String(value);
    else if (typeof value === "boolean") text = value ? "yes" : "no";
    else {
        text = Array.isArray(value) ? value.map((v) => String(v)).join(" | ") : String(value);
        if (FORMULA_START.test(text)) text = `'${text}`;
    }
    return /[",\r\n]/.test(text) ? `"${text.replace(/"/g, "\"\"")}"` : text;
};

/**
 * Writes rows as CSV. `columns` is a list of { key, label } (or plain keys); each row is an
 * object read by key. Lines end with CRLF and the text starts with a byte-order mark so
 * spreadsheet programs read UTF-8 correctly.
 */
const toCsv = (columns, rows, { bom = true } = {}) => {
    const cols = columns.map((c) => (typeof c === "string" ? { key: c, label: c } : c));
    const lines = [cols.map((c) => cell(c.label)).join(",")];
    for (const row of rows) lines.push(cols.map((c) => cell(row[c.key])).join(","));
    return `${bom ? "\uFEFF" : ""}${lines.join("\r\n")}\r\n`;
};

/**
 * Reads CSV text into { headers, rows }, where each row is an array of strings and
 * `line` numbers (1-based, counting the header as line 1) are kept for error reports.
 * Blank lines are skipped. Throws a 400 error for malformed input or when a limit is passed.
 */
const parseCsv = (input, { maxRows = 1000, maxColumns = 80, maxCell = 10000, maxBytes = 2 * 1024 * 1024 } = {}) => {
    if (typeof input !== "string") throw ApiError.badRequest("The file must be CSV text", [{ field: "csv" }]);
    if (Buffer.byteLength(input, "utf8") > maxBytes) {
        throw ApiError.badRequest(`The file is larger than ${Math.round(maxBytes / 1024 / 1024)} MB`, [{ field: "csv" }]);
    }
    const text = input.charCodeAt(0) === 0xfeff ? input.slice(1) : input;
    const records = [];
    let record = [];
    let field = "";
    let quoted = false;
    let afterQuote = false;
    let line = 1;
    let recordLine = 1;
    const endField = () => {
        if (field.length > maxCell) throw ApiError.badRequest(`A cell on line ${recordLine} is longer than ${maxCell} characters`, [{ field: "csv", line: recordLine }]);
        record.push(field);
        if (record.length > maxColumns) throw ApiError.badRequest(`Line ${recordLine} has more than ${maxColumns} columns`, [{ field: "csv", line: recordLine }]);
        field = "";
        afterQuote = false;
    };
    const endRecord = () => {
        endField();
        if (!(record.length === 1 && record[0] === "")) {
            records.push({ line: recordLine, cells: record });
            if (records.length > maxRows + 1) throw ApiError.badRequest(`The file has more than ${maxRows} rows. Split it into smaller files.`, [{ field: "csv" }]);
        }
        record = [];
    };
    for (let i = 0; i < text.length; i += 1) {
        const ch = text[i];
        if (quoted) {
            if (ch === "\"") {
                if (text[i + 1] === "\"") { field += "\""; i += 1; } else { quoted = false; afterQuote = true; }
            } else {
                if (ch === "\n") line += 1;
                field += ch;
            }
            continue;
        }
        if (ch === "\"") {
            if (field.length || afterQuote) throw ApiError.badRequest(`Line ${line} has a quote in the middle of a cell. Put the whole cell in quotes and double any quotes inside it.`, [{ field: "csv", line }]);
            quoted = true;
        } else if (ch === ",") {
            endField();
        } else if (ch === "\r" || ch === "\n") {
            if (ch === "\r" && text[i + 1] === "\n") i += 1;
            endRecord();
            line += 1;
            recordLine = line;
        } else {
            if (afterQuote) throw ApiError.badRequest(`Line ${line} has text after a closing quote`, [{ field: "csv", line }]);
            field += ch;
        }
    }
    if (quoted) throw ApiError.badRequest(`A quoted cell that starts on line ${recordLine} is never closed`, [{ field: "csv", line: recordLine }]);
    if (field.length || record.length || afterQuote) endRecord();
    if (!records.length) throw ApiError.badRequest("The file is empty", [{ field: "csv" }]);
    const headers = records[0].cells.map((h) => h.trim().toLowerCase().replace(/\s+/g, "_"));
    const seen = new Set();
    for (const h of headers) {
        if (!h) throw ApiError.badRequest("Every column needs a heading on the first line", [{ field: "csv", line: 1 }]);
        if (seen.has(h)) throw ApiError.badRequest(`The heading "${h}" appears twice`, [{ field: "csv", line: 1 }]);
        seen.add(h);
    }
    const unguard = (v) => (/^'[=+\-@\t\r]/.test(v) ? v.slice(1) : v);
    const rows = records.slice(1).map((r) => ({ line: r.line, cells: r.cells.map(unguard) }));
    return { headers, rows };
};

/** Turns parsed rows into objects keyed by heading. Extra cells are ignored; missing cells are "". */
const asObjects = ({ headers, rows }) => rows.map((r) => {
    const obj = { _line: r.line };
    headers.forEach((h, i) => { obj[h] = (r.cells[i] ?? "").trim(); });
    return obj;
});

module.exports = { toCsv, parseCsv, asObjects, cell };
