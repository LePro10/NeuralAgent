import { App as AgentApp, bindCallAudio, DaemonProvider, HostUpdateWatcher, KeyText, launch as launchScreen, LaunchNote, startOver, updateNotice, useClient, useDaemon, useLaunch, type Platform } from "@neuralagent/app";
import { DaemonClient } from "@neuralagent/protocol";
import { parsePairLink, type RelayDevice } from "@neuralagent/remote";
import { detectPlatform, inOrder, LogoMark, Page, toast } from "@neuralagent/ui";
import {
  ArrowClockwiseIcon,
  ArrowUpArrowDownIcon,
  Banner,
  Button,
  ClockIcon,
  Dialog,
  DisplayIcon,
  EmptyState,
  IphoneIcon,
  KeyIcon,
  LaptopIcon,
  NosignIcon,
  PersonFillIcon,
  SettingRow,
  SettingsGroup,
  SignOutIcon,
  Skeleton,
  SquareGrid2x2Icon,
  TextField,
  WaveformPathEcgIcon,
} from "fluid-goo";
import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import {
  disablePush,
  doneOpening,
  enablePush,
  getNotifyScope,
  onOpenRequest,
  pushState,
  rememberNames,
  setNotifyScope,
  setPushSilent,
  startWorker,
  syncPush,
  takeLaunchRequest,
} from "./push";
import { account, deviceName, lastHost, link, native, REDIRECT, useLink } from "./session";
import { webUpdate } from "./webUpdate";
import { plain, waitWords } from "./words";
import { widgetSnapshot, widgetSync } from "./widgets";

startWorker();
const launch = takeLaunchRequest();
// The OS on <html> (the Android app sets its own): iOS-only gestures such as the edge swipe-back.
document.documentElement.dataset.os ??= detectPlatform(navigator.userAgent, navigator.maxTouchPoints ?? 0);

/**
 * The frame of everything before a computer is open (sign-in, approval, pairing, the computer list,
 * offline): the mark, one title, one line, then the one next step; Fluid Goo parts on the window
 * surface, centred in a reading column. Showing it lifts the launch screen (once `ready`, e.g. the
 * sign-in buttons are known). Styles: remote.css.
 */
function Screen({ title, lead, children, ready = true }: { title?: ReactNode; lead?: ReactNode; children: ReactNode; ready?: boolean }) {
  useEffect(() => {
    if (ready) launchScreen.done();
  }, [ready]);
  return (
    <main className="na-remote">
      <div className="na-remote__column na-set-page">
        {/* (No link: in an installed app the website would open in its place, with no way back.) */}
        <div className="na-remote__brand">
          <LogoMark size={28} />
          <span>NeuralAgent</span>
        </div>
        {(title || lead) && (
          <header className="na-remote__head">
            {title && <h1 className="na-remote__title">{title}</h1>}
            {lead && <p className="na-remote__lead">{lead}</p>}
          </header>
        )}
        {children}
      </div>
    </main>
  );
}

const fail = (e: unknown) => toast(plain((e as Error).message), { tone: "danger" });

interface Ask {
  title: string;
  message: string;
  label: string;
  run: () => Promise<unknown>;
}

/** Destructive steps (sign out, disconnect) ask first, in Fluid Goo's alert. */
function useAsk(): [(a: Ask) => void, React.ReactNode] {
  const [ask, setAsk] = useState<Ask | null>(null);
  // The words stay while the alert closes.
  const [last, setLast] = useState<Ask | null>(null);
  const shown = ask ?? last;
  const node = (
    <Dialog
      open={!!ask}
      onOpenChange={(o) => !o && setAsk(null)}
      size="sm"
      title={shown?.title}
      description={shown?.message}
      actions={inOrder({ label: shown?.label ?? "OK", variant: "destructive", onClick: () => shown?.run() }, { label: "Cancel" })}
    />
  );
  return [(a) => (setLast(a), setAsk(a)), node];
}

const SIGN_OUT: Omit<Ask, "run"> = { title: "Sign out on this device?", message: "You can sign in again any time; nothing changes on the computer.", label: "Sign out" };

