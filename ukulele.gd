extends "res://parts.gd"
## 尤克里里（音乐会型，有效弦长 38 厘米）。局部坐标：原点在琴桥，
## x 指向琴头，y 指向 4 弦（抱琴时朝上），z 从面板朝外。

const L := 0.380
const TOP := 0.0055 ## 指板表面 z
const HOLE := 0.100
## 四根弦：空弦音高、录音偏低多少音分（实测，用来校准）
const OPEN := [67, 60, 64, 69]
const CENTS := [-5.0, -30.0, -30.0, -14.0]

var _strings: Array[ShaderMaterial] = []
var _amp := [0.0, 0.0, 0.0, 0.0]
var _wavs := []


static func fret_x(n: int) -> float:
	return L * pow(2.0, -n / 12.0)


static func string_y(i: int, x: float) -> float:
	return (1.5 - i) * lerpf(0.0135, 0.0092, clampf(x / L, 0.0, 1.0))


## 按弦的位置：贴近品丝但不压在上面
static func press_point(i: int, fret: int) -> Vector3:
	var x := lerpf(fret_x(fret - 1), fret_x(fret), 0.60)
	return Vector3(x, string_y(i, x), TOP + 0.001)


func _ready() -> void:
	build()
	hall(0.55, 0.10)
	for n in ["067", "060", "064", "069"]:
		var w: AudioStreamWAV = load("res://assets/uke/%s.wav" % n)
		w.loop_mode = AudioStreamWAV.LOOP_DISABLED # 录音文件自带无效循环点，不关掉会一播就停、完全没声
		_wavs.append(w)


func wood(tex: String, tint: Color, rough: float, coat: float) -> StandardMaterial3D:
	var m := mat(tint, rough, 0.0, coat)
	m.albedo_texture = load("res://assets/uke/" + tex)
	return m


## 把一圈轮廓按 [内缩, z] 逐层叠起来封顶封底，得到带倒角的板子。木纹顺着琴颈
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


func body_line() -> PackedVector2Array:
	var c := Curve2D.new()
	c.add_point(Vector2(-0.110, 0), Vector2.ZERO, Vector2(0, 0.062))
	c.add_point(Vector2(-0.015, 0.107), Vector2(-0.052, 0), Vector2(0.040, 0))
	c.add_point(Vector2(0.070, 0.066), Vector2(-0.022, 0), Vector2(0.018, 0))
	c.add_point(Vector2(0.120, 0.079), Vector2(-0.018, 0), Vector2(0.032, 0))
	c.add_point(Vector2(0.170, 0), Vector2(0, 0.052))
	var half := c.tessellate(5, 2.0)
	var out := half.duplicate()
	for i in range(half.size() - 2, 0, -1):
		out.append(Vector2(half[i].x, -half[i].y))
	return out


