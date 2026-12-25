extends "res://instrument.gd"
## 拇指琴（卡林巴，C 调 17 键）。局部坐标：原点在正中间那根琴键的琴桥上，
## x 顺着琴键指向远离人的一头，y 指向左手，z 从面板朝外。琴键中间最长最低，往两边左右轮流升高。

const GAP := 0.0071 ## 相邻两键的间距
const HALF := 0.00235 ## 琴键的半宽
const TOP := -0.036 ## 面板表面 z，底面正好放在桌布上
const LIE := TOP + 0.0085 ## 琴键架在琴桥上的高度
const TIP := LIE + 0.0022 ## 琴键弹的那一头，略微翘起
## 和弦 → 弹哪几个键。最多三个音：一个拇指扫过相邻的键，或者左右手各管一边。琴上没有升降音，别的和弦弹不了
const GRIP := {
	"C": "1 3 5", "Dm": "2 4 6", "Em": "3 5 7", "F": "4 6 1'", "G": "5 7 2'", "Am": "6 1' 3'", "Bdim": "7 2' 4'",
	"G7": "4 5 7", "Cmaj7": "7 1' 3'", "Fmaj7": "3 4 6", "Am7": "5 6 1'", "Dm7": "1 2 4", "Em7": "2 3 5", "Csus2": "1 2 5",
}
const JOY := "E4 E4 F4 G4 G4 F4 E4 D4 C4 C4 D4 E4 "


func _init() -> void:
	title = "拇指琴"
	keyed = true
	tune_words = ["低了 %s，把琴键往里推短一点", "高了 %s，把琴键往外拨长一点"]
	open = [86, 83, 79, 76, 72, 69, 65, 62, 60, 64, 67, 71, 74, 77, 81, 84, 88]
	tones = ["2''", "7'", "5'", "3'", "1'", "6", "4", "2", "1", "3", "5", "7", "2'", "4'", "6'", "1''", "3''"]
	names = range(17).map(func(i): return ("中间" if i == 8 else ("左边" if i < 8 else "右边")) + "「%s」" % tones[i])
	fingers = ["", "左手拇指", "右手拇指"]
	home = [60, 88]
	sustain = true
	high = 89 # 再往上全是铁片的杂音，不是琴键
	var hz := [85.92, 82.90, 79.02, 75.99, 71.99, 68.93, 64.95, 62.00, 59.95, 63.98, 67.02, 71.00, 73.95, 76.97, 80.96, 83.89, 87.77] # 音高是实测的
	sounds = range(17).map(func(i): return ["res://assets/kalimba/%03d.wav" % open[i], hz[i]])
	for c in GRIP:
		var on := range(17).map(func(i): return tones[i] in GRIP[c].split(" "))
		table[c] = ["".join(on.map(func(v): return "0" if v else "x")),
			"".join(range(17).map(func(i): return "0" if not on[i] else ("1" if i < 8 or i == 8 and not on[9] else "2")))] # 中间那个键跟着旁边的键走
	lessons = [
		{title = "左一下，右一下", about = "中间是 1，往两边找", bpm = 60, meter = 4, melody = true, text = "C4 D4 E4 F4 G4/2 G4/2 G4 F4 E4 D4 C4/2 C4/2 C4 E4 G4 E4 C4/4"},
		{title = "小星星", about = "只用中间六个键", bpm = 72, meter = 4, melody = true, text = STAR},
		{title = "欢乐颂", about = "一步一步走，不跳", bpm = 80, meter = 4, melody = true, text = JOY + "E4/1.5 D4/.5 D4/2 " + JOY + "D4/1.5 C4/.5 C4/2"},
		{title = "两只老虎", about = "高音：带点的 1 写成 1'", bpm = 80, meter = 4, melody = true, text = TIGER.replace("4=", "5=").replace("G3", "G4")},
		{title = "生日快乐", about = "三拍子，左右手换着来", bpm = 72, meter = 3, melody = true, text = "_/2 G4=祝/.75 G4=你/.25 A4=生 G4=日 C5=快 B4=乐/2 G4=祝/.75 G4=你/.25 A4=生 G4=日 D5=快 C5=乐/2 G4=祝/.75 G4=你/.25 G5=生 E5=日 C5=快 B4=乐 A4 F5=祝/.75 F5=你/.25 E5=生 C5=日 D5=快 C5=乐/3"},
		{title = "卡农", about = "慢慢弹，让声音叠在一起", bpm = 72, meter = 4, melody = true, text = "E5/2 D5/2 C5/2 B4/2 A4/2 G4/2 A4/2 B4/2 C5 E5 G5 F5 E5 C5 E5 D5 C5 A4 C5 G4 F4 A4 G4 B4 C5/4"},
		{title = "三个键一扫", about = "一个拇指扫出和弦", bpm = 60, meter = 4, text = "[C] _/4 [F] _/4 [C] _/4 [G] _/4 [Am] _/4 [F] _/4 [G] _/4 [C] _/4"},
	]


