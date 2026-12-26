// What the server says, in words for the person who reads them, and with what to do now.

/** A sentence: it starts big and ends with a stop. */
const sentence = (s: string) => (s ? s[0]!.toUpperCase() + s.slice(1) + (/[.!?…]$/.test(s) ? "" : ".") : s);

export function plain(message: string): string {
  if (/too many devices/i.test(message)) return "This account has too many devices. On your computer open Settings → Remote access and remove one you no longer use. Then sign in again.";
  if (/relay is not reachable/i.test(message)) return "NeuralAgent's server cannot be reached. Check this device's internet connection.";
  return sentence(message);
}

/** The computer list while there is no way to the computers. */
export const waitWords = (online: boolean) =>
  (online ? "NeuralAgent's server does not answer." : "This device is not connected to the internet.") + " NeuralAgent keeps trying by itself.";
