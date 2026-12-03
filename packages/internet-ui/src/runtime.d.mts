/** Mount the shared browser tools; call the disposer when the host unmounts. */
export function mountInternet(
  root: HTMLElement,
  key?: string,
  routes?: Record<string, string>
): () => void;
