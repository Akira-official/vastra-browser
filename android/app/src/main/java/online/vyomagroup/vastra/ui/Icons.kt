package online.vyomagroup.vastra.ui

import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.SolidColor
import androidx.compose.ui.graphics.StrokeCap
import androidx.compose.ui.graphics.StrokeJoin
import androidx.compose.ui.graphics.vector.ImageVector
import androidx.compose.ui.graphics.vector.PathParser
import androidx.compose.ui.unit.dp

/** Vastra's line-art icon set, drawn on a 24-unit grid like the desktop and site icons. */
object VIcons {
    private fun line(name: String, vararg d: String, w: Float = 1.9f): ImageVector {
        val b = ImageVector.Builder(name, 24.dp, 24.dp, 24f, 24f)
        d.forEach {
            b.addPath(
                pathData = PathParser().parsePathString(it).toNodes(),
                stroke = SolidColor(Color.Black), strokeLineWidth = w,
                strokeLineCap = StrokeCap.Round, strokeLineJoin = StrokeJoin.Round,
            )
        }
        return b.build()
    }

    private fun solid(name: String, vararg d: String): ImageVector {
        val b = ImageVector.Builder(name, 24.dp, 24.dp, 24f, 24f)
        d.forEach { b.addPath(pathData = PathParser().parsePathString(it).toNodes(), fill = SolidColor(Color.Black)) }
        return b.build()
    }

