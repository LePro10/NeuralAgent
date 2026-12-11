package dev.neuralhub.neuralagent;

import android.content.Context;
import android.util.SizeF;
import android.widget.RemoteViews;

/** Home-screen widget "Agents at a glance" (4x1): "1 needs you · 3 working". */
public class StripWidget extends Widgets.Provider {
    @Override
    RemoteViews draw(Context c, WidgetData d, float wDp, float hDp) {
        return Widgets.strip(c, d, wDp);
    }

    @Override
    SizeF[] sizes() {
        return new SizeF[] {new SizeF(180, 50), new SizeF(260, 50)};
    }
}
