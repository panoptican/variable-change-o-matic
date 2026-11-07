import test from 'node:test';
import assert from 'node:assert/strict';
import { showConfirmation } from '../src/ui/confirmation-dialog';

// Minimal DOM contract: native button activation is intentionally not implemented.
// Tests assert the document handler leaves Enter alone, then dispatch the native click.
function fixture() {
  let active: Element | undefined;
  class Element extends EventTarget {
    children: Element[] = [];
    className = '';
    textContent = '';
    removed = false;
    constructor(readonly tagName: string) { super(); }
    appendChild(child: Element) { this.children.push(child); return child; }
    focus() { active = this; }
    click() { this.dispatchEvent(new Event('click')); }
    remove() { this.removed = true; }
  }
  const document = Object.assign(new EventTarget(), {
    body: new Element('body'), createElement: (tag: string) => new Element(tag),
  });
  (globalThis as any).document = document;
  const key = (value: string) => {
    const event = Object.assign(new Event('keydown', { cancelable: true }), { key: value });
    (active ?? document).dispatchEvent(event);
    // Model bubbling to the document (EventTarget alone does not bubble).
    if (active) document.dispatchEvent(event);
    return event;
  };
  const open = (destructive = true) => {
    const result = showConfirmation({ title: 'Confirm Merge', message: 'Delete sources?', confirmText: 'Merge', destructive });
    const overlay = document.body.children.at(-1)!;
    const [cancel, confirm] = overlay.children[0].children[2].children;
    return { result, overlay, cancel, confirm };
  };
  return { document, key, open, get active() { return active; } };
}

test('destructive confirmation initially focuses Cancel; Enter does not globally merge', async () => {
  const f = fixture();
  const dialog = f.open();
  assert.equal(f.active, dialog.cancel);
  let settled = false;
  void dialog.result.then(() => { settled = true; });
  assert.equal(f.key('Enter').defaultPrevented, false);
  await Promise.resolve();
  assert.equal(settled, false);
  dialog.cancel.click(); // native Enter activation of the focused button
  assert.equal(await dialog.result, false);
  assert.equal(dialog.overlay.removed, true);
});

test('Enter on explicitly focused Merge is left to native activation', async () => {
  const f = fixture();
  const dialog = f.open();
  dialog.confirm.focus();
  assert.equal(f.key('Enter').defaultPrevented, false);
  assert.equal(dialog.overlay.removed, false);
  dialog.confirm.click();
  assert.equal(await dialog.result, true);
});

test('Escape still cancels and removes the keyboard listener', async () => {
  const f = fixture();
  const dialog = f.open();
  dialog.confirm.focus();
  assert.equal(f.key('Escape').defaultPrevented, true);
  assert.equal(await dialog.result, false);
  assert.equal(dialog.overlay.removed, true);
  assert.equal(f.key('Escape').defaultPrevented, false);
});

test('non-destructive confirmation keeps its existing default focus', async () => {
  const f = fixture();
  const dialog = f.open(false);
  assert.equal(f.active, dialog.confirm);
  dialog.cancel.click();
  assert.equal(await dialog.result, false);
});

test('Enter after explicitly moving focus to Cancel never resolves as Merge', async () => {
  const f = fixture();
  const dialog = f.open();
  dialog.confirm.focus();
  dialog.cancel.focus();
  assert.equal(f.key('Enter').defaultPrevented, false);
  assert.equal(dialog.overlay.removed, false);
  dialog.cancel.click();
  assert.equal(await dialog.result, false);
});
