# 乐器陪练

看着弹，它听着，哪根弦、哪个键不对会告诉你。首页最上面换乐器，成绩各记各的。

| 乐器 | 课 | 说明 |
|---|---|---|
| 尤克里里 | 6 | 和弦、旋律 |
| 吉他 | 8 | 六弦民谣吉他，从两根手指的 Em 到横按 F |
| 贝斯 | 6 | 四弦。看到和弦名就弹根音，另有走路低音和旋律 |
| 拇指琴 | 7 | C 调 17 键，键上刻的数字就是简谱。没有升降音，弹不了的和弦会换调或跳过 |
| 钢琴 | 8 | 从中央 C 五个键到三个和弦弹唱，教右手。听得懂 C3 到 C6，不用调音 |

## 安装和更新

双击 `打包更新.command`：有新代码就让 GitHub 打包，打好后装到「应用程序」并打开；没有新代码就直接装上次打好的。要先装 [GitHub 命令行](https://cli.github.com)并登录：`brew install gh`，`gh auth login`。

也可以在 GitHub 网页上点 Actions › 打包 › Run workflow，成品在 Releases。打包前会先自检，没通过就不出包。从网页下载的会被 macOS 拦下，到「系统设置 › 隐私与安全性」点「仍要打开」。

想改代码的话不用打包：装好 [Godot 4.7](https://godotengine.org/download/macos/) 或更新版本，双击 `开始.command`。

第一次点「用麦克风听我弹」时，系统会问是否允许使用麦克风，选允许。

## 怎么用

- **等我弹对**：弹对才往下走，弹错会说哪里不对、怎么改。**跟节奏**：谱子自己走，还看早晚。
- 先调音再练。琴不准，判定也不会准。
- 说话声只能过滤掉一部分，别边弹边说、边唱：人声和琴声的音高重叠，混在一起分不干净。
- 调音时一次只弹一个音，还在响的先用手捂住。点「4 弦 G」这类按钮会放标准音，屏幕说「Mac 听得准」，就说明麦克风没问题。
- 想知道琴准不准：空弦调准后，先点「1 弦 A」选中，等标准音停了，按住第 3 格弹，看偏多少。
- 虚拟琴：弦乐器点指板按弦，空格扫弦；键乐器单音直接点，和弦先点亮每个键再按空格。回车自动弹对。

有些错光靠声音分不出来：多按一个正好高八度的键，和原来那个键的泛音一样；吉他 6 弦闷了，笔记本麦克风本来就几乎听不到。

## 谱子

粘贴文字、选文件或拖进窗口：和弦加歌词（和弦写在歌词上一行，或 `[C]一闪一闪`）、文字线谱、文字简谱、MIDI。同一首歌换个乐器打开，会按那件乐器重新安排弹法。

图片和 PDF 用 Mac 自带的文字识别来读，全程在本机。只认「和弦名加歌词」的谱，认完请对照原图改错字；五线谱、线谱图、只有简谱的图认不了。

- 和弦名：太花的换成相近的（Cadd11 按 C 弹）。点「换好按的调」会整体升降，挑最省手指的调；要跟原唱一起弹就别换。
- 文字线谱：吉他六线谱、尤克里里和贝斯四线谱都行。不是这件乐器自己的谱，会把三个音以上的和弦、最高的旋律音换成它的弹法。
- 文字简谱：第一行写 `1=C 4/4`。`1'` 高八度，`5,` 低八度，一段高低音写成 `【12】`、`(56)`；`5_` 半拍，`5.` 加一半，`5 -` 两拍，`0` 不弹。歌词写在下一行。

和弦谱里没写节奏，所以每个和弦按 4 拍、2 拍或按歌词字数算，导入时选。

## 听不准时

`ear.gd` 顶部：`LATENCY`（跟节奏总说你晚就调大）、`SKIP`（拨弦噪声大就调大）、`PURE`（说话被当成琴声就调大，拨了弦没反应就调小）。

## 自检

刚克隆下来的，先双击一次 `开始.command` 准备好素材。乐器写文件名：ukulele、guitar、bass、kalimba、piano。

    godot --headless --path . --quit-after 60 -s test_sheet.gd
    godot --headless --path . --quit-after 60 -s test_ear.gd -- guitar 1      # 乐器 随机种子
    godot --headless --path . --quit-after 40000 -s test_game.gd -- guitar    # 不写乐器就全跑

加一件乐器：照着 `instrument.gd` 开头的说明写一个文件，名字加进 `main.gd` 的 `BAND`。

## 素材

都是 CC0。

- 尤克里里录音：NeoSoundFonts / SimonePiervergili-Ukulele
- 吉他录音：Jeff Learman 的 Martin HD-28，取自 [Discord SFZ GM Bank](https://github.com/sfzinstruments/Discord-SFZ-GM-Bank)
- 贝斯录音：Karoryfer Samples 的 [Black And Blue Basses](https://github.com/sfzinstruments/karoryfer.black-and-blue-basses)
- 拇指琴录音：hollandm 的 [Kalimba / Thumb piano](https://freesound.org/people/hollandm/packs/38696/)，用的是 Freesound 的试听版
- 钢琴录音：Versilian Community Sample Library 的 [Steinway B](https://github.com/sgossner/VCSL)
- 木纹（sapele、rosewood veneer、romantic veneer）和环境光 music_hall_01：Poly Haven
