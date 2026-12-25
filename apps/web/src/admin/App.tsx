import { Button, EmptyState, Skeleton, SignOutIcon, NosignIcon, ExclamationmarkTriangleFillIcon } from "fluid-goo";
import { useCallback, useEffect, useState } from "react";
import { LogoMark } from "@neuralagent/ui/components/effects/Logo.tsx";
import { ApiError, api, finishSignIn, hasStoredSession, onSignedOut, restore, signOut, type Session } from "./api";
import { Dashboard } from "./Dashboard";
import { SignIn } from "./SignIn";

type State =
  | { at: "loading" }
  | { at: "signin"; error?: string }
  | { at: "denied"; email: string }
  | { at: "ready"; session: Session }
  | { at: "failed"; message: string };

/** Centered column used by every pre-dashboard screen. */
export function Screen({ children }: { children: React.ReactNode }) {
  return (
    <main className="na-admin-gate">
      <div className="na-admin-gate__column">
        <a href="/" className="na-admin-gate__brand" aria-label="NeuralAgent">
          <LogoMark size={28} />
          <span>NeuralAgent</span>
        </a>
        {children}
      </div>
    </main>
  );
}

export function App() {
  const [state, setState] = useState<State>({ at: "loading" });

  const check = useCallback(async () => {
    try {
      const session = await api.session();
      setState({ at: "ready", session });
    } catch (e) {
      if (e instanceof ApiError && e.status === 403) setState({ at: "denied", email: "" });
      else if (e instanceof ApiError && e.status === 401) setState({ at: "signin" });
      else setState({ at: "failed", message: (e as Error).message });
    }
  }, []);

  useEffect(() => {
    const off = onSignedOut(() => setState({ at: "signin" }));
    void (async () => {
      const done = await finishSignIn();
      if (done?.error) return setState({ at: "signin", error: done.error });
      if (!done && !hasStoredSession()) return setState({ at: "signin" });
      try {
        if (!done) await restore();
      } catch {
        return; // onSignedOut already switched to the sign-in screen
      }
      await check();
    })();
    return off;
  }, [check]);

  const out = () => void signOut();

  switch (state.at) {
    case "loading":
      return (
        <Screen>
          <div className="na-admin__skeleton" role="status" aria-label="Loading">
            <Skeleton height={34} width="60%" shape="block" />
            <Skeleton height={20} shape="block" />
            <Skeleton height={48} shape="block" />
          </div>
        </Screen>
      );
    case "signin":
      return (
        <Screen>
          <SignIn error={state.error} />
        </Screen>
      );
    case "denied":
      return (
        <Screen>
          <EmptyState
            tone="error"
            icon={<NosignIcon />}
            title="This account is not an admin"
            description="You are signed in, but this account has no access to the admin area."
            actions={<Button variant="glass" leadingIcon={<SignOutIcon />} onClick={out}>Sign out</Button>}
          />
        </Screen>
      );
    case "failed":
      return (
        <Screen>
          <EmptyState
            tone="error"
            icon={<ExclamationmarkTriangleFillIcon />}
            title="Could not load the admin area"
            description={state.message}
            actions={
              <>
                <Button onClick={() => void check()}>Retry</Button>
                <Button variant="glass" onClick={out}>Sign out</Button>
              </>
            }
          />
        </Screen>
      );
    case "ready":
      return <Dashboard session={state.session} onSignOut={out} />;
  }
}
