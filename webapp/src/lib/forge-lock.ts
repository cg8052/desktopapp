const KEY = "myra-forge";

export function forgeStatus(): Promise<{ unlocked: boolean }> {
  if (typeof document === "undefined") return Promise.resolve({ unlocked: false });
  return Promise.resolve({ unlocked: document.cookie.split("; ").includes(`${KEY}=1`) });
}

export function unlockForge() {
  document.cookie = `${KEY}=1; Max-Age=2592000; Path=/; SameSite=Lax`;
}

export const FORGE_PASSWORD = "lovegoddessmyra";
