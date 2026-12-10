// Pulls runnable code out of a model reply, for the grader.
// Lenient about formatting, strict about correctness: the same rules apply to every
// variant, so a good answer is never failed just for how the reply is laid out.
//
// TypeScript syntax (type annotations, interfaces, etc.) is deliberately NOT rescued:
// the tasks ask for plain JavaScript, so code that only runs after stripping types fails.

// A fenced code block found in the reply.
type Block = { lang: string; body: string };

// Language tags we accept as code. An empty string means "no tag". ts/typescript are
// accepted so plain JavaScript labelled as TypeScript still counts; TS syntax still fails.
const USABLE_LANGS = new Set(["", "js", "javascript", "jsx", "ts", "typescript"]);

// An opening fence: ``` followed by an optional info string (we use its first word as the tag).
const OPEN_FENCE = /^\s*```(.*)$/;
// A closing fence: ``` alone on its line.
const CLOSE_FENCE = /^\s*```\s*$/;

// Rules 1 and 3: collect every fenced block, including a final one that was never closed.
function findBlocks(reply: string): Block[] {
  const blocks: Block[] = [];
  let current: { lang: string; lines: string[] } | null = null;

  for (const line of reply.split(/\r?\n/)) {
    if (current === null) {
      const open = OPEN_FENCE.exec(line);
      if (open) {
        const lang = open[1].trim().split(/\s+/)[0].toLowerCase();
        current = { lang, lines: [] };
      }
    } else if (CLOSE_FENCE.test(line)) {
      blocks.push({ lang: current.lang, body: current.lines.join("\n") });
      current = null;
    } else {
      current.lines.push(line);
    }
  }

  // Rule 3: a reply cut off mid-block keeps everything after the opening fence line.
  if (current !== null) {
    blocks.push({ lang: current.lang, body: current.lines.join("\n") });
  }
  return blocks;
}

// True when `name` appears in `code` as a whole identifier (not part of a longer name).
function mentionsName(code: string, name: string): boolean {
  const escaped = name.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  return new RegExp(`(?<![\\w$])${escaped}(?![\\w$])`).test(code);
}

// Lines that start an export statement to delete entirely: `export { ... }`,
// `module.exports ...` and `exports.x ...`.
const EXPORT_STATEMENT = /^\s*(?:export\s*\{|module\.exports\b|exports\.)/;
// A whole line re-exporting an existing name: `export default name;`.
const EXPORT_DEFAULT_NAME = /^\s*export\s+default\s+[A-Za-z_$][\w$]*\s*;?\s*$/;

// Number of "{" minus number of "}" on a line.
function braceDelta(line: string): number {
  let delta = 0;
  for (const ch of line) {
    if (ch === "{") delta++;
    else if (ch === "}") delta--;
  }
  return delta;
}

// Rule 5: strip module syntax the grader cannot run (it evaluates code with new Function).
function cleanCode(code: string): string {
  const lines = code
    .replace(/^(\s*)export\s+default\s+(?=(?:async\s+)?function\b)/gm, "$1")
    .replace(/^(\s*)export\s+(?=(?:async\s+)?function\b)/gm, "$1")
    .replace(/^(\s*)export\s+(?=(?:const|let|var)\b)/gm, "$1")
    .split(/\r?\n/);

  const kept: string[] = [];
  for (let i = 0; i < lines.length; i++) {
    if (EXPORT_DEFAULT_NAME.test(lines[i])) continue;
    if (EXPORT_STATEMENT.test(lines[i])) {
      // The statement may span several lines (`module.exports = {\n f,\n};`):
      // keep removing lines until its opening brace is closed.
      let depth = braceDelta(lines[i]);
      while (depth > 0 && i + 1 < lines.length) {
        i++;
        depth += braceDelta(lines[i]);
      }
      continue;
    }
    kept.push(lines[i]);
  }
  return kept.join("\n").trim();
}

// Extract the code to grade from a model reply. `entry` is the task's function name.
export function extractCode(reply: string, entry: string): { code: string; found: boolean } {
  const blocks = findBlocks(reply);
  let chosen: string | null = null;

  if (blocks.length > 0) {
    // Rule 1: only JavaScript/TypeScript-tagged or untagged blocks count; python, json, bash, etc. are ignored.
    const usable = blocks.filter((b) => USABLE_LANGS.has(b.lang));
    // Rule 2: prefer the first block that mentions the entry name, else the first usable block.
    const pick = usable.find((b) => mentionsName(b.body, entry)) ?? usable[0];
    if (pick) chosen = pick.body;
  } else if (reply.includes("function") || reply.includes("=>")) {
    // Rule 4: no fences at all, but it looks like code: use the whole reply.
    chosen = reply.trim();
  }

  if (chosen === null) return { code: "", found: false };

  // Rule 6: nothing left after cleaning means nothing to grade.
  const code = cleanCode(chosen);
  return code === "" ? { code: "", found: false } : { code, found: true };
}
