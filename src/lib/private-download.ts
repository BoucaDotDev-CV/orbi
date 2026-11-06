import "server-only";
import { z } from "zod";

export const privateDownloadHeaders = { "Cache-Control": "private, no-store", "X-Content-Type-Options": "nosniff" };
const fileSchema = z.object({ filename: z.string().min(1).max(120), data: z.string().max(720000) });

export function privateFile(data: unknown, maxBytes: number) {
  const file = fileSchema.safeParse(data);
  if (!file.success) return new Response(null, { status: 404, headers: privateDownloadHeaders });
  const content = Buffer.from(file.data.data, "base64");
  if (!content.length || content.length > maxBytes) return new Response(null, { status: 503, headers: privateDownloadHeaders });
  const name = encodeURIComponent(file.data.filename).replace(/['()*]/g, char => `%${char.charCodeAt(0).toString(16)}`);
  return new Response(new Uint8Array(content), { headers: {
    ...privateDownloadHeaders,
    "Content-Type": "application/octet-stream",
    "Content-Disposition": `attachment; filename="anexo"; filename*=UTF-8''${name}`,
  } });
}
