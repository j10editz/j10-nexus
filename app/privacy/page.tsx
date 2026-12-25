import type { Metadata } from "next";
import Link from "next/link";
import LegalPage from "@/components/legal/LegalPage";
import SupportContact from "@/components/legal/SupportContact";

export const metadata: Metadata = {
  title: "Privacy Policy",
  description: "What data J10 NEXUS handles, why, who processes it, and how to have it deleted.",
  alternates: { canonical: "/privacy" },
};

export default function PrivacyPage() {
  return (
    <LegalPage
      eyebrow="Your data"
      title="Privacy"
      accent="Policy"
      intro={
        <p>
          J10 NEXUS gives businesses an AI front desk that answers their customers. This page explains what we handle for
          those businesses, for their customers, and for visitors to this website.
        </p>
      }
      sections={[
        {
          title: "Who is responsible",
          body: (
            <>
              <p>
                For your J10 NEXUS account and this website, J10 NEXUS decides how data is used. For the customer
                conversations inside a workspace, the business that owns the workspace decides, and we process the data
                for that business.
              </p>
              <p>
                If you wrote to a business that uses J10 NEXUS, please contact that business first. You can also contact
                us: <SupportContact subject="Privacy question" />.
              </p>
            </>
          ),
        },
        {
          title: "What we handle",
          body: (
            <ul className="space-y-2">
              <li><strong>Account:</strong> name, email, sign-in method, workspace role, and your record of accepting our terms.</li>
              <li><strong>Business setup:</strong> business name, services, prices, hours, questions and answers, website pages, and other text you add.</li>
              <li><strong>Customer conversations:</strong> messages, names, phone numbers, emails, usernames, appointment requests, and notes in the CRM.</li>
              <li><strong>Connections:</strong> the keys and account details needed to connect the apps you choose. Keys are encrypted before they are stored.</li>
              <li><strong>Billing:</strong> plan, invoices and payment status. Stripe collects card details; we do not store card numbers.</li>
              <li><strong>Technical records:</strong> error logs, security logs and message delivery records.</li>
            </ul>
          ),
        },
        {
          title: "How we use it",
          body: (
            <p>
              We use this data to run the service: receive and answer messages, keep the inbox and CRM, take payments, alert
              workspace owners, prevent abuse, and give support. We do not sell personal data, and we do not use it for
              advertising.
            </p>
          ),
        },
        {
          title: "AI processing",
          body: (
            <>
              <p>
                Messages sent to an AI assistant, the business&apos;s setup text and recent conversation are sent to
                Cloudflare Workers AI to write a reply. Simple questions about hours, prices and services, and bookings, are answered
                without an AI. Some workspace tools for the business&apos;s own team can use Google Gemini or OpenAI.
              </p>
              <p>
                Before a customer message goes to the AI, we try to remove phone numbers, email addresses and card numbers.
                This is automatic and can miss things. Names, addresses and anything else written in a message may be
                included, so please do not send sensitive information to an AI assistant.
              </p>
              <p>
                Cloudflare states that it does not use this content to train AI models. Google Gemini and OpenAI handle text from the
                team tools under their own terms, which, depending on the plan in use, may allow them to review it and use it to
                improve their products.
              </p>
            </>
          ),
        },
        {
          title: "Companies that process data for us",
          body: (
            <ul className="space-y-2">
              <li><strong>Vercel:</strong> hosts the website and app.</li>
              <li><strong>Supabase:</strong> database and sign-in.</li>
              <li><strong>Cloudflare:</strong> AI replies to customers.</li>
              <li><strong>Google Gemini</strong> and, where set up, <strong>OpenAI:</strong> writing tools for the business&apos;s team.</li>
              <li><strong>Telegram, Meta (WhatsApp, Instagram), 360dialog and Twilio:</strong> carry messages on the channels a business connects. Telegram also carries alerts to a business owner who turns them on, without customer names or numbers.</li>
              <li><strong>Stripe:</strong> payments and invoices.</li>
              <li><strong>Resend:</strong> email, where it is set up.</li>
              <li>
                <strong>Google Calendar,</strong> when a business connects it: J10 reads when events start and end, to avoid booking over
                them, and adds, or removes, the bookings J10 made. We do not send calendar data to an AI, sell it, or use it for ads. Our
                use of information received from Google APIs follows the Google API Services User Data Policy, including the Limited Use
                requirements.
              </li>
              <li><strong>Google and Apple:</strong> sign-in, when you choose that button.</li>
              <li><strong>Other apps</strong> that a business connects to its own workspace.</li>
            </ul>
          ),
        },
        {
          title: "Cookies and browser storage",
          body: (
            <p>
              We use only what the service needs: cookies that keep you signed in, protect sign-in, and remember your current
              workspace, plus browser storage for choices such as read notifications and unfinished forms. On a business&apos;s website chat, your browser
              keeps a random code so you can see your own conversation again. We do not use
              advertising cookies, analytics trackers or session recording. If that changes, we will ask for your consent
              first where the law requires it.
            </p>
          ),
        },
        {
          title: "Stopping messages",
          body: (
            <p>
              Reply <strong>STOP</strong> to a business&apos;s J10 NEXUS assistant on text message, WhatsApp or Telegram to end
              automated messages. Send <strong>START</strong> to turn them back on.
            </p>
          ),
        },
        {
          title: "How long we keep data, and your rights",
          body: (
            <>
              <p>
                We keep workspace data while the workspace exists, and after that only until deletion is requested or the
                data is no longer needed. Some records, such as invoices, may have to be kept longer by law.
              </p>
              <p>
                Depending on where you live, you may have the right to see, correct, export or delete your data, or to object
                to its use. See <Link className="font-semibold text-[#efc76b] hover:underline" href="/data-deletion">how to request deletion</Link>.
              </p>
            </>
          ),
        },
        {
          title: "Security and location",
          body: (
            <p>
              Each workspace&apos;s records are separated by database access rules, and connections to the service are encrypted.
              No online service can promise perfect security. Our providers may process data in the United States and other
              countries.
            </p>
          ),
        },
        {
          title: "Adults only",
          body: (
            <p>
              J10 NEXUS accounts are for people aged 18 or older acting for a business. We do not knowingly create accounts for
              children. Tell us if you believe a child has given us data and we will delete it.
            </p>
          ),
        },
        {
          title: "Changes and contact",
          body: (
            <p>
              We will update the date above when this policy changes and tell workspace owners about important changes.
              Questions: <SupportContact subject="Privacy question" />.
            </p>
          ),
        },
      ]}
    />
  );
}
