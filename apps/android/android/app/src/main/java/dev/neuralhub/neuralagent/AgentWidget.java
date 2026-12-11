package dev.neuralhub.neuralagent;

import android.content.Context;
import android.util.SizeF;
import android.widget.RemoteViews;

/** Home-screen widget "Agents" (4x2 and taller): the most relevant agents; a tap opens one. */
public class AgentWidget extends Widgets.Provider {
    @Override
    RemoteViews draw(Context c, WidgetData d, float wDp, float hDp) {
        return Widgets.list(c, d, wDp, hDp);
    }

    @Override
    SizeF[] sizes() {
        // One layout per row count: a row needs 54dp after 48dp of header and padding.
        SizeF[] s = new SizeF[14];
        for (int k = 1; k <= 7; k++) {
            s[k - 1] = new SizeF(180, 48 + 54 * k);
            s[k + 6] = new SizeF(250, 48 + 54 * k);
        }
        return s;
    }
}
