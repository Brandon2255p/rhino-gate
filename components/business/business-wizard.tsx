import { Button, Card, Notice, PageHeader } from "@/components/ui";
import { cn } from "@/components/ui/cn";
import type { BusinessProfile } from "@/lib/models";
import { BasicsFields, IntentFields, ReviewFields, StackFields, STEPS, type ProfileChange, type StepId } from "./profile-fields";

export function BusinessWizard({
  accountName,
  step,
  profile,
  error,
  pending,
  onChange,
  onBack,
  onNext,
  onFinish,
  onSaveDraft,
}: {
  accountName: string;
  step: StepId;
  profile: BusinessProfile;
  error: string | null;
  pending: boolean;
  onChange: ProfileChange;
  onBack: () => void;
  onNext: () => void;
  onFinish: () => void;
  onSaveDraft: () => void;
}) {
  const index = STEPS.findIndex((s) => s.id === step);
  const current = STEPS[index]!;
  const last = index === STEPS.length - 1;

  return (
    <div className="mx-auto flex max-w-2xl flex-col gap-6">
      <PageHeader eyebrow={`New business · ${accountName}`} title="Add a business">
        Four short steps. You can change everything later.
      </PageHeader>

      <ol className="grid grid-cols-4 gap-2" aria-label="Progress">
        {STEPS.map((s, i) => (
          <li key={s.id} aria-current={s.id === step ? "step" : undefined} className="flex flex-col gap-1.5">
            <span className={cn("h-1.5 rounded-full", i <= index ? "bg-kraal" : "bg-line")} />
            <span className={cn("text-xs font-semibold sm:text-sm", i === index ? "text-ink" : "text-muted")}>{s.title}</span>
          </li>
        ))}
      </ol>

      <Card>
        <form
          className="flex flex-col gap-6"
          onSubmit={(e) => {
            e.preventDefault();
            if (last) onFinish();
            else onNext();
          }}
        >
          <div>
            <h2 className="font-display text-2xl">{current.title}</h2>
            <p className="text-muted">{current.blurb}</p>
          </div>
          {error && <Notice tone="bad">{error}</Notice>}
          {step === "basics" && <BasicsFields p={profile} on={onChange} />}
          {step === "intent" && <IntentFields p={profile} on={onChange} />}
          {step === "stack" && <StackFields p={profile} on={onChange} />}
          {step === "reviews" && <ReviewFields p={profile} on={onChange} />}
          <div className="flex flex-wrap items-center justify-between gap-3 border-t border-line pt-5">
            <div className="flex gap-2">
              {index > 0 && (
                <Button variant="secondary" onClick={onBack} disabled={pending}>
                  Back
                </Button>
              )}
              {index > 0 && (
                <Button variant="ghost" onClick={onSaveDraft} disabled={pending}>
                  Save and finish later
                </Button>
              )}
            </div>
            <Button type="submit" disabled={pending || (step === "basics" && !profile.name.trim())}>
              {pending ? "Saving…" : last ? "Finish" : "Continue"}
            </Button>
          </div>
        </form>
      </Card>
    </div>
  );
}
