import type { Metadata } from "next";
import Link from "next/link";
import LegalPage from "@/components/legal/LegalPage";
import SupportContact from "@/components/legal/SupportContact";
import { CONVERSATIONS_PER_MONTH, FOUNDING_SEATS, OFFERS, SMS_SEGMENTS_PER_MONTH } from "@/lib/billing/offer-prices";

export const metadata: Metadata = {
  title: "Terms of Service",
  description: "The rules for using J10 NEXUS, including price, renewal and cancellation.",
  alternates: { canonical: "/terms" },
};

const { founding, standard } = OFFERS;

export default function TermsPage() {
  return (
    <LegalPage
      eyebrow="The agreement"
      title="Terms of"
      accent="Service"
      intro={<p>These terms apply when you create a J10 NEXUS account or use the service for your business.</p>}
      sections={[
        {
          title: "Who can use J10 NEXUS",
          body: (
            <p>
              J10 NEXUS is for businesses, not for personal or household use. You must be 18 or older and allowed to act for the
              business you sign up. You are responsible for the people you invite to your workspace.
            </p>
          ),
        },
        {
          title: "Free trial",
          body: (
            <p>
              The free trial lasts 72 hours and starts when you finish and approve your setup. It has a message limit shown in
              your account. The trial does not turn into a paid plan by itself: automated replies stop when it ends, unless you
              subscribe.
            </p>
          ),
        },
        {
          title: "Price and automatic renewal",
          body: (
            <>
              <p>
                <strong>First {FOUNDING_SEATS} clients:</strong> ${founding.setup} one-time setup, then ${founding.monthly} every
                month. <strong>After that:</strong> ${standard.setup} one-time setup, then ${standard.monthly} every month.
              </p>
              <p>
                The setup fee and the first month are charged when you subscribe. <strong>The plan then renews every month and
                your card is charged automatically until you cancel.</strong> A client who was invited to an earlier offer keeps
                the price and terms shown when they subscribed. Taxes may be added where the law requires it.
              </p>
              <p>
                The plan includes {CONVERSATIONS_PER_MONTH} AI conversations and {SMS_SEGMENTS_PER_MONTH} text segments a month. A
                conversation is one customer on one day, however many automated replies it takes. A text segment is up to 160 plain
                characters, or up to 70 with emoji or special letters, the way phone companies count it. We do not charge extra when
                you reach a limit: automated messages pause until the next month, new messages still arrive in your inbox, and you can
                still reply yourself.
              </p>
              <p>
                One US phone number for texting, its carrier registration and the text segments above are included. We set the number up
                in our own phone account after you subscribe. Phone companies decide on the registration, which can take days or weeks,
                and texting starts only after they approve it.
              </p>
              <p>Fees for accounts you open and connect yourself, such as Meta or 360dialog, are charged by those companies, not by us.</p>
            </>
          ),
        },
        {
          title: "Cancel anytime",
          body: (
            <p>
              Cancel in <strong>Settings, Billing</strong>. You keep access until the end of the month you already paid for, and
              you are not charged again. If you cannot cancel there, contact us at <SupportContact subject="Cancel my plan" /> and we
              will do it for you. Refunds are given where the law requires them.
            </p>
          ),
        },
        {
          title: "AI replies",
          body: (
            <p>
              The assistant writes replies automatically and can make mistakes. You are responsible for the information you give
              it and for checking what it tells your customers. Do not use it for emergencies, or for medical, legal or financial
              advice.
            </p>
          ),
        },
        {
          title: "Messaging your customers",
          body: (
            <>
              <p>
                Only message people who agreed to hear from you, and follow the laws and the rules of each channel, including
                WhatsApp, Telegram and phone carriers. Tell customers they are talking to an automated assistant where the law
                requires it.
              </p>
              <p>
                When a customer sends STOP, respect it on every channel. Marketing emails must include an unsubscribe link and
                your postal address.
              </p>
            </>
          ),
        },
        {
          title: "Your content and websites",
          body: (
            <p>
              You keep ownership of what you add, and you let us use it to run the service for you. You must have the right to
              everything you publish, including on website pages made with J10 NEXUS. To report content that copies your work or
              breaks the law, contact <SupportContact subject="Report content" />. We may remove it.
            </p>
          ),
        },
        {
          title: "Not allowed",
          body: (
            <p>
              No spam, fraud, harassment, illegal products or services, attempts to reach other workspaces, or attempts to get
              around limits or security. We may pause or close accounts that do this.
            </p>
          ),
        },
        {
          title: "Availability",
          body: (
            <p>
              We work to keep the service running, but we do not promise that it will never stop or that it will bring a certain
              number of customers or sales. It depends on other companies, such as messaging and AI providers, whose services can
              change or fail.
            </p>
          ),
        },
        {
          title: "Changes and contact",
          body: (
            <p>
              We will tell workspace owners before an important change to these terms or to their price takes effect. How we handle
              data is in the <Link className="font-semibold text-[#efc76b] hover:underline" href="/privacy">Privacy Policy</Link>.
              Questions: <SupportContact subject="Terms question" />.
            </p>
          ),
        },
      ]}
    />
  );
}
