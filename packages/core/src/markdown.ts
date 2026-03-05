/**
 * Markdown ↔ Block conversion, wikilink extraction, and frontmatter
 * parsing / serialisation for Grotto documents.
 *
 * Performance design
 * ──────────────────
 * markdownToBlocks: ONE unified parse call for the whole document.
 *   Content is extracted via AST position offsets (O(n) string slices).
 * blocksToMarkdown: pure string assembly, no unified calls.
 *
 * Content storage contract
 * ─────────────────────────
 * heading   → content = plain text; metadata.level = 1–6
 * paragraph → content = raw markdown source (preserves **bold**, links, etc.)
 * code      → content = raw code value; metadata.language = lang (or "")
 * quote     → content = inner text with ">" prefix stripped per-line
 * list      → content = raw markdown source (bullets preserved as-is)
 * divider   → content = ""; serialises as ***
 * image     → content = URL; metadata.alt = alt text
 * callout   → content = raw text; treated as plain paragraph on serialise
 */

import remarkFrontmatter from "remark-frontmatter";
import remarkParse from "remark-parse";
import { toString } from "mdast-util-to-string";
import { unified } from "unified";
import { parse as parseYaml, stringify as stringifyYaml } from "yaml";
import type { Blockquote, Code, Heading, Image, Paragraph, Root, RootContent } from "mdast";
import type { Block, BlockType } from "./types.js";

// ── Processors (created once) ─────────────────────────────────────────────

const parserWithFrontmatter = unified().use(remarkParse).use(remarkFrontmatter, ["yaml"]);

// ── markdownToBlocks ───────────────────────────────────────────────────────

export function markdownToBlocks(markdown: string): Block[] {
  const tree = parserWithFrontmatter.parse(markdown) as Root;
  const blocks: Block[] = [];
  let pos = 0;

  for (const node of tree.children) {
    if ((node.type as string) === "yaml" || (node.type as string) === "toml") continue;
    const block = nodeToBlock(node, pos, markdown);
    if (block !== null) {
      blocks.push(block);
      pos++;
    }
  }

  return blocks;
}

function nodeToBlock(node: RootContent, position: number, source: string): Block | null {
  switch (node.type) {
    case "heading": {
      const h = node as Heading;
      return make(position, "heading", toString(h), { level: h.depth });
    }

    case "paragraph": {
      const p = node as Paragraph;
      const solo = p.children.length === 1 ? p.children[0] : undefined;
      if (solo?.type === "image") {
        const img = solo as Image;
        return make(position, "image", img.url, { alt: img.alt ?? "" });
      }
      // Use raw source slice to preserve inline markdown (bold, italic, links…)
      return make(position, "paragraph", srcOf(source, node), {});
    }

    case "code": {
      const c = node as Code;
      return make(position, "code", c.value, { language: c.lang ?? "" });
    }

    case "blockquote": {
      // Strip the ">" prefix from every line to get the inner content
      const raw = srcOf(source, node);
      const inner = raw
        .split("\n")
        .map((line) => line.replace(/^> ?/, ""))
        .join("\n")
        .trim();
      return make(position, "quote", inner, {});
    }

    case "list": {
      return make(position, "list", srcOf(source, node), {});
    }

    case "thematicBreak": {
      return make(position, "divider", "", {});
    }

    default:
      return null;
  }
}

// ── blocksToMarkdown ───────────────────────────────────────────────────────

export function blocksToMarkdown(blocks: Block[]): string {
  const sorted = [...blocks].sort((a, b) => a.position - b.position);
  if (sorted.length === 0) return "";
  return sorted.map(blockToMd).join("\n\n") + "\n";
}

function blockToMd(block: Block): string {
  switch (block.blockType) {
    case "heading": {
      const level = clampDepth(Number(block.metadata["level"]) || 1);
      return "#".repeat(level) + " " + block.content;
    }

    case "paragraph":
      return block.content;

    case "code": {
      const lang = String(block.metadata["language"] ?? "");
      return "```" + lang + "\n" + block.content + "\n```";
    }

    case "quote":
      return block.content
        .split("\n")
        .map((line) => "> " + line)
        .join("\n");

    case "list":
      return block.content;

    case "divider":
      return "***";

    case "image": {
      const alt = String(block.metadata["alt"] ?? "");
      return `![${alt}](${block.content})`;
    }

    case "callout":
      return block.content;
  }
}

// ── extractWikilinks ───────────────────────────────────────────────────────

/**
 * Returns all [[target]] wikilink targets found in the string.
 * - Empty or whitespace-only targets are ignored.
 * - Targets are trimmed of surrounding whitespace.
 */
export function extractWikilinks(text: string): string[] {
  const re = /\[\[([^\[\]]+)\]\]/g;
  const results: string[] = [];
  let match: RegExpExecArray | null;
  while ((match = re.exec(text)) !== null) {
    const raw = match[1];
    if (raw === undefined) continue;
    const trimmed = raw.trim();
    if (trimmed !== "") results.push(trimmed);
  }
  return results;
}

// ── Frontmatter ────────────────────────────────────────────────────────────

const FRONTMATTER_RE = /^---\r?\n([\s\S]*?)\r?\n---(?:\r?\n|$)/;

/**
 * Splits a markdown string into its YAML frontmatter and body.
 * Returns `{ frontmatter: {}, body: text }` when no frontmatter is present.
 */
export function parseFrontmatter(text: string): {
  frontmatter: Record<string, unknown>;
  body: string;
} {
  const match = FRONTMATTER_RE.exec(text);
  if (!match) return { frontmatter: {}, body: text };

  const raw = match[1] ?? "";
  const parsed = parseYaml(raw);
  const frontmatter: Record<string, unknown> =
    typeof parsed === "object" && parsed !== null
      ? (parsed as Record<string, unknown>)
      : {};

  const body = text.slice((match[0] ?? "").length);
  return { frontmatter, body };
}

/** Serialises a frontmatter object to a `---\n…\n---\n` block. */
export function serialiseFrontmatter(frontmatter: Record<string, unknown>): string {
  const yamlStr = stringifyYaml(frontmatter, { lineWidth: 0 }).trimEnd();
  return `---\n${yamlStr}\n---\n`;
}

// ── Helpers ────────────────────────────────────────────────────────────────

function make(
  position: number,
  blockType: BlockType,
  content: string,
  metadata: Record<string, unknown>,
): Block {
  return { id: "", documentId: "", position, blockType, content, metadata };
}

/** Extract the original source text for a node using its position offsets. */
function srcOf(source: string, node: RootContent): string {
  const start = node.position?.start.offset;
  const end = node.position?.end.offset;
  if (start === undefined || end === undefined) return "";
  return source.slice(start, end);
}

function clampDepth(n: number): 1 | 2 | 3 | 4 | 5 | 6 {
  return Math.max(1, Math.min(6, n)) as 1 | 2 | 3 | 4 | 5 | 6;
}
