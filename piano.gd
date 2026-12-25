extends "res://instrument.gd"
## 钢琴：37 键的小数码钢琴，C3 到 C6，琴键和真钢琴一样大。局部坐标：原点在整排键正中、白键前沿的上表面，
## x 朝高音，y 朝琴里面（离人越远越大），z 朝上。

const W := 0.0235 ## 白键间距
const FRONT := 0.050 ## 黑键前端
const BH := 0.012 ## 黑键高出白键
const PIVOT := 0.220 ## 转轴在后面看不见的地方，按下去前端下沉
const DIP := 0.010 ## 键程
const OFF := {1: -0.13, 3: 0.13, 6: -0.17, 8: 0.0, 10: 0.17} ## 黑键不在两个白键正中间，偏多少（几个白键宽）
const IVORY := Color(0.75, 0.74, 0.715) ## 再白就过曝，键上的字会发灰
const EBONY := Color(0.012, 0.0115, 0.0125)

var _keys: Array[Node3D] = []
var _skin: Array[StandardMaterial3D] = []


func _init() -> void:
	title = "钢琴"
	keyed = true
	tunable = false
	legato = true
	open = range(48, 85)
	tones = open.map(func(p): return ["C", "C#", "D", "D#", "E", "F", "F#", "G", "G#", "A", "A#", "B"][p % 12])
	names = open.map(where)
	fingers = ["", "拇指", "食指", "中指", "无名指", "小指"] # 钢琴的指法从拇指数起
	sounds = [[48, 48.01], [52, 51.95], [56, 55.98], [60, 59.97], [62, 61.95], [64, 63.99], [66, 65.97], [68, 67.97], [70, 69.99], [72, 71.94], [76, 75.98], [80, 80.0], [84, 83.98]] \
		.map(func(s): return ["res://assets/piano/%03d.wav" % s[0], s[1]]) # 音高是实测的
	lessons = [
		{title = "认识五个键", about = "右手五指，一指管一键", bpm = 66, meter = 4, melody = true, text = "C4=1 D4=2 E4=3 F4=4 G4=5/2 _/2 G4=5 F4=4 E4=3 D4=2 C4=1/2 _/2 C4=1 E4=3 G4=5 E4=3 C4=1/2"},
		{title = "欢乐颂", about = "手不用挪，只用这五个键", bpm = 84, meter = 4, melody = true, text = "E4=3 E4=3 F4=4 G4=5 G4=5 F4=4 E4=3 D4=2 C4=1 C4=1 D4=2 E4=3 E4=3/1.5 D4=2/.5 D4=2/2 E4=3 E4=3 F4=4 G4=5 G4=5 F4=4 E4=3 D4=2 C4=1 C4=1 D4=2 E4=3 D4=2/1.5 C4=1/.5 C4=1/2"},
		{title = "两只老虎 · 旋律", about = "小指伸到 A，拇指伸到 G", bpm = 80, meter = 4, melody = true, text = TIGER},
		{title = "小星星 · 旋律", about = "六个键的完整歌曲", bpm = 72, meter = 4, melody = true, text = STAR},
		{title = "C 和弦", about = "拇指、中指、小指一起按", bpm = 60, meter = 4, text = "[C] " + COUNT.repeat(3)},
		{title = "换和弦", about = "C、F、G7，手几乎不用挪", bpm = 60, meter = 4, text = "[C] " + COUNT + "[F] " + COUNT + "[C] " + COUNT + "[G7] " + COUNT + "[C] " + COUNT},
		{title = "小星星 · 弹唱", about = "三个和弦，边弹边唱", bpm = 66, meter = 4, text = STAR},
		{title = "生日快乐", about = "三拍子，数 一二三", bpm = 80, meter = 3, text = HAPPY},
	]


# ---------- 指法 ----------

func chords() -> Array:
	return Array("C Cm C7 Cmaj7 D Dm D7 Dm7 Eb E Em E7 Em7 F Fm F7 Fmaj7 F#m G Gm G7 Gmaj7 A Am A7 Am7 Bb B Bm B7".split(" "))


## 真钢琴有 88 个键，弹到这 37 个外面也叫得出名字
func where(p: int) -> String:
	return "中央 C" if p == 60 else tones[p % 12] + str(p / 12 - 1)


## 右手在中央 C 附近弹：原位、转位里挑离 C–G 这个手位最近的，差不多就用原位，好记。尽量不低过 A3，再低基音弱，听不准
func shape(root: int, kind: Array) -> Dictionary:
	var n := kind.size()
	var best := []
	var cost := 1e9
	for k in n: # 从第几个音往上叠
		for low_c in [48, 60]:
			var ps := range(k, k + n).map(func(j): return low_c + root + kind[j % n] + j / n * 12)
			var v: int = absi(ps[0] - 60) + absi(ps[-1] - 67) + maxi(0, 57 - ps[0]) - (0 if k else 5)
			if v < cost:
				cost = v
				best = ps
	var gap: int = best[-1] - best[-2] # 最上面两个音隔得近就用无名指，隔得远用食指
	var hand := [1, 4 if gap < 3 else 3 if gap < 5 else 2, 5] if n == 3 else [1, 2, 4 if gap < 3 else 3, 5]
	var fr := none()
	var fg := fr.map(func(_v): return 0)
	for j in n:
		fr[best[j] - open[0]] = 0
		fg[best[j] - open[0]] = hand[j]
	return {frets = fr, fingers = fg}


