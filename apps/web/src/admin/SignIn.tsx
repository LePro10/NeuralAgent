import { Banner, Button, GlobeIcon, KeyIcon, Skeleton, TextField } from "fluid-goo";
import { useEffect, useState } from "react";
import { config, startSignIn } from "./api";

const LABEL: Record<string, string> = { google: "Continue with Google", github: "Continue with GitHub", neural: "Continue with Neural", test: "Test sign-in" };

export function SignIn({ error }: { error?: string }) {
  const [providers, setProviders] = useState<string[] | null>(null);
  const [failed, setFailed] = useState<string | null>(null);
  const [email, setEmail] = useState("");
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    config().then((c) => setProviders(c.providers), (e) => setFailed((e as Error).message));
  }, []);

  const go = (provider: string, extra?: Record<string, string>) => {
    setBusy(true);
    void startSignIn(provider, extra);
  };

  return (
    <>
      <header className="na-admin-gate__head">
        <h1>Admin</h1>
        <p>Sign in to manage access requests, users and devices.</p>
      </header>
      {error && <Banner tone="danger" title="Sign-in failed">{error}</Banner>}
      {failed && <Banner tone="danger" title="Could not reach the server">{failed}</Banner>}
      {!providers && !failed && <Skeleton height={48} shape="block" label="Loading sign-in options" />}
      {providers?.length === 0 && <Banner tone="warning" title="No sign-in provider is set up">Configure Google or GitHub on the relay.</Banner>}
      <div className="na-admin-gate__actions">
        {providers?.filter((p) => p !== "test").map((p) => (
          <Button key={p} fullWidth size="lg" variant={p === "google" ? "primary" : "glass"} leadingIcon={p === "github" ? <KeyIcon /> : <GlobeIcon />} loading={busy} onClick={() => go(p)}>
            {LABEL[p] ?? `Continue with ${p}`}
          </Button>
        ))}
        {providers?.includes("test") && (
          <form
            className="na-admin-gate__test"
            onSubmit={(e) => {
              e.preventDefault();
              go("test", { email, name: email.split("@")[0] ?? email });
            }}
          >
            <TextField
              label="Test sign-in (development only)"
              type="email"
              required
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="you@example.com"
            />
            <Button type="submit" variant="tinted" fullWidth loading={busy}>Test sign-in</Button>
          </form>
        )}
      </div>
    </>
  );
}
