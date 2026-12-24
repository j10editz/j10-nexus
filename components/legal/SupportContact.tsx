import { FOUNDER_LINKEDIN, SUPPORT_EMAIL } from "@/lib/legal";

const style = "font-semibold text-[#efc76b] hover:underline";

/** The address people can really reach us at. */
export default function SupportContact({ subject }: { subject?: string }) {
  if (!SUPPORT_EMAIL) {
    return (
      <a className={style} href={FOUNDER_LINKEDIN} target="_blank" rel="noopener noreferrer">
        Jeefthe Richeder Osne on LinkedIn
      </a>
    );
  }
  return (
    <a className={style} href={`mailto:${SUPPORT_EMAIL}${subject ? `?subject=${encodeURIComponent(subject)}` : ""}`}>
      {SUPPORT_EMAIL}
    </a>
  );
}