## 黑键越多越难
func hard(name: String) -> int:
	var c := find(name)
	return 50 if c.is_empty() else range(open.size()).reduce(func(sum, i): return sum + (0 if c.frets[i] < 0 else 3 if black(i) else 1), 0)


## 拇指放中央 C，往右一指一键，再高的都归小指；往左是中指跨过拇指，接着往下数
func finger(i: int, _f: int) -> int:
	var p: int = open[i]
	return [1, 2, 2, 3, 3, 4, 4, 5, 5, 5, 5, 5][p % 12] if p >= 60 else [1, 2, 2, 3, 3, 4, 4, 1, 2, 2, 3, 3][p % 12]


# ---------- 模型 ----------

func black(i: int) -> bool:
	return OFF.has(open[i] % 12)


func key_x(i: int) -> float:
	var k: int = open[i] % 12
	return (i / 12 * 7 + [0, 0, 1, 1, 2, 3, 3, 4, 4, 5, 5, 6][k] - 10.5 + (0.5 + OFF[k] if OFF.has(k) else 0.0)) * W


func spot(i: int, _f: int) -> Vector3:
	return Vector3(key_x(i), 0.080, BH) if black(i) else Vector3(key_x(i), 0.030, 0)


## 白键的后半截夹在黑键中间，取最近的会点成黑键，所以按键的轮廓算
func touch(from: Vector3, dir: Vector3) -> Array:
	for b in [true, false]: # 黑键高，先看它挡没挡住
		var p := from + dir * (((BH if b else 0.0) - from.z) / dir.z)
		for i in open.size():
			if black(i) == b and absf(p.x - key_x(i)) < (0.008 if b else W / 2) and p.y > (FRONT if b else -0.010) and p.y < 0.152:
				return [i, 0]
	return []


## 坐在琴前往下看，37 个键全在画面里，最上面露出一条黑面板，手指颜色说明正好写在上面
func view(where: String, _top := 0) -> Array:
	if where != "home":
		var b := Basis(Vector3.RIGHT, deg_to_rad(38))
		return [Transform3D(b, Vector3(0, 0.070, 0) + b * Vector3(0, 0.090, 0.87)), 23.5]
	var t := Transform3D(Basis(), Vector3(0.09, -0.54, 1.26)).looking_at(Vector3(0, 0.11, 0), Vector3(0.84, 0.54, 0))
	t.origin -= t.basis.x * 0.379
	return [t, 30.0]


func shine(i: int, hue: Color) -> void:
	super(i, hue)
	_skin[i].emission = hue


func _process(delta: float) -> void:
	super(delta)
	for i in _keys.size(): # 响的时候键压下去、发亮，约 0.35 秒后弹回来
		_keys[i].rotation.x = move_toward(_keys[i].rotation.x, DIP / PIVOT if _amp[i] > 0.35 else 0.0, delta * 0.7)
		_skin[i].emission_energy_multiplier = _amp[i] * 0.35
		_skin[i].albedo_color = (EBONY if black(i) else IVORY).lerp(_skin[i].emission, _amp[i] * 0.8)


## 四角磨圆的轮廓。直角的侧面打光会花，而且真东西没有锋利的直角
func soft(line: PackedVector2Array, r := 1.0) -> PackedVector2Array:
	var mm := Transform2D().scaled(Vector2(1000, 1000)) * line # 库里最细只到 0.01，按毫米算
	return Transform2D().scaled(Vector2(0.001, 0.001)) * Geometry2D.offset_polygon(Geometry2D.offset_polygon(mm, -r)[0], r, Geometry2D.JOIN_ROUND)[0]


## 圆角长方块：[左, 前, 右, 后]，层的写法同 loft
func slab(b: Array, r: float, layers: Array, m: Material) -> MeshInstance3D:
	return loft(soft(PackedVector2Array([Vector2(b[0], b[1]), Vector2(b[2], b[1]), Vector2(b[2], b[3]), Vector2(b[0], b[3])]), r), layers, m)


