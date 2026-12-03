export function serviceOrigin(value: string): string;
export function fetchService(base: string, route: string, options?: RequestInit, fetcher?: typeof fetch): Promise<Response>;
