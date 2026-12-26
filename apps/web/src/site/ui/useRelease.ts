// release.ts for the pages React runs. The first render is the one of the static HTML: an unknown system, no release yet.
import { useEffect, useState } from "react";
import { detectOs, isMobileOs, OS_LABEL, release, type Os, type ReleaseState } from "./release";

export function useRelease() {
  const [s, setS] = useState<ReleaseState>({ latest: null, status: "loading" });
  const [os, setOs] = useState<Os>("other");
  useEffect(() => {
    setOs(detectOs());
    return release(setS);
  }, []);
  return { ...s, os, phone: isMobileOs(os), osLabel: OS_LABEL[os] };
}
