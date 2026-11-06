import "server-only";
import { createServerClient } from "@supabase/ssr";
import { cookies } from "next/headers";
import { supabaseConfig } from "./config";
export async function createClient() {
  const config = supabaseConfig();
  if (!config) return null;
  const store = await cookies();
  return createServerClient(config.url, config.key, {
    cookies: {
      getAll() {
        return store.getAll();
      },
      setAll(values) {
        try {
          values.forEach(({ name, value, options }) =>
            store.set(name, value, options),
          );
        } catch {
          /* Server Components cannot write cookies; Proxy refreshes them. */
        }
      },
    },
  });
}

export async function enrolAccount(client: NonNullable<Awaited<ReturnType<typeof createClient>>>) {
  // Membership is best effort during the rollout. Auth remains available
  // while the separate operations migration is being installed.
  await client.rpc("orbi_enrol").abortSignal(AbortSignal.timeout(2500));
}
