import { h } from "preact";
import { Bold, IconButton, IconClose16, IconWarning16, Stack, Text } from "@create-figma-plugin/ui";
import styles from "./styles.css";

/** Danger message box. The library's Banner only has success and warning variants. */
export function DangerBox({ title, message, onDismiss }: { title: string; message: string; onDismiss?: () => void }) {
  return (
    <div class={styles.danger} role="alert">
      <span class={styles.dangerIcon}>
        <IconWarning16 />
      </span>
      <div class={styles.dangerBody}>
        <Stack space="extraSmall">
          <Text>
            <Bold>
              <span class={styles.dangerTitle}>{title}</span>
            </Bold>
          </Text>
          <Text>{message}</Text>
        </Stack>
      </div>
      {onDismiss && (
        <IconButton onClick={onDismiss} aria-label="Dismiss">
          <IconClose16 />
        </IconButton>
      )}
    </div>
  );
}
