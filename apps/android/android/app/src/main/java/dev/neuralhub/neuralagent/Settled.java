package dev.neuralhub.neuralagent;

import android.app.Notification;
import android.app.NotificationManager;
import android.content.Context;
import android.os.Bundle;
import android.service.notification.StatusBarNotification;
import java.util.Map;

/**
 * Takes an agent's notification away once it says nothing true any more: you answered at the
 * computer, or read the result there. The news come with what refreshes the widgets anyway: the
 * computer's silent glance while the app is closed, the page's snapshot while it is open
 * ({@link WidgetData}).
 */
final class Settled {
    private static final String KIND = "na_kind", HOST = "na_from", SID = "na_sid", SENT = "na_sent";
    /** Two messages sent this close together may arrive swapped: the later glance decides. */
    static final long MARGIN_MS = 3000;

    static final String GONE = "";

    private Settled() {}

    /** Goes into an agent's notification, so it is known again later. */
    static Bundle mark(String kind, String host, String sid, long sent) {
        Bundle b = new Bundle();
        b.putString(KIND, kind);
        b.putString(HOST, host);
        b.putString(SID, sid);
        b.putLong(SENT, sent);
        return b;
    }

    /**
     * @param kind what the notification says: waiting, error or done
     * @param status the agent's letter now ({@link WidgetData}); null: not known; {@link #GONE}: it ended
     * @param sent when the notification was sent (ms, the push service's clock)
     * @param told when the status was sent (the same clock)
     */
    static boolean over(String kind, String status, long sent, long told) {
        if (status == null || told - sent < MARGIN_MS) return false;
        // It ended: nothing waits for you any more, but how it ended is still news.
        if (GONE.equals(status)) return "waiting".equals(kind);
        if ("waiting".equals(kind)) return !"n".equals(status);
        if ("error".equals(kind)) return !"e".equals(status);
        return !"d".equals(status);
    }

    /** @param status letters of the agents running on {@code host}, at most {@link WidgetData#MAX} */
    static void sweep(Context c, String host, Map<String, String> status, long told) {
        NotificationManager nm = c.getSystemService(NotificationManager.class);
        if (nm == null) return;
        for (StatusBarNotification s : nm.getActiveNotifications()) {
            Notification n = s.getNotification();
            String sid = n.extras.getString(SID);
            if (sid == null || !host.equals(n.extras.getString(HOST))) continue;
            String now = status.get(sid);
            if (now == null && status.size() < WidgetData.MAX) now = GONE;
            if (over(n.extras.getString(KIND), now, n.extras.getLong(SENT), told)) nm.cancel(s.getTag(), s.getId());
        }
    }
}
