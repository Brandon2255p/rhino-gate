"use client";

import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import type { KnowledgeDraft } from "@/components/business/business-screen";
import type { ProfileChange, StepId } from "@/components/business/profile-fields";
import { assignRepo, deleteBusiness, deleteKnowledge, saveKnowledge, updateBusiness } from "@/lib/actions/customer";
import type { ActionResult } from "@/lib/actions/result";
import type { BusinessProfile, BusinessScreen } from "@/lib/models";

function profileOf(b: BusinessScreen["business"]): BusinessProfile {
  const { name, website, intent, customers, stage, framework, hosting, database, authProvider, paymentsProvider, aiTools, dataHeld, dataSensitivity, slaHours, slaFallback } = b;
  return { name, website, intent, customers, stage, framework, hosting, database, authProvider, paymentsProvider, aiTools, dataHeld, dataSensitivity, slaHours, slaFallback };
}

export function useBusinessViewModel(data: BusinessScreen) {
  const router = useRouter();
  const [editing, setEditing] = useState<StepId | null>(null);
  const [draft, setDraft] = useState<BusinessProfile>(() => profileOf(data.business));
  const [knowledgeDraft, setKnowledgeDraft] = useState<KnowledgeDraft | null>(null);
  const [repoToAdd, setRepoToAdd] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();
  const id = data.business.id;

  /** Runs an action, shows its error or refreshes the screen, then calls done */
  const run = (fn: () => Promise<ActionResult<unknown>>, done?: () => void) =>
    start(async () => {
      setError(null);
      const res = await fn();
      if (!res.ok) return setError(res.error);
      done?.();
      router.refresh();
    });

  const onChange: ProfileChange = (key, value) => setDraft((p) => ({ ...p, [key]: value }));

  return {
    editing,
    draft,
    knowledgeDraft,
    repoToAdd,
    error,
    pending,
    onEdit: (s: StepId) => {
      setDraft(profileOf(data.business));
      setEditing(s);
    },
    onChange,
    onSave: () => run(() => updateBusiness(id, draft), () => setEditing(null)),
    onCancel: () => setEditing(null),
    onFinishSetup: () => run(() => updateBusiness(id, {}, true)),
    onKnowledgeDraft: setKnowledgeDraft,
    onSaveKnowledge: () =>
      knowledgeDraft && run(() => saveKnowledge({ ...knowledgeDraft, businessId: id, accountId: data.business.accountId }), () => setKnowledgeDraft(null)),
    onDeleteKnowledge: (kid: string) => {
      if (window.confirm("Delete this note?")) run(() => deleteKnowledge(kid));
    },
    onRepoToAdd: setRepoToAdd,
    onAddRepo: () => run(() => assignRepo(repoToAdd, id), () => setRepoToAdd("")),
    onRemoveRepo: (repoId: string) => run(() => assignRepo(repoId, null)),
    onDelete: () => {
      if (!window.confirm(`Remove ${data.business.name}? Its notes are deleted.`)) return;
      start(async () => {
        const res = await deleteBusiness(id);
        if (!res.ok) return setError(res.error);
        router.push("/app");
        router.refresh();
      });
    },
  };
}
