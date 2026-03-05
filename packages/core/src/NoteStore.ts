import { ulid } from "ulid";
import type { GrottoDB } from "./db.js";
import type { Block, BlockType, Document, Link, Visibility } from "./types.js";

export interface CreateDocumentInput {
  title: string;
  tags?: string[];
  frontmatter?: Record<string, string>;
  visibility?: Visibility;
}

export interface CreateBlockInput {
  documentId: string;
  position: number;
  blockType: BlockType;
  content: string;
  metadata?: Record<string, unknown>;
}

export interface CreateLinkInput {
  sourceDocumentId: string;
  targetDocumentId: string;
  context: string;
  relationship: string;
}

export class NoteStore {
  constructor(private db: GrottoDB) {}

  // ── Documents ──────────────────────────────────────────────────────────────

  async createDocument(input: CreateDocumentInput): Promise<Document> {
    const now = new Date();
    const doc: Document = {
      id: ulid(),
      title: input.title,
      tags: input.tags ?? [],
      frontmatter: input.frontmatter ?? {},
      visibility: input.visibility ?? "public",
      createdAt: now,
      updatedAt: now,
    };
    await this.db.documents.add(doc);
    return doc;
  }

  async updateDocument(
    id: string,
    updates: Partial<Omit<Document, "id" | "createdAt">>,
  ): Promise<Document | undefined> {
    const existing = await this.db.documents.get(id);
    if (!existing) return undefined;
    const updated: Document = { ...existing, ...updates, updatedAt: new Date() };
    await this.db.documents.put(updated);
    return updated;
  }

  async deleteDocument(id: string): Promise<void> {
    await this.db.transaction("rw", this.db.documents, this.db.blocks, this.db.links, async () => {
      await this.db.blocks.where("documentId").equals(id).delete();
      await this.db.links.where("sourceDocumentId").equals(id).delete();
      await this.db.links.where("targetDocumentId").equals(id).delete();
      await this.db.documents.delete(id);
    });
  }

  async getDocument(id: string): Promise<Document | undefined> {
    return this.db.documents.get(id);
  }

  async listDocuments(filter?: { visibility?: Visibility }): Promise<Document[]> {
    if (filter?.visibility !== undefined) {
      return this.db.documents.where("visibility").equals(filter.visibility).toArray();
    }
    return this.db.documents.toArray();
  }

  // ── Blocks ─────────────────────────────────────────────────────────────────

  async createBlock(input: CreateBlockInput): Promise<Block> {
    const block: Block = {
      id: ulid(),
      documentId: input.documentId,
      position: input.position,
      blockType: input.blockType,
      content: input.content,
      metadata: input.metadata ?? {},
    };
    await this.db.transaction("rw", this.db.blocks, this.db.documents, async () => {
      await this.db.blocks.add(block);
      await this.db.documents.update(input.documentId, { updatedAt: new Date() });
    });
    return block;
  }

  async updateBlock(
    id: string,
    updates: Partial<Omit<Block, "id" | "documentId">>,
  ): Promise<Block | undefined> {
    const existing = await this.db.blocks.get(id);
    if (!existing) return undefined;
    const updated: Block = { ...existing, ...updates };
    await this.db.transaction("rw", this.db.blocks, this.db.documents, async () => {
      await this.db.blocks.put(updated);
      await this.db.documents.update(existing.documentId, { updatedAt: new Date() });
    });
    return updated;
  }

  async deleteBlock(id: string): Promise<void> {
    const block = await this.db.blocks.get(id);
    if (!block) return;
    await this.db.transaction("rw", this.db.blocks, this.db.documents, async () => {
      await this.db.blocks.delete(id);
      await this.db.documents.update(block.documentId, { updatedAt: new Date() });
    });
  }

  async getBlocksForDocument(documentId: string): Promise<Block[]> {
    const blocks = await this.db.blocks.where("documentId").equals(documentId).toArray();
    return blocks.sort((a, b) => a.position - b.position);
  }

  // ── Links ──────────────────────────────────────────────────────────────────

  async createLink(input: CreateLinkInput): Promise<Link> {
    const link: Link = {
      id: ulid(),
      sourceDocumentId: input.sourceDocumentId,
      targetDocumentId: input.targetDocumentId,
      context: input.context,
      relationship: input.relationship,
    };
    await this.db.transaction("rw", this.db.links, this.db.documents, async () => {
      await this.db.links.add(link);
      await this.db.documents.update(input.sourceDocumentId, { updatedAt: new Date() });
    });
    return link;
  }

  async deleteLink(id: string): Promise<void> {
    const link = await this.db.links.get(id);
    if (!link) return;
    await this.db.transaction("rw", this.db.links, this.db.documents, async () => {
      await this.db.links.delete(id);
      await this.db.documents.update(link.sourceDocumentId, { updatedAt: new Date() });
    });
  }

  async getLinksForDocument(documentId: string): Promise<Link[]> {
    return this.db.links.where("sourceDocumentId").equals(documentId).toArray();
  }

  async getBacklinksForDocument(documentId: string): Promise<Link[]> {
    return this.db.links.where("targetDocumentId").equals(documentId).toArray();
  }
}
