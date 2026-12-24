import type { Metadata } from "next";
import LegalPage from "@/components/legal/LegalPage";
import SupportContact from "@/components/legal/SupportContact";

export const metadata: Metadata = {
  title: "Data Deletion Instructions",
  description: "How to request deletion of personal data processed by J10 NEXUS.",
  alternates: { canonical: "/data-deletion" },
};

export default function DataDeletionPage() {
  return (
    <LegalPage
      eyebrow="Your data"
      title="Data Deletion"
      accent="Instructions"
      intro={<p>There is no automatic delete button yet. Send us a request and a person will handle it.</p>}
      sections={[
        {
          title: "Request deletion",
          body: (
            <>
              <p>
                Contact <SupportContact subject="Data Deletion Request" /> and write “Data Deletion Request.” Include the email,
                phone number or username that was used, the business or workspace name if you know it, and what you want
                deleted.
              </p>
              <p>Do not send passwords, API keys or card details.</p>
            </>
          ),
        },
        {
          title: "If you messaged a business",
          body: (
            <p>
              The business you wrote to controls that conversation, so ask it too. If you contact us, we will work with the
              business to handle your request.
            </p>
          ),
        },
        {
          title: "Identity and workspace verification",
          body: (
            <p>
              Before deleting anything, we check that you are the person concerned, or an owner or admin of the workspace. We may
              ask you to reply from the account email or to sign in.
            </p>
          ),
        },
        {
          title: "Data covered",
          body: (
            <p>
              Your request can cover your account profile, workspace records, CRM contacts, conversations and messages, business
              setup text, connected-app settings and automation records. Deleting a workspace ends access for everyone in it and
              stops its bots.
            </p>
          ),
        },
        {
          title: "Processing timeframe and confirmation",
          body: (
            <p>
              We aim to confirm requests within 7 days and to finish within 30 days. We tell you when it is done, or why some data
              has to be kept or needs more time.
            </p>
          ),
        },
        {
          title: "Retention exceptions",
          body: (
            <p>
              We may keep the minimum needed for tax and accounting, payment records, fraud prevention, security or a legal
              dispute. Copies in provider backups are removed when those backups expire.
            </p>
          ),
        },
      ]}
    />
  );
}
