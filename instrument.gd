extends "res://parts.gd"
## 一件乐器。做新乐器：继承它，在 _init 里填好下面的数据，再写 build() 搭模型、spot() 说手指按哪、view() 摆机位。
## 听音、练习、导谱、调音都只认这里的接口，不认具体乐器。
##
## 「位」：一根弦，或者拇指琴、钢琴的一个键，编号 0、1、2…，弦从最粗（离脸最近）的那根数起，键从左到右。
## frets：每位一个数，-1 不弹，0 弹空弦（键就是按下它），n 按第 n 格。整个程序都用它表示「弹什么」。

const Chords := preload("res://chords.gd")
## 几首公共的歌，记法见 sheet.gd 的 lesson()
const COUNT := "_=一 _=二 _=三 _=四 "
const TIGER := "[C] C4=两 D4=只 E4=老 C4=虎 C4=两 D4=只 E4=老 C4=虎 E4=跑 F4=得 G4=快/2 E4=跑 F4=得 G4=快/2 G4=一/.5 A4=只/.5 G4=没/.5 F4=有/.5 E4=眼 C4=睛 G4=一/.5 A4=只/.5 G4=没/.5 F4=有/.5 E4=尾 C4=巴 C4=真 G3=奇 C4=怪/2 C4=真 G3=奇 C4=怪/2"
const STAR_A := "[C] C4=一 C4=闪 G4=一 G4=闪 [F] A4=亮 A4=晶 [C] G4=晶/2 [F] F4=满 F4=天 [C] E4=都 E4=是 [G7] D4=小 D4=星 [C] C4=星/2 "
const STAR_B := "[C] G4=挂 G4=在 [F] F4=天 F4=上 [C] E4=放 E4=光 [G7] D4=明/2 [C] G4=好 G4=像 [F] F4=许 F4=多 [C] E4=小 E4=眼 [G7] D4=睛/2 "
const STAR := STAR_A + STAR_B + STAR_A
const HAPPY := "[C] _/2 _=祝/.75 _=你/.25 _=生 _=日 _=快 [G7] _=乐/2 _=祝/.75 _=你/.25 _=生 _=日 _=快 [C] _=乐/2 _=祝/.75 _=你/.25 _=生 _=日 _=快 [F] _=乐/2 _=祝/.75 _=你/.25 [C] _=生 _=日 _=快 _=乐/3"

# ---------- 每件乐器要填的 ----------
var title := "" ## 「尤克里里」
var keyed := false ## true 一键一音（拇指琴、钢琴）；false 按品的弦乐器
var tunable := true ## 能不能自己调音。钢琴不能
var tune_words := ["低了 %s，拧紧一点", "高了 %s，拧松一点"]
var open := [] ## 每位的 MIDI 音高，弦乐器填空弦
var names := [] ## 每位怎么叫：「4 弦」「1' 键」
var tones := [] ## 每位的音名：「G」「1'」
var fingers := ["", "食指", "中指", "无名指", "小指"] ## 指法编号 → 叫法，最多 5 个
var top_fret := 12
var lead := [] ## 弹单音旋律用哪几位，按喜好排；空着就是全部
var home := [60, 79] ## 旋律最好落在哪个音域
var tab := "" ## 文字线谱从上到下的弦名，比如 "AECG"。没有线谱的乐器空着
var sounds := [] ## 录音 [文件, 实际音高]，音高带小数，用来校准。和 open 一样多就一位一个，否则就近取。单声道 16 位 wav
var table := {} ## 和弦名 → [品格, 手指]，每位一个字符，x 不弹。写不成字符的就自己写 find()
var lessons := [] ## [{title, about, bpm, meter, text, melody(单音旋律课)}]
var window := 2048 ## 听音的分析窗，12 kHz 下的点数，必须是 2 的幂。低音乐器要更长才分得清，但判得更慢
var deep := false ## 基音低到笔记本麦克风收不到（贝斯）：改听泛音来判音高，window 不用加长
var sustain := false ## 弹下一下时，前面的音还接着响（拇指琴没有东西去捂它）。听起音、判和弦都只看新冒出来的
var legato := false ## 上一个音还响着就弹下一个（钢琴）。听起音会更灵
var low := 0 ## 要听的最低、最高音，_init 末尾不填就按 open 算
var high := 0

var _strings: Array[ShaderMaterial] = []
var _amp := []
var _wavs := {}
var _raw := {}
var _found := {}


# ---------- 模型：每件乐器自己写 ----------

func build() -> void:
	pass


## 第 i 位、第 f 格，手指落在模型的哪里（局部坐标）。f = 0 是空弦标记，或者键面
func spot(_i: int, _f: int) -> Vector3:
	return Vector3.ZERO


