export const RETRY_WAITS = [500, 1500, 4000];

const worthRetrying = (status: number) => status === 408 || status === 429 || status >= 500;

export async function fetchAgain<Found>(url: string, read: (response: Response) => Promise<Found>): Promise<Found | null> {
  for (let attempt = 0; ; attempt++) {
    try {
      const response = await fetch(url);
      if (response.ok) return await read(response);
      if (!worthRetrying(response.status)) return null;
    } catch {}
    if (attempt === RETRY_WAITS.length) return null;
    await new Promise((wake) => setTimeout(wake, RETRY_WAITS[attempt]));
  }
}
