export type Metadata = {
  name: string; categoryId: string | null; quantity: number | null;
  price: number | null; notes: string; version?: string | null;
};
export type CorePhoto = { id: string; name: string; hash: string };
export type CoreDraft = {
  id: string; updatedAt?: string; revision: number; title: string; description: string; product: string;
  categoryId: string; quantity: number | null; notes: string; price?: number | null;
  rootName: string; folderName: string; photos: CorePhoto[]; issues: string[];
  acknowledged: boolean; pageId?: string; sourceId?: string;
  saved?: { revision: number; title: string; description: string; photos: CorePhoto[] };
  pending?: { pageId?: string; stage: string } | null;
  fillAttempt?: { status: string } | null;
  lastFill?: { status: string };
};
export type InventoryItem = Metadata & { pageId: string; state: string | null; category: string | null };
export type Inventory = {
  sourceId: string; categories: { id: string; name: string }[];
  fields: { category: boolean; quantity: boolean; price: boolean; notes?: boolean; state: boolean };
  items: InventoryItem[];
};
export type SourceFile = { id: string; name: string; supported: boolean; handle: FileSystemFileHandle };
export type SourceFolder = { id: string; path: string; archived: boolean; mixed: boolean; files: SourceFile[] };
export type Root = { id: string; name: string; handle: FileSystemDirectoryHandle; index?: SourceFolder[]; fileCount?: number };
export type Connection = { project?: Root; sources: Root[]; needsPermission: boolean; issues: string[] };
export type MetadataOperation = { id: string; pageId: string; pending?: boolean };

type Message = { ok: boolean; message?: string; tabId?: number; tabs?: { id: number; title: string; url: string }[]; result?: { status: string; message: string } };
declare global {
  var SalesStudioStore: {
    read<T>(name: string, id?: string): Promise<T>;
    write<T extends { id: string }>(name: string, record: T): Promise<T>;
    edit(id: string, revision: number, patch: Partial<CoreDraft>): Promise<CoreDraft>;
    resetFill(id: string): Promise<CoreDraft>;
  };
  var SalesStudioNotion: {
    saveConnection(sourceId: string, token?: string): Promise<void>;
    forgetToken(): Promise<void>;
    inventory(): Promise<Inventory>;
    save(id: string, revision: number, target: string | null, updateFields: boolean): Promise<CoreDraft>;
    recover(id: string): Promise<CoreDraft>;
    discardPending(id: string): Promise<CoreDraft>;
    updateMetadata(pageId: string, expected: Metadata, patch: Partial<Metadata>, requirePreparing?: boolean): Promise<void>;
    recoverMetadata(pageId: string): Promise<void>;
    acceptMetadata(pageId: string): Promise<void>;
    uuid(value: string): boolean;
  };
  var SalesStudioPhotos: {
    restore(progress?: (message: string) => void): Promise<Connection>;
    choose(): Promise<Root>;
    permission(handle: FileSystemDirectoryHandle, ask: boolean): Promise<boolean>;
    group(root: Root, folderId: string, ids: string[], progress?: (message: string) => void): Promise<CoreDraft>;
    refreshDraft(id: string, progress?: (message: string) => void): Promise<CoreDraft>;
    unavailable(error: unknown): string;
  };
  var chrome: {
    runtime: { sendMessage(message: Record<string, unknown>): Promise<Message> };
    storage: {
      local: { get(key: string | string[]): Promise<Record<string, unknown>>; set(value: Record<string, unknown>): Promise<void>; remove(key: string): Promise<void>; setAccessLevel(value: { accessLevel: string }): Promise<void> };
      session: { remove(key: string): Promise<void> };
    };
  };
}

export async function message(type: string, data: Record<string, unknown> = {}): Promise<Message> {
  const result = await chrome.runtime.sendMessage({ type, ...data });
  if (!result?.ok) throw new Error(result?.message || "The extension could not finish this request.");
  return result;
}