/** "0.10.2" > "0.9.9"; pre-release tags are ignored (only stable APKs are offered). */
const newer = (a: string, b: string) => {
  const [x, y] = [a, b].map((v) => v.split("-")[0]!.split(".").map(Number));
  for (let i = 0; i < 3; i++) if (x![i] !== y![i]) return (x![i] ?? 0) > (y![i] ?? 0);
  return false;
};

/** The Android app offers a newer APK once per start (the relay keeps the newest release). */
function useApkUpdate() {
  useEffect(() => {
    if (!native) return;
    const latest = fetch("/api/releases/latest").then((r) => (r.ok ? (r.json() as Promise<{ version: string; downloads: Record<string, string> }>) : null));
    void Promise.all([native.apkVersion(), latest])
      .then(([have, l]) => {
        const url = l?.downloads.android;
        if (!url || !newer(l.version, have)) return;
        updateNotice(`NeuralAgent ${l.version} for Android is available.`, {
          actionLabel: "Download",
          undo: () => void native!.openOutside(url),
          duration: 20000,
        });
      })
      .catch(() => {}); // offline: next start
  }, []);
}

export function Remote() {
  const l = useLink();
  // While the launch screen is up and within its grace time, in-between states (connecting, the
  // computer list not known yet, the computer just reconnecting) keep it up instead of showing.
  const { settling } = useLaunch();
  const [pair, setPair] = useState(() => (location.pathname.startsWith("/app/pair") ? parsePairLink(location.hash) : null));
  const [signInError, setSignInError] = useState<string | null>(null);
  const [finishing, setFinishing] = useState(() => new URLSearchParams(location.search).has("state"));
  const [host, setHost] = useState<string | null>(() => launch?.host ?? lastHost.get());
  const hostNow = useRef(host);
  useApkUpdate();

  // Back from Google/GitHub with ?code&state.
  useEffect(() => {
    if (!finishing) return;
    const q = new URLSearchParams(location.search);
    history.replaceState(null, "", "/app/");
    account.finishSignIn(q).then(
      () => link.start(),
      (e) => setSignInError((e as Error).message),
    ).finally(() => setFinishing(false));
  }, [finishing]);

  useEffect(() => {
    link.start();
    return () => link.stop();
  }, []);

  // The relay pushes only to devices nobody is looking at. Coming back (or a new network)
  // checks the relay socket at once: it may have died while the phone slept.
  useEffect(() => {
    const seen = () => {
      const v = document.visibilityState === "visible";
      link.setVisible(v);
      if (v) link.wake();
    };
    const online = () => link.wake();
    seen();
    document.addEventListener("visibilitychange", seen);
    window.addEventListener("online", online);
    native?.onActive((active) => {
      link.setVisible(active);
      if (active) link.wake();
    });
    return () => {
      document.removeEventListener("visibilitychange", seen);
      window.removeEventListener("online", online);
    };
  }, []);
  useEffect(() => {
    if (l.status === "online") void syncPush();
  }, [l.status]);

  // A notification for another computer switches to it; Connected then opens the agent.
  useEffect(() => onOpenRequest((o) => o.host && choose(o.host)), []);

  // Another computer is another place: its agents, not the page or the agent the last one was left on.
  const choose = (id: string | null) => {
    lastHost.set(id);
    if (id === hostNow.current) return;
    hostNow.current = id;
    void startOver().then(() => setHost(id));
  };

  if (finishing) return settling ? null : <LaunchNote title="Signing in…" />;
  if (pair) {
    return (
      <Pair
        pair={pair}
        onDone={(id) => {
          history.replaceState(null, "", "/app/");
          setPair(null);
          choose(id);
          link.start();
        }}
        onCancel={() => {
          history.replaceState(null, "", "/app/");
          setPair(null);
        }}
      />
    );
  }
  if (!account.signedIn) return <SignIn error={signInError} />;
  if (l.status === "waiting" || l.status === "blocked") return <Waiting />;
  // Devices arrive with the relay's first presence message.
  if (!l.devices.length && l.status !== "online") {
    if (settling) return null;
    if (l.status === "connecting") {
      return (
        <LaunchNote title="Still connecting…" detail="Check this device's internet connection. NeuralAgent keeps trying by itself.">
          <TryAgain />
        </LaunchNote>
      );
    }
  }
  if (!l.devices.length && settling) return null;

  const hosts = l.hosts;
  const chosen = host && hosts.find((h) => h.id === host);
  if (chosen) return <Connected key={chosen.id} host={chosen} onSwitch={() => choose(null)} />;
  return <Hosts hosts={hosts} onPick={choose} />;
}

