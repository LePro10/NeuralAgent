package dev.neuralhub.neuralagent;

import android.appwidget.AppWidgetManager;
import android.appwidget.AppWidgetProvider;
import android.content.ComponentName;
import android.content.Context;
import android.os.Build;
import android.os.Bundle;
import android.os.SystemClock;
import android.text.format.DateFormat;
import android.util.SizeF;
import android.view.View;
import android.widget.RemoteViews;
import java.util.Date;
import java.util.LinkedHashMap;
import java.util.Map;

/**
 * The home-screen widgets (RemoteViews, no extra libraries): Agents (list), Needs you (2x2),
 * the 4x1 strip and Plan limits. All draw from {@link WidgetData}; colours come from resources
 * with night variants, so the launcher switches light and dark with the system. Android 12+ gets
 * a layout per size (the launcher picks one on resize without waking the app); older versions
 * get one for the size the launcher reports.
 */
final class Widgets {
    private Widgets() {}

    /** Data older than this says so ("as of 14:02"): the computer may be asleep. */
    private static final long STALE_MS = 20 * 60 * 1000L;

    /** Base for the four providers: one way to draw, per size. */
    abstract static class Provider extends AppWidgetProvider {
        abstract RemoteViews draw(Context c, WidgetData d, float wDp, float hDp);

        /** Sizes (dp) worth a layout of their own on Android 12+. */
        abstract SizeF[] sizes();

        @Override
        public void onUpdate(Context c, AppWidgetManager m, int[] ids) {
            WidgetData d = WidgetData.load(c);
            for (int id : ids) render(c, m, id, d);
        }

        @Override
        public void onAppWidgetOptionsChanged(Context c, AppWidgetManager m, int id, Bundle options) {
            if (Build.VERSION.SDK_INT < 31) render(c, m, id, WidgetData.load(c));
        }

        void render(Context c, AppWidgetManager m, int id, WidgetData d) {
            RemoteViews v;
            if (Build.VERSION.SDK_INT >= 31) {
                Map<SizeF, RemoteViews> map = new LinkedHashMap<>();
                for (SizeF s : sizes()) map.put(s, draw(c, d, s.getWidth(), s.getHeight()));
                v = new RemoteViews(map);
            } else {
                Bundle o = m.getAppWidgetOptions(id);
                float w = o.getInt(AppWidgetManager.OPTION_APPWIDGET_MIN_WIDTH, 250);
                float h = o.getInt(AppWidgetManager.OPTION_APPWIDGET_MAX_HEIGHT, 180);
                v = draw(c, d, w, h);
            }
            m.updateAppWidget(id, v);
        }
    }

    static final Class<?>[] ALL = {AgentWidget.class, NeedsYouWidget.class, StripWidget.class, UsageWidget.class};

    /** Redraws every placed widget (cheap: no network, only what is stored). */
    static void refreshAll(Context c) {
        AppWidgetManager m = AppWidgetManager.getInstance(c);
        WidgetData d = null;
        for (Class<?> k : ALL) {
            int[] ids = m.getAppWidgetIds(new ComponentName(c, k));
            if (ids.length == 0) continue;
            if (d == null) d = WidgetData.load(c);
            try {
                Provider p = (Provider) k.getDeclaredConstructor().newInstance();
                for (int id : ids) p.render(c, m, id, d);
            } catch (Exception ignored) {
            }
        }
    }

    // ───────────── shared pieces ─────────────

    static int logo(String engine) {
        switch (engine) {
            case "c": return R.drawable.logo_claude;
            case "o": return R.drawable.logo_openai;
            case "g": return R.drawable.logo_gemini;
            case "p": return R.drawable.logo_opencode;
            default: return R.drawable.logo_other;
        }
    }

    static int glyph(String status) {
        switch (status) {
            case "n": return R.drawable.st_needs;
            case "e": return R.drawable.st_failed;
            case "w": return R.drawable.st_working;
            case "d": return R.drawable.st_done;
            default: return R.drawable.st_ready;
        }
    }

