import { describe, expect, it } from "vitest";
import {
  blocksToMarkdown,
  extractWikilinks,
  markdownToBlocks,
  parseFrontmatter,
  serialiseFrontmatter,
} from "../markdown.js";

// ── Representative multi-block document ───────────────────────────────────
// Uses remark-normalised bullet (*) and divider (***) so the round-trip
// comparison is exact byte-for-byte.
const REPRESENTATIVE_DOC = [
  "# Title",
  "",
  "A paragraph with **bold** and *italic* text.",
  "",
  "```python",
  'print("hello")',
  "```",
  "",
  "> A blockquote",
  "",
  "* item 1",
  "* item 2",
  "",
  "***",
  "",
  "![alt text](https://example.com/img.png)",
  "",
].join("\n");

describe("[1.3.1] Markdown parses into correct block types", () => {
  it("heading, paragraph, and code block become 3 blocks of correct types", () => {
    const md = [
      "# My Heading",
      "",
      "A simple paragraph.",
      "",
      "```javascript",
      "const x = 1;",
      "```",
    ].join("\n");

    const blocks = markdownToBlocks(md);
    expect(blocks).toHaveLength(3);
    expect(blocks[0]?.blockType).toBe("heading");
    expect(blocks[1]?.blockType).toBe("paragraph");
    expect(blocks[2]?.blockType).toBe("code");
  });
});

describe("[1.3.2] Round-trip fidelity", () => {
  it("blocksToMarkdown(markdownToBlocks(doc)) reproduces the input exactly", () => {
    const result = blocksToMarkdown(markdownToBlocks(REPRESENTATIVE_DOC));
    expect(result).toBe(REPRESENTATIVE_DOC);
  });
});

describe("[1.3.3] Heading metadata", () => {
  it("heading blocks carry the correct level (1–6)", () => {
    const md = ["# H1", "", "## H2", "", "### H3", "", "#### H4", "", "##### H5", "", "###### H6"].join(
      "\n",
    );

    const blocks = markdownToBlocks(md);
    expect(blocks).toHaveLength(6);
    expect(blocks[0]?.metadata["level"]).toBe(1);
    expect(blocks[1]?.metadata["level"]).toBe(2);
    expect(blocks[2]?.metadata["level"]).toBe(3);
    expect(blocks[3]?.metadata["level"]).toBe(4);
    expect(blocks[4]?.metadata["level"]).toBe(5);
    expect(blocks[5]?.metadata["level"]).toBe(6);
  });
});

describe("[1.3.4] Fenced code block language", () => {
  it("```python parses to a code block with language='python'", () => {
    const md = "```python\nprint('hi')\n```";
    const blocks = markdownToBlocks(md);
    expect(blocks).toHaveLength(1);
    const block = blocks[0]!;
    expect(block.blockType).toBe("code");
    expect(block.metadata["language"]).toBe("python");
    expect(block.content).toBe("print('hi')");
  });

  it("code block without a language tag stores language=''", () => {
    const md = "```\nsome code\n```";
    const blocks = markdownToBlocks(md);
    expect(blocks[0]?.metadata["language"]).toBe("");
  });
});

describe("[1.3.5] extractWikilinks basic", () => {
  it('returns ["My Note", "Other Note"]', () => {
    const result = extractWikilinks("See [[My Note]] and [[Other Note]]");
    expect(result).toEqual(["My Note", "Other Note"]);
  });

  it("returns empty array when no wikilinks present", () => {
    expect(extractWikilinks("No links here")).toEqual([]);
  });
});

describe("[1.3.6] extractWikilinks edge cases", () => {
  it("[[]] (empty) → not extracted", () => {
    expect(extractWikilinks("[[]]")).toEqual([]);
  });

  it("[[ ]] (whitespace-only) → not extracted", () => {
    expect(extractWikilinks("[[ ]]")).toEqual([]);
  });

  it("[[[Note]]] (nested) → extracts the inner target", () => {
    // Regex matches [[Note]] starting at position 1; outer [ is not part of match
    expect(extractWikilinks("[[[Note]]]")).toEqual(["Note"]);
  });

  it("multiple wikilinks on the same line all extracted", () => {
    expect(extractWikilinks("[[A]] then [[B]] and [[C]]")).toEqual(["A", "B", "C"]);
  });

  it("wikilink targets are trimmed of surrounding whitespace", () => {
    expect(extractWikilinks("[[ Spaced Note ]]")).toEqual(["Spaced Note"]);
  });
});

describe("[1.3.7] YAML frontmatter round-trip", () => {
  it("title, tags, and custom fields survive serialise → parse", () => {
    const original: Record<string, unknown> = {
      title: "My Document",
      tags: ["alpha", "beta", "gamma"],
      author: "Ada Lovelace",
      draft: false,
    };

    const serialised = serialiseFrontmatter(original);
    // The serialised output starts with ---
    expect(serialised).toMatch(/^---\n/);

    const { frontmatter, body } = parseFrontmatter(serialised);
    expect(frontmatter).toEqual(original);
    // No body content after the closing ---
    expect(body).toBe("");
  });

  it("parseFrontmatter separates body text from frontmatter", () => {
    const raw = "---\ntitle: Hello\n---\n\nBody content here.\n";
    const { frontmatter, body } = parseFrontmatter(raw);
    expect(frontmatter["title"]).toBe("Hello");
    expect(body).toContain("Body content here.");
  });

  it("parseFrontmatter returns empty object when no frontmatter", () => {
    const { frontmatter, body } = parseFrontmatter("Just plain text.");
    expect(frontmatter).toEqual({});
    expect(body).toBe("Just plain text.");
  });
});

describe("[1.3.8] Performance: 50 KB document", () => {
  it("parses and re-serialises in under 100 ms", () => {
    // 165 sections × ~310 chars each ≈ 51 KB
    // Heading + paragraph only (no nested code/blockquote) for representative throughput.
    const sentence = "This is a representative sentence used for performance testing. ";
    const sections = Array.from({ length: 190 }, (_, i) =>
      [`# Section ${i}`, "", sentence.repeat(4)].join("\n"),
    );
    const doc = sections.join("\n\n") + "\n";
    expect(doc.length).toBeGreaterThan(50_000);

    // Warm up the JIT with the actual document size (two passes)
    markdownToBlocks(doc);
    blocksToMarkdown(markdownToBlocks(doc));

    // Measure the hot path
    const start = performance.now();
    const blocks = markdownToBlocks(doc);
    const output = blocksToMarkdown(blocks);
    const elapsed = performance.now() - start;

    expect(elapsed).toBeLessThan(100);
    expect(blocks.length).toBeGreaterThan(0);
    expect(output.length).toBeGreaterThan(0);
  });
});
