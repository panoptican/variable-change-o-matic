export interface ConfirmationOptions {
  title: string;
  message: string;
  confirmText?: string;
  cancelText?: string;
  destructive?: boolean;
}

export function showConfirmation(options: ConfirmationOptions): Promise<boolean> {
  return new Promise((resolve) => {
    const {
      title,
      message,
      confirmText = "Confirm",
      cancelText = "Cancel",
      destructive = false,
    } = options;

    const overlay = document.createElement("div");
    overlay.className = "confirmation-overlay";

    const dialog = document.createElement("div");
    dialog.className = "confirmation-dialog";

    const titleEl = document.createElement("h3");
    titleEl.className = "confirmation-title";
    titleEl.textContent = title;
    dialog.appendChild(titleEl);

    const messageEl = document.createElement("p");
    messageEl.className = "confirmation-message";
    messageEl.textContent = message;
    dialog.appendChild(messageEl);

    const actions = document.createElement("div");
    actions.className = "confirmation-actions";

    const cancelBtn = document.createElement("button");
    cancelBtn.className = "confirmation-btn confirmation-btn-cancel";
    cancelBtn.textContent = cancelText;
    cancelBtn.addEventListener("click", () => {
      destroy();
      resolve(false);
    });
    actions.appendChild(cancelBtn);

    const confirmBtn = document.createElement("button");
    confirmBtn.className = `confirmation-btn confirmation-btn-confirm${destructive ? " confirmation-btn-destructive" : ""}`;
    confirmBtn.textContent = confirmText;
    confirmBtn.addEventListener("click", () => {
      destroy();
      resolve(true);
    });
    actions.appendChild(confirmBtn);

    dialog.appendChild(actions);
    overlay.appendChild(dialog);

    function handleKeyDown(e: KeyboardEvent) {
      // Enter belongs to the focused button's native activation, not the dialog.
      if (e.key === "Escape") {
        e.preventDefault();
        destroy();
        resolve(false);
      }
    }

    document.addEventListener("keydown", handleKeyDown);

    overlay.addEventListener("click", (e) => {
      if (e.target === overlay) {
        destroy();
        resolve(false);
      }
    });

    function destroy() {
      document.removeEventListener("keydown", handleKeyDown);
      overlay.remove();
    }

    document.body.appendChild(overlay);
    (destructive ? cancelBtn : confirmBtn).focus();
  });
}
