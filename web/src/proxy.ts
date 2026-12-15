import NextAuth from "next-auth";
import { authConfig } from "./auth.config";

const { auth } = NextAuth(authConfig);

// Wraps /account requests in Auth.js so the session is read (and the JWT
// refreshed) at the edge. Access control happens in the pages and API routes.
// Explicit named export so Next.js can statically verify the function shape.
export const proxy = auth(() => {});

export const config = {
  matcher: ["/account/:path*"],
};
