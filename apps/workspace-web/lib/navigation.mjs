/** Ignore incomplete native/synthetic key events and let editable controls own typing. */
export function workspaceShortcut(event) {
  if (typeof event?.key !== 'string' || event.isComposing || event.altKey) return null;
  const key = event.key.toLowerCase();
  if (key === 'escape') return 'close';
  if (key === 'k' && (event.ctrlKey || event.metaKey)) return 'search';
  const target = event.target;
  const editable = target?.isContentEditable || ['INPUT', 'TEXTAREA', 'SELECT'].includes(target?.tagName)
    || target?.closest?.('[contenteditable="true"], [role="textbox"]');
  return key === '/' && !editable && !event.ctrlKey && !event.metaKey ? 'search' : null;
}
export function savedAppIds(value, knownIds, limit = 60) {
  return Array.isArray(value) ? [...new Set(value.filter(id => typeof id === 'string' && knownIds.includes(id)))].slice(0, limit) : [];
}