## 虚拟琴：从 from 往 dir 看过去，点到了 [第几位, 第几格]。返回空就取离 spot 最近的，弦乐器这样就够了
func touch(_from: Vector3, _dir: Vector3) -> Array:
	return []


## 机位 [位置朝向, 视角]。where："home" 首页（乐器放画面右边）/ "tune" / "play"（乐器在下半屏，y 376 以下）；top 这首最高用到第几格
func view(_where: String, _top := 0) -> Array:
	return [Transform3D(), 30.0]


# ---------- 指法 ----------

func chords() -> Array:
	return table.keys()


## 和弦名 → {frets, fingers}；弹不了或不认识返回空字典
func find(name: String) -> Dictionary:
	name = name.replace("♯", "#").replace("♭", "b").strip_edges()
	if not _found.has(name):
		_found[name] = look_up(name)
	return _found[name]


func look_up(name: String) -> Dictionary:
	if table.has(name):
		return {frets = Chords.digits(table[name][0]), fingers = Chords.digits(table[name][1])}
	var sp := Chords.spell(name)
	if sp.is_empty():
		return {}
	for t in table: # C# = Db 这类同音异名，直接用表里的
		var o := Chords.spell(t)
		if o[0] == sp[0] and o[1] == sp[1]:
			return find(t)
	return shape(sp[0], sp[1])


## 表里没有的和弦，自己找个按法。root 0–11，kind 是音程
func shape(_root: int, _kind: Array) -> Dictionary:
	return {}


## 有多难按：手指越多越难，一根手指压几根弦、按到高处更难。表里没有的都算难
func hard(name: String) -> int:
	if not table.has(name):
		return 8 if find(name) else 50
	var c := find(name)
	var down: Array = c.fingers.filter(func(f): return f > 0)
	return down.size() + (3 if down.any(func(f): return down.count(f) > 1) else 0) + maxi(0, c.frets.max() - 3)


## 每位实际响的音高，不弹的是 -1
func pitches(frets: Array) -> Array:
	return range(open.size()).map(func(i): return open[i] + frets[i] if frets[i] >= 0 else -1)


func none() -> Array:
	var out := []
	out.resize(open.size())
	out.fill(-1)
	return out


func is_single(frets: Array) -> bool:
	return frets.count(-1) == frets.size() - 1


## 弹得出这个音吗
func can(p: int) -> bool:
	if keyed:
		return p in open
	return (lead if lead else range(open.size())).any(func(i): return p >= open[i] and p <= open[i] + top_fret)


## 一个单音放到最顺手的位置：优先低把位
func single(b: float, p: int) -> Dictionary:
	var fr := none()
	var fg := fr.map(func(_v): return 0)
	var best := -1
	for i in (lead if lead else range(open.size())):
		var f: int = p - open[i]
		if f >= 0 and (f == 0 if keyed else f <= top_fret) and (best < 0 or f < p - open[best]):
			best = i
	if best >= 0:
		fr[best] = p - open[best]
		fg[best] = finger(best, fr[best])
	return {b = b, name = "", frets = fr, fingers = fg}


## 弹单音时，第 i 位第 f 格用哪根手指
func finger(_i: int, f: int) -> int:
	return clampi(f if f <= 4 else (f - 1) % 4 + 1, 0, 4)


# ---------- 说给人听 ----------

## 这个音叫什么
func label(e: Dictionary) -> String:
	if e.name:
		return e.name
	var on := range(open.size()).filter(func(i): return e.frets[i] >= 0)
	if keyed or on.size() > 1:
		return "和 ".join(on.map(func(i): return names[i]))
	return names[on[0]] + (" 空弦" if e.frets[on[0]] == 0 else " %d 格" % e.frets[on[0]])


