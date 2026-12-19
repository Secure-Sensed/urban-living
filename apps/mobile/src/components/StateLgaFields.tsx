import { lgasOfState, listStates, stateLabel } from "@urban-living/core";

/** Nigerian state, then only that state's own LGAs. Changing the state clears the LGA. */
export default function StateLgaFields({
  state, lga, onChange, required = true,
}: { state: string; lga: string; onChange: (state: string, lga: string) => void; required?: boolean }) {
  const lgas = lgasOfState(state);
  return (
    <>
      <div className="field">
        <label htmlFor="state">State</label>
        <select id="state" required={required} value={state} onChange={(e) => onChange(e.target.value, "")}>
          <option value="">Select state</option>
          {listStates().map((s) => <option key={s} value={s}>{stateLabel(s)}</option>)}
        </select>
      </div>
      <div className="field">
        <label htmlFor="lga">Local Government Area (LGA)</label>
        <select id="lga" required={required} disabled={!state} value={lga} onChange={(e) => onChange(state, e.target.value)}>
          <option value="">{state ? "Select LGA" : "Select a state first"}</option>
          {lgas.map((l) => <option key={l} value={l}>{l}</option>)}
        </select>
      </div>
    </>
  );
}
