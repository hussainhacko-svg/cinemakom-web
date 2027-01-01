// The app's own wording (lib/app/l10n/*.arb), English and Arabic.
import { pref } from './store.js';

const T = {
  home: ['Home', 'الرئيسية'], search: ['Search', 'البحث'], library: ['Library', 'مكتبتي'], settings: ['Settings', 'الإعدادات'],
  chooseLanguage: ['Choose your language', 'اختر لغتك'], changeLater: ['You can change this later in Settings', 'يمكنك تغييرها لاحقًا من الإعدادات'],
  continue: ['Continue', 'متابعة'], skipToPage: ['Skip to the page', 'انتقل إلى المحتوى'],
  nowShowing: ['Now showing', 'يُعرض الآن'], seeAll: ['See all', 'عرض الكل'], continueWatching: ['Continue watching', 'تابع المشاهدة'],
  featured: ['Featured', 'مختارات'], 'latest-movies': ['Latest movies', 'أحدث الأفلام'], 'latest-series': ['Latest series', 'أحدث المسلسلات'],
  'most-watched': ['Most watched', 'الأكثر مشاهدة'], 'new-releases': ['New releases', 'إصدارات جديدة'], 'recently-added': ['Recently added', 'أضيف حديثًا'],
  play: ['Play', 'تشغيل'], resume: ['Resume', 'استئناف'], pause: ['Pause', 'إيقاف مؤقت'],
  all: ['All', 'الكل'], movie: ['Movie', 'فيلم'], movies: ['Movies', 'أفلام'], series: ['Series', 'مسلسلات'], oneSeries: ['Series', 'مسلسل'], sort: ['Sort', 'الترتيب'],
  desc: ['Recently added', 'المضاف حديثًا'], asc: ['Oldest added', 'الأقدم إضافةً'], r_desc: ['Newest release', 'الأحدث إصدارًا'],
  r_asc: ['Oldest release', 'الأقدم إصدارًا'], views_desc: ['Most watched', 'الأكثر مشاهدة'], title_asc: ['A to Z', 'من أ إلى ي'], title_desc: ['Z to A', 'من ي إلى أ'],
  audioLanguage: ['Audio language', 'لغة الصوت'], allLanguages: ['All languages', 'كل اللغات'],
  searchHint: ['Titles, actors, directors', 'عناوين، ممثلون، مخرجون'], recentSearches: ['Recent searches', 'عمليات البحث الأخيرة'],
  clearAll: ['Clear all', 'مسح الكل'], removeSearch: ['Remove “{0}”', 'إزالة «{0}»'], browseGenres: ['Browse genres', 'تصفّح الأنواع'],
  noResults: ['Nothing found for “{0}”', 'لا نتائج عن «{0}»'], empty: ['Nothing here yet', 'لا شيء هنا بعد'], loading: ['Loading', 'جارٍ التحميل'],
  retry: ['Try again', 'إعادة المحاولة'],
  offline: ["You're offline", 'أنت غير متصل'], offlineText: ['Check your internet and try again.', 'تحقّق من الإنترنت وحاول مجددًا.'],
  unreachable: ["Can't reach Cinemana", 'لا يمكن الوصول إلى سينمانا'],
  unreachableText: ['It only works on Earthlink. If you use a VPN, turn it off.', 'سينمانا يعمل على إيرثلنك فقط. إذا كنت تستخدم VPN فأوقفه.'],
  server: ['Cinemana is having problems', 'سينمانا يواجه مشكلة'], serverText: ['Try again later.', 'حاول مرة أخرى لاحقًا.'],
  missing: ["This title isn't available.", 'هذا العمل غير متاح.'], missingText: ['', ''],
  season: ['Season {0}', 'الموسم {0}'], episode: ['Episode {0}', 'الحلقة {0}'], episodesN: ['Episodes {0}', 'الحلقات {0}'], and: [' & ', ' و '],
  final: ['Final', 'الأخيرة'], episodes: ['Episodes', 'الحلقات'], shortEpisode: ['S{0} E{1}', 'م{0} ح{1}'],
  cast: ['Cast and crew', 'طاقم العمل'], similar: ['More like this', 'أعمال مشابهة'], trailer: ['Trailer', 'الإعلان'], about: ['About', 'عن العمل'],
  originalTitle: ['Original title', 'العنوان الأصلي'], directedBy: ['Directed by', 'إخراج'], writtenBy: ['Written by', 'تأليف'], audio: ['Audio', 'الصوت'],
  subtitles: ['Subtitles', 'الترجمة'], length: ['Length', 'المدة'], comma: [', ', '، '],
  actor: ['Actor', 'ممثل'], director: ['Director', 'مخرج'], writer: ['Writer', 'كاتب'],
  favorites: ['Favorites', 'المفضلة'], favorite: ['Favorite', 'أضف للمفضلة'], inFavorites: ['In favorites', 'في المفضلة'],
  continueEmpty: ['Movies and episodes you start watching show up here.', 'الأفلام والحلقات التي تبدأ بمشاهدتها تظهر هنا.'],
  favoritesEmpty: ['Tap Favorite on any title to keep it here.', 'اضغط «أضف للمفضلة» في أي عمل ليبقى هنا.'],
  removeFromContinue: ['Remove from Continue watching', 'أزل من تابع المشاهدة'],
  markWatched: ['Mark as watched', 'تحديد كمُشاهَد'], markUnwatched: ['Mark as unwatched', 'إزالة علامة المشاهدة'], clearProgress: ['Clear progress', 'مسح تقدّم المشاهدة'],
  watched: ['Watched', 'تمت المشاهدة'], minutesLeft: ['{0} min left', 'متبقٍ {0} د'], upNext: ['Up next', 'التالي'],
  hm: ['{0}h {1}m', '{0} س {1} د'], h: ['{0}h', '{0} س'], m: ['{0}m', '{0} د'],
  general: ['General', 'عام'], language: ['Language', 'اللغة'], theme: ['Theme', 'المظهر'], playback: ['Playback', 'التشغيل'],
  defaultQuality: ['Default quality', 'الجودة الافتراضية'], defaultSubtitles: ['Default subtitles', 'الترجمة الافتراضية'], subtitleSize: ['Subtitle size', 'حجم الترجمة'],
  xsmall: ['Extra small', 'صغير جدًا'], small: ['Small', 'صغير'], medium: ['Medium', 'متوسط'], large: ['Large', 'كبير'], xlarge: ['Extra large', 'كبير جدًا'],
  subtitleColor: ['Subtitle color', 'لون الترجمة'], subtitleBackground: ['Subtitle background', 'خلفية الترجمة'], subtitlePosition: ['Subtitle position', 'موضع الترجمة'],
  white: ['White', 'أبيض'], yellow: ['Yellow', 'أصفر'], blue: ['Light blue', 'أزرق فاتح'], green: ['Green', 'أخضر'],
  outline: ['Outline', 'حدود فقط'], box: ['Box', 'مربع داكن'], low: ['Low', 'منخفض'], normal: ['Normal', 'عادي'], high: ['High', 'مرتفع'],
  size: ['Size', 'الحجم'], color: ['Color', 'اللون'], background: ['Background', 'الخلفية'], place: ['Position', 'الموضع'],
  smaller: ['Smaller', 'أصغر'], bigger: ['Bigger', 'أكبر'],
  sync: ['Sync', 'المزامنة'], earlier: ['Show subtitles earlier', 'إظهار الترجمة أبكر'], later: ['Show subtitles later', 'إظهار الترجمة لاحقًا'],
  resetSync: ['Reset sync', 'إعادة ضبط المزامنة'], syncSeconds: ['{0} s', '{0} ث'],
  direction: ['Direction', 'الاتجاه'], rtl: ['Right to left', 'من اليمين إلى اليسار'], ltr: ['Left to right', 'من اليسار إلى اليمين'],
  close: ['Close', 'إغلاق'],
  noSubtitles: ['This video has no subtitles.', 'لا توجد ترجمة لهذا الفيديو.'], subtitleMissing: ['No {0} subtitles. Available: {1}', 'لا توجد ترجمة ب{0}. المتاح: {1}'],
  screenFit: ['Screen fit', 'ملاءمة الشاشة'], fit: ['Fit', 'ملاءمة'], fill: ['Fill', 'ملء'], stretch: ['Stretch', 'تمديد'],
  skipIntros: ['Skip intros automatically', 'تخطي المقدمات تلقائيًا'], on: ['On', 'مفعّل'], notOn: ['Off', 'متوقف'],
  skipLength: ['Skip length', 'مقدار التخطي'], secondsFew: ['{0} seconds', '{0} ثوانٍ'], secondsMany: ['{0} seconds', '{0} ثانية'],
  ar: ['Arabic', 'العربية'], en: ['English', 'الإنجليزية'], off: ['Off', 'بدون ترجمة'], auto: ['Automatic', 'تلقائي'],
  marquee: ['Marquee (Gold)', 'ماركيه (ذهبي)'], bordeaux: ['Bordeaux (Red)', 'بوردو (أحمر)'], tigris: ['Tigris (Turquoise)', 'دجلة (فيروزي)'],
  storedHere: ['Favorites and watch history stay in this browser.', 'المفضلة وسجل المشاهدة محفوظان في هذا المتصفح فقط.'],
  back: ['Back', 'رجوع'], back10: ['Back 10 seconds', 'رجوع 10 ثوانٍ'], forward10: ['Forward 10 seconds', 'تقديم 10 ثوانٍ'],
  position: ['Playback position', 'موضع التشغيل'], quality: ['Quality', 'الجودة'], speed: ['Speed', 'السرعة'], mute: ['Mute', 'كتم الصوت'], volume: ['Volume', 'مستوى الصوت'],
  fullScreen: ['Full screen', 'ملء الشاشة'], nextEpisode: ['Next episode', 'الحلقة التالية'], skipIntro: ['Skip intro', 'تخطَّ المقدمة'],
  playFailed: ["This video couldn't be played. Check your connection and try again.", 'تعذّر تشغيل هذا الفيديو. تحقّق من اتصالك وحاول مجددًا.'],
  notPlayable: ["This video isn't available right now.", 'هذا الفيديو غير متاح الآن.'],
  subtitlesFailed: ["Subtitles couldn't be loaded.", 'تعذّر تحميل الترجمة.'],
  lowered: ["{0} wouldn't load, so it switched to {1}.", 'تعذّر تحميل {0}، فتم التبديل إلى {1}.'],
  loweredSlow: ['Your connection is slow, so it switched to {0}.', 'اتصالك بطيء، فتم التبديل إلى {0}.'],
  resuming: ['Resuming from {0}', 'استئناف من {0}'],
};

