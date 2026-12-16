// Only this repository's main-branch job may request a backup.
// Its short-lived GitHub OIDC token grants no read or restore operation.
const issuer = "https://token.actions.githubusercontent.com";
const workflow =
  "kmimportsz/Agenda-Nubia/.github/workflows/backup.yml@refs/heads/main";
const audience = "urn:agenda-nubia:daily-backup";
function decode(part) {
  return Uint8Array.from(
    atob(
      (part + "=".repeat((4 - (part.length % 4)) % 4))
        .replace(/-/g, "+")
        .replace(/_/g, "/"),
    ),
    (c) => c.charCodeAt(0),
  );
}
export async function authorized(request) {
  let phase = "format";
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
      throw Object.assign(
        new Error(
          alg !== "RS256" || !kid
            ? "Unsupported JWT"
            : !(
                  c.exp > t &&
                  c.nbf <= t + 10 &&
                  c.iat >= t - 600 &&
                  c.iat <= t + 10
                )
              ? "Expired JWT"
              : "Origin invalid",
        ),
        { status: 401 },
      );
    phase = "discovery";
    const res = await fetch(issuer + "/.well-known/jwks", {
      redirect: "manual",
      headers: {
        "User-Agent": "Agenda-Nubia-Backup/1.0",
        Accept: "application/json",
      },
      cf: { cacheTtl: 600, cacheEverything: true },
    });
    if (!res.ok)
      throw Object.assign(new Error("JWKS HTTP " + res.status), {
        status: 503,
      });
    phase = "jwks";
    const jwk = (await res.json()).keys.find(
      (k) => k.kid === kid && k.kty === "RSA",
    );
    if (!jwk)
      throw Object.assign(new Error("JWKS key unavailable"), { status: 503 });
    phase = "import";
    const key = await crypto.subtle.importKey(
      "jwk",
      jwk,
      { name: "RSASSA-PKCS1-v1_5", hash: "SHA-256" },
      false,
      ["verify"],
    );
    phase = "signature";
    return await crypto.subtle.verify(
      "RSASSA-PKCS1-v1_5",
      key,
      decode(sig),
      new TextEncoder().encode(head + "." + body),
    );
  } catch (e) {
    if (e.status === 503 || e.status === 401) throw e;
    if (e.name === "DataError")
      throw Object.assign(new Error("JWKS data"), { status: 503 });
    throw Object.assign(new Error("OIDC " + phase), {
      status: phase === "format" ? 401 : 503,
    });
  }
}
