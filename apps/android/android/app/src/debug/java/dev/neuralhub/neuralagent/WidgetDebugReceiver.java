package dev.neuralhub.neuralagent;

import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;
import java.util.HashMap;
import java.util.Map;

/**
 * Debug builds only: test data for the widgets over adb.
 *
 * <pre>
 * adb shell am broadcast -n dev.neuralhub.neuralagent/.WidgetDebugReceiver --es snap '{"host":"h","computer":"Mac","agents":[…],"limits":[…]}'
 * adb shell am broadcast -n dev.neuralhub.neuralagent/.WidgetDebugReceiver --es host h --es a 'sid|n|1734000000|c' --es l 'c|5h|42|0'
 * adb shell am broadcast -n dev.neuralhub.neuralagent/.WidgetDebugReceiver --es clear 1
 * adb shell am broadcast -n dev.neuralhub.neuralagent/.WidgetDebugReceiver --es pin StripWidget
 * </pre>
 */
public class WidgetDebugReceiver extends BroadcastReceiver {
    @Override
    public void onReceive(Context c, Intent i) {
        if (i.hasExtra("clear")) {
            Status.prefs(c).edit().clear().apply();
            Status.refresh(c);
        } else if (i.hasExtra("snap")) {
            WidgetData.saveSnapshot(c, i.getStringExtra("snap"));
        } else if (i.hasExtra("a")) {
            Map<String, String> m = new HashMap<>();
            m.put("t", "glance");
            m.put("host", i.getStringExtra("host"));
            m.put("a", i.getStringExtra("a"));
            m.put("l", i.getStringExtra("l"));
            m.put("at", String.valueOf(System.currentTimeMillis()));
            WidgetData.glance(c, m, System.currentTimeMillis());
        } else if (i.hasExtra("pin")) {
            // Asks the launcher to place one widget (AgentWidget, NeedsYouWidget, StripWidget, UsageWidget).
            android.appwidget.AppWidgetManager.getInstance(c).requestPinAppWidget(
                    new android.content.ComponentName(c, "dev.neuralhub.neuralagent." + i.getStringExtra("pin")), null, null);
        } else if (i.hasExtra("mark")) {
            WidgetData.mark(c, i.getStringExtra("host"), i.getStringExtra("mark"), i.getStringExtra("kind"));
        }
    }
}
