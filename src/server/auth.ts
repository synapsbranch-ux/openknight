import { betterAuth } from "better-auth";
import { drizzleAdapter } from "better-auth/adapters/drizzle";
import { username } from "better-auth/plugins";
import { db } from "./db";
import * as schema from "./db/schema";
import { env } from "./env";

export const auth = betterAuth({
  baseURL: env.baseUrl,
  secret: env.BETTER_AUTH_SECRET,
  trustedOrigins: [env.baseUrl, ...(env.isProd ? [] : ["http://localhost:5173"])],
  database: drizzleAdapter(db, { provider: "pg", schema }),
  emailAndPassword: {
    enabled: true,
    minPasswordLength: 8,
    disableSignUp: !env.ALLOW_REGISTRATION,
  },
  plugins: [username()],
  user: {
    additionalFields: {
      rating: { type: "number", defaultValue: env.DEFAULT_ELO, input: false },
    },
  },
  session: { expiresIn: 60 * 60 * 24 * 30 },
  rateLimit: {
    enabled: true,
    window: 60,
    max: 100,
    customRules: {
      "/sign-in/email": { window: 60, max: 10 },
      "/sign-in/username": { window: 60, max: 10 },
      "/sign-up/email": { window: 60, max: 5 },
      "/change-password": { window: 60, max: 5 },
    },
  },
  advanced: { useSecureCookies: env.baseUrl.startsWith("https://") },
});
