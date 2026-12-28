// 英文。左边是代码里的中文原文，{0} 这些占位不能丢；{0|beat|beats} 是按数量选单数复数
const KEYS = ["2''", "7'", "5'", "3'", "1'", '6', '4', '2', '1', '3', '5', '7', "2'", "4'", "6'", "1''", "3''"] // 拇指琴的 17 个键
const STAR = 'Twin- kle twin- kle lit- tle star How I won- der what you are'
const HAPPY = 'Hap- py birth- day to you'

export const EN: Record<string, string> = {
  乐器陪练: 'Instrument Coach', 练习: 'Practice', 琴谱: 'Songs', 调音: 'Tuner', 记录: 'History',

  // 设置
  设置: 'Settings', 外观: 'Appearance', 跟随系统: 'System', 浅色: 'Light', 深色: 'Dark', 语言: 'Language',

  // 首页
  今天练什么: 'What to practice', '{0}课程': '{0} lessons', '{0} 分': '{0} pts',
  尤克里里: 'Ukulele', 吉他: 'Guitar', 贝斯: 'Bass', 拇指琴: 'Kalimba', 钢琴: 'Piano',
  '四根弦，最好入门': 'Easiest to start with', '六根弦，弹唱最常用': 'Great for singing along', '低音根音，给歌打底': 'Low notes, big job',
  '17 个键，两个拇指就能弹': 'All you need is thumbs', '一个键一个音，最直观': 'One key, one note',
  '安卓手机可以': 'On Android you can ', 装成应用: 'install the app', '，没有网也能练': ' and practice offline',
  '版本 {0}': 'Version {0}', '有新版 {0}': 'Update to {0}', 检查更新: 'Check for updates', '正在查…': 'Checking…', 已经是最新版: 'Up to date', '连不上 GitHub，点这里再试': 'Can’t reach GitHub, tap to retry',
  没下载成功: 'Download failed', 正在下载: 'Downloading', 有新版本: 'Update available', '多半是网络连不上 GitHub。可以再试一次，或者用浏览器下载。': 'GitHub is probably unreachable. Try again, or download it in your browser.',
  '下完会弹出安装界面，点「安装」或「更新」。': 'The installer opens when it’s done. Tap Install or Update.', '{0}，{1} MB。琴谱和练习记录会留着。': '{0}, {1} MB. Your songs and history are kept.',
  用浏览器: 'Use browser', 再试一次: 'Try again', 以后再说: 'Later', 更新: 'Update',

  // 课程
  'C 和弦': 'C chord', 只按一根手指: 'Just one finger', 两只老虎: 'Frère Jacques', '从头到尾一个 C 和弦': 'One C chord all the way', 换和弦: 'Changing chords', 'C、F、G7 来回换': 'Between C, F and G7',
  '小星星 · 旋律': 'Twinkle, Twinkle · melody', 一根一根弹单音: 'Single notes, one string at a time', '小星星 · 弹唱': 'Twinkle, Twinkle · chords', 三个和弦的完整歌曲: 'A whole song with three chords',
  生日快乐: 'Happy Birthday', '三拍子，数 一二三': 'Three beats: count 1 2 3', 'Em 和弦': 'Em chord', 只按两根手指: 'Just two fingers', 'Em 换 Am': 'Em to Am', '两根手指一起挪，再加一根': 'Move two fingers together, add one',
  'G、C、D 来回换': 'Between G, C and D', '只用 1、2、3 弦弹单音': 'Single notes on strings 1, 2 and 3', 'G、C、D 的完整歌曲': 'A whole song with G, C and D', '三拍子，多学一个 D7': 'Three beats, plus a new D7',
  '横按 F': 'F barre chord', '食指压六根弦，最后再练': 'Index finger across all six. Save it for last', 四根空弦: 'Four open strings', '左手不按，右手拨响': 'Left hand rests, right hand plucks',
  根音: 'Root notes', '和弦叫什么，就弹什么音': 'Play the note the chord is named after', '小星星 · 伴奏': 'Twinkle, Twinkle · bass line', '别人唱，你弹根音': 'They sing, you play the roots',
  '生日快乐 · 伴奏': 'Happy Birthday · bass line', 走路低音: 'Walking bass', '一拍一个音，像走路一样稳': 'One note per beat, steady as walking', '两只老虎 · 旋律': 'Frère Jacques · melody', 在贝斯上弹一首歌: 'A tune on the bass',
  '左一下，右一下': 'Left, right, left, right', '中间是 1，往两边找': '1 is in the middle, work outwards', 小星星: 'Twinkle, Twinkle', 只用中间六个键: 'Only the six middle keys', 欢乐颂: 'Ode to Joy', '一步一步走，不跳': 'Step by step, no jumps',
  "高音：带点的 1 写成 1'": "High notes: a dotted 1 is written 1'", '三拍子，左右手换着来': 'Three beats, hands taking turns', 卡农: 'Canon', '慢慢弹，让声音叠在一起': 'Slowly, let the notes overlap', 三个键一扫: 'Three keys in one slide', 一个拇指扫出和弦: 'One thumb plays a chord',
  认识五个键: 'Meet five keys', '右手五指，一指管一键': 'Right hand, one finger per key', '手不用挪，只用这五个键': 'Your hand stays put', '小指伸到 A，拇指伸到 G': 'Pinky reaches A, thumb reaches G', 六个键的完整歌曲: 'A whole song on six keys',
  '拇指、中指、小指一起按': 'Thumb, middle and pinky together', 'C、F、G7，手几乎不用挪': 'C, F, G7 with hardly any moving', '三个和弦，边弹边唱': 'Three chords to sing along with',
  // 歌词：一个音节对一个字
  一闪一闪亮晶晶满天都是小星星挂在天上放光明好像许多小眼睛一闪一闪亮晶晶满天都是小星星: `${STAR} Up a- bove the world so high Like a dia- mond in the sky ${STAR}`,
  两只老虎两只老虎跑得快跑得快一只没有眼睛一只没有尾巴真奇怪真奇怪: 'Are you sleep- ing Are you sleep- ing Bro- ther John Bro- ther John Morn- ing bells are ring- ing Morn- ing bells are ring- ing Ding dang dong Ding dang dong',
  祝你生日快乐祝你生日快乐祝你生日快乐祝你生日快乐: `${HAPPY} ${HAPPY} Hap- py birth- day dear friend ${HAPPY}`,
  一: '1', 二: '2', 三: '3', 四: '4', 弦: 'string',

  // 琴谱
  我的琴谱: 'My songs', 找谱子: 'Find songs', 导入: 'Import', '还没有{0}的谱。': 'No {0} songs yet.', '找一首老歌直接练，或者导入照片、图片、文字谱、MIDI。': 'Pick a classic to play now, or import a photo, picture, text or MIDI.',
  '别的琴的谱，点开换成{0}的弹法': 'From other instruments, arranged for {0}', 老歌: 'Classic', 'MIDI 旋律': 'MIDI melody', '删除{0}': 'Delete {0}', '删除「{0}」？': 'Delete “{0}”?', '练习记录会留着。': 'Your practice history is kept.', 取消: 'Cancel', 删除: 'Delete',

  // 找谱子
  歌名: 'Song title', 清空: 'Clear', '下面的老歌点开就能练。想弹别的，输入歌名，去别的网站找。': 'Tap a classic below to play it right away. For anything else, type a title and search other sites.',
  点开就能练: 'Ready to play', '{0} 首': '{0} {0|song|songs}', 单音旋律: 'Melody', '去别的网站找「{0}」': 'Search other sites for “{0}”', '导入{0}琴谱': 'Import for {0}',
  '找到以后截图，或者把谱子复制下来，再回来导入。谱子是别人的作品，自己练着用就好。': 'Take a screenshot or copy the chords, then come back and import. Sheets belong to their authors, so keep them for your own practice.',
  '这些歌都过了版权期，大部分整理自公开的 OpenEWLD 曲谱集。': 'These songs are out of copyright. Most come from the open OpenEWLD collection.',
  '{0}谱': '{0} tab', 必应图片: 'Bing Images', '谱子图片最全，长按存下来就能导入': 'The most sheet pictures. Save one and import it', 有谱么: 'Yopu', '和弦谱、四线谱、六线谱': 'Chords and tabs', 虫虫吉他: 'CC Guitar', '弹唱谱、六线谱': 'Chords and tabs',
  吉他社: 'Jitashe', 六线谱图片: 'Guitar tab pictures', '英文歌最全，文字谱可以直接复制': 'The biggest collection. Text tabs can be copied', 英文歌的歌词和弦: 'Lyrics with chords', 拇指琴数字谱: 'Number tabs for kalimba', '下载 MIDI 文件再导入，旋律最准': 'Download a MIDI file and import it. Most accurate melody',

  // 导入
  '歌名：': 'Title: ', '速度：': 'Tempo: ', '拍号：': 'Time: ', 导入琴谱: 'Import a song', 开始练: 'Start', 拍照: 'Camera', 图片: 'Picture', 文件: 'File', 粘贴: 'Paste', 原图: 'Original picture',
  '歌名：小星星\n速度：72\n\nC       F   C\n一闪一闪亮晶晶\nF   C   G7  C\n满天都是小星星': 'Title: Twinkle, Twinkle\nTempo: 72\n\nC               F       C\nTwinkle twinkle little star\nF     C      G7       C\nHow I wonder what you are',
  '识别没能启动。{0}，再试一次': 'Couldn’t start reading. {0}, then try again', '识字用的文件没下载下来。看看网络，再选一次图片。': 'The text-reading files didn’t download. Check your connection and pick the picture again.', '这不是文字谱，也不是 MIDI。': 'This is neither a text sheet nor a MIDI file.',
  '剪贴板里没有文字。先去复制谱子，再回来点粘贴。': 'Nothing to paste. Copy a sheet first, then come back.', 正在看谱: 'Reading the sheet', '第一次要下载识字用的文件，约 20 MB': 'First time only: downloading about 20 MB',
  把琴谱图片拖到这里: 'Drop a picture of a sheet here', '复制的图片、文字也能直接粘贴': 'or paste a copied picture or text', 弹和弦: 'Chords', 按线谱弹: 'Tab', 按简谱弹: 'Numbers', 弹旋律: 'Melody', '{0} 个音': '{0} {0|note|notes}',
  "把谱子贴到这里，比如：\nC       F   C\n一闪一闪亮晶晶\n\n或者  [C]一闪一闪[F]亮晶[C]晶\n\n或者简谱（高音 1'，低音 5, ，半拍 5_）\n1=C 4/4\n1 1 5 5 | 6 6 5 -": "Paste a song here, like:\nC               F       C\nTwinkle twinkle little star\n\nor  [C]Twinkle twinkle [F]little [C]star\n\nor a tab:\nA|--0--3--|\nE|--------|\nC|--------|\nG|--------|",
  '对照原图看一眼，认错的直接在上面改。': 'Compare with the picture and fix any mistakes above.', 停: 'Stop', 试听: 'Listen', '《{0}》{1}，共 {2} 拍': '“{0}” {1}, {2} {2|beat|beats}', '单音旋律，{0} 个音': 'melody, {0} {0|note|notes}',
  '还没认出内容。和弦要写成 C、Am、G7 这样，放在歌词上面一行，或者写成 [C] 夹在歌词里。': 'Nothing recognised yet. Write chords like C, Am, G7 on the line above the lyrics, or as [C] inside them.',
  '{0}能用{1}，也能用 MIDI。别的琴的谱会换成{0}的弹法。没有谱？': '{0} works with {1}, and MIDI. Sheets for other instruments are rearranged for {0}. No sheet? ', 放个例子: 'Try an example',
  '和弦谱、四线谱、简谱': 'chord sheets, four-line tabs and number notation', '和弦谱、六线谱、简谱': 'chord sheets, six-line tabs and number notation', '四线谱、和弦谱（弹根音）': 'four-line tabs and chord sheets (root notes)', 简谱: 'number notation', '和弦谱、简谱，五线谱还不行': 'chord sheets and number notation (not staff notation yet)',
  四线谱是: 'Tab is for', 每个和弦弹: 'Chord beats', '4 拍': '4', '2 拍': '2', 按字数: 'By word', 换好按的调: 'Easier key',
  我的谱子: 'My song', 尤克里里谱: 'Ukulele tab', 吉他谱: 'Guitar tab', 贝斯谱: 'Bass tab', '{0}弹不了 {1}，已跳过': '{0} can’t play {1}, skipped', '第 {0} 行附近的线谱，定弦 {1} 不认识，已跳过': 'Unknown tuning {1} near line {0}, skipped',
  '{0}：和弦照弹，其余每下只留最高的音': '{0}: chords are kept, otherwise only the top note', '第 {0} 行附近的四线谱或六线谱缺了几行，已跳过': 'The tab near line {0} is missing lines, skipped', '和弦和线谱混在一起，没有换调': 'Chords and tab are mixed, so the key stays',
  '换了调，要跟原曲一起弹就别换': 'The key was changed, so it won’t match a recording', '没有找到和弦、线谱或简谱': 'No chords, tab or number notation found',
  '整体升了 {0} 个半音。要跟原唱一起弹，就别换调': 'Moved up {0} {0|semitone|semitones}, so it won’t match a recording', '整体降了 {0} 个半音。要跟原唱一起弹，就别换调': 'Moved down {0} {0|semitone|semitones}, so it won’t match a recording',
  '嫌难按？打开「换好按的调」变成 {0}': 'Too hard? Turn on “Easier key” to get {0}', '这个调已经够好按了，没有换': 'This key is already easy, nothing changed', '有 {0} 个音{1}弹不出来，换成了最近的': '{0} {0|note|notes} the {1} can’t play moved to the nearest one',
  '第 {0} 行的和弦「{1}」不认识，已跳过': 'Unknown chord “{1}” on line {0}, skipped', '{0} 按 {1} 弹': '{0} played as {1}', '原曲是 {0} 调，琴是 C 调，跟着原曲弹会对不上': 'The song is in {0} but your kalimba is in C, so it won’t match the recording',
  '这个 MIDI 文件读不了，可能是坏的': 'This MIDI file can’t be read. It may be damaged', '这个 MIDI 里没有音符': 'This MIDI file has no notes', '有 {0} 个声部，选了最像主旋律的一个': '{0} {0|part|parts} found, picked the most likely melody',
  这张图片打不开: 'This picture can’t be opened', '这是五线谱，暂时认不了。有和弦、六线谱或简谱的版本可以试试。': 'This is staff notation, which isn’t supported yet. Try a version with chords or tab.', '认出了字，但没找到和弦、线谱或简谱。': 'There is text, but no chords, tab or number notation.', '没看清。把谱子摆平，光线亮一点，拍满画面再试一次。': 'Couldn’t read it. Lay the sheet flat in good light, fill the frame, and try again.',

  // 练习
  正在放给你听: 'Playing it for you', '拖谱子可以换地方。点停，就从那里开始弹': 'Drag to move around. Tap Stop to start playing from there', 从这里开始: 'Start from here', 放不出来: 'Can’t play it', 听不到你弹: 'Can’t hear you',
  没收到麦克风的声音: 'No sound from the microphone', '看看是不是别的应用在用麦克风，或者手机关了麦克风开关': 'Another app may be using it, or the microphone is switched off', 重来: 'Restart', 全屏: 'Full screen', 退出全屏: 'Exit full screen', 从哪里开始: 'Where to start', '{0}/{1} 小节': 'Bar {0}/{1}',
  '接下来 {0}': 'Next: {0}', '还有 {0} 下': '{0} to go', 最后一下: 'Last one', 等我弹对: 'My pace', 跟节奏: 'In time', 听一下: 'Hear it', 分: 'pts', '{0} 下对 {1} 下': '{1} of {0} right', '这次是从中间开始的，不记进练习记录。': 'You started partway through, so this isn’t saved to History.',
  再来一遍: 'Play again', '只练 {0}': 'Drill {0}', 选别的: 'Something else', '预备…': 'Ready…',
  等圆圈碰到竖线再弹: 'Play when the circle meets the line', '弹对了会自动往下走，不用着急': 'It moves on when you get it right. No rush', '{0} 和弦的 {1}': '{1} in {0}', 对了: 'Yes', 漂亮: 'Lovely', 就是这个声音: 'That’s the sound', 很好: 'Good',
  '弹对了，早了一点': 'Right, a little early', '弹对了，晚了一点': 'Right, a little late', 手提前抬起来准备: 'Get your hand ready sooner', '{0}有点闷，看看是不是被旁边的手指碰到了': '{0} is muffled. Check if another finger is touching it', '{0}不用弹，扫弦时让过它': 'Skip {0} when you strum',
  '不过 {0} 也响了，这里只弹一个键': '{0} sounded too. Only one key here', '继续弹：{0}': 'Again: {0}', '下一个：{0}': 'Next: {0}', '继续弹 {0}：{1}': '{0} again: {1}', '下一个 {0}：{1}': 'Next is {0}: {1}', '多碰到 {0} 了': 'You also hit {0}', '听起来像 {0}，这里要弹 {1}': 'Sounds like {0}. Play {1} here',
  '{0}没响出来': 'Can’t hear {0}', '慢一点，一个一个弹着听，哪个闷就调整哪根手指': 'Slow down, play them one by one, and adjust the finger that sounds dull', '点「听一下」对照正确的声音，或者一个音一个音慢慢弹': 'Tap “Hear it” to compare, or play the notes one at a time',
  '漏了一下，没关系，接着来': 'Missed one. Never mind, keep going', 跟不上就把速度调慢: 'Too fast? Lower the speed', '{0} 有 {1} 次没按好。单独弹它，听清楚了再连起来。': 'Trouble with {0}, {1} times. Play it alone until it rings, then join it up.',
  '{0} 换得最慢，用了 {1} 秒。先不出声，只练眼睛和手找到下一个键。': '{0} was your slowest change, {1} seconds. Practice finding the next key silently first.', '{0} 换得最慢，用了 {1} 秒。先不出声，只练手指来回放。': '{0} was your slowest change, {1} seconds. Practice moving your fingers silently first.',
  '很稳，把速度再调快一点试试。': 'Very steady. Try it a little faster.', '很稳。试试「跟节奏」，或者把速度调快一点。': 'Very steady. Try “In time”, or go a little faster.', '再来一遍，这次只求每个音都响清楚，慢没关系。': 'Once more. Aim for every note to ring clearly. Slow is fine.',
  '低八度的 {0}': '{0} an octave low', '高八度的 {0}': '{0} an octave high',

  // 手怎么放
  '1 弦': 'string 1', '2 弦': 'string 2', '3 弦': 'string 3', '4 弦': 'string 4', '5 弦': 'string 5', '6 弦': 'string 6', 拇指: 'thumb', 食指: 'index finger', 中指: 'middle finger', 无名指: 'ring finger', 小指: 'pinky', 左手拇指: 'left thumb', 右手拇指: 'right thumb', '中央 C': 'middle C',
  ...Object.fromEntries(KEYS.flatMap(k => [['左边', 'left'], ['中间', 'middle'], ['右边', 'right']].map(([zh, en]) => [`${zh}「${k}」`, `${en} ${k}`]))),
  '和 ': ' and ', ' 和 ': ' and ', '，': ', ', '、': ' ', '，同时': ' while ', '{0} {1} 格': '{0}, fret {1}', '{0} 空弦': '{0}, open', '同时按 {0}': 'press {0} together', '按 {0}': 'press {0}', '{0}（{1}）': '{0} ({1})',
  '只拨 {0}，{1}按第 {2} 格': 'pluck only {0}, {1} on fret {2}', '只拨 {0}，不用按': 'pluck only {0}, nothing to press', '{0}横着压住 {1}到 {2}的第 {3} 格': '{0} flat across fret {3} from {1} to {2}', '{0}按 {1}第 {2} 格': '{0} on {1} fret {2}',
  往下扫: 'strum down', '从 {0}往下扫': 'strum down from {0}', '只拨 {0}': 'pluck only {0}', '{0}，别让 {1}响': '{0}, keep {1} quiet', 什么都不按: 'nothing to press', '弹根音，{0}': 'root note, {0}', '一起拨 {0}': 'pluck {0} together',
  '{0}，哪只手都行': '{0}, either hand', '{0}弹 {1}': '{0} plays {1}', '{0}一下扫过 {1}': '{0} slides across {1}',
  '{0} 没响': '{0} didn’t sound', '几个键要一起响，漏了的那个再用点力': 'Press all keys together, a bit harder on the missing one', '{0} 按成 {1} 了': 'You pressed {1} instead of {0}', '先看准图上标的键，再下手': 'Find the marked key first, then press',
  '{0}没压实，响的是空弦': '{0} isn’t pressed down, it rings open', '{0}放平，整根贴紧第 {1} 格，靠近琴身那边的品丝': 'Lay the {0} flat on fret {1}, close to the metal bar on the body side',
  '{0}没按实，响的是空弦': '{0} isn’t pressed down, it rings open', '{0}立起来，用指尖压紧第 {1} 格，靠近琴身那边的品丝': 'Stand the {0} up and press fret {1} with the tip, close to the metal bar on the body side',
  '{0}应该空着，现在按到了第 {1} 格': '{0} should be open, but fret {1} is pressed', '{0}按到第 {1} 格了，应该是第 {2} 格': '{0} is on fret {1}, it should be fret {2}', '看图上的圆点，往琴头那边挪一格': 'Look at the dot and move one fret towards the head', '看图上的圆点，往琴身那边挪一格': 'Look at the dot and move one fret towards the body',
  别的音: 'another note', '比{0}空弦还低的音': 'something lower than open {0}', '{0}空弦': 'open {0}', '{0}第 {1} 格': '{0} fret {1}',

  // 调音
  '{0}调音': '{0} tuner', '{0}不用自己调音。': 'You don’t tune a {0} yourself.', '换琴去「练习」。': 'Change instrument in Practice.', '{0} 音分': '{0} cents', '{0} 个半音': '{0} semitones', 一次只弹一个音: 'One note at a time', 准: 'In tune', '低 {0}': '{0} low', '高 {0}': '{0} high', 准了: 'In tune',
  还在响的键先用手捂住: 'Mute any key that is still ringing', '拨一根弦，让它响着': 'Pluck a string and let it ring', '{0}，按着第 {1} 格': '{0}, held at fret {1}', '点一下听标准音，并且只调这一个键：': 'Tap to hear the note and tune only that key:', '点一下听标准音，并且只调这一根弦：': 'Tap to hear the note and tune only that string:',
  '低了 {0}，拧紧一点': '{0} low, tighten a little', '高了 {0}，拧松一点': '{0} high, loosen a little', '低了 {0}，把琴键往里推短一点': '{0} low, push the tine in to shorten it', '高了 {0}，把琴键往外拨长一点': '{0} high, pull the tine out to lengthen it',

  // 麦克风和声音
  '用不了麦克风。{0}，再试一次': 'The microphone isn’t available. {0}, then try again', '浏览器太旧了，换新版的 Chrome、Edge 或 Safari 打开': 'This browser is too old. Use a current Chrome, Edge or Safari', '更新一下手机的「Android System WebView」': 'Update “Android System WebView” on your phone',
  '没有麦克风权限。点地址栏旁边的图标，允许麦克风，再刷新页面': 'No microphone permission. Tap the icon next to the address bar, allow the microphone, and reload', '没有麦克风权限。到手机的 设置 › 应用 › 乐器陪练 › 权限，允许麦克风，再重新点开': 'No microphone permission. Go to Settings › Apps › Instrument Coach › Permissions, allow the microphone, and open this again',
  没有找到麦克风: 'No microphone found', '麦克风打不开，可能正被别的应用占着': 'The microphone won’t open. Another app may be using it', '琴声没下载下来，看看网络再试': 'The sounds didn’t download. Check your connection and try again', '琴声读不出来，重新打开应用再试': 'The sounds can’t be read. Reopen the app and try again',

  // 日期、记录
  今天: 'Today', 昨天: 'Yesterday', 练习记录: 'History', '练了 {0} 天，一共 {1} 遍': '{0} {0|day|days}, {1} {1|session|sessions}', '练完一首，成绩就会记在这里。': 'Finish a song and your score shows up here.', '清空练习记录？': 'Clear history?', '清空后找不回来。': 'This can’t be undone.',
}
