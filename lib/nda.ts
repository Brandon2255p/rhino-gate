// The mutual NDA customers accept before any code is connected. Changing the text means a new version: bump
// NDA_VERSION so everyone accepts the new one (v1_link_installation checks the current version).

import { COMPANY } from "@/lib/company";

export const NDA_VERSION = "2026-12-02";

export const NDA_TITLE = "Mutual non-disclosure and code handling agreement";

export interface NdaSection {
  heading: string;
  body: string[];
}

export const NDA_SECTIONS: NdaSection[] = [
  {
    heading: "1. Who this is between",
    body: [
      `${COMPANY.name}, a South African private company (registration number ${COMPANY.registrationNumber}), ${COMPANY.location} ("we"), and the account holder named when accepting ("you").`,
      "It covers everything you share with us through Rhino Gate: source code, pull requests, business information, plans and ideas (together, \"Confidential Information\").",
    ],
  },
  {
    heading: "2. What we use your information for",
    body: [
      "Only to review your code and advise you on its security, architecture and cost. Nothing else.",
      "We do not use your code, business idea or data to build, start, advise or invest in a competing product, and we do not share it with anyone who would.",
      "We do not use your code to train AI models. The AI provider we use for draft reviews processes it under terms that forbid training on it.",
    ],
  },
  {
    heading: "3. How we handle your code",
    body: [
      "The GitHub App has read-only access to the repositories you choose. It cannot change your code.",
      "Code is fetched into a temporary workspace for each review and deleted when the review ends. We keep findings (file, line, short description), never full copies of your code.",
      "Secrets found in your code are never stored or shown in full.",
      "Every access, review and decision is recorded in an audit log you can read in the portal.",
    ],
  },
  {
    heading: "4. Keeping it confidential",
    body: [
      "We keep your Confidential Information secret, protect it at least as carefully as our own, and only let people who review your code see it. Each of them is bound by these terms.",
      "Anything you learn about Rhino Gate's own methods and tools is confidential to us in the same way.",
      "This doesn't cover information that is already public, that we already had, or that the law requires us to disclose (we'll tell you first where we're allowed to).",
    ],
  },
  {
    heading: "5. Personal information (POPIA and GDPR)",
    body: [
      "We process personal information in your code or data only to perform the review, as your operator under POPIA and processor under GDPR.",
      "We tell you without delay if we suspect your information was accessed without permission.",
    ],
  },
  {
    heading: "6. Ending",
    body: [
      "You can uninstall the GitHub App at any time; access ends immediately. On request we delete your findings and business information within 30 days, except what the law requires us to keep.",
      "These confidentiality duties last for five years after the account closes, and for trade secrets as long as they remain trade secrets.",
    ],
  },
  {
    heading: "7. What a review is, and isn't",
    body: [
      "A review is expert advice from a senior engineer. It reduces risk; it is not a guarantee that your software is secure or free of defects.",
      "South African law applies.",
      `Questions, deletion requests or a suspected leak: ${COMPANY.email}.`,
    ],
  },
];
