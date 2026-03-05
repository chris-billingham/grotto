export type BlockType =
  | "paragraph"
  | "heading"
  | "code"
  | "quote"
  | "image"
  | "list"
  | "callout"
  | "divider";

export type Visibility = "public" | "private";

export interface Document {
  id: string;
  title: string;
  tags: string[];
  frontmatter: Record<string, string>;
  visibility: Visibility;
  createdAt: Date;
  updatedAt: Date;
}

export interface Block {
  id: string;
  documentId: string;
  position: number;
  blockType: BlockType;
  content: string;
  metadata: Record<string, unknown>;
}

export interface Link {
  id: string;
  sourceDocumentId: string;
  targetDocumentId: string;
  context: string;
  relationship: string;
}
