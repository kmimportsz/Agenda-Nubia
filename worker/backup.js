// Only this repository's main-branch job may request a backup.
// Its short-lived GitHub OIDC token grants no read or restore operation.
const issuer = "https://token.actions.githubusercontent.com";
const workflow =
  "kmimportsz/Agenda-Nubia/.github/workflows/backup.yml@refs/heads/main";
const audience = "urn:agenda-nubia:daily-backup";
function decode(part) {
  return Uint8Array.from(
    atob(part.replace(/-/g, "+").replace(/_/g, "/")),
    (c) => c.charCodeAt(0),
  );
}
export async function authorized(request) {
  try {
    const auth = request.headers.get("Authorization") || "";
    if (
      request.method !== "POST" ||
      auth.length > 12000 ||
      !auth.startsWith("Bearer ")
    )
      return false;
    const parts = auth.slice(7).split(".");
    if (parts.length !== 3) return false;
    const [head, body, sig] = parts;
    const parse = (p) => JSON.parse(new TextDecoder().decode(decode(p)));
    const { kid, alg } = parse(head),
      c = parse(body),
      t = Date.now() / 1000;
    if (
      alg !== "RS256" ||
      !kid ||
      c.iss !== issuer ||
      c.aud !== audience ||
      c.repository_id !== "1498553689" ||
      c.workflow_ref !== workflow ||
      c.ref !== "refs/heads/main" ||
      !["schedule", "workflow_dispatch", "push"].includes(c.event_name) ||
      !(c.exp > t && c.nbf <= t + 10 && c.iat >= t - 600 && c.iat <= t + 10)
    )
      return false;
    const res = await fetch(issuer + "/.well-known/jwks", {
      redirect: "error",
      cf: { cacheTtl: 600, cacheEverything: true },
    });
    if (!res.ok) return false;
    const jwk = (await res.json()).keys.find(
      (k) => k.kid === kid && k.kty === "RSA",
    );
    if (!jwk) return false;
    const key = await crypto.subtle.importKey(
      "jwk",
      jwk,
      { name: "RSASSA-PKCS1-v1_5", hash: "SHA-256" },
      false,
      ["verify"],
    );
    return crypto.subtle.verify(
      "RSASSA-PKCS1-v1_5",
      key,
      decode(sig),
      new TextEncoder().encode(head + "." + body),
    );
  } catch {
    return false;
  }
}
