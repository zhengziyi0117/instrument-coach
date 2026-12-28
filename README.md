# 乐器陪练

对着手机或电脑弹琴，它听着，告诉你哪根弦不对、怎么改。支持尤克里里、吉他、贝斯、拇指琴、钢琴。

English: this is a practice coach for ukulele, guitar, bass, kalimba and piano. It listens through the microphone and tells you which string or key is off. The app speaks English too: tap the gear on the home page.

**[打开网页版](https://zhengziyi0117.github.io/instrument-coach/)**　·　**[下载安卓应用](https://github.com/zhengziyi0117/instrument-coach/releases/latest)**

| 选琴、选课 | 哪根弦不对直说 | 图片变成能练的谱 | 练完打分 |
| :-: | :-: | :-: | :-: |
| ![选琴和课程](docs/home.jpg) | ![提示 1 弦没按实](docs/practice.jpg) | ![导入四线谱](docs/import.jpg) | ![得分](docs/score.jpg) |

点右上角的全屏，手机横过来，整条琴颈和好几小节谱子都看得见：

![横着的全屏练习页](docs/full.jpg)

平板和电脑上会换成大屏的排法：

![电脑上的练习页](docs/desktop.jpg)

## 能做什么

- **听你弹**：弹对了自动往下走；弹错了说清楚是哪根弦、哪根手指、怎么改。也可以跟着节奏弹，看抢拍还是拖拍。
- **完整试听**：导入后先听一遍对不对；练的时候也能随时放，快慢可调。
- **全屏**：手机横着放在谱架上，谱子一次看好几小节，指法图画出 1 到 12 格，高把位也一眼看出在哪。
- **从哪开始都行**：左右拖谱子或者进度条，停在哪就从哪开始弹、从哪开始放。
- **导入琴谱**：拍照、选图片、贴文字、选 MIDI 都行。电脑上可以直接把图片拖进来，或者复制了粘贴。
- **找谱子**：自带近百首老歌，搜到点开就能练，弹和弦、弹旋律都行。新歌输入歌名，带你去必应图片、虫虫吉他、Ultimate Guitar 这些网站找，找到了再导入。
- **换琴弹**：别的琴的谱，点开会换成你手上这件的弹法；和弦太难按，可以换成好按的调。
- **调音**：一根一根告诉你该紧还是该松。
- **记录**：每次的分数都留着，能看到自己有没有进步。

界面有中文和英文，可以选浅色、深色或者跟随系统，都在首页右上角的齿轮里。

声音和图片只在你自己的设备上处理，不会上传。去别的网站找谱时，歌名会带给那个网站。

## 网页版还是安卓应用

功能一样，区别在这几处：

| | 网页版 | 安卓应用 |
| --- | --- | --- |
| 能用的设备 | 电脑、平板、手机，新一点的 Chrome、Edge、Safari | 安卓手机和平板 |
| 没有网 | 打不开 | 能用 |
| 第一次认谱 | 要下载约 20 MB | 不用下载 |
| 更新 | 打开就是最新的 | 有新版会提示，点一下更新 |
| 谱和记录存在哪 | 浏览器里，清掉网站数据就没了 | 应用里，卸载就没了 |

两边的谱和记录不互通。

## 能认哪些谱

| 能认 | 还不行 |
| --- | --- |
| 和弦加歌词、尤克里里和贝斯的四线谱、吉他六线谱、简谱 | 五线谱、一页分两栏排的、扫弦的 X 记号 |

清楚的截图认得最准。拍照的话，把谱子放平、光线均匀、拍满画面；歪的、暗的、糊的会差一些。认完对照原图看一眼，错的可以直接在文字里改。

照片里的四线谱分不出是尤克里里还是贝斯，按你选的琴来，导入页可以改。

## 遇到问题

- **听不到你弹**：看看有没有允许用麦克风。网页版点地址栏旁边的图标，允许后刷新页面。
- **弹对了却说不对**：先到「调音」页把每根弦调准，再离手机近一点，旁边别放音乐。
- **网页打不开或者很慢**：网页和安装包都放在 GitHub 上，有的网络连不上。能连上的时候装好安卓应用，之后没有网也能练。
- **认谱认错了**：可以[提一个 issue](https://github.com/zhengziyi0117/instrument-coach/issues)，附上原图最好查。

## 自己改

```sh
npm ci
npm run dev   # 浏览器里看
npm test      # 自检
npm run apk   # 打安卓包，要 JDK 21 和 Android SDK 35，路径写在 android/local.properties
```

代码推到 `main`，GitHub 会先自检，通过了再打包安卓应用、放到 Releases，然后更新网页版，见 `.github/workflows/package.yml`。只改 `.md` 文件不会触发。提交说明会显示在应用的更新提示里，要写给用的人看：先写中文，空一行写 `English:`，再空一行写英文。

打包要签名。`release.keystore` 和 `release.keystore.password` 不进 git，GitHub Secrets 里各有一份（`KEYSTORE`、`KEYSTORE_PASSWORD`）。Secrets 存进去就读不出来，本机这两个文件要留好；丢了，新版就装不到旧版上面，只能卸载重装。

| 文件 | 做什么 |
| --- | --- |
| `src/ear.ts` | 听：什么时候拨了弦，每根弦对不对 |
| `src/session.ts` | 一次练习的进度、反馈、成绩 |
| `src/sheet.ts` | 课程和导入的谱，变成手上这件乐器的弹法 |
| `src/photo.ts` | 看图认谱：拉正、识字，从像素里找弦、符干、下划线、高低音点，按每小节凑满几拍来定节奏，拼成文字谱交给 `sheet.ts` |
| `src/instruments.ts` | 五件乐器：定弦、和弦、指法、课程 |
| `src/Find.tsx`、`src/library.json` | 找谱子：自带的老歌，和要去的网站 |
| `src/i18n.ts`、`src/en.ts` | 界面文字。代码里写中文，`t()` 按语言换。加一种语言就照 `en.ts` 再写一本，`npm test` 会查有没有漏 |
| `src/update.ts` | 查新版、下载、交给系统安装 |
| `src/audio.ts` | 麦克风、放标准音、试听整首 |
| `src/store.ts` | 存在本机的谱和记录，还有是不是网页版 |
| `android/` | 安卓外壳：权限、图标、签名、状态栏颜色、全屏时横过来 |
| `test/` | 用真实录音拼出弹对、弹错、说话、噪声来查；认谱用五张自己排的图，清楚的和“手机拍的”各认一遍，音、节奏、歌词逐个对 |

## 用到的东西

界面用 [Konsta UI](https://konstaui.com)，和弦图用 svguitar，频谱用 fft.js，调音用 pitchy，MIDI 用 @tonejs/midi，打包成安卓应用用 Capacitor，都是 MIT。

识字用 [PaddleOCR](https://github.com/PaddlePaddle/PaddleOCR) 的 PP-OCRv6 tiny 模型（`public/models/`，Apache-2.0），用 paddleocr.js 和 onnxruntime-web 跑，都是 MIT。

## 自带的老歌

都挑过了版权期的：1930 年以前发表，词曲作者也都去世满 70 年；歌词还有版权或者来历不清的，只留旋律。大部分整理自 [OpenEWLD](https://github.com/00sapo/OpenEWLD)（Federico Simonetta，曲谱按公有领域发布，其余 MIT），《送别》《茉莉花》《平安夜》等十首是自己写的谱。发现哪首还有版权，提个 issue 就撤。

别的网站上的谱是人家的作品，这里只放搜索链接，不抓取、不转存。

## 录音来源

都是 CC0。

- 尤克里里：NeoSoundFonts / SimonePiervergili-Ukulele
- 吉他：Jeff Learman 的 Martin HD-28，取自 [Discord SFZ GM Bank](https://github.com/sfzinstruments/Discord-SFZ-GM-Bank)
- 贝斯：Karoryfer Samples 的 [Black And Blue Basses](https://github.com/sfzinstruments/karoryfer.black-and-blue-basses)
- 拇指琴：hollandm 的 [Kalimba / Thumb piano](https://freesound.org/people/hollandm/packs/38696/)，用的是 Freesound 的试听版
- 钢琴：Versilian Community Sample Library 的 [Steinway B](https://github.com/sgossner/VCSL)