    /** The app's status words (docs/notes/redesign.md, principle 6). */
    static String word(String status) {
        switch (status) {
            case "n": return "Needs you";
            case "e": return "Failed";
            case "w": return "Working";
            case "d": return "Done";
            default: return "Ready";
        }
    }

    static String time(Context c, long ms) {
        return DateFormat.getTimeFormat(c).format(new Date(ms));
    }

    /** "" while fresh; "as of 14:02" when the data is old. */
    static String staleNote(Context c, WidgetData d) {
        return d.at > 0 && System.currentTimeMillis() - d.at > STALE_MS ? "as of " + time(c, d.at) : "";
    }

    static void openOnTap(Context c, RemoteViews v, int viewId, int code) {
        v.setOnClickPendingIntent(viewId, Status.openApp(c, null, null, code));
    }

    static String plural(int n, String one, String many) {
        return n + " " + (n == 1 ? one : many);
    }

    // ───────────── Agents (list) ─────────────

    static RemoteViews list(Context c, WidgetData d, float wDp, float hDp) {
        RemoteViews v = new RemoteViews(c.getPackageName(), R.layout.widget_list);
        v.setTextViewText(R.id.wg_computer, d.computer);
        openOnTap(c, v, android.R.id.background, 2);
        int attention = d.needs + d.failed;
        v.setViewVisibility(R.id.wg_chip, attention > 0 ? View.VISIBLE : View.GONE);
        if (attention > 0) v.setTextViewText(R.id.wg_chip, d.needs > 0 ? d.needs + " need" + (d.needs == 1 ? "s" : "") + " you" : d.failed + " failed");
        String stale = staleNote(c, d);
        v.setTextViewText(R.id.wg_summary, !stale.isEmpty() ? stale : d.working > 0 ? d.working + " working" : "");
        v.removeAllViews(R.id.wg_rows);
        // Header 28 + gap 6 + padding 14; a row is 48 + 6.
        int rows = Math.max(1, (int) ((hDp - 48) / 54));
        if (d.at == 0 || d.agents.isEmpty()) {
            v.setViewVisibility(R.id.wg_rows, View.GONE);
            v.setViewVisibility(R.id.wg_empty, View.VISIBLE);
            v.setTextViewText(R.id.wg_empty, d.at == 0 ? "Open NeuralAgent to connect" : d.countsOnly && d.total > 0 ? Status.summary(c) : "No agents running");
            return v;
        }
        v.setViewVisibility(R.id.wg_rows, View.VISIBLE);
        v.setViewVisibility(R.id.wg_empty, View.GONE);
        boolean narrow = wDp < 230;
        for (int i = 0; i < Math.min(rows, d.agents.size()); i++) {
            WidgetData.Agent g = d.agents.get(i);
            RemoteViews r = new RemoteViews(c.getPackageName(), R.layout.widget_row);
            r.setImageViewResource(R.id.wg_logo, logo(g.engine));
            r.setTextViewText(R.id.wg_name, g.title);
            r.setTextViewText(R.id.wg_project, g.project);
            r.setViewVisibility(R.id.wg_project, g.project.isEmpty() ? View.GONE : View.VISIBLE);
            r.setImageViewResource(R.id.wg_glyph, glyph(g.status));
            r.setInt(R.id.wg_row, "setBackgroundResource", "n".equals(g.status) ? R.drawable.wg_row_alert : "e".equals(g.status) ? R.drawable.wg_row_fail : R.drawable.wg_row);
            boolean n = "n".equals(g.status), e = "e".equals(g.status);
            r.setViewVisibility(R.id.wg_word_n, n && !narrow ? View.VISIBLE : View.GONE);
            r.setViewVisibility(R.id.wg_word_e, e && !narrow ? View.VISIBLE : View.GONE);
            r.setViewVisibility(R.id.wg_word, n || e || narrow ? View.GONE : View.VISIBLE);
            r.setTextViewText(R.id.wg_word, word(g.status));
            // Working and needs-you count up like the app's status capsule; the launcher ticks
            // it only while the home screen is visible.
            boolean timed = (n || "w".equals(g.status)) && g.since > 0;
            r.setViewVisibility(R.id.wg_time, timed ? View.VISIBLE : View.GONE);
            if (timed) {
                long base = SystemClock.elapsedRealtime() - Math.max(0, System.currentTimeMillis() - g.since * 1000);
                r.setChronometer(R.id.wg_time, base, null, true);
            }
            r.setContentDescription(R.id.wg_row, g.title + ", " + word(g.status) + (g.project.isEmpty() ? "" : ", " + g.project));
            r.setOnClickPendingIntent(R.id.wg_row, Status.openApp(c, d.host.isEmpty() ? null : d.host, g.id, ("w" + g.id).hashCode()));
            v.addView(R.id.wg_rows, r);
        }
        return v;
    }

