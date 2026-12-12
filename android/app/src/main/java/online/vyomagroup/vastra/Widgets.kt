package online.vyomagroup.vastra

import android.app.PendingIntent
import android.appwidget.AppWidgetManager
import android.appwidget.AppWidgetProvider
import android.content.Context
import android.content.Intent
import android.os.Build
import android.service.quicksettings.TileService
import android.widget.RemoteViews

/** Home-screen search bar: tap to search, the mic to speak, the Helix mark to ask. */
class SearchWidget : AppWidgetProvider() {
    override fun onUpdate(context: Context, manager: AppWidgetManager, ids: IntArray) {
        fun pi(action: String, code: Int) = PendingIntent.getActivity(
            context, code,
            Intent(context, MainActivity::class.java).setAction(action).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_ACTIVITY_CLEAR_TOP),
            PendingIntent.FLAG_IMMUTABLE or PendingIntent.FLAG_UPDATE_CURRENT,
        )
        ids.forEach { id ->
            val v = RemoteViews(context.packageName, R.layout.widget_search)
            v.setOnClickPendingIntent(R.id.w_search, pi(ACTION_SEARCH, 1))
            v.setOnClickPendingIntent(R.id.w_mic, pi(ACTION_VOICE, 2))
            v.setOnClickPendingIntent(R.id.w_helix, pi(ACTION_HELIX, 3))
            manager.updateAppWidget(id, v)
        }
    }
}

/** Quick Settings tile: one swipe down, one tap, and you're in a private tab. */
class PrivateTabTile : TileService() {
    override fun onClick() {
        super.onClick()
        val i = Intent(this, MainActivity::class.java).setAction(ACTION_PRIVATE_TAB).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_ACTIVITY_CLEAR_TOP)
        if (Build.VERSION.SDK_INT >= 34) {
            startActivityAndCollapse(PendingIntent.getActivity(this, 9, i, PendingIntent.FLAG_IMMUTABLE or PendingIntent.FLAG_UPDATE_CURRENT))
        } else {
            @Suppress("DEPRECATION", "StartActivityAndCollapseDeprecated")
            startActivityAndCollapse(i)
        }
    }
}