export const isArabic = () => document.documentElement.lang === 'ar';
export function t(key, ...args) {
  const s = T[key][isArabic() ? 1 : 0];
  return args.length ? s.replace(/\{(\d)\}/g, (_, i) => args[i]) : s;
}

export function applyLanguage() {
  const ar = pref('lang') === 'ar';
  document.documentElement.lang = ar ? 'ar' : 'en';
  document.documentElement.dir = ar ? 'rtl' : 'ltr';
}

export const local = o => (o ? (isArabic() ? o.ar || o.en : o.en || o.ar) : '');
export function length(seconds) {
  const min = Math.round(seconds / 60);
  if (min < 1) return '';
  const h = Math.floor(min / 60);
  return !h ? t('m', min) : min % 60 ? t('hm', h, min % 60) : t('h', h);
}
export const minutesLeft = s => t('minutesLeft', Math.max(1, Math.round(s / 60)));
export const meta = it => [it.year, local((it.genres || [])[0])].filter(Boolean);
export function episodeName(label) {
  if (label.first === label.last) return t('episode', label.first);
  const n = [];
  for (let i = label.first; i <= label.last; i++) n.push(i);
  return t('episodesN', n.join(t('and')));
}
const plural = (n, one, two, few, many, en) =>
  !isArabic() ? `${n} ${en}${n === 1 ? '' : 's'}` : n === 1 ? one : n === 2 ? two : n % 100 >= 3 && n % 100 <= 10 ? `${n} ${few}` : `${n} ${many}`;
export const seasonCount = n => plural(n, 'موسم واحد', 'موسمان', 'مواسم', 'موسمًا', 'season');
export const titleCount = n => plural(n, 'عمل واحد', 'عملان', 'أعمال', 'عملًا', 'title');

// The choices for how subtitles look: Settings and the player's menu share them.
const named = names => names.map(n => [n, t(n)]);
export const subtitleOptions = {
  size: () => named(['xsmall', 'small', 'medium', 'large', 'xlarge']),
  color: () => named(['white', 'yellow', 'blue', 'green']),
  background: () => named(['outline', 'box']),
  position: () => named(['low', 'normal', 'high']),
};
export const seconds = n => t(n <= 10 ? 'secondsFew' : 'secondsMany', n);