    // ───────────── Needs you (2x2) ─────────────

    static RemoteViews needs(Context c, WidgetData d) {
        RemoteViews v = new RemoteViews(c.getPackageName(), R.layout.widget_needs);
        openOnTap(c, v, android.R.id.background, 3);
        v.setTextViewText(R.id.wg_computer, d.computer);
        String stale = staleNote(c, d);
        int attention = d.needs + d.failed;
        int bg = R.drawable.wg_surface;
        v.setViewVisibility(R.id.wg_line, View.GONE);
        v.setViewVisibility(R.id.wg_glyph, View.VISIBLE);
        if (d.at == 0) {
            v.setTextViewText(R.id.wg_count, "–");
            v.setViewVisibility(R.id.wg_glyph, View.GONE);
            v.setTextViewText(R.id.wg_caption, "Not connected");
            v.setTextViewText(R.id.wg_detail, "Open NeuralAgent once");
        } else if (attention > 0) {
            v.setTextViewText(R.id.wg_count, String.valueOf(d.needs > 0 ? d.needs : d.failed));
            v.setImageViewResource(R.id.wg_glyph, d.needs > 0 ? R.drawable.st_needs : R.drawable.st_failed);
            v.setTextViewText(R.id.wg_caption, d.needs > 0 ? (d.needs == 1 ? "needs you" : "need you") : "failed");
            StringBuilder s = new StringBuilder();
            if (d.needs > 0 && d.failed > 0) s.append(d.failed).append(" failed");
            if (d.working > 0) s.append(s.length() > 0 ? " · " : "").append(d.working).append(" working");
            v.setTextViewText(R.id.wg_detail, stale.isEmpty() ? s : stale);
            bg = d.needs > 0 ? R.drawable.wg_surface_alert : R.drawable.wg_surface_fail;
        } else if (d.working > 0) {
            v.setTextViewText(R.id.wg_count, String.valueOf(d.working));
            v.setImageViewResource(R.id.wg_glyph, R.drawable.st_working);
            v.setTextViewText(R.id.wg_caption, "working");
            v.setViewVisibility(R.id.wg_line, View.VISIBLE);
            v.setTextViewText(R.id.wg_detail, stale.isEmpty() ? "Nothing needs you" : stale);
        } else {
            v.setTextViewText(R.id.wg_count, String.valueOf(d.total));
            v.setImageViewResource(R.id.wg_glyph, d.total > 0 ? R.drawable.st_done : R.drawable.st_ready);
            v.setTextViewText(R.id.wg_caption, d.total == 0 ? "agents" : d.total == 1 ? "agent, ready" : "agents, ready");
            v.setTextViewText(R.id.wg_detail, stale.isEmpty() ? "All calm" : stale);
        }
        v.setInt(android.R.id.background, "setBackgroundResource", bg);
        return v;
    }

    // ───────────── Strip (4x1) ─────────────

