import { inboxAccessError, inboxAccessStatus, inboxExtensionHeaders } from "@/lib/vinted/inbox-extension-auth";
import { NotionStockError, readNotionInventory } from "@/lib/vinted/notion-stock";

export function OPTIONS() {
  return new Response(null, { status: 204, headers: inboxExtensionHeaders() });
}

export async function GET(request: Request) {
  const status = inboxAccessStatus(request);
  if (status !== 200) return inboxAccessError(status);
  try {
    return Response.json(await readNotionInventory(), { headers: inboxExtensionHeaders() });
  } catch (error) {
    return Response.json({
      error: error instanceof NotionStockError ? error.message : "Check NOTION_STOCK_READ_TOKEN and NOTION_STOCK_DATA_SOURCE_ID in the local app.",
    }, {
      status: error instanceof NotionStockError ? error.status : 503,
      headers: inboxExtensionHeaders(),
    });
  }
}
