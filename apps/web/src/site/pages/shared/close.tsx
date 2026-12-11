// The close above the footer, shared by the sub-pages: the visitor's own download and the live demo.
import { ButtonLink, type SiteFooterCta } from "fluid-goo";
import { useRelease } from "../../ui/release";

export function useClose(title = "Free, and yours to keep."): SiteFooterCta {
  const { cta, phone, status } = useRelease();
  return {
    title,
    lead: "Open source under AGPL-3.0. No account on the computer.",
    actions: (
      <>
        <ButtonLink size="lg" href={status === "ok" ? cta.href : "/download/"}>
          {status === "ok" ? cta.label : "Download"}
        </ButtonLink>
        <ButtonLink size="lg" variant="glass" href={phone ? "/demo/?view=phone" : "/demo/"}>
          {phone ? "Open the live demo" : "Try it live"}
        </ButtonLink>
      </>
    ),
    tone: "accent",
  };
}
