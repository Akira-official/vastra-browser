package online.vyomagroup.vastra.ui

import androidx.compose.animation.animateContentSize
import androidx.compose.animation.core.animateFloatAsState
import androidx.compose.animation.core.tween
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.Icon
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import online.vyomagroup.vastra.data.UpdateState
import online.vyomagroup.vastra.data.Updater

private fun mb(b: Long) = if (b <= 0) "0 MB" else "%.1f MB".format(b / 1_048_576f)

/**
 * One card for every update state: available → downloading (pause) → paused / waiting for internet (resume)
 * → verifying → ready ("Restart to update") → installing. [compact] is the Home version.
 */
@Composable
fun UpdateCard(u: Updater, modifier: Modifier = Modifier, compact: Boolean = false) {
    val c = V.c
    val r = u.available ?: return
    val st = u.state
    val pct by animateFloatAsState(u.progress, tween(300), label = "update")
    val ctx = androidx.compose.ui.platform.LocalContext.current
    val notesOn = androidx.core.app.NotificationManagerCompat.from(ctx).areNotificationsEnabled()
    Column(
        modifier.fillMaxWidth().clip(RoundedCornerShape(VShape.card)).background(c.emberSoft)
            .border(1.dp, c.ember.copy(alpha = 0.25f), RoundedCornerShape(VShape.card)).padding(16.dp).animateContentSize(),
    ) {
        Row(verticalAlignment = Alignment.CenterVertically) {
            Box(Modifier.size(40.dp).clip(CircleShape).background(c.card), contentAlignment = Alignment.Center) {
                Icon(if (st == UpdateState.Ready || st == UpdateState.Installing) VIcons.Reload else VIcons.Download, null, Modifier.size(19.dp), tint = c.ember)
            }
            Spacer(Modifier.width(12.dp))
            Column(Modifier.weight(1f)) {
                Text(
                    when (st) {
                        UpdateState.Ready -> "Vastra ${r.name} is ready to install"
                        UpdateState.Installing -> "Installing Vastra ${r.name}…"
                        UpdateState.Verifying -> "Checking the download…"
                        else -> "Vastra ${r.name} is available"
                    },
                    style = VType.bodyStrong, color = c.ink, maxLines = 2, overflow = TextOverflow.Ellipsis,
                )
                Text(
                    when (st) {
                        UpdateState.Downloading -> "${mb(u.downloaded)} of ${mb(u.total.coerceAtLeast(r.size))}" + if (u.speed > 0) " · ${mb(u.speed)}/s" else ""
                        UpdateState.Paused -> "Paused at ${(u.progress * 100).toInt()}% · resume any time"
                        UpdateState.WaitingForNetwork -> "Waiting for internet. It carries on by itself."
                        UpdateState.Verifying -> "Making sure the file is genuine"
                        UpdateState.Ready -> "Takes a few seconds. Your tabs stay as they are."
                        UpdateState.Installing -> if (notesOn) "Vastra closes for a moment. Tap “Vastra is updated” to jump back in." else "Vastra closes for a moment. Open it again and you’ll be right where you were."
                        UpdateState.Failed -> u.status ?: "Something went wrong. Try again."
                        else -> (if (r.size > 0) "${mb(r.size)} · " else "") + "Your tabs stay as they are"
                    },
                    style = VType.small, color = c.ink2, maxLines = 2, overflow = TextOverflow.Ellipsis,
                )
            }
        }
        if (!compact && r.notes.isNotBlank() && st in setOf(UpdateState.Available, UpdateState.Ready)) {
            Spacer(Modifier.height(10.dp))
            Text(r.notes, style = VType.small, color = c.ink2)
        }
        if (st in setOf(UpdateState.Downloading, UpdateState.Paused, UpdateState.WaitingForNetwork, UpdateState.Verifying)) {
            Spacer(Modifier.height(12.dp))
            Box(Modifier.fillMaxWidth().height(6.dp).clip(RoundedCornerShape(VShape.pill)).background(c.line)) {
                Box(Modifier.fillMaxWidth(pct.coerceIn(0.02f, 1f)).height(6.dp).clip(RoundedCornerShape(VShape.pill)).background(if (st == UpdateState.Downloading || st == UpdateState.Verifying) c.ember else c.ink3))
            }
        }
        Spacer(Modifier.height(12.dp))
        Row(horizontalArrangement = Arrangement.spacedBy(10.dp)) {
            when (st) {
                UpdateState.Downloading -> {
                    GhostButton("Pause", Modifier.weight(1f), icon = VIcons.Pause) { u.pause() }
                    if (!compact) GhostButton("Cancel", Modifier.weight(1f)) { u.cancel() }
                }
                UpdateState.Paused, UpdateState.WaitingForNetwork -> {
                    PrimaryButton("Resume", Modifier.weight(1f), icon = VIcons.Download) { u.start() }
                    if (!compact) GhostButton("Cancel", Modifier.weight(1f)) { u.cancel() }
                }
                UpdateState.Ready -> PrimaryButton("Restart to update", Modifier.weight(1f), icon = VIcons.Reload) { u.updateNow() }
                UpdateState.Verifying, UpdateState.Installing -> {}
                else -> PrimaryButton("Update", Modifier.weight(1f), icon = VIcons.Download) { u.updateNow() }
            }
        }
        if (!compact && st != UpdateState.Failed) u.status?.let { Spacer(Modifier.height(8.dp)); Text(it, style = VType.small, color = c.ink2) }
    }
}