func build() -> void:
	var koa := wood("body.jpg", Color(0.80, 0.56, 0.38), 0.34, 0.6)
	var dark := wood("board.jpg", Color(0.30, 0.22, 0.19), 0.5, 0.15)
	var cream := mat(Color(0.93, 0.89, 0.78), 0.35)
	var steel := mat(Color(0.82, 0.80, 0.74), 0.28, 1.0)
	loft(body_line(), [[0.005, -0.064], [0.0, -0.058], [0.0, -0.003], [0.0025, 0.0]], koa)
	loft(body_line(), [[-0.0006, -0.0045], [-0.0006, -0.0008], [0.0025, 0.0004]], cream).scale = Vector3(1, 1, 1) # 包边
	loft(body_line(), [[0.0024, -0.001], [0.0025, 0.0006]], koa)
	# 音孔和口轮
	for r in [[0.0365, cream, 0.0009], [0.0350, dark, 0.0011], [0.0305, cream, 0.0013], [0.0290, mat(Color(0.012, 0.008, 0.006), 1.0), 0.0015]]:
		var disc := CylinderMesh.new()
		disc.top_radius = r[0]
		disc.bottom_radius = r[0]
		disc.height = 0.0006
		disc.radial_segments = 64
		add(disc, r[1], Vector3(HOLE, 0, r[2]), Vector3(PI / 2, 0, 0))
	# 琴颈：后背圆，前面贴指板
	var neck := CylinderMesh.new()
	neck.bottom_radius = 0.0205
	neck.top_radius = 0.0180
	neck.height = 0.228
	var nk := add(neck, koa, Vector3(0.272, 0, -0.0068), Vector3(0, 0, -PI / 2))
	nk.scale.z = 0.5
	var heel := SphereMesh.new()
	heel.radius = 0.021
	heel.height = 0.042
	add(heel, koa, Vector3(0.170, 0, -0.022)).scale = Vector3(1.1, 0.95, 0.85)
	var x0 := 0.142
	loft(PackedVector2Array([Vector2(x0, -0.0235), Vector2(L, -0.0182), Vector2(L, 0.0182), Vector2(x0, 0.0235)]), [[0.0, -0.002], [0.0, TOP - 0.0008], [0.0008, TOP]], dark)
	for n in range(1, 16):
		var x := fret_x(n)
		if x > x0 + 0.003:
			box(Vector3(0.0013, lerpf(0.0465, 0.0358, (x - x0) / (L - x0)), 0.0013), steel, Vector3(x, 0, TOP + 0.0004))
	for n in [5, 7, 10, 12]:
		var dot := CylinderMesh.new()
		dot.top_radius = 0.0028
		dot.bottom_radius = 0.0028
		dot.height = 0.0004
		add(dot, cream, Vector3((fret_x(n - 1) + fret_x(n)) / 2, 0, TOP + 0.0002), Vector3(PI / 2, 0, 0))
	box(Vector3(0.0032, 0.0364, 0.0085), cream, Vector3(L + 0.0016, 0, 0.0042)) # 琴枕
	loft(PackedVector2Array([Vector2(-0.013, -0.042), Vector2(0.009, -0.042), Vector2(0.009, 0.042), Vector2(-0.013, 0.042)]), [[0.0, 0.0], [0.0, 0.004], [0.002, 0.0062]], dark)
	box(Vector3(0.0026, 0.050, 0.004), cream, Vector3(0, 0, 0.0078))
	# 琴头略微后仰
	var head := Node3D.new()
	head.position = Vector3(L + 0.003, 0, 0.0)
	head.rotation.y = deg_to_rad(9)
	add_child(head)
	loft(PackedVector2Array([Vector2(-0.004, -0.0180), Vector2(0.018, -0.0215), Vector2(0.035, -0.0300), Vector2(0.105, -0.0285), Vector2(0.116, -0.0200), Vector2(0.120, 0.0), Vector2(0.116, 0.0200), Vector2(0.105, 0.0285), Vector2(0.035, 0.0300), Vector2(0.018, 0.0215), Vector2(-0.004, 0.0180)]),
		[[0.0015, -0.011], [0.0, -0.0095], [0.0, 0.0005], [0.0015, 0.002]], koa, head)
	for i in 4:
		var hx: float = [0.040, 0.082, 0.082, 0.040][i]
		var hy: float = 0.0175 if i < 2 else -0.0175
		var post := head.transform * Vector3(hx, hy, 0.0)
		rod(post, post + head.basis.z * 0.013, 0.003, 0.003, steel)
		rod(Vector3(L + 0.003, string_y(i, L), 0.0080), post + head.basis.z * 0.008, 0.0004, 0.0004, cream)
		var peg := head.transform * Vector3(hx, signf(hy) * 0.030, -0.005)
		var out := head.basis.y * signf(hy)
		rod(peg, peg + out * 0.013, 0.0024, 0.0024, steel)
		var knob := CapsuleMesh.new()
		knob.radius = 0.0075
		knob.height = 0.021
		add(knob, cream, peg + out * 0.019, Vector3(0, 0, PI / 2)).scale = Vector3(1, 1, 0.55)
	# 会振动、响的时候发亮的弦
	var sh := Shader.new()
	sh.code = """shader_type spatial;
uniform float amp = 0.0;
uniform float len = 0.38;
uniform vec3 hue : source_color = vec3(1.0, 0.72, 0.30);
void vertex() { VERTEX.x += amp * 0.0016 * sin(3.14159 * (VERTEX.y / len + 0.5)) * sin(TIME * 95.0); }
void fragment() { ALBEDO = vec3(0.92, 0.90, 0.84); ROUGHNESS = 0.3; EMISSION = hue * amp * 1.6; }"""
	for i in 4:
		var a := Vector3(0, string_y(i, 0), 0.0100)
		var b := Vector3(L, string_y(i, L), 0.0084)
		var c := CylinderMesh.new()
		c.top_radius = 0.00055
		c.bottom_radius = 0.00055
		c.height = a.distance_to(b)
		c.rings = 24
		c.radial_segments = 8
		var m := ShaderMaterial.new()
		m.shader = sh
		add(c, m, (a + b) / 2).quaternion = Quaternion(Vector3.UP, (b - a).normalized())
		_strings.append(m)


## 让一根弦发亮并振动（听到用户弹了它）
func shine(i: int, hue: Color) -> void:
	_amp[i] = 1.0
	_strings[i].set_shader_parameter("hue", hue)


## 拨响一根弦
func pluck(i: int, fret: int, vel := 0.6) -> void:
	shine(i, Color(1.0, 0.72, 0.30))
	sound("s%d" % i, _wavs[i], pow(2.0, (fret - CENTS[i] / 100.0) / 12.0), linear_to_db(vel) - 5.0)


## 预备拍：手掌捂住弦的「嚓」一声
func tick() -> void:
	for i in 4:
		sound("s%d" % i, _wavs[i], 1.6, -17.0)
		damp("s%d" % i, 0.035)


## 从 4 弦到 1 弦依次拨响
func strum(frets: Array) -> void:
	for i in 4:
		if frets[i] >= 0:
			pluck(i, frets[i])
			await get_tree().create_timer(0.016).timeout


func _process(delta: float) -> void:
	for i in 4:
		_amp[i] *= exp(-delta * 3.0)
		_strings[i].set_shader_parameter("amp", _amp[i])