## 手怎么放
func how(e: Dictionary) -> String:
	var on: Array = range(open.size()).filter(func(i): return e.frets[i] >= 0)
	if keyed:
		return ("同时按 " if on.size() > 1 else "按 ") + "，".join(on.map(func(i): return names[i] + ("（%s）" % fingers[e.fingers[i]] if e.fingers[i] else "")))
	if on.size() == 1:
		var i: int = on[0]
		return "只拨 %s，%s" % [names[i], "不用按" if e.frets[i] == 0 else "%s按第 %d 格" % [fingers[e.fingers[i]], e.frets[i]]]
	var said := []
	var done := []
	for i in range(open.size() - 1, -1, -1):
		var g: int = e.fingers[i]
		if e.frets[i] <= 0 or g in done:
			continue
		var same := on.filter(func(k): return e.fingers[k] == g and e.frets[k] == e.frets[i])
		if same.size() > 1:
			done.append(g)
			said.append("%s横着压住 %s到 %s的第 %d 格" % [fingers[g], names[i], names[same[0]], e.frets[i]])
		else:
			said.append("%s按 %s第 %d 格" % [fingers[g], names[i], e.frets[i]])
	var from := "往下扫" if on[0] == 0 else "从 %s往下扫" % names[on[0]]
	var mute := range(on[0], open.size()).filter(func(i): return e.frets[i] < 0).map(func(i): return names[i])
	if e.name == "": # 线谱里零散的几根
		from = "只拨 " + "和 ".join(on.map(func(i): return names[i]))
	elif mute:
		from += "，别让 %s响" % "和 ".join(mute)
	return "，".join(said) + "，" + from if said.size() else "什么都不按，" + from


## 弹错了怎么说。s 是 ear.judge 给第 i 位的结论，返回 [哪里不对, 怎么改]；说不出具体的返回空
func slip(e: Dictionary, i: int, s: Dictionary) -> Array:
	if keyed and s.state == "weak":
		return ["%s 没响" % names[i], "几个键要一起响，漏了的那个再用点力"]
	if not s.state in ["open", "wrong"]:
		return []
	if keyed:
		return ["%s 按成 %s 了" % [names[i], where(open[i] + s.fret)], "先看准发亮的键，再下手"]
	if s.state == "open" and e.fingers.count(e.fingers[i]) > 1: # 横按靠压，不是靠指尖
		return ["%s没压实，响的是空弦" % names[i], "%s放平，整根贴紧第 %d 格，靠近右边那根品丝" % [fingers[e.fingers[i]], e.frets[i]]]
	if s.state == "open":
		return ["%s没按实，响的是空弦" % names[i], "%s立起来，用指尖压紧第 %d 格，靠近右边那根品丝" % [fingers[e.fingers[i]], e.frets[i]]]
	if e.frets[i] == 0:
		return ["%s应该空着，现在按到了第 %d 格" % [names[i], s.fret], ""]
	return ["%s按到第 %d 格了，应该是第 %d 格" % [names[i], s.fret, e.frets[i]], "看下面琴颈上的彩色圆点，往%s挪一格" % ("左" if s.fret > e.frets[i] else "右")]


## 音高 → 最靠近琴头的弹法
func where(p: int) -> String:
	if keyed:
		return names[open.find(p)] if p in open else "别的音"
	var best := -1
	for i in open.size():
		if p >= open[i] and (best < 0 or open[i] > open[best]):
			best = i
	return "比%s空弦还低的音" % names[0] if best < 0 else names[best] + ("空弦" if p == open[best] else "第 %d 格" % (p - open[best]))


# ---------- 声音 ----------

## 第 i 位用第几个录音
func pick(i: int) -> int:
	if sounds.size() == open.size():
		return i
	var best := 0
	for k in sounds.size():
		if absf(sounds[k][1] - open[i]) < absf(sounds[best][1] - open[i]):
			best = k
	return best


func wav(k: int) -> AudioStreamWAV:
	if not _wavs.has(k):
		var w: AudioStreamWAV = load(sounds[k][0])
		w.loop_mode = AudioStreamWAV.LOOP_DISABLED # 有的录音自带无效循环点，不关掉会一播就停、完全没声
		_wavs[k] = w
	return _wavs[k]


## 同一个录音的波形，给虚拟琴拼声音用
func raw(k: int) -> PackedFloat32Array:
	if not _raw.has(k):
		var w := wav(k)
		assert(w.format == AudioStreamWAV.FORMAT_16_BITS and not w.stereo, "录音要单声道 16 位，导入设置选不压缩：" + sounds[k][0])
		var v := PackedFloat32Array()
		v.resize(mini(w.data.size() / 2, int(w.mix_rate * 1.5)))
		var d := w.data
		for i in v.size():
			v[i] = d.decode_s16(i * 2) / 32768.0
		_raw[k] = v
	return _raw[k]


## 第 i 位第 f 格，录音要放快多少倍
func ratio(i: int, f: float) -> float:
	return pow(2.0, (open[i] + f - sounds[pick(i)][1]) / 12.0)


## 拨响（按响）一位
func pluck(i: int, fret: int, vel := 0.6) -> void:
	shine(i, Color(1.0, 0.72, 0.30))
	sound("s%d" % i, wav(pick(i)), ratio(i, fret), linear_to_db(vel) - 5.0)


