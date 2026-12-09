import { useLayer } from "@neuralagent/ui";

/**
 * Fluid Goo's sheets and alerts do not know the phone router: registered here, Android's Back
 * (and the browser's) closes the overlay first instead of leaving the page under it. Escape stays
 * the library's.
 */
export const useBackCloses = (open: boolean, close: () => void) => useLayer(open, close, { escape: false });
