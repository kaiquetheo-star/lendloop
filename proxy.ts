import { clerkMiddleware } from "@clerk/nextjs/server";

// Authorization lives in the Convex functions; this only attaches the session.
export default clerkMiddleware();

export const config = {
  matcher: [
    "/((?!_next|[^?]*\\.(?:html?|css|js(?!on)|jpe?g|webp|png|gif|svg|ttf|woff2?|ico)).*)",
    "/(api|trpc)(.*)",
    "/__clerk/(.*)",
  ],
};
