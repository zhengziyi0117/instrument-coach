# 乐器陪练（安卓）

看着弹，它听着，哪根弦不对会告诉你。尤克里里、吉他、贝斯、拇指琴、钢琴。

- **装到手机**：手机浏览器打开这个仓库的 [Releases](https://github.com/zhengziyi0117/instrument-coach/releases/latest)，下载 `.apk` 点开安装。不联网也能用，声音和图片只在手机里处理。
- **更新**：打开应用时会查一下 GitHub 有没有新版，有就提示，点「更新」自动下载，再在系统界面点一下安装，琴谱和记录会留着。
- **自动打包**：代码推到 `main`，GitHub 就会自检、打包、发布，见 `.github/workflows/package.yml`。提交说明会显示在应用的更新提示里，写给用的人看。
- **签名**：`release.keystore` 和 `release.keystore.password` 不进 git，GitHub Secrets 里各有一份（`KEYSTORE`、`KEYSTORE_PASSWORD`）。Secrets 存进去就读不出来，所以本机这两个文件要留好，丢了就没法覆盖安装，只能卸载重装。
- **在本机打包**：`npm run apk`，要有 JDK 21 和 Android SDK 35（路径写在 `android/local.properties`）。
- **改代码**：`npm run dev` 在电脑浏览器里看；`npm test` 自检。
- **导入**：拍照或选图片（可以一次选几页），也能贴文字谱、选 MIDI。认得和弦加歌词、四线谱、六线谱、简谱；五线谱和分两栏排的还不行。识别在手机里做，不联网。
- **按乐器放**：琴谱页和导入页都能选乐器，谱归在导入时选的那件下面；别的琴的谱也能点开，会换成手上这件的弹法。照片里的四线谱分不出是尤克里里还是贝斯，按选的琴来，导入页能改。
- 练习记录和琴谱存在手机里，卸载会一起没掉。

## 代码

| 文件 | 做什么 |
| --- | --- |
| `src/ear.ts` | 听：什么时候拨了弦，每根弦对不对 |
| `src/session.ts` | 一次练习的进度、反馈、成绩 |
| `src/sheet.ts` | 课程和导入的谱，变成手上这件乐器的弹法 |
| `src/photo.ts` | 看图认谱：拉正、识字，从像素里找弦、符干、下划线、高低音点，按每小节凑满几拍来定节奏，拼成文字谱交给 `sheet.ts` |
| `src/instruments.ts` | 五件乐器：定弦、和弦、指法、课程 |
| `src/update.ts` | 查新版、下载、交给系统安装 |
| `src/audio.ts` | 麦克风、放标准音 |
| `android/` | 安卓外壳：权限、图标、签名 |
| `test/` | 用真实录音拼出弹对、弹错、说话、噪声来查；认谱用五张自己排的图，清楚的和“手机拍的”各认一遍，音、节奏、歌词逐个对 |

界面用 [Konsta UI](https://konstaui.com)，和弦图用 svguitar，频谱用 fft.js，调音用 pitchy，MIDI 用 @tonejs/midi，打包成安卓应用用 Capacitor，都是 MIT。

识字用 [PaddleOCR](https://github.com/PaddlePaddle/PaddleOCR) 的 PP-OCRv6 tiny 模型（`public/models/`，Apache-2.0），用 paddleocr.js 和 onnxruntime-web 跑，都是 MIT。

## 录音来源

都是 CC0。

- 尤克里里：NeoSoundFonts / SimonePiervergili-Ukulele
- 吉他：Jeff Learman 的 Martin HD-28，取自 [Discord SFZ GM Bank](https://github.com/sfzinstruments/Discord-SFZ-GM-Bank)
- 贝斯：Karoryfer Samples 的 [Black And Blue Basses](https://github.com/sfzinstruments/karoryfer.black-and-blue-basses)
- 拇指琴：hollandm 的 [Kalimba / Thumb piano](https://freesound.org/people/hollandm/packs/38696/)，用的是 Freesound 的试听版
- 钢琴：Versilian Community Sample Library 的 [Steinway B](https://github.com/sgossner/VCSL)
