package dev.neuralhub.neuralagent;

import android.content.Context;
import android.util.SizeF;
import android.widget.RemoteViews;

/** Home-screen widget "Plan limits" (2x2 and up): each engine's subscription windows. */
public class UsageWidget extends Widgets.Provider {
    @Override
    RemoteViews draw(Context c, WidgetData d, float wDp, float hDp) {
        return Widgets.usage(c, d, wDp, hDp);
    }

    @Override
    SizeF[] sizes() {
        return new SizeF[] {new SizeF(110, 110), new SizeF(110, 170), new SizeF(250, 110), new SizeF(250, 170), new SizeF(250, 240)};
    }
}
