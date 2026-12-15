import { redirect } from "next/navigation";
import { auth } from "@/auth";
import { sessionHasRole } from "@/lib/require-role";

/**
 * Admin layout — gates every page under /admin on the admin role.
 * If the user is not logged in they go to /login.
 * If they are logged in but not admin/super_admin they get a 403 page.
 */
export default async function AdminLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const session = await auth();

  if (!session?.user?.id) {
    redirect("/login?callbackUrl=/admin");
  }

  if (!sessionHasRole(session.user.role, "admin")) {
    return (
      <div className="flex min-h-screen items-center justify-center px-4">
        <div className="max-w-sm text-center">
          <div className="mx-auto mb-4 flex h-16 w-16 items-center justify-center rounded-full bg-red-500/10">
            <svg
              className="h-8 w-8 text-red-400"
              fill="none"
              viewBox="0 0 24 24"
              stroke="currentColor"
              strokeWidth={1.5}
            >
              <path
                strokeLinecap="round"
                strokeLinejoin="round"
                d="M12 9v3.75m-9.303 3.376c-.866 1.5.217 3.374 1.948 3.374h14.71c1.73 0 2.813-1.874 1.948-3.374L13.949 3.378c-.866-1.5-3.032-1.5-3.898 0L2.697 16.126zM12 15.75h.007v.008H12v-.008z"
              />
            </svg>
          </div>
          <h1 className="mb-2 text-2xl font-bold text-white">Access denied</h1>
          <p className="text-sm text-gray-400">
            You need admin access to view this page.
          </p>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen">
      <div className="border-b border-red-900/40 bg-red-900/10 px-4 py-2 text-xs text-red-400">
        Admin area — {session.user.email}
      </div>
      {children}
    </div>
  );
}
