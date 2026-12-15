import { PageHeader } from "../_components/preview-ui";
import { PreviewAuth } from "../_components/preview-auth";

export default function PreviewAuthPage() {
  return (
    <>
      <PageHeader
        eyebrow="Auth Preview"
        title="Authentication surfaces"
        copy="Real login, register, and password-reset wired to the live auth APIs. Sign in here to unlock the account and admin previews with your real data."
      />

      <div className="mx-auto max-w-7xl px-4 py-10">
        <PreviewAuth />
      </div>
    </>
  );
}
