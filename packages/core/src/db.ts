import Dexie, { type Table } from "dexie";
import type { Block, Document, Link } from "./types.js";

export class GrottoDB extends Dexie {
  documents!: Table<Document, string>;
  blocks!: Table<Block, string>;
  links!: Table<Link, string>;

  constructor(name = "GrottoDB") {
    super(name);
    this.version(1).stores({
      documents: "id, visibility, createdAt, updatedAt",
      blocks: "id, documentId, position",
      links: "id, sourceDocumentId, targetDocumentId",
    });
  }
}
