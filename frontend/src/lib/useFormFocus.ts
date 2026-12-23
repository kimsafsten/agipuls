import { useEffect, useRef } from "react";

// For a form and the button that opens it, which replace each other: focus goes to the checked choice when the
// form opens, and back to the button when it closes. Attach formRef to an element around the form.
export function useFormFocus(editing: boolean) {
  const formRef = useRef<HTMLDivElement>(null);
  const editButtonRef = useRef<HTMLButtonElement>(null);
  const wasEditing = useRef(false);

  useEffect(() => {
    if (editing) {
      wasEditing.current = true;
      formRef.current?.querySelector<HTMLInputElement>("input:checked")?.focus();
    } else if (wasEditing.current) {
      wasEditing.current = false;
      editButtonRef.current?.focus();
    }
  }, [editing]);

  return { formRef, editButtonRef };
}