const LABEL: Record<string, string> = { google: "Continue with Google", github: "Continue with GitHub", neural: "Continue with Neural" };

/** The ways to sign in here. Kept: after signing out they are there at once. */
let known: string[] | null = null;

function SignIn({ error }: { error: string | null }) {
  const [providers, setProviders] = useState(known);
  const [email, setEmail] = useState("");
  const [busy, setBusy] = useState<string | null>(null);
  // Without a way to sign in the screen says why, and asks again until there is one.
  const [lost, setLost] = useState(false);
  // The launch screen waits for the sign-in options, so the buttons do not pop in after it.
  const { late } = useLaunch();
  useEffect(() => {
    let live = true;
    const ask = () =>
      fetch("/api/config")
        .then((r) => r.json())
        .then(
          (c) => ((known = c.providers ?? []), live && (setProviders(known), setLost(false))),
          () => live && setLost(true),
        );
    void ask();
    const again = setInterval(() => !known && void ask(), 3000);
    return () => ((live = false), clearInterval(again));
  }, []);
  const go = async (provider: string, extra?: Record<string, string>) => {
    setBusy(provider);
    try {
      const url = await account.signInUrl(provider, REDIRECT, extra);
      if (native) await native.signIn(url);
      else location.href = url;
    } catch (e) {
      setBusy(null);
      fail(e);
    }
  };
  const shown = providers?.filter((p) => p !== "test") ?? [];
  return (
    <Screen
      ready={!!providers || lost || late}
      title={native ? "Your agents, on this phone" : "Your agents, in this browser"}
      lead="See and steer the agents on your computer. Sign in with the account you use in NeuralAgent on the computer."
    >
      {error && (
        <Banner tone="danger" title="Sign-in failed">
          {plain(error)}
        </Banner>
      )}
      {lost && !providers && (
        <Banner tone="warning" title="No connection">
          The sign-in page cannot be reached. Check this device's internet connection. NeuralAgent keeps trying by itself.
        </Banner>
      )}
      <div className="na-remote__actions">
        {/* (As tall as the three buttons it stands for: nothing moves when they come.) */}
        {!providers && Object.keys(LABEL).map((k, i) => <Skeleton key={k} shape="block" height={50} label={i ? "" : "Loading the sign-in options"} />)}
        {shown.map((p, i) => (
          <Button key={p} size="lg" fullWidth variant={i === 0 ? "primary" : "soft"} loading={busy === p} disabled={!!busy && busy !== p} onClick={() => void go(p)}>
            {LABEL[p] ?? `Continue with ${p}`}
          </Button>
        ))}
        {providers?.includes("test") && (
          <form
            className="na-remote__test"
            onSubmit={(e) => {
              e.preventDefault();
              void go("test", { email, name: email.split("@")[0] ?? email });
            }}
          >
            <TextField
              id="test-email"
              type="email"
              required
              label="Test sign-in (development only)"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="you@example.com"
              autoComplete="email"
            />
            <Button type="submit" variant="tinted" size="lg" fullWidth loading={busy === "test"}>
              Test sign-in
            </Button>
          </form>
        )}
      </div>
      <p className="na-remote__aside">
        <IphoneIcon size={15} aria-hidden />
        <span>Or pair without a password: on your computer open NeuralAgent → Settings → Remote access → Add a phone, and scan the code with this device's camera.</span>
      </p>
    </Screen>
  );
}

