// Widget registry. Add a new widget by adding an entry here and writing its
// component. The HomePage + WidgetPicker drive everything off this list.
//
// kind        — stable unique id (also the storage key)
// name        — shown in picker + chip
// description — short marketing copy
// category    — 'Productivity' | 'Information' | 'Browsing' | 'Fun' | 'Tools'
// icon        — lucide icon shown in picker
// defaultSpan — 'sm' | 'md' | 'lg' (cols hint)

import {
  Timer, ListTodo, StickyNote, CalendarDays, Target, GlassWater, Footprints, Wind, Heart, Smile, Coffee,
  Clock, Globe, Cloud, Calendar as Cal, Hourglass, CalendarRange, Sun, MapPin, TrendingUp, Bitcoin, Newspaper, MoonStar,
  LayoutGrid, Bookmark, History as HistoryIcon, Download as DownIcon, Bell, Sparkles, Quote, Compass,
  Coins, Dice5, Palette as PaletteIcon,
  Calculator as CalcIcon, ArrowLeftRight, KeyRound, QrCode, Search, Hash, Leaf, CloudSun,
  Trophy, LineChart, BookmarkCheck, Flame, Globe2, Music2,
} from 'lucide-react';

import {
  FocusTimerWidget, TasksWidget, StickyNotesWidget, HabitTrackerWidget,
  WaterIntakeWidget, StepsWidget, BreathingWidget, GratitudeWidget, MoodWidget, CoffeeWidget,
} from './components/Productivity';
import {
  ClockWidget, AnalogClockWidget, WorldClockWidget, CalendarMonthWidget,
  CountdownWidget, WeekNumberWidget, DayOfYearWidget,
} from './components/Info';
import {
  WeatherWidget, SunriseWidget, LocationWidget, AirQualityWidget, CryptoWidget, StockTickerWidget,
  NewsWidget, CurrencyWidget, AskHelixWidget,
} from './components/Live';
import {
  TopSitesWidget, QuickShortcutsWidget, RecentBookmarksWidget, RecentHistoryWidget,
  RecentDownloadsWidget, TabsOverviewWidget, NotificationsWidget, QuoteWidget, RecentActivityWidget,
} from './components/Browse';
import {
  CoinFlipWidget, DiceWidget, JokeWidget, FactWidget, ColorOfDayWidget, PaletteWidget, FortuneWidget,
} from './components/Fun';
import { DailyWidget, GoogleWidget } from './components/Daily';
import {
  LiveScoresWidget, WatchlistWidget, ExamCountdownWidget, ReadLaterWidget, HabitStreakWidget,
  TeamClockWidget, NowPlayingWidget, CalendarWeekWidget,
} from './components/More';
import {
  CalculatorWidget, ConverterWidget, StopwatchWidget, CountdownTimerWidget,
  PasswordWidget, QRWidget, CharCounterWidget, MiniSearchWidget,
} from './components/Tools';

