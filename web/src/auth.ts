import NextAuth from "next-auth";
import Credentials from "next-auth/providers/credentials";
import bcrypt from "bcryptjs";
import { getUserByEmail } from "@/lib/auth-queries";
import { checkRateLimit, getClientIp } from "@/lib/rate-limit";
import { authConfig } from "./auth.config";

// A real bcrypt hash of a random throwaway string, compared against when no
// account matches. Without it a missing email returns immediately while a wrong
// password costs a full bcrypt (~100ms), and that gap alone tells an attacker
// which addresses are registered. Hardcoded rather than hashed at import so a
// cold start doesn't pay for it.
const ABSENT_USER_HASH = "$2b$10$TrDrv/5NntEvS6bQzJAEvOVN1FNxshh.h5KGy188lCPvB2ooLkUIq";

// Two budgets, because the two attacks look different: spraying many accounts
// from one host, and grinding one account from many hosts.
const LOGIN_WINDOW_MS = 15 * 60 * 1000;
const LOGIN_ATTEMPTS_PER_IP = 20;
const LOGIN_ATTEMPTS_PER_EMAIL = 10;

export const { handlers, signIn, signOut, auth } = NextAuth({
  ...authConfig,
  providers: [
    Credentials({
      credentials: {
        email: { label: "Email", type: "email" },
        password: { label: "Password", type: "password" },
      },
      authorize: async (credentials, request) => {
        if (!credentials?.email || !credentials?.password) return null;

        const email = (credentials.email as string).trim().toLowerCase();

        // Every other auth route is throttled; this one — the only place where
        // guessing actually pays off — was not.
        const ip = getClientIp(request as unknown as { headers?: Headers } | undefined);
        const allowed = await Promise.all([
          checkRateLimit(`auth:login:ip:${ip}`, LOGIN_ATTEMPTS_PER_IP, LOGIN_WINDOW_MS),
          checkRateLimit(`auth:login:email:${email}`, LOGIN_ATTEMPTS_PER_EMAIL, LOGIN_WINDOW_MS),
        ]);
        if (allowed.some((ok) => !ok)) return null;

        const user = await getUserByEmail(email);
        const valid = await bcrypt.compare(
          credentials.password as string,
          user?.password_hash ?? ABSENT_USER_HASH
        );
        if (!user || !valid) return null;

        return { id: user.id, email: user.email, name: user.name ?? undefined, role: user.role };
      },
    }),
  ],
});
