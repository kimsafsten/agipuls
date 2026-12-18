// Lets controls outside a form, such as the log out button, know that leaving would lose input.
let unsaved = false;

export function setUnsavedChanges(value: boolean): void {
  unsaved = value;
}

export const LEAVE_PAGE_QUESTION = "Det finns en tid som inte är sparad. Lämna sidan ändå?";

export function hasUnsavedChanges(): boolean {
  return unsaved;
}