    val Back = line("back", "M15 5l-7 7 7 7")
    val Forward = line("fwd", "M9 5l7 7-7 7")
    val ChevronRight = line("chev", "M10 6l6 6-6 6", w = 1.7f)
    val ChevronDown = line("chevd", "M6 9l6 6 6-6", w = 1.8f)
    val Home = line("home", "M4 10.5 12 4l8 6.5V20h-5v-6H9v6H4Z")
    val Spark = solid("spark", "M12 2c.5 4.9 2.7 8.1 9 10-6.3 1.9-8.5 5.1-9 10-.5-4.9-2.7-8.1-9-10 6.3-1.9 8.5-5.1 9-10Z")
    val SparkLine = line("sparkl", "M12 3c.5 4.6 2.6 7.6 8.5 9-5.9 1.4-8 4.4-8.5 9-.5-4.6-2.6-7.6-8.5-9 5.9-1.4 8-4.4 8.5-9Z")
    val More = solid("more", "M5 10.2a1.8 1.8 0 1 0 0 3.6 1.8 1.8 0 0 0 0-3.6Zm7 0a1.8 1.8 0 1 0 0 3.6 1.8 1.8 0 0 0 0-3.6Zm7 0a1.8 1.8 0 1 0 0 3.6 1.8 1.8 0 0 0 0-3.6Z")
    val Search = line("search", "M11 4.5a6.5 6.5 0 1 0 0 13 6.5 6.5 0 0 0 0-13Z", "m16 16 4.5 4.5", w = 2f)
    val Mic = line("mic", "M12 3a3 3 0 0 0-3 3v6a3 3 0 0 0 6 0V6a3 3 0 0 0-3-3Z", "M5.5 11a6.5 6.5 0 0 0 13 0M12 17.5V21")
    val Lock = line("lock", "M6.5 10.5h11a1.5 1.5 0 0 1 1.5 1.5v7a1.5 1.5 0 0 1-1.5 1.5h-11A1.5 1.5 0 0 1 5 19v-7a1.5 1.5 0 0 1 1.5-1.5Z", "M8.5 10.5V7.5a3.5 3.5 0 0 1 7 0v3", w = 1.8f)
    val Unlock = line("unlock", "M6.5 10.5h11a1.5 1.5 0 0 1 1.5 1.5v7a1.5 1.5 0 0 1-1.5 1.5h-11A1.5 1.5 0 0 1 5 19v-7a1.5 1.5 0 0 1 1.5-1.5Z", "M8.5 10.5V7.5a3.5 3.5 0 0 1 6.6-1.6", w = 1.8f)
    val Reload = line("reload", "M20 11a8 8 0 1 0-2.3 5.7", "M20 5v6h-6")
    val Close = line("close", "M6 6l12 12M18 6 6 18")
    val Plus = line("plus", "M12 5v14M5 12h14", w = 2f)
    val Star = line("star", "m12 3.5 2.6 5.3 5.9.9-4.3 4.1 1 5.8-5.2-2.7-5.2 2.7 1-5.8-4.3-4.1 5.9-.9Z")
    val StarFill = solid("starf", "m12 3.5 2.6 5.3 5.9.9-4.3 4.1 1 5.8-5.2-2.7-5.2 2.7 1-5.8-4.3-4.1 5.9-.9Z")
    val Find = line("find", "M10.5 4a6.5 6.5 0 1 0 0 13 6.5 6.5 0 0 0 0-13Z", "m15.5 15.5 5 5", "M8 10.5h5")
    val Desktop = line("desk", "M3.5 5h17v11h-17Z", "M9 20h6M12 16v4")
    val Share = line("share", "M12 3v12", "m7.5 7.5 4.5-4.5 4.5 4.5", "M5 13v6.5h14V13")
    val Library = line("lib", "M4 5.5A2.5 2.5 0 0 1 6.5 3H20v15H6.5A2.5 2.5 0 0 0 4 20.5Z", "M4 20.5A2.5 2.5 0 0 0 6.5 23H20v-5")
    val Settings = line("gear", "M12 9a3 3 0 1 0 0 6 3 3 0 0 0 0-6Z", "M19.4 15a1.7 1.7 0 0 0 .3 1.8l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-1.8-.3 1.7 1.7 0 0 0-1 1.5V21a2 2 0 0 1-4 0v-.1a1.7 1.7 0 0 0-1.1-1.5 1.7 1.7 0 0 0-1.8.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.7 1.7 0 0 0 .3-1.8 1.7 1.7 0 0 0-1.5-1H3a2 2 0 0 1 0-4h.1a1.7 1.7 0 0 0 1.5-1.1 1.7 1.7 0 0 0-.3-1.8l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.7 1.7 0 0 0 1.8.3H9a1.7 1.7 0 0 0 1-1.5V3a2 2 0 0 1 4 0v.1a1.7 1.7 0 0 0 1 1.5 1.7 1.7 0 0 0 1.8-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.7 1.7 0 0 0-.3 1.8V9a1.7 1.7 0 0 0 1.5 1H21a2 2 0 0 1 0 4h-.1a1.7 1.7 0 0 0-1.5 1Z", w = 1.6f)
    val Shield = line("shield", "M12 3 5 6v5.5c0 4.3 3 8 7 9.5 4-1.5 7-5.2 7-9.5V6Z", "m9 12 2 2 4-4")
    val Timer = line("timer", "M12 21a8 8 0 1 0 0-16 8 8 0 0 0 0 16Z", "M12 9v4l2.5 1.5M10 2.5h4")
    val Check = line("check", "m5 12.5 4.5 4.5L19 7.5", w = 2.2f)
    val Tasks = line("tasks", "M4 6.5l1.5 1.5L8 5.5M4 12.5 5.5 14 8 11.5M4 18.5 5.5 20 8 17.5", "M11 7h9M11 13h9M11 19h9")
    val History = line("hist", "M3.5 12a8.5 8.5 0 1 0 2.5-6", "M3.5 4v4h4", "M12 7.5V12l3 2")
    val Trash = line("trash", "M4 7h16M10 11v6M14 11v6", "M5.5 7l1 12.5A1.5 1.5 0 0 0 8 21h8a1.5 1.5 0 0 0 1.5-1.5L18.5 7", "M9 7V4.5h6V7")
    val Mask = line("mask", "M3 9c0-1.5 1.5-2.5 3-2.5h12c1.5 0 3 1 3 2.5 0 4-2.5 6.5-5 6.5-1.7 0-2.5-1.5-4-1.5s-2.3 1.5-4 1.5c-2.5 0-5-2.5-5-6.5Z", "M7.5 10.5h2M14.5 10.5h2")
    val Send = line("send", "M12 19V5", "m6 11 6-6 6 6", w = 2.2f)
    val Stop = solid("stop", "M7 6h10a1 1 0 0 1 1 1v10a1 1 0 0 1-1 1H7a1 1 0 0 1-1-1V7a1 1 0 0 1 1-1Z")
    val Copy = line("copy", "M9 9h10.5v11.5H9Z", "M5 15V4.5h10.5")
    val Download = line("down", "M12 4v11m0 0 4.5-4.5M12 15l-4.5-4.5M5 20h14")
    val Globe = line("globe", "M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18Z", "M3 12h18M12 3c2.5 2.6 3.8 5.6 3.8 9s-1.3 6.4-3.8 9c-2.5-2.6-3.8-5.6-3.8-9S9.5 5.6 12 3Z", w = 1.6f)
    val Open = line("open", "M14 4h6v6M20 4l-9 9", "M18 14v5.5H4.5V6H10")
    val Key = line("key", "M8 15a4 4 0 1 0 0-8 4 4 0 0 0 0 8Z", "M11.5 11H21v3M18 11v3")
    val User = line("user", "M12 4.5a4 4 0 1 0 0 8 4 4 0 0 0 0-8Z", "M4.5 20.5c1.2-3.8 4-5.5 7.5-5.5s6.3 1.7 7.5 5.5")
    val Palette = line("pal", "M12 3a9 9 0 1 0 0 18c1.1 0 1.6-.9 1.2-1.8-.5-1 .1-2.2 1.3-2.2H17a4 4 0 0 0 4-4c0-5.5-4-10-9-10Z", "M7.5 11h.01M10 7h.01M15 7.5h.01", w = 1.8f)
    val Info = line("info", "M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18Z", "M12 11v5M12 8h.01")
    val Layers = line("layers", "m12 3 9 5-9 5-9-5Z", "m3 12 9 5 9-5M3 16l9 5 9-5")
    val Text = line("text", "M4 6h16M4 12h16M4 18h10")
    val Translate = line("transl", "M4 5h9M8.5 3v2M6 5c.5 3 2.5 5.5 5 7M11 5c-.6 3.5-3 6.5-6.5 8", "M13 21l4-9 4 9M14.5 17.5h5")
    val Bulb = line("bulb", "M9 18h6M10 21h4", "M12 3a6 6 0 0 0-3.5 10.9c.6.5 1 1.2 1 2.1h5c0-.9.4-1.6 1-2.1A6 6 0 0 0 12 3Z")
    val MoreV = solid("morev", "M12 3.2a1.8 1.8 0 1 0 0 3.6 1.8 1.8 0 0 0 0-3.6Zm0 7a1.8 1.8 0 1 0 0 3.6 1.8 1.8 0 0 0 0-3.6Zm0 7a1.8 1.8 0 1 0 0 3.6 1.8 1.8 0 0 0 0-3.6Z")
    val Play = solid("play", "M8 5.5v13a1 1 0 0 0 1.5.9l10.4-6.5a1 1 0 0 0 0-1.8L9.5 4.6A1 1 0 0 0 8 5.5Z")
    val Bookmark = line("bm", "M6.5 3.5h11V21l-5.5-4-5.5 4Z")
    val BookmarkFill = solid("bmf", "M6.5 3.5h11V21l-5.5-4-5.5 4Z")
    val Camera = line("cam", "M4 7.5h3l1.5-2.5h7L17 7.5h3a1 1 0 0 1 1 1V19a1 1 0 0 1-1 1H4a1 1 0 0 1-1-1V8.5a1 1 0 0 1 1-1Z", "M12 9.5a3.75 3.75 0 1 0 0 7.5 3.75 3.75 0 0 0 0-7.5Z")
    val Pin = line("pinloc", "M12 21s-7-6.2-7-11.5a7 7 0 0 1 14 0C19 14.8 12 21 12 21Z", "M12 7a2.5 2.5 0 1 0 0 5 2.5 2.5 0 0 0 0-5Z")
    val Pushpin = line("pushpin", "M9 3.5h6l-1 5 3.5 3.5v1.5h-11V12L10 8.5Z", "M12 13.5V21")
    val Eye = line("eye", "M2.5 12S6 5.5 12 5.5 21.5 12 21.5 12 18 18.5 12 18.5 2.5 12 2.5 12Z", "M12 9a3 3 0 1 0 0 6 3 3 0 0 0 0-6Z")
    val EyeOff = line("eyeoff", "M3 3l18 18", "M10.6 6.1A9 9 0 0 1 12 6c6 0 9.5 6 9.5 6a16 16 0 0 1-2.6 3.3M6.6 6.7C4 8.4 2.5 12 2.5 12S6 18 12 18c1.6 0 3-.4 4.2-1")
    val Mute = line("mute", "M4 9.5h3.5L12 5.5v13l-4.5-4H4Z", "M16 9.5l5 5M21 9.5l-5 5")
    val Sound = line("sound", "M4 9.5h3.5L12 5.5v13l-4.5-4H4Z", "M16 9a4.5 4.5 0 0 1 0 6M18.5 6.5a8 8 0 0 1 0 11")
    val Reader = line("reader", "M3 5.5c3-1 6-1 9 1v13c-3-2-6-2-9-1Z", "M21 5.5c-3-1-6-1-9 1v13c3-2 6-2 9-1Z")
    val Folder = line("folder", "M3.5 6.5a1 1 0 0 1 1-1h5l2 2.5h8a1 1 0 0 1 1 1V18a1 1 0 0 1-1 1h-15a1 1 0 0 1-1-1Z")
    val Grid = line("grid", "M3.5 3.5h7v7h-7Z", "M13.5 3.5h7v7h-7Z", "M3.5 13.5h7v7h-7Z", "M13.5 13.5h7v7h-7Z")
    val ShieldOff = line("shieldoff", "M12 3 5 6v5.5c0 4.3 3 8 7 9.5 4-1.5 7-5.2 7-9.5V6Z", "M4 4l16 16")
    val Moon = line("moon", "M20 14.5A8.5 8.5 0 1 1 9.5 4a7 7 0 0 0 10.5 10.5Z")
    val Research = line("research", "M10.5 4a6.5 6.5 0 1 0 0 13 6.5 6.5 0 0 0 0-13Z", "M15.5 15.5 20 20", "M10.5 7.5v6", "M7.5 10.5h6")
    val Qr = line("qr", "M4 4h5v5H4Z", "M15 4h5v5h-5Z", "M4 15h5v5H4Z", "M15 15h2v2h-2Z", "M19 15v1", "M15 19h1", "M18.5 18.5H20V20")
    val Scan = line("scan", "M4 8V5a1 1 0 0 1 1-1h3", "M16 4h3a1 1 0 0 1 1 1v3", "M20 16v3a1 1 0 0 1-1 1h-3", "M8 20H5a1 1 0 0 1-1-1v-3", "M7 12h10")
    val News = line("news", "M4 5.5h12.5v13a1.5 1.5 0 0 0 1.5 1.5H6a2 2 0 0 1-2-2Z", "M16.5 9H20v9.5a1.5 1.5 0 0 1-3 0", "M7 9h6.5", "M7 12.5h6.5", "M7 16h4")
    val Import = line("import", "M12 3.5v11", "M7.5 10 12 14.5 16.5 10", "M4.5 15v3.5a2 2 0 0 0 2 2h11a2 2 0 0 0 2-2V15")
    val Compare = line("compare", "M4 5h6.5v14H4Z", "M13.5 5H20v14h-6.5Z", "M6.5 9h1.5", "M16 9h1.5")
    val Link = line("link", "M10 14a4 4 0 0 0 5.66 0l3-3a4 4 0 0 0-5.66-5.66l-1 1", "M14 10a4 4 0 0 0-5.66 0l-3 3a4 4 0 0 0 5.66 5.66l1-1")
    val Gift = line("gift", "M4 9.5h16v3H4Z", "M5.5 12.5V20h13v-7.5", "M12 9.5V20", "M12 9.5C10 9.5 7.5 8.8 7.5 6.8 7.5 5 10 4.6 12 9.5Z", "M12 9.5c2 0 4.5-.7 4.5-2.7C16.5 5 14 4.6 12 9.5Z")
    val Bug = line("bug", "M8.5 9a3.5 3.5 0 0 1 7 0v5a3.5 3.5 0 0 1-7 0Z", "M12 9v8.5", "M4.5 12h4", "M15.5 12h4", "M5.5 7.5 8.5 9", "M18.5 7.5 15.5 9", "M5.5 17.5l3-2", "M18.5 17.5l-3-2", "M10 5.5 9 4", "M14 5.5 15 4")
    val Edit = line("edit", "M4.5 19.5h4l10-10a2.83 2.83 0 0 0-4-4l-10 10Z", "M13.5 6.5l4 4")
    val Pause = line("pause", "M8 5.5v13", "M16 5.5v13", w = 2.6f)
    val FillIn = line("fillin", "M17.5 17.5 7 7", "M7 15.5V7h8.5")
    val Pdf = line("pdf", "M6.5 3.5h7l4.5 4.5v11.5a1 1 0 0 1-1 1h-10.5a1 1 0 0 1-1-1V4.5a1 1 0 0 1 1-1Z", "M13.5 3.5V8H18", "M8.5 13.5h7", "M8.5 16.5h5")
    val Sparkle = line("sparkle", "M12 3.5c.6 4.2 2.3 5.9 6.5 6.5-4.2.6-5.9 2.3-6.5 6.5-.6-4.2-2.3-5.9-6.5-6.5 4.2-.6 5.9-2.3 6.5-6.5Z", "M18.5 15.5c.2 1.6.9 2.3 2.5 2.5-1.6.2-2.3.9-2.5 2.5-.2-1.6-.9-2.3-2.5-2.5 1.6-.2 2.3-.9 2.5-2.5Z")
}
