import { z } from "zod";
import { privacyParts } from "@/lib/privacy";
import { privateDownloadHeaders, privateFile } from "@/lib/private-download";
import { createClient } from "@/lib/supabase/server";
import { attachmentLimit } from "@/lib/team";

export async function GET(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const query = new URL(request.url).searchParams;
  const part = privacyParts.safeParse(query.get("parte") ?? "core");
  const file = z.uuid().safeParse(query.get("ficheiro"));
  const offset = z.string().regex(/^\d{1,8}$/).transform(Number).pipe(z.number().int().nonnegative().max(3000000))
    .safeParse(query.get("inicio") ?? "0");
  const empty = (status: number) => new Response(null, { status, headers: privateDownloadHeaders });
  if (!z.uuid().safeParse(id).success || !part.success || !offset.success
    || (part.data === "file" && !file.success)) return empty(404);
  const client = await createClient();
  if (!client || !(await client.auth.getUser()).data.user) return empty(401);
  const { data, error } = await client.rpc("orbi_privacy_export", {
    request_id: id, part: part.data, skip: offset.data, file_id: file.data ?? null,
  }).abortSignal(AbortSignal.timeout(10000));
  if (error && error.code !== "42501") return empty(503);
  if (error || data === null) return empty(404);
  if (part.data === "file") return privateFile(data, attachmentLimit);

  const root = `/conta/privacidade/${id}/exportar`;
  const payload: unknown = Array.isArray(data) ? {
    items: data.slice(0, 100).map(item => part.data === "attachments"
      ? { ...item, download: `${root}?parte=file&ficheiro=${item.id}` } : item),
    next: data.length > 100 ? `${root}?parte=${part.data}&inicio=${offset.data + 100}` : null,
  } : data;
  return Response.json(payload, { headers: {
    ...privateDownloadHeaders, "Content-Disposition": `attachment; filename="orbi-${part.data}.json"`,
  } });
}
