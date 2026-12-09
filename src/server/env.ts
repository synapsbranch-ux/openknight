import { z } from "zod";

const bool = (d: boolean) => z.enum(["true", "false"]).default(d ? "true" : "false").transform((v) => v === "true");

const schema = z.object({
  NODE_ENV: z.enum(["development", "production", "test"]).default("development"),
  PORT: z.coerce.number().default(3000),
  DATABASE_URL: z.string().min(1, "DATABASE_URL is required"),
  BETTER_AUTH_SECRET: z.string().min(32, "BETTER_AUTH_SECRET must be at least 32 characters"),
  BETTER_AUTH_URL: z.string().url().optional(),
  RAILWAY_PUBLIC_DOMAIN: z.string().optional(),
  APP_NAME: z.string().default("OpenKnight"),
  APP_TAGLINE: z.string().default("Your game. Your rules. Your server."),
  ALLOW_REGISTRATION: bool(true),
  DEFAULT_ELO: z.coerce.number().int().default(1200),
  ELO_K_FACTOR: z.coerce.number().default(32),
  INVITE_EXPIRATION_MINUTES: z.coerce.number().default(30),
  // Number of reverse-proxy hops in front of the app (Railway = 1). 0 when exposed directly.
  TRUST_PROXY: z.coerce.number().int().min(0).optional(),
  SOURCE_URL: z.string().default("https://github.com/synapsbranch-ux/openknight"),
});

const parsed = schema.safeParse(process.env);
if (!parsed.success) {
  console.error("Invalid environment:\n" + parsed.error.issues.map((i) => `  ${i.path.join(".")}: ${i.message}`).join("\n"));
  process.exit(1);
}
const e = parsed.data;

export const env = {
  ...e,
  isProd: e.NODE_ENV === "production",
  trustProxy: e.TRUST_PROXY ?? (e.RAILWAY_PUBLIC_DOMAIN ? 1 : 0),
  // On Railway the public domain is derived automatically when BETTER_AUTH_URL is not set.
  baseUrl:
    e.BETTER_AUTH_URL ??
    (e.RAILWAY_PUBLIC_DOMAIN ? `https://${e.RAILWAY_PUBLIC_DOMAIN}` : `http://localhost:${e.PORT}`),
};
