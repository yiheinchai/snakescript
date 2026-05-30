/*
 * snakescript lexer — string helpers (behavior-preserving port).
 *
 * Ported verbatim from src/snakescript.js (monolith) lines 229-316:
 *   - decodeStr      (L229-267): decode Python escape sequences into a real JS
 *                                string value (codegen later JSON.stringify's it).
 *   - scanFStringParts (L270-316): split an f-string body into ordered structured
 *                                parts: {type:'text',value} | {type:'expr',source,conv,spec}.
 *
 * scanFStringParts lives in its own importable module because it is consumed both
 * by the tokenizer (to attach .parts to FSTRING tokens) AND by the codegen
 * f-string path. Both helpers are pure and dependency-free.
 *
 * Behavior is byte-identical to the monolith; no semantic change.
 */

/**
 * Decode Python string escapes in `body` into the corresponding JS string value.
 *
 * For raw strings (`raw === true`) only collapses doubled backslashes (matching
 * how readString feeds raw bodies). Otherwise decodes the standard Python escape
 * table: \n \t \r \b \f \v \0 \\ \' \" line-continuation, \xHH, \uHHHH and \u{...}.
 * Unknown escapes are passed through verbatim (backslash + char), matching CPython's
 * lenient behavior in this transpiler.
 *
 * @param {string} body  raw string body (without surrounding quotes)
 * @param {boolean} [raw] true if the literal had an r/R prefix
 * @returns {string} the decoded string value
 */
export function decodeStr(body, raw) {
  if (raw) return body.replace(/\\\\/g, "\\");
  let out = "";
  for (let k = 0; k < body.length; k++) {
    if (body[k] === "\\") {
      const nx = body[k + 1];
      switch (nx) {
        case "n": out += "\n"; k++; break;
        case "t": out += "\t"; k++; break;
        case "r": out += "\r"; k++; break;
        case "b": out += "\b"; k++; break;
        case "f": out += "\f"; k++; break;
        case "v": out += "\v"; k++; break;
        case "0": out += "\0"; k++; break;
        case "\\": out += "\\"; k++; break;
        case "'": out += "'"; k++; break;
        case '"': out += '"'; k++; break;
        case "\n": k++; break; // line continuation in string
        case "x": {
          const hex = body.substr(k + 2, 2); out += String.fromCharCode(parseInt(hex, 16));
          k += 3; break;
        }
        case "u": {
          if (body[k + 2] === "{") {
            const end = body.indexOf("}", k + 2);
            out += String.fromCodePoint(parseInt(body.slice(k + 3, end), 16));
            k = end;
          } else {
            const hex = body.substr(k + 2, 4); out += String.fromCharCode(parseInt(hex, 16));
            k += 5;
          }
          break;
        }
        default: out += "\\" + (nx || ""); k++; break;
      }
    } else out += body[k];
  }
  return out;
}

/**
 * Split an f-string body into ordered parts.
 *
 * Literal `{{`/`}}` become a single `{`/`}` in text. A `{...}` interpolation is
 * scanned with bracket-nesting awareness so that braces inside dict/call/subscript
 * sub-expressions do not terminate the field. Recognizes the conversion suffix
 * (`!r`/`!s`/`!a`) and the format-spec (`:...`) at the top level; string literals
 * inside the expression are skipped so their `:`/`}` characters are inert.
 *
 * @param {string} body raw f-string body (without surrounding quotes / f prefix)
 * @param {boolean} [raw] true if the literal had an r prefix (affects text decoding)
 * @returns {Array<{type:'text',value:string}|{type:'expr',source:string,conv:(string|null),spec:(string|null)}>}
 */
export function scanFStringParts(body, raw) {
  const parts = [];
  let text = "";
  let k = 0;
  const flush = () => { if (text) { parts.push({ type: "text", value: decodeStr(text, raw) }); text = ""; } };
  while (k < body.length) {
    const c = body[k];
    if (c === "{" && body[k + 1] === "{") { text += "{"; k += 2; continue; }
    if (c === "}" && body[k + 1] === "}") { text += "}"; k += 2; continue; }
    if (c === "{") {
      flush();
      // scan expression until matching } at depth 0
      let depth = 0, expr = "", conv = null, spec = null;
      let inSpec = false, strq = null;
      k++;
      while (k < body.length) {
        const ch = body[k];
        if (strq) {
          expr += ch;
          if (ch === "\\") { expr += body[k + 1] || ""; k += 2; continue; }
          if (ch === strq) strq = null;
          k++; continue;
        }
        if (ch === "'" || ch === '"') { strq = ch; (inSpec ? (spec += ch) : (expr += ch)); k++; continue; }
        // open brackets (track nesting so dict/call/subscript braces don't end the field)
        if (!inSpec && (ch === "(" || ch === "[" || ch === "{")) { depth++; expr += ch; k++; continue; }
        // the interpolation's own closing brace, at the top level
        if (depth === 0 && ch === "}") { k++; break; }
        // conversion (!r/!s/!a) and format-spec start, at the top level
        if (depth === 0 && !inSpec && ch === "!" && /[rsa]/.test(body[k + 1] || "") &&
          (body[k + 2] === "}" || body[k + 2] === ":")) {
          conv = body[k + 1]; k += 2; continue;
        }
        if (depth === 0 && !inSpec && ch === ":") { inSpec = true; spec = ""; k++; continue; }
        // close brackets while nested (depth > 0)
        if (!inSpec && (ch === ")" || ch === "]" || ch === "}")) { depth--; expr += ch; k++; continue; }
        if (inSpec) { spec += ch; k++; continue; }
        expr += ch; k++;
      }
      parts.push({ type: "expr", source: expr.trim(), conv, spec });
      continue;
    }
    text += c; k++;
  }
  flush();
  return parts;
}
