import type { PrStatus, RiskTier, Severity } from "@/lib/models";
import { SEVERITY_TONE, STATUS, TIERS } from "@/lib/format";
import { Badge } from "./index";

export function TierBadge({ tier }: { tier: RiskTier | null }) {
  if (!tier) return <Badge>Not analysed</Badge>;
  return (
    <Badge tone={TIERS[tier].tone}>
      {tier.toUpperCase()} · {TIERS[tier].label}
    </Badge>
  );
}

export function StatusBadge({ status }: { status: PrStatus }) {
  return <Badge tone={STATUS[status].tone}>{STATUS[status].label}</Badge>;
}

export function SeverityBadge({ severity }: { severity: Severity }) {
  return <Badge tone={SEVERITY_TONE[severity]}>{severity[0]!.toUpperCase() + severity.slice(1)}</Badge>;
}
