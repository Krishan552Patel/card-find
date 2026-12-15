import NextAuth from "next-auth";
import { NextResponse } from "next/server";
import { authConfig } from "./auth.config";

const { auth } = NextAuth(authConfig);

// Explicit named export so Next.js can statically verify the function shape.
export const proxy = auth((request) => {
  if (request.nextUrl.pathname.startsWith("/design-preview")) {
    if (process.env.NODE_ENV === "production") {
      return new Response("Not Found", { status: 404 });
    }

    return NextResponse.next();
  }
});

export const config = {
  matcher: ["/account/:path*", "/design-preview/:path*"],
};
