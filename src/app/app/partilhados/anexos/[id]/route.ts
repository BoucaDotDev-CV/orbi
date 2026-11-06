import { z } from "zod";
import { privateDownloadHeaders, privateFile } from "@/lib/private-download";
import { attachmentLimit, teamSession } from "@/lib/team";

export async function GET(_request: Request, context: { params: Promise<{ id: string }> }) {
  const { id } = await context.params;
  const empty = (status: number) => new Response(null, { status, headers: privateDownloadHeaders });
  if (!z.uuid().safeParse(id).success) return empty(404);
  const session = await teamSession();
  if (!session) return empty(401);
  const { data, error } = await session.client.rpc("orbi_team_download", { file_id: id })
    .abortSignal(AbortSignal.timeout(6500));
  if (error) return empty(error.code === "42501" ? 404 : 503);
  return privateFile(data, attachmentLimit);
}
