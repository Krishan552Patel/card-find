import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { PreviewChrome } from "./_components/preview-ui";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Local Design Preview",
  robots: {
    index: false,
    follow: false,
  },
};

export default function DesignPreviewLayout({ children }: { children: React.ReactNode }) {
  if (process.env.NODE_ENV === "production") notFound();

  return <PreviewChrome>{children}</PreviewChrome>;
}
