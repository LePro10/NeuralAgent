package dev.neuralhub.neuralagent;

import android.content.Context;
import android.util.SizeF;
import android.widget.RemoteViews;

/** Home-screen widget "Needs you" (2x2): how many agents wait for you, big. */
public class NeedsYouWidget extends Widgets.Provider {
    @Override
    RemoteViews draw(Context c, WidgetData d, float wDp, float hDp) {
        return Widgets.needs(c, d);
    }

    @Override
    SizeF[] sizes() {
        return new SizeF[] {new SizeF(110, 110)};
    }
}