## 表里没有的，弹里面最像的：根音要对，音都得是这个和弦里的。C7、Cadd9 就弹 C，Gsus4 正好是 1 2 5
func shape(root: int, kind: Array) -> Dictionary:
	for same in [true, false]: # 先找同一个根音的
		for c in table:
			var on: Array = pitches(find(c).frets).filter(func(p): return p >= 0).map(func(p): return posmod(p - root, 12))
			if (Chords.spell(c)[0] == root) == same and 0 in on and on.all(func(p): return p in kind):
				return find(c)
	return {}


## 左半边左手，右半边右手，正中间哪只手都行
func finger(i: int, _f: int) -> int:
	return 0 if i == 8 else (1 if i < 8 else 2)


func how(e: Dictionary) -> String:
	if is_single(e.frets):
		return super(e) + ("，哪只手都行" if e.frets[8] >= 0 else "")
	var said := []
	for t in [1, 2]:
		var on := range(17).filter(func(i): return e.frets[i] >= 0 and e.fingers[i] == t)
		if t == 1:
			on.reverse() # 两只手都从中间往外扫
		if on:
			said.append(fingers[t] + ("弹 " if on.size() == 1 else "一下扫过 ") + "、".join(on.map(func(i): return tones[i])))
	return "，同时".join(said)


## 琴在人面前，弹的那头朝着自己，从胸前斜着看下去。调音要推琴键，所以把琴桥也拍进来
func view(where: String, _top := 0) -> Array:
	var v: Array = {play = [-0.0065, 0.42, 0.205], tune = [0.036, 0.36, 0.385]}.get(where, [-0.044, 0.56, 0.42]) # 看着哪一点的 x，斜多少，离多远
	var at := Vector3(v[0], 0, LIE)
	var t := Transform3D(Basis(), at + Vector3(-sin(v[1]), 0, cos(v[1])) * v[2])
	if where in ["play", "tune"]:
		return [t.looking_at(at, Vector3(1, 0, 0)), 30.0]
	t = t.looking_at(at, Vector3(1, 0.14, 0))
	t.origin -= t.basis * Vector3(0.113, 0.014, 0)
	return [t, 30.0]


## 琴键从琴桥到指尖有多长：同样的铁片，长一倍低两个八度
func reach(i: int) -> float:
	return 0.058 * pow(2.0, (60 - open[i]) / 24.0)


func spot(i: int, _f: int) -> Vector3:
	return Vector3(0.0032 - reach(i), (8 - i) * GAP, TIP + 0.0005)


## 整根琴键都点得中，不用非点在圆圈上
func touch(from: Vector3, dir: Vector3) -> Array:
	var p := from + dir * (TIP - from.z) / dir.z
	var i := roundi(8 - p.y / GAP)
	return [i, 0] if i in range(17) and p.x < 0.0 and p.x > -reach(i) else []


func build() -> void:
	var koa := wood("body.jpg", Color(0.80, 0.59, 0.43), 0.38, 0.4)
	var dark := wood("board.jpg", Color(0.34, 0.24, 0.19), 0.5, 0.15)
	var steel := mat(Color(0.70, 0.74, 0.80), 0.25, 1.0)
	var black := mat(Color(0.16, 0.16, 0.17), 0.4, 0.8)
	var ink := mat(Color(0.03, 0.03, 0.03), 0.9)
	var c := Curve2D.new()
	c.add_point(Vector2(-0.133, 0), Vector2.ZERO, Vector2(0, 0.050))
	c.add_point(Vector2(-0.100, 0.0700), Vector2(-0.026, 0), Vector2(0.040, 0))
	c.add_point(Vector2(0.026, 0.0680), Vector2(-0.040, 0), Vector2(0.022, 0))
	c.add_point(Vector2(0.053, 0), Vector2(0, 0.052))
	loft(mirror(c.tessellate(5, 2.0)), [[0.006, -0.0645], [0.002, -0.0630], [0.0, -0.0590], [0.0, TOP - 0.005], [0.0015, TOP - 0.0015], [0.005, TOP]], koa)
	for r in [[0.0170, dark, -0.0001, 0.0], [0.0142, wood("body.jpg", Color(0.42, 0.27, 0.16), 0.8, 0.0), 0.0, 0.0], [0.0133, mat(Color(0.006, 0.004, 0.003), 1.0), 0.0001, -0.0008]]: # 音孔：斜着看，上沿露出一点板子的厚度
		var disc := CylinderMesh.new()
		disc.top_radius = r[0]
		disc.bottom_radius = r[0]
		disc.height = 0.0004
		disc.radial_segments = 64
		add(disc, r[1], Vector3(-0.094 + r[3], 0, TOP + r[2]), Vector3(PI / 2, 0, 0))
	# 琴桥：木座上前后两根钢条垫着琴键，中间一条压片用螺丝往下压
	var w := 8.0 * GAP + 0.0042
	loft(PackedVector2Array([Vector2(-0.004, -w), Vector2(0.024, -w), Vector2(0.024, w), Vector2(-0.004, w)]), [[0.0, TOP - 0.001], [0.0, TOP + 0.0042], [0.0008, TOP + 0.005]], dark)
	for x in [0.0, 0.020]:
		rod(Vector3(x, -w + 0.001, LIE - 0.0020), Vector3(x, w - 0.001, LIE - 0.0020), 0.0015, 0.0015, steel)
	loft(PackedVector2Array([Vector2(0.007, -w + 0.001), Vector2(0.013, -w + 0.001), Vector2(0.013, w - 0.001), Vector2(0.007, w - 0.001)]), [[0.0, LIE - 0.0010], [0.0, LIE + 0.0006], [0.0005, LIE + 0.0011]], steel)
	for k in [-6.5, -2.5, 2.5, 6.5]:
		var nut := CylinderMesh.new()
		nut.top_radius = 0.0020
		nut.bottom_radius = 0.0023
		nut.height = 0.0018
		nut.radial_segments = 6
		add(nut, black, Vector3(0.010, k * GAP, LIE + 0.0020), Vector3(PI / 2, 0, 0))
	for i in 17:
		tine(i)
		var at := Vector3(0.0088 - reach(i), (8 - i) * GAP, TIP + 0.00055)
		var num := TextMesh.new()
		num.text = tones[i][0]
		num.font_size = 32
		num.pixel_size = 0.00016
		num.depth = 0.0001
		add(num, ink, at, Vector3(0, 0, -PI / 2))
		for k in tones[i].count("'"): # 高音点
			var dot := CylinderMesh.new()
			dot.top_radius = 0.00042
			dot.bottom_radius = 0.00042
			dot.height = 0.0001
			add(dot, ink, at + Vector3(0.0030 + k * 0.0014, 0, 0), Vector3(PI / 2, 0, 0))