## 按位的顺序依次拨响
func strum(frets: Array) -> void:
	for i in open.size():
		if frets[i] >= 0:
			pluck(i, frets[i])
			await get_tree().create_timer(0.016).timeout


## 预备拍：手掌捂住弦的「嚓」一声
func tick() -> void:
	for i in mini(4, open.size()):
		sound("s%d" % i, wav(pick(i)), 1.6, -17.0)
		damp("s%d" % i, 0.035)


## 让一位发亮并振动（听到用户弹了它）
func shine(i: int, hue: Color) -> void:
	_amp[i] = 1.0
	if i < _strings.size():
		_strings[i].set_shader_parameter("hue", hue)


# ---------- 搭模型的公共零件 ----------

func _ready() -> void:
	_amp = open.map(func(_v): return 0.0)
	build()
	hall(0.55, 0.10)


func _process(delta: float) -> void:
	for i in _amp.size():
		_amp[i] *= exp(-delta * 3.0)
		if i < _strings.size():
			_strings[i].set_shader_parameter("amp", _amp[i])


func wood(tex: String, tint: Color, rough: float, coat: float) -> StandardMaterial3D:
	var m := mat(tint, rough, 0.0, coat)
	m.albedo_texture = load("res://assets/uke/" + tex)
	return m


## 把一圈轮廓按 [内缩, z] 逐层叠起来封顶封底，得到带倒角的板子。木纹顺着 x
func loft(line: PackedVector2Array, layers: Array, m: Material, parent: Node3D = self) -> MeshInstance3D:
	if Geometry2D.is_polygon_clockwise(line):
		line.reverse()
	var n := line.size()
	var rings := []
	for l in layers:
		var ring: Array[Vector3] = []
		for i in n:
			var t := (line[(i + 1) % n] - line[(i + n - 1) % n]).normalized()
			var p: Vector2 = line[i] - Vector2(t.y, -t.x) * l[0]
			ring.append(Vector3(p.x, p.y, l[1]))
		rings.append(ring)
	var st := SurfaceTool.new()
	st.begin(Mesh.PRIMITIVE_TRIANGLES)
	var put := func(v: Vector3) -> void:
		st.set_uv(Vector2(v.y + v.z, v.x) * 3.2)
		st.add_vertex(v)
	for k in rings.size() - 1:
		st.set_smooth_group(0)
		for i in n:
			var a: Vector3 = rings[k][i]
			var b: Vector3 = rings[k][(i + 1) % n]
			var c: Vector3 = rings[k + 1][(i + 1) % n]
			var d: Vector3 = rings[k + 1][i]
			for v in [a, c, b, a, d, c]:
				put.call(v)
	st.set_smooth_group(-1)
	var tri := Geometry2D.triangulate_polygon(line)
	for i in range(0, tri.size(), 3):
		for j in [0, 2, 1]:
			put.call(rings[-1][tri[i + j]])
		for j in [0, 1, 2]:
			put.call(rings[0][tri[i + j]])
	st.generate_normals()
	return add(st.commit(), m, Vector3.ZERO, Vector3.ZERO, parent)


## 半边轮廓（从琴尾到琴颈，y ≥ 0）镜像成一整圈
func mirror(half: PackedVector2Array) -> PackedVector2Array:
	var out := half.duplicate()
	for i in range(half.size() - 2, 0, -1):
		out.append(Vector2(half[i].x, -half[i].y))
	return out


## 一根会振动、响的时候发亮的弦，按位的顺序从 0 开始一根根加
func string(a: Vector3, b: Vector3, r := 0.00055, tint := Color(0.92, 0.90, 0.84)) -> void:
	var sh := Shader.new()
	sh.code = """shader_type spatial;
uniform float amp = 0.0;
uniform float len = 0.38;
uniform vec3 tint : source_color = vec3(0.92, 0.90, 0.84);
uniform vec3 hue : source_color = vec3(1.0, 0.72, 0.30);
void vertex() { VERTEX.x += amp * 0.0016 * sin(3.14159 * (VERTEX.y / len + 0.5)) * sin(TIME * 95.0); }
void fragment() { ALBEDO = tint; ROUGHNESS = 0.3; EMISSION = hue * amp * 1.6; }"""
	var c := CylinderMesh.new()
	c.top_radius = r
	c.bottom_radius = r
	c.height = a.distance_to(b)
	c.rings = 24
	c.radial_segments = 8
	var m := ShaderMaterial.new()
	m.shader = sh
	m.set_shader_parameter("len", c.height)
	m.set_shader_parameter("tint", tint)
	add(c, m, (a + b) / 2).quaternion = Quaternion(Vector3.UP, (b - a).normalized())
	_strings.append(m)
