import { ulid } from "ulid";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { GrottoDB } from "../db.js";
import { NoteStore } from "../NoteStore.js";

let db: GrottoDB;
let store: NoteStore;

beforeEach(() => {
  // Fresh isolated database per test
  db = new GrottoDB("test-" + ulid());
  store = new NoteStore(db);
});

afterEach(async () => {
  await db.delete();
});

describe("Documents", () => {
  it("[1.2.1] creating a document and retrieving it returns identical data", async () => {
    const doc = await store.createDocument({
      title: "My Note",
      tags: ["alpha", "beta"],
      frontmatter: { author: "Ada" },
    });

    const retrieved = await store.getDocument(doc.id);
    expect(retrieved).toEqual(doc);
  });

  it("[1.2.6] creating a document defaults visibility to 'public'", async () => {
    const doc = await store.createDocument({ title: "Untitled" });
    expect(doc.visibility).toBe("public");
  });

  it("[1.2.7] listDocuments with visibility='private' returns only private documents", async () => {
    await store.createDocument({ title: "Public A", visibility: "public" });
    await store.createDocument({ title: "Private B", visibility: "private" });
    await store.createDocument({ title: "Private C", visibility: "private" });

    const results = await store.listDocuments({ visibility: "private" });
    expect(results).toHaveLength(2);
    expect(results.every((d) => d.visibility === "private")).toBe(true);
  });
});

describe("Blocks", () => {
  it("[1.2.2] getBlocksForDocument returns 3 blocks sorted by position", async () => {
    const doc = await store.createDocument({ title: "Doc" });

    // Intentionally insert out-of-order
    await store.createBlock({ documentId: doc.id, position: 2, blockType: "paragraph", content: "C" });
    await store.createBlock({ documentId: doc.id, position: 0, blockType: "heading", content: "A" });
    await store.createBlock({ documentId: doc.id, position: 1, blockType: "code", content: "B" });

    const blocks = await store.getBlocksForDocument(doc.id);
    expect(blocks).toHaveLength(3);
    expect(blocks.map((b) => b.position)).toEqual([0, 1, 2]);
    expect(blocks.map((b) => b.content)).toEqual(["A", "B", "C"]);
  });

  it("[1.2.3] updating a block changes content and bumps parent document updatedAt", async () => {
    const doc = await store.createDocument({ title: "Doc" });
    const block = await store.createBlock({
      documentId: doc.id,
      position: 0,
      blockType: "paragraph",
      content: "original",
    });

    // Ensure clock advances
    await new Promise((r) => setTimeout(r, 5));

    const updated = await store.updateBlock(block.id, { content: "updated" });
    expect(updated?.content).toBe("updated");

    const refreshedDoc = await store.getDocument(doc.id);
    expect(refreshedDoc!.updatedAt.getTime()).toBeGreaterThan(doc.updatedAt.getTime());
  });
});

describe("Cascade deletion", () => {
  it("[1.2.4] deleting a document removes its blocks and associated links", async () => {
    const doc = await store.createDocument({ title: "Doomed" });
    const other = await store.createDocument({ title: "Survivor" });

    await store.createBlock({ documentId: doc.id, position: 0, blockType: "paragraph", content: "x" });
    // outbound link (doc → other)
    await store.createLink({
      sourceDocumentId: doc.id,
      targetDocumentId: other.id,
      context: "ref",
      relationship: "see-also",
    });
    // inbound link (other → doc)
    await store.createLink({
      sourceDocumentId: other.id,
      targetDocumentId: doc.id,
      context: "ref",
      relationship: "see-also",
    });

    await store.deleteDocument(doc.id);

    expect(await store.getDocument(doc.id)).toBeUndefined();
    expect(await store.getBlocksForDocument(doc.id)).toHaveLength(0);
    expect(await store.getLinksForDocument(doc.id)).toHaveLength(0);
    expect(await store.getBacklinksForDocument(doc.id)).toHaveLength(0);
    // Survivor should be unaffected
    expect(await store.getDocument(other.id)).toBeDefined();
  });
});

describe("Links", () => {
  it("[1.2.5] getBacklinksForDocument returns the link pointing at the target", async () => {
    const source = await store.createDocument({ title: "Source" });
    const target = await store.createDocument({ title: "Target" });

    const link = await store.createLink({
      sourceDocumentId: source.id,
      targetDocumentId: target.id,
      context: "mentions",
      relationship: "reference",
    });

    const backlinks = await store.getBacklinksForDocument(target.id);
    expect(backlinks).toHaveLength(1);
    expect(backlinks[0]).toEqual(link);
    // Forward links on source should also be set
    expect(await store.getLinksForDocument(source.id)).toHaveLength(1);
    // No backlinks on source
    expect(await store.getBacklinksForDocument(source.id)).toHaveLength(0);
  });
});

describe("Stress test", () => {
  it(
    "[1.2.8] schema handles 1000 documents × 10 blocks each without errors",
    async () => {
      // Create 1000 documents in parallel
      const docs = await Promise.all(
        Array.from({ length: 1000 }, (_, i) => store.createDocument({ title: `Doc ${i}` })),
      );

      // Bulk-insert 10 blocks per document directly via Dexie for speed
      const blocks = docs.flatMap((doc) =>
        Array.from({ length: 10 }, (_, i) => ({
          id: ulid(),
          documentId: doc.id,
          position: i,
          blockType: "paragraph" as const,
          content: `Block ${i}`,
          metadata: {} as Record<string, unknown>,
        })),
      );
      await db.blocks.bulkAdd(blocks);

      expect(await db.documents.count()).toBe(1000);
      expect(await db.blocks.count()).toBe(10_000);

      // Spot-check one document's blocks via NoteStore
      const first = docs[0]!;
      const firstBlocks = await store.getBlocksForDocument(first.id);
      expect(firstBlocks).toHaveLength(10);
      expect(firstBlocks[0]!.position).toBe(0);
      expect(firstBlocks[9]!.position).toBe(9);
    },
    30_000,
  );
});
