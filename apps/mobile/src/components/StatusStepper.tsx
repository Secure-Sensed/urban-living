import Icon from "../design/Icon.js";
export type StepState = "done" | "current" | "todo" | "rejected";
export interface Step { title: string; sub?: string; state: StepState }

// Vertical progress tracker. Done steps fill in one after another; the current step pulses.
export default function StatusStepper({ steps, label = "Account progress" }: { steps: Step[]; label?: string }) {
  return (
    <ol className="stepper" aria-label={label}>
      {steps.map((s, i) => (
        <li key={s.title} className={`step ${s.state}`} style={{ ["--i" as string]: i }} aria-current={s.state === "current" ? "step" : undefined}>
          <span className="step-dot" aria-hidden="true">{s.state === "done" ? <Icon name="check" size={16} /> : s.state === "rejected" ? <Icon name="alert" size={16} /> : s.state === "current" ? <Icon name="clock" size={16} /> : i + 1}</span>
          <div><div className="step-title">{s.title}</div>{s.sub && <div className="step-sub">{s.sub}</div>}</div>
        </li>
      ))}
    </ol>
  );
}