func key(i: int) -> void:
	var b := black(i)
	var x := key_x(i)
	var hinge := Node3D.new()
	hinge.position = Vector3(x, PIVOT, 0)
	add_child(hinge)
	var m := mat(EBONY, 0.45) if b else mat(IVORY, 0.38)
	m.emission_enabled = true
	m.metallic_specular = 0.3
	var line := PackedVector2Array([Vector2(-0.00685, FRONT), Vector2(0.00685, FRONT), Vector2(0.00685, 0.148), Vector2(-0.00685, 0.148)])
	if not b: # 白键给旁边的黑键让出缺口
		var r := W / 2 - 0.0005
		line = PackedVector2Array([Vector2(-r, 0), Vector2(r, 0)])
		for s in [1, -1]:
			var side := [Vector2(s * r, 0.166)]
			if i + s >= 0 and i + s < open.size() and black(i + s):
				var c: float = key_x(i + s) - x - s * 0.0079
				side = [Vector2(s * r, FRONT - 0.001), Vector2(c, FRONT - 0.001), Vector2(c, 0.166)]
			if s < 0:
				side.reverse()
			line.append_array(side)
	var top := [[0.0, -0.008], [0.0, 0.001], [0.0012, BH - 0.0014], [0.0015, BH - 0.0004], [0.0022, BH]] if b else [[0.0, -0.021], [0.0, -0.0016], [0.0, -0.0008], [0.0002, -0.0002], [0.0008, 0.0]]
	loft(soft(line, 2.3 if b else 1.0), top, m, hinge).position.y = -PIVOT
	var tag := Label3D.new()
	tag.text = tones[i] if b else names[i].replace(" ", "")
	tag.font_size = 96
	tag.pixel_size = 0.0058 / 96 if b else 0.0072 / 96
	tag.outline_size = 0
	tag.modulate = Color(0.85, 0.83, 0.78) if b else Color(0.03, 0.02, 0.015)
	tag.position = Vector3(0, FRONT + 0.0075 if b else 0.0095, BH + 0.0002 if b else 0.0002) - Vector3(0, PIVOT, 0)
	hinge.add_child(tag)
	_keys.append(hinge)
	_skin.append(m)


func build() -> void:
	for i in open.size():
		key(i)
	var shell := mat(Color(0.022, 0.022, 0.025), 0.45)
	shell.metallic_specular = 0.35
	var dark := mat(Color(0.002, 0.002, 0.002), 1.0)
	dark.metallic_specular = 0.0
	var steel := mat(Color(0.82, 0.80, 0.74), 0.28, 1.0)
	var koa := wood("body.jpg", Color(0.80, 0.56, 0.38), 0.5, 0.1)
	var h := 11 * W + 0.001 # 键盘半宽
	slab([-h - 0.004, -0.017, h + 0.004, 0.260], 2, [[0.002, -0.062], [0.0, -0.060], [0.0, -0.035]], shell) # 底
	slab([-h, -0.0175, h, -0.0022], 2, [[0.0, -0.036], [0.0, -0.014], [0.0002, -0.0132], [0.0012, -0.012]], shell) # 键前的挡条
	slab([-h, 0.1520, h, 0.260], 2, [[0.0, 0.0015], [0.0, 0.0155], [0.0003, 0.0170], [0.0018, 0.018]], shell) # 面板
	box(Vector3(h * 2, 0.012, 0.040), shell, Vector3(0, 0.252, -0.017))
	box(Vector3(h * 2, 0.0036, 0.0016), mat(Color(0.42, 0.03, 0.05), 0.95), Vector3(0, 0.1502, 0.0010)) # 红呢条
	for s in [-1, 1]:
		# 两边的木头侧板，木纹顺着侧板走
		slab([-0.020, -0.012, 0.264, 0.012], 4, [[0.002, -0.064], [0.0, -0.061], [0.0, 0.019], [0.0010, 0.0214], [0.0030, 0.0225]], koa).transform = Transform3D(Basis(Vector3.BACK, PI / 2), Vector3(s * (h + 0.0125), 0, 0))
		for k in 7: # 喇叭
			slab([-0.060, -0.0021, 0.060, 0.0021], 2, [[0.0, 0.0175], [0.0, 0.0182]], dark).position = Vector3(s * 0.180, 0.178 + k * 0.0098, 0)
		for y in [0.01, 0.24]:
			rod(Vector3(s * 0.25, y, -0.066), Vector3(s * 0.25, y, -0.062), 0.008, 0.008, dark)
		rod(Vector3(s * 0.066, 0.217, 0.017), Vector3(s * 0.066, 0.217, 0.029), 0.0098, 0.0088, steel) # 旋钮
		box(Vector3(0.0012, 0.0075, 0.0006), dark, Vector3(s * 0.066, 0.2215, 0.0292))
	slab([-0.040, 0.198, 0.040, 0.236], 3, [[0.0, 0.0175], [0.0, 0.0190], [0.0008, 0.0196]], mat(Color(0.01, 0.015, 0.02), 0.08, 0.0, 1.0)) # 小屏幕
	var show := Label3D.new()
	show.text = "钢琴"
	show.font_size = 96
	show.pixel_size = 0.014 / 96
	show.outline_size = 0
	show.modulate = Color(0.55, 0.92, 0.95)
	show.position = Vector3(0, 0.217, 0.0201)
	add_child(show)
	for k in 5: # 按钮
		slab([-0.0065, -0.0035, 0.0065, 0.0035], 1, [[0.0, 0.0175], [0.0, 0.0200], [0.0008, 0.0208]], mat(Color(0.86, 0.84, 0.78), 0.4)).position = Vector3((k - 2) * 0.0185, 0.178, 0)
