import { withHiddenInstanceChildrenAsync } from './traverse';

/**
 * Select a layer named in a warning and bring it into view, switching pages if needed.
 * Returns false, after telling the user, when the layer is gone.
 */
export async function selectNode(id: string): Promise<boolean> {
  // Hidden layers inside instances are only found with this flag off.
  const node = await withHiddenInstanceChildrenAsync(() => figma.getNodeByIdAsync(id));
  if (!node || node.removed || node.type === 'DOCUMENT' || node.type === 'PAGE') {
    figma.notify('That layer is no longer in this file.');
    return false;
  }
  let page: BaseNode | null = node.parent;
  while (page && page.type !== 'PAGE') page = page.parent;
  if (page?.type === 'PAGE' && page !== figma.currentPage) await figma.setCurrentPageAsync(page);
  const scene = node as SceneNode;
  figma.currentPage.selection = [scene];
  figma.viewport.scrollAndZoomIntoView([scene]);
  return true;
}
