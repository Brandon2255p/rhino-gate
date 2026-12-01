"use client";

import { useState } from "react";

/** Copy a fix prompt to the clipboard, and remember which one was copied for a moment */
export function useCopy() {
  const [copied, setCopied] = useState<string | null>(null);
  return {
    copied,
    onCopy: (id: string, text: string) => {
      void navigator.clipboard?.writeText(text).then(() => {
        setCopied(id);
        setTimeout(() => setCopied((c) => (c === id ? null : c)), 2000);
      });
    },
  };
}
