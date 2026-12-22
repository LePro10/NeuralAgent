package dev.neuralhub.neuralagent;

import android.content.Context;
import android.content.SharedPreferences;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import org.json.JSONArray;
import org.json.JSONObject;

/**
 * What the home-screen widgets show: the agents of one computer and its plan limits.
 *
 * <p>Two writers. The page hands over a full snapshot whenever its state changes
 * (apps/web/src/remote/widgets.ts → {@link #saveSnapshot}); while the app is closed the
 * computer's glance arrives as a silent FCM data message ({@link #glance}, see
 * crates/na-relay/src/glance.rs) with statuses only, so titles and projects stay what the page
 * last saw. A "needs you" push marks its agent at once ({@link #mark}).
 *
 * <p>Letters: status n needs you, e failed, w working, d done, i ready; engine c Claude,
 * o Codex/OpenAI, g Gemini, p OpenCode, x other.
 */
final class WidgetData {
    static final String KEY = "snap";
    /** The most agents a snapshot or a glance lists (widgets.ts, glance.rs). */
    static final int MAX = 12;

    static final class Agent {
        String id = "", title = "Agent", project = "", engine = "x", status = "i";
        long since;
    }

    static final class Limit {
        String engine = "x", window = "";
        int pct;
        long resets;
    }

    String host = "", computer = "NeuralAgent";
    /** When the data was true (ms); 0 = nothing known yet. */
    long at;
    final List<Agent> agents = new ArrayList<>();
    final List<Limit> limits = new ArrayList<>();
    /** Counts; from the agents, or from an older page's plain counts when there is no list. */
    int needs, failed, working, total;
    /** True when only counts are known (a page from before the widget redesign). */
    boolean countsOnly;

    static WidgetData load(Context c) {
        SharedPreferences p = Status.prefs(c);
        WidgetData d = new WidgetData();
        String json = p.getString(KEY, null);
        if (json != null) {
            try {
                d.read(new JSONObject(json));
                d.count();
                return d;
            } catch (Exception ignored) {
                d = new WidgetData();
            }
        }
        d.countsOnly = true;
        d.computer = Status.computer(c);
        d.at = p.getLong("at", 0);
        d.total = p.getInt("running", 0);
        d.working = p.getInt("working", 0);
        d.needs = p.getInt("waiting", 0);
        return d;
    }

    private void read(JSONObject o) {
        host = o.optString("host", "");
        computer = o.optString("computer", "NeuralAgent");
        at = o.optLong("at", 0);
        JSONArray a = o.optJSONArray("agents");
        for (int i = 0; a != null && i < a.length(); i++) {
            JSONObject x = a.optJSONObject(i);
            if (x == null) continue;
            Agent g = new Agent();
            g.id = x.optString("id", "");
            g.title = x.optString("t", "Agent");
            g.project = x.optString("p", "");
            g.engine = x.optString("e", "x");
            g.status = x.optString("s", "i");
            g.since = x.optLong("since", 0);
            if (!g.id.isEmpty()) agents.add(g);
        }
        JSONArray l = o.optJSONArray("limits");
        for (int i = 0; l != null && i < l.length(); i++) {
            JSONObject x = l.optJSONObject(i);
            if (x == null) continue;
            Limit m = new Limit();
            m.engine = x.optString("e", "x");
            m.window = x.optString("w", "");
            m.pct = Math.max(0, Math.min(100, x.optInt("pct", 0)));
            m.resets = x.optLong("resets", 0);
            limits.add(m);
        }
    }

    private JSONObject write() throws Exception {
        JSONObject o = new JSONObject().put("v", 1).put("host", host).put("computer", computer).put("at", at);
        JSONArray a = new JSONArray();
        for (Agent g : agents)
            a.put(new JSONObject().put("id", g.id).put("t", g.title).put("p", g.project).put("e", g.engine).put("s", g.status).put("since", g.since));
        JSONArray l = new JSONArray();
        for (Limit m : limits) l.put(new JSONObject().put("e", m.engine).put("w", m.window).put("pct", m.pct).put("resets", m.resets));
        return o.put("agents", a).put("limits", l);
    }

    static int rank(String s) {
        switch (s) {
            case "n": return 0;
            case "e": return 1;
            case "w": return 2;
            case "d": return 3;
            default: return 4;
        }
    }