export const WIDGETS = [
  // ---------- Productivity (10) ------------------------------------------
  { kind: 'daily',         name: 'Today',          description: 'Your tasks, recent tabs and pages to finish reading.', category: 'Productivity', icon: CalendarDays, defaultSpan: 'xl', Component: DailyWidget },
  { kind: 'google',        name: 'Google',         description: "Unread Gmail and today's calendar.",  category: 'Productivity', icon: Bell,         defaultSpan: 'md', Component: GoogleWidget },
  { kind: 'now-playing',   name: 'Playing now',    description: 'Control music and videos playing in your tabs.', category: 'Productivity', icon: Music2,  defaultSpan: 'wide', Component: NowPlayingWidget },
  { kind: 'calendar-week', name: 'This week',      description: 'Week strip with today’s events.',   category: 'Productivity', icon: CalendarDays, defaultSpan: 'md', Component: CalendarWeekWidget },
  { kind: 'countdown-pro', name: 'Countdown',      description: 'Exams, trips and deadlines with a progress ring.', category: 'Productivity', icon: Hourglass, defaultSpan: 'md', Component: ExamCountdownWidget },
  { kind: 'habits',        name: 'Habit streaks',  description: 'Several habits, 7-day dots and streaks.', category: 'Productivity', icon: Flame,    defaultSpan: 'md', Component: HabitStreakWidget },
  { kind: 'read-later',    name: 'Read later',     description: 'Your saved stories and pages.',           category: 'Browsing',     icon: BookmarkCheck, defaultSpan: 'md', Component: ReadLaterWidget },
  { kind: 'live-scores',   name: 'Live scores',    description: 'Cricket and football, live.',             category: 'Information',  icon: Trophy,   defaultSpan: 'md', Component: LiveScoresWidget },
  { kind: 'watchlist',     name: 'Watchlist',      description: 'Stocks and crypto with sparklines.',      category: 'Information',  icon: LineChart, defaultSpan: 'md', Component: WatchlistWidget },
  { kind: 'team-clocks',   name: 'Team clocks',    description: 'Times across cities, who’s working.', category: 'Information',  icon: Globe2,   defaultSpan: 'md', Component: TeamClockWidget },
  { kind: 'focus-timer',   name: 'Focus Timer',    description: 'Pomodoro-style focus sessions.',          category: 'Productivity', icon: Timer,        defaultSpan: 'md', Component: FocusTimerWidget },
  { kind: 'tasks',         name: 'Tasks',          description: 'Quick to-do list, stored locally.',       category: 'Productivity', icon: ListTodo,     defaultSpan: 'md', Component: TasksWidget },
  { kind: 'sticky-notes',  name: 'Sticky Note',    description: 'Scratchpad that auto-saves.',             category: 'Productivity', icon: StickyNote,   defaultSpan: 'md', Component: StickyNotesWidget },
  { kind: 'habit',         name: 'Habit Tracker',  description: 'Tick off a daily habit, 7-day view.',     category: 'Productivity', icon: Target,       defaultSpan: 'md', Component: HabitTrackerWidget },
  { kind: 'water',         name: 'Water',          description: 'Glasses of water today.',                 category: 'Productivity', icon: GlassWater,   defaultSpan: 'md', Component: WaterIntakeWidget },
  { kind: 'steps',         name: 'Steps',          description: 'Log your steps toward a daily goal.',     category: 'Productivity', icon: Footprints,   defaultSpan: 'md', Component: StepsWidget },
  { kind: 'ask-helix',     name: 'Ask Helix',      description: 'Hand a task to Helix from your new tab.', category: 'Productivity', icon: Sparkles,     defaultSpan: 'md', Component: AskHelixWidget },
  { kind: 'breathing',     name: 'Breathe',        description: 'Guided 4-7-8 breathing exercise.',        category: 'Productivity', icon: Wind,         defaultSpan: 'md', Component: BreathingWidget },
  { kind: 'gratitude',     name: 'Gratitude',      description: 'One thing you\'re grateful for.',         category: 'Productivity', icon: Heart,        defaultSpan: 'md', Component: GratitudeWidget },
  { kind: 'mood',          name: 'Mood',           description: 'How are you feeling right now?',          category: 'Productivity', icon: Smile,        defaultSpan: 'md', Component: MoodWidget },
  { kind: 'coffee',        name: 'Coffee',         description: 'Count your daily cups.',                  category: 'Productivity', icon: Coffee,       defaultSpan: 'md', Component: CoffeeWidget },

  // ---------- Information (12) -------------------------------------------
  { kind: 'clock',         name: 'Clock',          description: 'Digital clock with day and date.',        category: 'Information',  icon: Clock,        defaultSpan: 'md', Component: ClockWidget },
  { kind: 'analog-clock',  name: 'Analog Clock',   description: 'Classic round face clock.',               category: 'Information',  icon: Clock,        defaultSpan: 'md', Component: AnalogClockWidget },
  { kind: 'world-clock',   name: 'World Clock',    description: 'Time in a custom timezone.',              category: 'Information',  icon: Globe,        defaultSpan: 'md', Component: WorldClockWidget },
  { kind: 'weather',       name: 'Weather',        description: 'Live local weather and 5-day forecast.',  category: 'Information',  icon: CloudSun,     defaultSpan: 'md', Component: WeatherWidget },
  { kind: 'air-quality',   name: 'Air Quality',    description: 'Live AQI, PM2.5 and UV where you are.',   category: 'Information',  icon: Leaf,         defaultSpan: 'md', Component: AirQualityWidget },
  { kind: 'calendar',      name: 'Calendar',       description: 'Full month grid for the current month.',  category: 'Information',  icon: Cal,          defaultSpan: 'md', Component: CalendarMonthWidget },
  { kind: 'countdown',     name: 'Countdown',      description: 'Days until any date.',                    category: 'Information',  icon: Hourglass,    defaultSpan: 'md', Component: CountdownWidget },
  { kind: 'week-number',   name: 'Week Number',    description: 'What week of the year is it?',            category: 'Information',  icon: CalendarRange,defaultSpan: 'sm', Component: WeekNumberWidget },
  { kind: 'day-of-year',   name: 'Day of Year',    description: 'Day N of 365 with days remaining.',       category: 'Information',  icon: CalendarDays, defaultSpan: 'sm', Component: DayOfYearWidget },
  { kind: 'stocks',        name: 'Stocks',         description: 'Live watchlist, add your own symbols.',          category: 'Information',  icon: TrendingUp,   defaultSpan: 'md', Component: StockTickerWidget },
  { kind: 'crypto',        name: 'Crypto',         description: 'Live prices with 24h change.',              category: 'Information',  icon: Bitcoin,      defaultSpan: 'md', Component: CryptoWidget },
  { kind: 'news',          name: 'News',           description: 'Live headlines from trusted feeds.',                  category: 'Information',  icon: Newspaper,    defaultSpan: 'md', Component: NewsWidget },
  { kind: 'sunrise',       name: 'Sun',            description: 'Today’s sunrise, sunset and daylight.',       category: 'Information',  icon: Sun,          defaultSpan: 'md', Component: SunriseWidget },
  { kind: 'location',      name: 'Location',       description: 'Your approximate city and time zone.',                category: 'Information',  icon: MapPin,       defaultSpan: 'sm', Component: LocationWidget },

  // ---------- Browsing (9) -----------------------------------------------
  { kind: 'top-sites',          name: 'Top Sites',     description: 'Most-visited sites from history.',   category: 'Browsing', icon: LayoutGrid, defaultSpan: 'md', Component: TopSitesWidget },
  { kind: 'shortcuts',          name: 'Shortcuts',     description: 'Your pinned quick links grid.',      category: 'Browsing', icon: Compass,    defaultSpan: 'md', Component: QuickShortcutsWidget },
  { kind: 'recent-bookmarks',   name: 'Bookmarks',     description: 'Latest bookmarks you\'ve saved.',    category: 'Browsing', icon: Bookmark,   defaultSpan: 'md', Component: RecentBookmarksWidget },
  { kind: 'recent-history',     name: 'Recent History', description: 'Your most recent pages.',          category: 'Browsing', icon: HistoryIcon,defaultSpan: 'md', Component: RecentHistoryWidget },
  { kind: 'recent-downloads',   name: 'Downloads',     description: 'Latest downloaded files.',           category: 'Browsing', icon: DownIcon,   defaultSpan: 'md', Component: RecentDownloadsWidget },
  { kind: 'tabs-overview',      name: 'Tabs Overview', description: 'Total tabs + workspaces.',           category: 'Browsing', icon: LayoutGrid, defaultSpan: 'sm', Component: TabsOverviewWidget },
  { kind: 'notifications',      name: 'Notifications', description: 'Unread alerts at a glance.',         category: 'Browsing', icon: Bell,       defaultSpan: 'md', Component: NotificationsWidget },
  { kind: 'recent-activity',    name: 'Recent Activity', description: 'Continue where you left off.',     category: 'Browsing', icon: Sparkles,   defaultSpan: 'lg', Component: RecentActivityWidget },
  { kind: 'quote',              name: 'Inspiration',   description: 'A thoughtful quote each day.',       category: 'Browsing', icon: Quote,      defaultSpan: 'md', Component: QuoteWidget },

  // ---------- Fun (7) ----------------------------------------------------
  { kind: 'coin',          name: 'Coin Flip',     description: 'Heads or tails when stuck.',         category: 'Fun', icon: Coins,         defaultSpan: 'sm', Component: CoinFlipWidget },
  { kind: 'dice',          name: 'Dice',          description: 'Two dice for quick rolls.',          category: 'Fun', icon: Dice5,         defaultSpan: 'sm', Component: DiceWidget },
  { kind: 'joke',          name: 'Joke',          description: 'A new joke every day.',              category: 'Fun', icon: Smile,         defaultSpan: 'md', Component: JokeWidget },
  { kind: 'fact',          name: 'Did You Know?', description: 'A surprising fact per day.',         category: 'Fun', icon: Sparkles,      defaultSpan: 'md', Component: FactWidget },
  { kind: 'color-day',     name: 'Color',         description: 'The color of the day.',              category: 'Fun', icon: PaletteIcon,   defaultSpan: 'sm', Component: ColorOfDayWidget },
  { kind: 'palette',       name: 'Palette',       description: 'Random 5-swatch palette generator.', category: 'Fun', icon: PaletteIcon,   defaultSpan: 'md', Component: PaletteWidget },
  { kind: 'fortune',       name: 'Fortune',       description: 'A fortune for the day.',             category: 'Fun', icon: Quote,         defaultSpan: 'md', Component: FortuneWidget },

  // ---------- Tools (9) --------------------------------------------------
  { kind: 'calculator',      name: 'Calculator',  description: 'Inline expression evaluator.',        category: 'Tools', icon: CalcIcon,        defaultSpan: 'md', Component: CalculatorWidget },
  { kind: 'converter',       name: 'Converter',   description: 'Kilometres to miles converter.',             category: 'Tools', icon: ArrowLeftRight,  defaultSpan: 'md', Component: ConverterWidget },
  { kind: 'currency',        name: 'Currency',    description: 'Live exchange rates, any base.',       category: 'Tools', icon: ArrowLeftRight,  defaultSpan: 'md', Component: CurrencyWidget },
  { kind: 'stopwatch',       name: 'Stopwatch',   description: 'Centisecond stopwatch.',              category: 'Tools', icon: Timer,           defaultSpan: 'md', Component: StopwatchWidget },
  { kind: 'countdown-timer', name: 'Countdown',   description: 'Minute countdown timer.',             category: 'Tools', icon: Timer,           defaultSpan: 'md', Component: CountdownTimerWidget },
  { kind: 'password',        name: 'Password',    description: 'Random secure password generator.',   category: 'Tools', icon: KeyRound,        defaultSpan: 'md', Component: PasswordWidget },
  { kind: 'qr',              name: 'QR Code',     description: 'Encode any text into a QR.',          category: 'Tools', icon: QrCode,          defaultSpan: 'md', Component: QRWidget },
  { kind: 'char-count',      name: 'Char Counter',description: 'Character and word counter.',         category: 'Tools', icon: Hash,            defaultSpan: 'md', Component: CharCounterWidget },
  { kind: 'mini-search',     name: 'Mini Search', description: 'Pop-in Google search box.',           category: 'Tools', icon: Search,          defaultSpan: 'md', Component: MiniSearchWidget },
];

export const WIDGETS_BY_KIND = Object.fromEntries(WIDGETS.map((w) => [w.kind, w]));

export const CATEGORIES = ['Productivity', 'Information', 'Browsing', 'Fun', 'Tools'];

export function getWidget(kind) { return WIDGETS_BY_KIND[kind]; }