function Pair({ pair, onDone, onCancel }: { pair: { code: string; host: string; fp: string }; onDone: (host: string) => void; onCancel: () => void }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const spent = !!error && /show a new/i.test(error);
  // Pairing waits for a tap: link previews and prefetchers must not use up the one-time code.
  const go = async () => {
    setBusy(true);
    try {
      const h = await account.pair(pair.code, pair.host, pair.fp);
      toast(`Connected to ${h.name}`, { tone: "success" });
      onDone(h.id);
    } catch (e) {
      setError((e as Error).message);
      setBusy(false);
    }
  };
  return (
    <Screen title="Add this device" lead={`This ${deviceName.split(" on ")[1] ?? "device"} joins your account and can reach the computer that showed the code.`}>
      <SettingsGroup title="Computer's key" footer="It should match the key under Settings → Remote access → Security on your computer.">
        <SettingRow icon={<KeyIcon />} iconColor="gray" label={<KeyText>{pair.fp}</KeyText>} />
      </SettingsGroup>
      {error && (
        <Banner tone="danger" title="Could not add this device">
          {plain(error)}
          {spent ? "" : " Show a new code on your computer and scan it again."}
        </Banner>
      )}
      <div className="na-remote__actions">
        {/* (A code that was used or is too old never works again: no button that can only fail.) */}
        {!spent && (
          <Button size="lg" fullWidth loading={busy} onClick={() => void go()}>
            Connect
          </Button>
        )}
        <Button size="lg" fullWidth variant="plain" onClick={onCancel}>
          Cancel
        </Button>
      </div>
    </Screen>
  );
}

function Waiting() {
  const l = useLink();
  const pending = account.user?.status === "pending";
  return (
    <Screen>
      {pending ? (
        <EmptyState
          icon={<ClockIcon />}
          title="Waiting for approval"
          description="Your request was sent. You'll get an email, and this page unlocks by itself as soon as it is approved."
        />
      ) : (
        <EmptyState
          tone="error"
          icon={<NosignIcon />}
          title={l.status === "blocked" ? "No access" : "Remote access is off"}
          description={l.status === "blocked" ? plain(l.error ?? "This account cannot use remote access") : "It was switched off for this account. Ask the person who runs this server to switch it on again."}
        />
      )}
      <SignedInAs />
    </Screen>
  );
}

function SignedInAs() {
  const user = account.user;
  const [ask, asking] = useAsk();
  return (
    <SettingsGroup title="Signed in">
      <SettingRow icon={<PersonFillIcon />} iconColor="gray" label={user?.name || user?.email || "Signed in"} description={user?.name ? user.email : undefined} />
      <SettingRow icon={<SignOutIcon />} iconColor="red" label="Sign out" destructive onClick={() => ask({ ...SIGN_OUT, run: () => account.signOut().catch(fail) })} />
      {asking}
    </SettingsGroup>
  );
}

function TryAgain() {
  return (
    <Button size="sm" variant="soft" leadingIcon={<ArrowClockwiseIcon />} onClick={() => link.wake()}>
      Try again
    </Button>
  );
}

function Hosts({ hosts, onPick }: { hosts: RelayDevice[]; onPick: (id: string) => void }) {
  const l = useLink();
  // Lost until it is through again: while it tries, the state goes back and forth.
  const [known, setKnown] = useState(l.status !== "offline");
  useEffect(() => {
    if (l.status === "offline" || l.status === "online") setKnown(l.status === "online");
  }, [l.status]);
  return (
    <Screen title="Your computers" lead={hosts.length ? "Pick the computer whose agents you want to see." : undefined}>
      {!known && (
        <Banner tone="warning" title="No connection" actions={<TryAgain />}>
          {waitWords(navigator.onLine)}
        </Banner>
      )}
      {hosts.length === 0 ? (
        <EmptyState
          icon={<LaptopIcon />}
          title="No computer yet"
          description="On your computer, open NeuralAgent → Settings → Remote access and sign in with the same account. It shows up here right away."
        />
      ) : (
        <SettingsGroup footer={known && hosts.some((h) => !h.online) ? "Offline: NeuralAgent is closed there, or the computer is asleep or not connected." : undefined}>
          {hosts.map((h) => (
            <SettingRow
              key={h.id}
              icon={<LaptopIcon />}
              iconColor={known && h.online ? "green" : "gray"}
              label={h.name}
              // (Without a connection nobody knows what they are doing.)
              description={known ? (h.online ? "Online" : "Offline") : undefined}
              onClick={() => onPick(h.id)}
            />
          ))}
        </SettingsGroup>
      )}
      <SignedInAs />
    </Screen>
  );
}