    static RemoteViews strip(Context c, WidgetData d, float wDp) {
        RemoteViews v = new RemoteViews(c.getPackageName(), R.layout.widget_strip);
        openOnTap(c, v, android.R.id.background, 4);
        String stale = staleNote(c, d);
        v.setTextViewText(R.id.wg_computer, stale.isEmpty() ? d.computer : stale);
        boolean any = d.needs + d.failed + d.working > 0;
        int segs = (d.needs > 0 ? 1 : 0) + (d.failed > 0 ? 1 : 0) + (d.working > 0 ? 1 : 0);
        v.setViewVisibility(R.id.wg_computer, wDp >= 260 && segs <= 2 ? View.VISIBLE : View.GONE);
        v.setViewVisibility(R.id.wg_seg_n, d.needs > 0 ? View.VISIBLE : View.GONE);
        v.setTextViewText(R.id.wg_text_n, d.needs + " need" + (d.needs == 1 ? "s" : "") + " you");
        v.setViewVisibility(R.id.wg_seg_e, d.failed > 0 ? View.VISIBLE : View.GONE);
        v.setTextViewText(R.id.wg_text_e, d.failed + " failed");
        v.setViewVisibility(R.id.wg_seg_w, d.working > 0 ? View.VISIBLE : View.GONE);
        v.setTextViewText(R.id.wg_text_w, d.working + " working");
        v.setViewVisibility(R.id.wg_seg_q, any ? View.GONE : View.VISIBLE);
        v.setTextViewText(R.id.wg_text_q, d.at == 0 ? "Open NeuralAgent to connect" : d.total == 0 ? "No agents running" : plural(d.total, "agent", "agents") + " ready");
        return v;
    }

    // ───────────── Plan limits ─────────────

    static String windowName(String w) {
        switch (w) {
            case "5h": return "5 hours";
            case "7d": return "Week";
            case "7d_opus": return "Week, Opus";
            case "7d_sonnet": return "Week, Sonnet";
            default: return w.replace('_', ' ');
        }
    }

    static String engineName(String e) {
        switch (e) {
            case "c": return "Claude";
            case "o": return "Codex";
            case "g": return "Gemini";
            default: return "";
        }
    }

    static RemoteViews usage(Context c, WidgetData d, float wDp, float hDp) {
        RemoteViews v = new RemoteViews(c.getPackageName(), R.layout.widget_usage);
        openOnTap(c, v, android.R.id.background, 5);
        v.removeAllViews(R.id.wg_limits);
        int fit = Math.max(1, (int) ((hDp - 48) / 34));
        if (d.limits.isEmpty()) {
            v.setViewVisibility(R.id.wg_limits, View.GONE);
            v.setViewVisibility(R.id.wg_empty, View.VISIBLE);
            v.setTextViewText(R.id.wg_empty, d.at == 0 ? "Open NeuralAgent to connect" : "No limits reported yet. Claude Code and Codex report them while they run.");
            return v;
        }
        v.setViewVisibility(R.id.wg_limits, View.VISIBLE);
        v.setViewVisibility(R.id.wg_empty, View.GONE);
        long now = System.currentTimeMillis();
        for (int i = 0; i < Math.min(fit, d.limits.size()); i++) {
            WidgetData.Limit l = d.limits.get(i);
            RemoteViews r = new RemoteViews(c.getPackageName(), R.layout.widget_limit);
            r.setImageViewResource(R.id.wg_logo, logo(l.engine));
            String name = engineName(l.engine);
            // Narrow: the mark names the engine, the window is enough.
            boolean wide = wDp >= 200;
            String label = (name.isEmpty() || !wide ? "" : name + " · ") + windowName(l.window);
            if (wide && l.resets * 1000 > now) label += " · resets " + time(c, l.resets * 1000);
            r.setTextViewText(R.id.wg_window, label);
            r.setTextViewText(R.id.wg_pct, l.pct + "%");
            int bar = l.pct >= 95 ? R.id.wg_bar_full : l.pct >= 80 ? R.id.wg_bar_warn : R.id.wg_bar;
            for (int b : new int[] {R.id.wg_bar, R.id.wg_bar_warn, R.id.wg_bar_full}) r.setViewVisibility(b, b == bar ? View.VISIBLE : View.GONE);
            r.setProgressBar(bar, 100, l.pct, false);
            v.addView(R.id.wg_limits, r);
        }
        String stale = staleNote(c, d);
        v.setTextViewText(R.id.wg_title, stale.isEmpty() ? "Plan limits" : "Plan limits · " + stale);
        return v;
    }
}
