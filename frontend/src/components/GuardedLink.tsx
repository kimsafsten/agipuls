"use client";

import Link from "next/link";
import type { ComponentProps } from "react";
import { hasHeldClass } from "@/lib/classLock";
import { hasUnsavedChanges, LEAVE_PAGE_QUESTION } from "@/lib/unsavedChanges";

export const LEAVE_CLASS_QUESTION =
  "Du har en klass öppen på den här enheten. Om du lämnar den släpps den så att en annan enhet kan ta över. Lämna ändå?";

type Props = Omit<ComponentProps<typeof Link>, "onNavigate"> & {
  // For links that are not the deliberate way back from a class, such as "Publik vy" in the menu:
  // a tap on them by mistake would otherwise leave the class and release its lock at once.
  confirmLeavingClass?: boolean;
};

// The question to ask before leaving, or null. An unsaved time is asked about on its own, since it
// is the more specific question and leaving is then confirmed once.
function leaveQuestion(confirmLeavingClass: boolean): string | null {
  if (hasUnsavedChanges()) return LEAVE_PAGE_QUESTION;
  if (confirmLeavingClass && hasHeldClass()) return LEAVE_CLASS_QUESTION;
  return null;
}

// A link that asks before leaving a page with unsaved input. The beforeunload warning does not
// fire on in-app navigation. The flag is left alone: it is cleared when the form unmounts.
export default function GuardedLink({ confirmLeavingClass = false, ...props }: Props) {
  return (
    <Link
      {...props}
      onNavigate={(e) => {
        const question = leaveQuestion(confirmLeavingClass);
        if (question && !window.confirm(question)) {
          e.preventDefault();
        }
      }}
    />
  );
}