function Connected({ host, onSwitch }: { host: RelayDevice; onSwitch: () => void }) {
  const connect = useMemo(() => {
    const open = link.transport(host.id);
    return () =>
      open().catch((e: Error) => {
        console.warn(`remote: ${e.message}`);
        throw e;
      });
  }, [host.id]);
  const client = useMemo(() => new DaemonClient(connect, { kind: "web", name: deviceName }), [connect]);
  // A computer that is just reconnecting to the relay gets the launch screen's grace time.
  const { settling } = useLaunch();
  useEffect(() => () => client.close(), [client]);
  // Come back quickly when the computer reappears or the tab is shown again.
  useEffect(() => {
    if (host.online) client.poke();
  }, [host.online, client]);
  useEffect(() => {
    const wake = () => document.visibilityState === "visible" && client.poke();
    document.addEventListener("visibilitychange", wake);
    window.addEventListener("online", wake);
    window.addEventListener("focus", wake);
    const offActive = native?.onActive((active) => active && client.poke());
    return () => {
      document.removeEventListener("visibilitychange", wake);
      window.removeEventListener("online", wake);
      window.removeEventListener("focus", wake);
      offActive?.();
    };
  }, [client]);

  // Agent names for notification titles, kept on this device only.
  useEffect(() => {
    let last = "";
    // The Android widgets and tile: a snapshot of the agents whenever it changes (widgets.ts).
    const sync = native ? widgetSync((json) => native!.plugin.setSnapshot({ json }), (computer, c) => native!.plugin.setStatus({ computer, ...c })) : null;
    const off = client.subscribe(() => {
      const st = client.state;
      const names = JSON.stringify(Object.fromEntries(Object.values(st?.sessions ?? {}).map((s) => [s.id, s.title])));
      if (names !== last) rememberNames((last = names));
      if (sync && st) sync.update(widgetSnapshot(st, { id: host.id, name: host.name }));
    });
    return () => {
      off();
      sync?.stop();
    };
  }, [client, host.id, host.name]);

  const platform = useMemo<Platform>(
    () => ({
      kind: native ? "android" : "web",
      clientName: deviceName,
      webUpdate,
      connect,
      openExternal: (url) => void window.open(url, "_blank", "noopener"),
      readClipboardImage: native ? () => native!.clipboardImage() : undefined,
      copyText: native ? (text) => native!.copyText(text) : undefined,
      shareFile: native ? (f) => native!.shareFile(f) : undefined,
      focused: () => document.visibilityState === "visible" && document.hasFocus(),
      // Notifications come as pushes from the relay (also while the page is closed).
      push: {
        state: pushState,
        enable: enablePush,
        disable: disablePush,
        openSettings: native ? () => native!.plugin.openNotificationSettings() : undefined,
        silent: setPushSilent,
        scope: { get: getNotifyScope, set: setNotifyScope },
        device: () => account.deviceId,
      },
      call: native
        ? {
            active: (on) => void native?.plugin.callActive({ on }).catch(() => {}),
            // Earpiece or speaker: the phone's audio route, kept natively too so the quick tile
            // and the notification start calls the same way.
            audio: { set: (route) => native!.plugin.callRoute({ route }).then((r) => r.output) },
            onDial: (cb) => {
              const h = native!.plugin.addListener("dial", (o) => cb(o.start));
              return () => void h.then((x) => x.remove());
            },
            onHold: (cb) => {
              const h = native!.plugin.addListener("callHold", (o) => cb(o.held ? (o.phone ? "phone" : "other") : null));
              return () => void h.then((x) => x.remove());
            },
            resume: () =>
              native!.plugin
                .callResume()
                .then((r) => r.resumed)
                .catch(() => false),
          }
        : undefined,
      account: { label: "This device", render: () => <DevicePage host={host} onSwitch={onSwitch} /> },
      onOpenSession: (cb) =>
        onOpenRequest((o) => {
          if (o.host && o.host !== host.id) return;
          cb(o.sid);
          doneOpening(o.sid);
        }),
    }),
    [host, onSwitch, connect],
  );

  // Tell the Android side which route this device chose, before any call starts.
  useEffect(() => bindCallAudio(platform.call?.audio), [platform]);

  return (
    <DaemonProvider client={client} platform={platform}>
      {!host.online && !client.state ? (
        settling ? null : <Offline host={host} onSwitch={onSwitch} />
      ) : (
        <>
          <AgentApp />
          <HostUpdateWatcher />
        </>
      )}
    </DaemonProvider>
  );
}