    private void count() {
        needs = failed = working = 0;
        total = agents.size();
        for (Agent g : agents) {
            if ("n".equals(g.status)) needs++;
            else if ("e".equals(g.status)) failed++;
            else if ("w".equals(g.status)) working++;
        }
        agents.sort((x, y) -> rank(x.status) != rank(y.status) ? rank(x.status) - rank(y.status) : Long.compare(y.since, x.since));
    }

    /** Stores the data, keeps the quick tile's counts in step and redraws the widgets. */
    private void store(Context c) {
        count();
        try {
            Status.prefs(c).edit()
                    .putString(KEY, write().toString())
                    .putString("computer", computer)
                    .putInt("running", total)
                    .putInt("working", working)
                    .putInt("waiting", needs)
                    .putLong("at", at)
                    .apply();
        } catch (Exception ignored) {
            return;
        }
        Status.refresh(c);
    }

    /** From the page (widgets.ts): the whole picture, names included. */
    static void saveSnapshot(Context c, String json) {
        WidgetData d = new WidgetData();
        try {
            d.read(new JSONObject(json));
        } catch (Exception e) {
            return;
        }
        d.at = System.currentTimeMillis();
        Status.prefs(c).edit().putBoolean("attention", false).apply();
        // The page is connected and shows this right now: newer than any notification.
        Map<String, String> now = new HashMap<>();
        for (Agent g : d.agents) now.put(g.id, g.status);
        Settled.sweep(c, d.host, now, Long.MAX_VALUE);
        d.store(c);
    }

    /**
     * From the computer while the app is closed: statuses only ({@code a: sid|s|since|e;…},
     * {@code l: e|window|pct|resets;…}). Names come from the last snapshot or the push names.
     * A glance from another computer than the one shown is ignored.
     */
    static void glance(Context c, Map<String, String> m, long sent) {
        String host = m.get("host"), a = m.get("a");
        if (host == null || a == null) return;
        Map<String, String> now = new HashMap<>();
        for (String part : a.split(";")) {
            String[] f = part.split("\\|");
            if (f.length >= 2) now.put(f[0], f[1]);
        }
        Settled.sweep(c, host, now, sent);
        WidgetData old = load(c);
        if (!old.countsOnly && !old.host.isEmpty() && !old.host.equals(host)) return;
        long at = 0;
        try {
            at = Long.parseLong(m.get("at"));
        } catch (Exception ignored) {
        }
        if (at != 0 && at < old.at) return;
        Map<String, Agent> known = new HashMap<>();
        for (Agent g : old.agents) known.put(g.id, g);
        WidgetData d = new WidgetData();
        d.host = host;
        d.computer = old.computer;
        d.at = at != 0 ? at : System.currentTimeMillis();
        for (String part : a.split(";")) {
            String[] f = part.split("\\|");
            if (f.length < 4 || f[0].isEmpty()) continue;
            Agent g = new Agent();
            Agent was = known.get(f[0]);
            g.id = f[0];
            g.status = f[1];
            g.since = parse(f[2]);
            g.engine = f[3];
            g.title = was != null ? was.title : Status.name(c, g.id);
            g.project = was != null ? was.project : "";
            d.agents.add(g);
        }
        String l = m.get("l");
        if (l != null && !l.isEmpty()) {
            for (String part : l.split(";")) {
                String[] f = part.split("\\|");
                if (f.length < 4) continue;
                Limit x = new Limit();
                x.engine = f[0];
                x.window = f[1];
                x.pct = (int) Math.max(0, Math.min(100, parse(f[2])));
                x.resets = parse(f[3]);
                d.limits.add(x);
            }
        } else {
            d.limits.addAll(old.limits);
        }
        d.store(c);
    }

    /** A "needs you", "failed" or "done" push: that agent's row changes right away. */
    static void mark(Context c, String host, String sid, String kind) {
        WidgetData d = load(c);
        if (d.countsOnly || sid == null || (host != null && !d.host.isEmpty() && !d.host.equals(host))) return;
        String s = "waiting".equals(kind) ? "n" : "error".equals(kind) ? "e" : "done".equals(kind) ? "d" : null;
        if (s == null) return;
        for (Agent g : d.agents) {
            if (g.id.equals(sid) && !s.equals(g.status)) {
                g.status = s;
                g.since = System.currentTimeMillis() / 1000;
                d.store(c);
                return;
            }
        }
    }

    private static long parse(String s) {
        try {
            return Long.parseLong(s);
        } catch (Exception e) {
            return 0;
        }
    }
}
