import { useEffect, useRef, useState } from "react";
import { NIGERIA_DIAL_CODE, formatNigerianPhoneLocal, nationalDigits, normalizeNigerianPhone } from "@urban-living/core";

const HELP = "Enter a Nigerian mobile number, for example 0803 123 4567.";

/**
 * Nigerian mobile number with a fixed +234 prefix. The person types it any usual way (0803…, 803…, +234 803…);
 * the parent receives the clean international form (+2348031234567) or "" when it is not a valid mobile number.
 */
export default function PhoneField({
  value, onChange, required = true, id = "phone",
}: { value: string; onChange: (e164: string) => void; required?: boolean; id?: string }) {
  const [typed, setTyped] = useState(value ? nationalDigits(value) : "");
  const [touched, setTouched] = useState(false);
  const ref = useRef<HTMLInputElement>(null);

  const e164 = normalizeNigerianPhone(`${NIGERIA_DIAL_CODE}${typed}`);
  const invalid = typed.length > 0 && !e164;
  const missing = required && typed.length === 0;

  // Let the browser's own form validation block submitting a bad or missing number.
  useEffect(() => {
    ref.current?.setCustomValidity(invalid ? HELP : missing ? "Please enter your phone number." : "");
  }, [invalid, missing]);

  function handleChange(raw: string) {
    const digits = nationalDigits(raw).replace(/\D/g, "").slice(0, 10);
    setTyped(digits);
    onChange(normalizeNigerianPhone(`${NIGERIA_DIAL_CODE}${digits}`) ?? "");
  }

  return (
    <div className="field">
      <label htmlFor={id}>Phone number</label>
      <div style={{ display: "flex", gap: 8 }}>
        <span aria-hidden="true" className="card" style={{ margin: 0, padding: "10px 12px", whiteSpace: "nowrap" }}>🇳🇬 {NIGERIA_DIAL_CODE}</span>
        <input
          id={id}
          ref={ref}
          type="tel"
          inputMode="tel"
          autoComplete="tel-national"
          required={required}
          placeholder="803 123 4567"
          value={typed}
          aria-invalid={invalid && touched}
          aria-describedby={`${id}-help`}
          onChange={(e) => handleChange(e.target.value)}
          onBlur={() => setTouched(true)}
          style={{ flex: 1 }}
        />
      </div>
      <div id={`${id}-help`} className="muted" style={{ fontSize: "0.8rem", marginTop: 4 }} role={invalid && touched ? "alert" : undefined}>
        {invalid && touched ? HELP : e164 ? `Saved as ${formatNigerianPhoneLocal(e164)} (${NIGERIA_DIAL_CODE} ${typed.slice(0, 3)} ${typed.slice(3, 6)} ${typed.slice(6)})` : "Without the country code, e.g. 0803 123 4567"}
      </div>
    </div>
  );
}
