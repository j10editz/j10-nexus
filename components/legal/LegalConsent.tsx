import Link from "next/link";

export interface LegalConsentValue {
  adult: boolean;
  terms: boolean;
}

export const hasLegalConsent = (value: LegalConsentValue) => value.adult && value.terms;

const box = "mt-0.5 h-4 w-4 shrink-0 cursor-pointer rounded border-white/20 bg-white/[0.05] text-[#7d41f6]";
const text = "cursor-pointer select-none text-xs leading-5 text-[#aaa4ba]";
const link = "font-medium text-[#d7b35c] hover:underline";

export default function LegalConsent({
  value,
  onChange,
  disabled,
}: {
  value: LegalConsentValue;
  onChange: (value: LegalConsentValue) => void;
  disabled?: boolean;
}) {
  return (
    <div className="space-y-2.5">
      <div className="flex items-start gap-2.5">
        <input
          id="legal-adult"
          type="checkbox"
          checked={value.adult}
          onChange={(event) => onChange({ ...value, adult: event.target.checked })}
          disabled={disabled}
          className={box}
        />
        <label htmlFor="legal-adult" className={text}>
          I am 18 or older and I am signing up for a business I am allowed to represent.
        </label>
      </div>
      <div className="flex items-start gap-2.5">
        <input
          id="legal-terms"
          type="checkbox"
          checked={value.terms}
          onChange={(event) => onChange({ ...value, terms: event.target.checked })}
          disabled={disabled}
          className={box}
        />
        <label htmlFor="legal-terms" className={text}>
          I agree to the <Link href="/terms" target="_blank" className={link}>Terms of Service</Link> and{" "}
          <Link href="/privacy" target="_blank" className={link}>Privacy Policy</Link>.
        </label>
      </div>
    </div>
  );
}
