import { z } from "zod";
import { attachmentLimit, teamSession } from "@/lib/team";

const fileSchema = z.object({ filename: z.string().min(1).max(120), data: z.string().max(720000) });

export async function GET(_request: Request, context: { params: Promise<{ id: string }> }) {
  const headers = { "Cache-Control": "private, no-store" };
  const { id } = await context.params;
  if (!z.uuid().safeParse(id).success) return new Response(null, { status: 404, headers });
  const session = await teamSession();
  if (!session) return new Response(null, { status: 401, headers });
  const { data, error } = await session.client.rpc("orbi_team_download", { file_id: id })
    .abortSignal(AbortSignal.timeout(6500));
  const file = fileSchema.safeParse(data);
  if (error && error.code !== "42501") return new Response(null, { status: 503, headers });
  if (error || !file.success) return new Response(null, { status: 404, headers });
  const content = Buffer.from(file.data.data, "base64");
  if (!content.length || content.length > attachmentLimit) return new Response(null, { status: 503, headers });
  const name = encodeURIComponent(file.data.filename).replace(/['()*]/g, (char) => `%${char.charCodeAt(0).toString(16)}`);
  return new Response(new Uint8Array(content), {
    headers: {
      ...headers,
      "Content-Type": "application/octet-stream",
      "Content-Disposition": `attachment; filename="anexo"; filename*=UTF-8''${name}`,
      "X-Content-Type-Options": "nosniff",
    },
  });
}
