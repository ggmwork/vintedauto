import type { PriceSuggestion } from "@/types/pricing";
import type { DraftVintedProfileState } from "@/types/vinted-profile";
import type { VintedFillResultPayload } from "@/types/vinted";

export type DraftStatus = "draft" | "ready" | "listed" | "sold";

export type DraftVintedHandoffStatus =
  | "not_started"
  | "handed_off"
  | "filled_on_vinted"
  | "needs_manual_fix"
  | "fill_failed";

export interface DraftMetadata {
  brand: string | null;
  category: string | null;
  size: string | null;
  condition: string | null;
  color: string | null;
  material: string | null;
  notes: string | null;
}

export interface DraftImage {
  id: string;
  draftId: string;
  storagePath: string;
  originalFilename: string;
  sortOrder: number;
  contentType: string | null;
  sizeBytes: number | null;
  width: number | null;
  height: number | null;
}

export interface DraftGenerationSnapshot {
  title: string;
  description: string;
  keywords: string[];
  suggestedMetadata: Partial<DraftMetadata>;
  priceSuggestion: PriceSuggestion;
}

export interface DraftGenerationInfo {
  provider: "openai" | "mock" | "ollama" | "anthropic" | "local-cli";
  model: string;
  generatedAt: string;
  conditionNotes: string | null;
  snapshot: DraftGenerationSnapshot;
}

export interface DraftVintedHandoffState {
  status: DraftVintedHandoffStatus;
  lastRequestedAt: string | null;
  lastUpdatedAt: string | null;
  lastResult: VintedFillResultPayload | null;
}

export interface NotionStockAttempt {
  sourceId: string;
  product: string;
  categoryId: string | null;
  quantity: number | null;
  notes: string;
}

export interface Draft {
  id: string;
  notionStockPageId?: string;
  inboxStockItemId?: string;
  inboxStockAdopted?: boolean;
  notionStockAttempt?: NotionStockAttempt | null;
  status: DraftStatus;
  title: string | null;
  description: string | null;
  keywords: string[];
  metadata: DraftMetadata;
  priceSuggestion: PriceSuggestion | null;
  generation: DraftGenerationInfo | null;
  generationHistory: DraftGenerationInfo[];
  vintedProfile: DraftVintedProfileState;
  vintedHandoff: DraftVintedHandoffState;
  imageCount: number;
  createdAt: string;
  updatedAt: string;
}

export interface DraftDetail extends Draft {
  images: DraftImage[];
}
