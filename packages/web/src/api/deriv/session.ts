import {
  createCipheriv,
  createDecipheriv,
  createHash,
  randomBytes,
  timingSafeEqual,
} from "node:crypto";
import { and, eq, gt, lt } from "drizzle-orm";
import type { Hono } from "hono";
import { getCookie, setCookie, deleteCookie } from "hono/cookie";
import { db } from "../database";
import { derivSessions } from "../database/schema";
import { accounts, rec, txt, num } from "./provider";

const cookie = "deriv_sid";
const stateCookie = "deriv_pkce";
export function oauthConfig() {
  try {
    const origin = new URL(process.env.DERIV_PUBLIC_URL || "").origin;
    const client = process.env.DERIV_APP_ID || "";
    const secret = process.env.BETTER_AUTH_SECRET;
    if (!origin.startsWith("https://") || !/^\d+$/.test(client) || !secret || secret.length < 32)
      return null;
    return { origin, redirect: `${origin}/callback`, client, secret };
  } catch {
    return null;
  }
}
export const digest = (data: string) => createHash("sha256").update(data).digest("hex");
function encrypt(value: string, secret: string) {
  const iv = randomBytes(12);
  const cipher = createCipheriv("aes-256-gcm", Buffer.from(digest(secret), "hex"), iv);
  return Buffer.concat([
    iv,
    cipher.update(value, "utf8"),
    cipher.final(),
    cipher.getAuthTag(),
  ]).toString("base64url");
}
function decrypt(value: string, secret: string) {
  const b = Buffer.from(value, "base64url");
  const c = createDecipheriv("aes-256-gcm", Buffer.from(digest(secret), "hex"), b.subarray(0, 12));
  c.setAuthTag(b.subarray(-16));
  return Buffer.concat([c.update(b.subarray(12, -16)), c.final()]).toString();
}
export function sessionKey(headers: Headers) {
  const raw = headers.get("cookie")?.match(/(?:^|;\s*)deriv_sid=([\w-]{43})(?:;|$)/)?.[1];
  return raw ? digest(raw) : null;
}
export async function loadSession(key: string) {
  const config = oauthConfig();
  if (!config) return null;
  const [r] = await db
    .select()
    .from(derivSessions)
    .where(and(eq(derivSessions.key, key), gt(derivSessions.expires, Date.now())))
    .limit(1);
  if (!r) return null;
  try {
    return { key, token: decrypt(r.encrypted, config.secret), expires: r.expires };
  } catch {
    return null;
  }
}
export async function session(headers: Headers) {
  const key = sessionKey(headers);
  return key ? loadSession(key) : null;
}
export async function revoke(headers: Headers) {
  const key = sessionKey(headers);
  if (key) await db.delete(derivSessions).where(eq(derivSessions.key, key));
}
export function mountOAuth(app: Hono) {
  app.use("/api/deriv/oauth/*", async (c, next) => {
    c.header("Cache-Control", "no-store");
    c.header("Referrer-Policy", "no-referrer");
    await next();
  });
  app.get("/api/deriv/oauth/start", (c) => {
    const cfg = oauthConfig();
    if (!cfg) return c.redirect("/login?issue=configuration", 302);
    const state = randomBytes(24).toString("base64url"),
      verifier = randomBytes(48).toString("base64url");
    setCookie(
      c,
      stateCookie,
      encrypt(JSON.stringify({ state, verifier, until: Date.now() + 600000 }), cfg.secret),
      { httpOnly: true, secure: true, sameSite: "Lax", path: "/api/deriv/oauth", maxAge: 600 },
    );
    const q = new URLSearchParams({
      response_type: "code",
      client_id: cfg.client,
      redirect_uri: cfg.redirect,
      scope: "trade",
      state,
      code_challenge: createHash("sha256").update(verifier).digest("base64url"),
      code_challenge_method: "S256",
    });
    return c.redirect(`https://auth.deriv.com/oauth2/auth?${q}`, 302);
  });
  app.get("/api/deriv/oauth/complete", async (c) => {
    const cfg = oauthConfig(),
      nonce = getCookie(c, stateCookie),
      state = c.req.query("state"),
      code = c.req.query("code");
    deleteCookie(c, stateCookie, {
      path: "/api/deriv/oauth",
      secure: true,
      httpOnly: true,
      sameSite: "Lax",
    });
    if (!cfg || !nonce || !state || !code || state.length !== 32 || code.length > 2048)
      return c.redirect("/login?issue=callback", 302);
    try {
      const pv = JSON.parse(decrypt(nonce, cfg.secret)) as {
        state: string;
        verifier: string;
        until: number;
      };
      if (pv.until < Date.now() || !timingSafeEqual(Buffer.from(state), Buffer.from(pv.state)))
        return c.redirect("/login?issue=state", 302);
      const r = await fetch("https://auth.deriv.com/oauth2/token", {
        method: "POST",
        headers: {
          "Content-Type": "application/x-www-form-urlencoded",
          Accept: "application/json",
        },
        body: new URLSearchParams({
          grant_type: "authorization_code",
          client_id: cfg.client,
          code,
          code_verifier: pv.verifier,
          redirect_uri: cfg.redirect,
        }),
        signal: AbortSignal.timeout(8000),
        redirect: "error",
      });
      const val = rec(await r.json());
      const token = txt(val.access_token),
        ttl = num(val.expires_in);
      if (!r.ok || !token || !ttl || ttl <= 0) return c.redirect("/login?issue=exchange", 302);
      await accounts(token);
      const sid = randomBytes(32).toString("base64url");
      const maxAge = Math.min(86400, Math.floor(ttl));
      const expires = Date.now() + maxAge * 1000;
      await db.delete(derivSessions).where(lt(derivSessions.expires, Date.now()));
      // Older sessions remain encrypted until expiry so a previously authorized run can stop safely.
      await db
        .insert(derivSessions)
        .values({ key: digest(sid), encrypted: encrypt(token, cfg.secret), expires });
      setCookie(c, cookie, sid, {
        httpOnly: true,
        secure: true,
        sameSite: "Lax",
        path: "/",
        maxAge,
      });
      return c.redirect("/dashboard", 303);
    } catch {
      return c.redirect("/login?issue=exchange", 302);
    }
  });
}