function Offline({ host, onSwitch }: { host: RelayDevice; onSwitch: () => void }) {
  return (
    <Screen>
      <EmptyState
        icon={<LaptopIcon />}
        title={`${host.name} is offline`}
        description="NeuralAgent on that computer is closed, asleep or disconnected from remote. This page connects by itself when it is back."
        actions={
          <Button variant="soft" onClick={onSwitch}>
            Other computer
          </Button>
        }
      />
    </Screen>
  );
}

/** "This device" inside the agent UI (Settings → Remote access): which computer, switching, the emergency switch, sign out. */
function DevicePage({ host, onSwitch }: { host: RelayDevice; onSwitch: () => void }) {
  const client = useClient();
  const status = useDaemon((c) => c.status);
  const user = account.user;
  const [ask, asking] = useAsk();
  return (
    <Page title="This device">
      <div className="na-remote__groups na-set-page">
        <SettingsGroup title="Computer" footer="End-to-end encrypted through the relay.">
          <SettingRow icon={<LaptopIcon />} iconColor={status === "open" ? "green" : "gray"} label={host.name} value={status === "open" ? "Connected" : "Reconnecting…"} />
          <SettingRow icon={<ArrowUpArrowDownIcon />} iconColor="gray" label="Switch computer" onClick={onSwitch} />
        </SettingsGroup>
        {native && (
          <SettingsGroup title="Home screen" footer="Shows what the agents were doing when the app last looked. The Agents tile is in Quick Settings → Edit.">
            <SettingRow
              icon={<SquareGrid2x2Icon />}
              iconColor="blue"
              label="Agents widget"
              control={
                <Button size="sm" variant="soft" onClick={() => void native!.plugin.pinWidget().then((r) => r.ok || toast("Long-press the home screen → Widgets → NeuralAgent."), fail)}>
                  Add
                </Button>
              }
            />
          </SettingsGroup>
        )}
        <SettingsGroup title="Emergency" footer="Cuts every phone and browser off this computer. Turn it back on at the computer.">
          <SettingRow
            icon={<WaveformPathEcgIcon />}
            iconColor="red"
            label="Disconnect remote"
            destructive
            onClick={() =>
              ask({
                title: "Disconnect remote access?",
                message: "Every phone and browser loses this computer until you turn remote access back on there.",
                label: "Disconnect",
                run: () => client.req({ m: "remote_enable", p: { enabled: false } }).then(() => {
                    toast(`Remote access is off on ${host.name}.`);
                    onSwitch();
                  }, fail),
              })
            }
          />
        </SettingsGroup>
        <SettingsGroup title="Account">
          <SettingRow icon={<PersonFillIcon />} iconColor="gray" label={user?.name || user?.email || "Signed in"} description={user?.name ? user.email : undefined} />
          <SettingRow icon={<DisplayIcon />} iconColor="gray" label={deviceName} description="This device" />
          <SettingRow icon={<SignOutIcon />} iconColor="red" label="Sign out on this device" destructive onClick={() => ask({ ...SIGN_OUT, run: () => account.signOut().catch(fail) })} />
        </SettingsGroup>
        {asking}
      </div>
    </Page>
  );
}