## 一根琴键：钢片从后面的垫条下来，被压片压住，翘过琴桥，弹的那头磨圆。响的时候发亮、左右抖
func tine(i: int) -> void:
	var c := Curve2D.new() # 侧面看的走向 (x, z)
	var far := reach(i)
	for p in [[0.029, LIE + 0.0012, 0.002], [0.020, LIE, 0.004], [0.010, LIE - 0.0015, 0.004], [0.0, LIE, 0.004], [0.013 - far, TIP, 0.004]]:
		c.add_point(Vector2(p[0], p[1]), Vector2(p[2], 0), Vector2(-p[2], 0))
	var line := [] # [x, z, 半宽]
	for p in c.tessellate(4, 1.0):
		line.append([p.x, p.y, HALF])
	for k in 9:
		line.append([HALF - far - HALF * sin(k * PI / 16), TIP, HALF * cos(k * PI / 16)])
	var st := SurfaceTool.new()
	st.begin(Mesh.PRIMITIVE_TRIANGLES)
	var ring := func(p: Array) -> Array: # 横截面：底平，面上微微鼓起，才有亮暗
		var out := [Vector3(p[0], p[2], p[1] - 0.0005), Vector3(p[0], p[2], p[1] + 0.0002)]
		for q in [0.75, 0.4, 0.0, -0.4, -0.75, -1.0]:
			out.append(Vector3(p[0], q * p[2], p[1] + 0.0005 - 0.00035 * q * q))
		return out + [Vector3(p[0], -p[2], p[1] - 0.0005)]
	for k in line.size() - 1:
		var a: Array = ring.call(line[k])
		var b: Array = ring.call(line[k + 1])
		for j in 9:
			st.set_smooth_group(j if j in [0, 7, 8] else 1) # 面上圆滑，棱还是棱
			for v in [a[j], b[(j + 1) % 9], b[j], a[j], a[(j + 1) % 9], b[(j + 1) % 9]]:
				st.add_vertex(v)
	st.set_smooth_group(-1)
	var tail: Array = ring.call(line[0])
	for j in range(1, 8):
		for v in [tail[0], tail[j + 1], tail[j]]:
			st.add_vertex(v)
	st.generate_normals()
	var sh := Shader.new()
	sh.code = """shader_type spatial;
render_mode specular_disabled; // 只映环境，不要太阳的高光，不然数字被晃得看不清
uniform float amp = 0.0;
uniform vec3 hue : source_color = vec3(1.0, 0.72, 0.30);
void vertex() { VERTEX.y += amp * 0.0006 * smoothstep(0.0, 0.05, -VERTEX.x) * sin(TIME * 95.0); }
void fragment() { ALBEDO = vec3(0.68, 0.74, 0.82); METALLIC = 0.93; ROUGHNESS = 0.24; EMISSION = hue * amp * 0.9; }"""
	var m := ShaderMaterial.new()
	m.shader = sh
	add(st.commit(), m, Vector3(0, (8 - i) * GAP, 0))
	_strings.append(m)
