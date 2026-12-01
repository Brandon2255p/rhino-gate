import { Button, Field, Input, Notice } from "@/components/ui";

export function SignInForm({
  step,
  email,
  code,
  error,
  pending,
  onEmail,
  onCode,
  onSend,
  onVerify,
  onBack,
}: {
  step: "email" | "code";
  email: string;
  code: string;
  error: string | null;
  pending: boolean;
  onEmail: (v: string) => void;
  onCode: (v: string) => void;
  onSend: () => void;
  onVerify: () => void;
  onBack: () => void;
}) {
  return (
    <form
      className="flex flex-col gap-5"
      onSubmit={(e) => {
        e.preventDefault();
        if (step === "email") onSend();
        else onVerify();
      }}
    >
      {error && <Notice tone="bad">{error}</Notice>}
      {step === "email" ? (
        <>
          <Field label="Work email" htmlFor="email" hint="We'll email you a 6-digit code. No password to remember.">
            <Input id="email" type="email" autoComplete="email" required value={email} onChange={(e) => onEmail(e.target.value)} />
          </Field>
          <Button type="submit" disabled={pending}>
            {pending ? "Sending…" : "Email me a code"}
          </Button>
        </>
      ) : (
        <>
          <p className="text-muted">
            We sent a code to <strong className="text-ink">{email}</strong>.
          </p>
          <Field label="6-digit code" htmlFor="code">
            <Input
              id="code"
              inputMode="numeric"
              autoComplete="one-time-code"
              pattern="\d{6}"
              maxLength={6}
              required
              value={code}
              onChange={(e) => onCode(e.target.value.replace(/\D/g, ""))}
              className="font-mono text-2xl tracking-[0.4em]"
            />
          </Field>
          <Button type="submit" disabled={pending || code.length !== 6}>
            {pending ? "Checking…" : "Sign in"}
          </Button>
          <Button variant="ghost" onClick={onBack}>
            Use a different email
          </Button>
        </>
      )}
    </form>
  );
}
