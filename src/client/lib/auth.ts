import { usernameClient } from "better-auth/client/plugins";
import { createAuthClient } from "better-auth/react";

export const authClient = createAuthClient({ plugins: [usernameClient()] });

export interface Me { id: string; name: string; username?: string | null; displayUsername?: string | null; rating?: number }

export function useMe() {
  const { data, isPending } = authClient.useSession();
  const me = (data?.user as Me | undefined) ?? null;
  return { me, loading: isPending, name: me?.displayUsername ?? me?.username ?? me?.name ?? "" };
}
