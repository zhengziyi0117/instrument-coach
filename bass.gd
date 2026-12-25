extends "res://instrument.gd"
## 贝斯（四弦电贝斯，有效弦长 86.4 厘米）。局部坐标：原点在琴桥，
## x 指向琴头，y 指向 4 弦（抱琴时朝上），z 从面板朝外。

const L := 0.864
const TOP := 0.0105 ## 指板表面 z
const GAUGE := [0.0013, 0.0011, 0.0009, 0.0007] ## 弦的半径，4 弦最粗


func _init() -> void:
	title = "贝斯"
	open = [28, 33, 38, 43]
	names = ["4 弦", "3 弦", "2 弦", "1 弦"]
	tones = ["E", "A", "D", "G"]
	tab = "GDAE"
	deep = true # 最低 41 Hz
	home = [28, 48] # 五品以内
	sounds = [["res://assets/bass/028.wav", 28.02], ["res://assets/bass/033.wav", 32.97], ["res://assets/bass/038.wav", 37.97], ["res://assets/bass/043.wav", 42.92]] # 音高是实测的。录音取自 Karoryfer「Black And Blue Basses」，CC0，github.com/sfzinstruments/karoryfer.black-and-blue-basses
	lessons = [
		{title = "四根空弦", about = "左手不按，右手拨响", bpm = 60, meter = 4, melody = true, text = "E1=四 E1=弦 E1/2 A1=三 A1=弦 A1/2 D2=二 D2=弦 D2/2 G2=一 G2=弦 G2/2 E1 A1 D2 G2 G2 D2 A1 E1"},
		{title = "根音", about = "和弦叫什么，就弹什么音", bpm = 60, meter = 4, text = "[C] " + COUNT + "[F] " + COUNT + "[G] " + COUNT + "[C] " + COUNT},
		{title = "小星星 · 伴奏", about = "别人唱，你弹根音", bpm = 72, meter = 4, text = STAR},
		{title = "生日快乐 · 伴奏", about = "三拍子，数 一二三", bpm = 84, meter = 3, text = HAPPY},
		{title = "走路低音", about = "一拍一个音，像走路一样稳", bpm = 72, meter = 4, melody = true, text = "C2=一 E2=二 G2=三 E2=四 F1=一 A1=二 C2=三 A1=四 G1=一 B1=二 D2=三 B1=四 C2=一 G1=二 E1=三 G1=四 C2=停/4"},
		{title = "两只老虎 · 旋律", about = "在贝斯上弹一首歌", bpm = 80, meter = 4, melody = true, text = TIGER.replace("4=", "2=").replace("3=", "1=")},
	]


## 贝斯不扫和弦，弹根音：从最低的 E 往上找，都在前四品以内
func look_up(name: String) -> Dictionary:
	var sp := Chords.spell(name)
	return single(0.0, open[0] + posmod(sp[0] - open[0], 12)) if sp else {}


func how(e: Dictionary) -> String:
	if is_single(e.frets):
		return ("弹根音，" if e.name else "") + super(e)
	return "一起拨 " + " 和 ".join(range(4).filter(func(i): return e.frets[i] >= 0).map(func(i): return names[i] + ("空弦" if e.frets[i] == 0 else "第 %d 格" % e.frets[i]))) # 贝斯不扫弦


# ---------- 模型 ----------

## 琴颈横在下半屏：琴头在左、1 弦在上，和自己低头看琴一样
func view(where: String, top := 0) -> Array:
	if where == "home":
		var t := Transform3D(Basis(), Vector3(0.49, -0.55, 2.20)).looking_at(Vector3(0.49, 0, 0), Vector3(0.90, 0.43, 0))
		t.origin -= t.basis.x * 0.60
		return [t, 30.0]
	# 左边从弦枕起，右边到用得着的最高一格（至少五格）。wide 是屏幕 1280 宽对应几米，琴颈中线放在 y 530
	var wide := 0.52 if where == "tune" else (L - fret_x(maxi(top, 5))) * 1.22
	var x := 0.83 if where == "tune" else L - wide * 0.36
	return [Transform3D(Basis(Vector3(-1, 0, 0), Vector3(0, -1, 0), Vector3(0, 0, 1)), Vector3(x, -0.056 if where == "tune" else -wide * 0.133, TOP + wide * 1.35)), 23.5]


static func fret_x(n: int) -> float:
	return L * pow(2.0, -n / 12.0)


static func string_y(i: int, x: float) -> float:
	return (1.5 - i) * lerpf(0.0190, 0.0102, x / L)


## 按弦的位置：贴近品丝但不压在上面
func spot(i: int, f: int) -> Vector3:
	if f <= 0:
		return Vector3(L + 0.009, string_y(i, L), TOP)
	var x := lerpf(fret_x(f - 1), fret_x(f), 0.60)
	return Vector3(x, string_y(i, x), TOP + 0.002)


## [位置, 进来的把手, 出去的把手] 连成一圈平滑的轮廓
static func ring(points: Array) -> PackedVector2Array:
	var c := Curve2D.new()
	for p in points:
		c.add_point(p[0], p[1], p[2])
	var out := c.tessellate(5, 2.0)
	out.remove_at(out.size() - 1) # 首尾是同一个点
	return out


## 平放的圆片，pos 是底面中心
func disc(r: float, h: float, m: Material, pos: Vector3) -> void:
	var c := CylinderMesh.new()
	c.top_radius = r
	c.bottom_radius = r
	c.height = h
	c.radial_segments = 40
	add(c, m, pos + Vector3(0, 0, h / 2), Vector3(PI / 2, 0, 0))


func build() -> void:
	var red := mat(Color(0.50, 0.022, 0.022), 0.35, 0.0, 0.6)
	var maple := wood("body.jpg", Color(1.12, 1.30, 1.38), 0.38, 0.5)
	var dark := wood("board.jpg", Color(0.30, 0.22, 0.19), 0.5, 0.15)
	var cream := mat(Color(0.90, 0.87, 0.78), 0.4)
	var mint := mat(Color(0.60, 0.62, 0.53), 0.45)
	var black := mat(Color(0.02, 0.02, 0.022), 0.45)
	var steel := mat(Color(0.56, 0.64, 0.74), 0.27, 1.0)
	# 琴身：上角长、下角短，边缘磨圆
	var z := Vector2.ZERO
	var body := ring([
		[Vector2(-0.100, 0.0), z, Vector2(0, 0.075)],
		[Vector2(0.012, 0.166), Vector2(-0.066, 0), Vector2(0.062, 0)],
		[Vector2(0.150, 0.122), Vector2(-0.040, 0), Vector2(0.040, 0)],
		[Vector2(0.310, 0.158), Vector2(-0.055, 0.004), Vector2(0.060, -0.004)],
		[Vector2(0.436, 0.108), Vector2(0.004, 0.030), Vector2(-0.003, -0.020)],
		[Vector2(0.392, 0.084), Vector2(0.024, 0.002), Vector2(-0.040, -0.003)],
		[Vector2(0.330, 0.032), Vector2(0.000, 0.022), Vector2(0, -0.018)],
		[Vector2(0.318, -0.036), Vector2(0.002, 0.014), Vector2(-0.002, -0.022)],
		[Vector2(0.350, -0.088), Vector2(-0.026, 0.004), Vector2(0.022, -0.004)],
		[Vector2(0.378, -0.120), Vector2(0.004, 0.020), Vector2(-0.006, -0.030)],
		[Vector2(0.240, -0.160), Vector2(0.060, -0.002), Vector2(-0.056, 0.002)],
		[Vector2(0.105, -0.124), Vector2(0.036, 0), Vector2(-0.038, 0)],
		[Vector2(-0.020, -0.168), Vector2(0.055, 0), Vector2(-0.052, 0)],
		[Vector2(-0.100, 0.0), Vector2(0, -0.085), z]])
	loft(body, [[0.010, -0.042], [0.0045, -0.0405], [0.001, -0.036], [0.0, -0.030], [0.0, -0.011], [0.001, -0.0055], [0.0045, -0.0015], [0.010, 0.0]], red)
	# 护板
	var guard := ring([
		[Vector2(0.312, 0.034), z, Vector2(0.004, 0.022)],
		[Vector2(0.366, 0.098), Vector2(-0.016, -0.014), Vector2(0.012, 0.012)],
		[Vector2(0.310, 0.128), Vector2(0.036, 0.002), Vector2(-0.040, -0.004)],
		[Vector2(0.166, 0.062), Vector2(0.036, 0.024), Vector2(-0.022, -0.016)],
		[Vector2(0.098, 0.032), Vector2(0.020, 0.008), Vector2(-0.014, -0.0056)],
		[Vector2(0.076, -0.036), Vector2(0.004, 0.030), Vector2(-0.006, -0.028)],
		[Vector2(-0.030, -0.092), Vector2(0.036, 0.010), Vector2(-0.024, -0.008)],
		[Vector2(-0.036, -0.138), Vector2(-0.020, 0.012), Vector2(0.022, -0.012)],
		[Vector2(0.108, -0.106), Vector2(-0.050, -0.006), Vector2(0.044, 0.004)],
		[Vector2(0.240, -0.140), Vector2(-0.038, 0.002), Vector2(0.046, -0.002)],
		[Vector2(0.348, -0.114), Vector2(0.002, -0.018), Vector2(-0.004, 0.014)],
		[Vector2(0.300, -0.036), Vector2(-0.004, -0.030), Vector2(0, 0.020)],
		[Vector2(0.312, 0.034), Vector2(-0.004, -0.012), z]])
	loft(guard, [[0.0, -0.0005], [0.0, 0.0012], [0.0012, 0.0024]], mint)
	# 拾音器：高低两半错开
	for s in [1, -1]:
		var c := Vector2(0.146 + s * 0.0145, s * 0.0270)
		var x := Vector2(0.0140, 0)
		var y := Vector2(0, 0.0265)
		loft(ring([[c - x, z, y * 0.9], [c + y, -x * 0.9, x * 0.9], [c + x, y * 0.9, -y * 0.9], [c - y, x * 0.9, -x * 0.9], [c - x, -y * 0.9, z]]), [[0.0, 0.002], [0.0, 0.0085], [0.0015, 0.0100]], black)
	for i in 4:
		for d in [-0.0050, 0.0050]:
			disc(0.0026, 0.0006, steel, Vector3(0.1605 if i < 2 else 0.1315, string_y(i, 0.146) + d, 0.0099))
	# 琴颈：后背圆，前面贴指板
	var neck := CylinderMesh.new()
	neck.bottom_radius = 0.0295
	neck.top_radius = 0.0205
	neck.height = L - 0.270
	add(neck, maple, Vector3((L + 0.270) / 2, 0, -0.002), Vector3(0, 0, -PI / 2)).scale.z = 0.42
	var x0 := 0.262
	var board := PackedVector2Array([Vector2(x0, -0.0310), Vector2(L, -0.0210), Vector2(L, 0.0210), Vector2(x0, 0.0310)])
	loft(board, [[0.0015, -0.0040], [0.0, -0.0010], [0.0, 0.0030]], maple)
	loft(board, [[0.0, 0.0030], [0.0, TOP - 0.0012], [0.0012, TOP]], dark)
	for n in range(1, 21):
		var x := fret_x(n)
		box(Vector3(0.0019, lerpf(0.0612, 0.0412, (x - x0) / (L - x0)), 0.0016), steel, Vector3(x, 0, TOP + 0.0004))
	for n in [3, 5, 7, 9, 12, 15, 17, 19]:
		for y in ([-0.0125, 0.0125] if n == 12 else [0.0]):
			disc(0.0033, 0.0003, cream, Vector3((fret_x(n - 1) + fret_x(n)) / 2, y, TOP))
	box(Vector3(0.0040, 0.0420, 0.0125), cream, Vector3(L + 0.0020, 0, 0.0070)) # 弦枕
	# 琴桥：底板翘起一道边，四个弦码
	loft(PackedVector2Array([Vector2(-0.046, -0.042), Vector2(0.015, -0.042), Vector2(0.015, 0.042), Vector2(-0.046, 0.042)]), [[0.0, 0.0], [0.0, 0.0016], [0.0012, 0.0028]], steel)
	loft(PackedVector2Array([Vector2(-0.046, -0.042), Vector2(-0.041, -0.042), Vector2(-0.041, 0.042), Vector2(-0.046, 0.042)]), [[0.0, 0.0], [0.0, 0.0125], [0.0012, 0.0140]], steel)
	for i in 4:
		var y := string_y(i, 0)
		rod(Vector3(0, y - 0.0085, 0.0098), Vector3(0, y + 0.0085, 0.0098), 0.0048, 0.0048, steel)
		rod(Vector3(-0.0415, y, 0.0085), Vector3(-0.004, y, 0.0085), 0.0014, 0.0014, steel)
	# 两个旋钮、插孔、背带扣、护板螺丝
	for k in [[Vector2(0.060, -0.086), 0.0100, 0.015], [Vector2(0.018, -0.099), 0.0100, 0.015], [Vector2(-0.020, -0.112), 0.0062, 0.004]]:
		disc(k[1] * 1.15, 0.0015, steel, Vector3(k[0].x, k[0].y, 0.0024))
		disc(k[1], k[2], steel if k[1] > 0.007 else black, Vector3(k[0].x, k[0].y, 0.0039))
		disc(k[1] * 0.8, 0.0012, steel if k[1] > 0.007 else black, Vector3(k[0].x, k[0].y, 0.0039 + k[2]))
	for p in [Vector2(0.356, 0.103), Vector2(0.262, 0.104), Vector2(0.172, 0.055), Vector2(0.080, -0.050), Vector2(-0.026, -0.099), Vector2(-0.026, -0.128), Vector2(0.108, -0.099), Vector2(0.240, -0.132), Vector2(0.336, -0.112)]:
		disc(0.0029, 0.0008, steel, Vector3(p.x, p.y, 0.0022))
	rod(Vector3(-0.098, 0, -0.021), Vector3(-0.112, 0, -0.021), 0.0045, 0.0075, steel)
	rod(Vector3(0.434, 0.108, -0.021), Vector3(0.448, 0.108, -0.021), 0.0045, 0.0075, steel)
	var wire := mat(Color(0.50, 0.49, 0.47), 0.3)
	# 琴头：比指板低一截，四个弦钮排成一列，弦基本走直线
	var head := ring([
		[Vector2(L + 0.003, 0.0210), z, Vector2(0.012, 0)],
		[Vector2(L + 0.034, 0.0390), Vector2(-0.014, -0.004), Vector2(0.050, 0.004)],
		[Vector2(L + 0.200, 0.0180), Vector2(-0.060, 0.010), Vector2(0.018, -0.004)],
		[Vector2(L + 0.222, -0.0140), Vector2(0.004, 0.018), Vector2(-0.003, -0.018)],
		[Vector2(L + 0.180, -0.0380), Vector2(0.022, -0.002), Vector2(-0.030, 0.002)],
		[Vector2(L + 0.062, -0.0270), Vector2(0.040, -0.010), Vector2(-0.022, 0.005)],
		[Vector2(L + 0.003, -0.0210), Vector2(0.020, 0), Vector2(0, 0.010)],
		[Vector2(L + 0.003, 0.0210), Vector2(0, -0.010), z]])
	loft(head, [[0.0015, -0.0120], [0.0, -0.0105], [0.0, 0.0005], [0.0015, 0.0020]], maple)
	for i in 4:
		var post := Vector3(L + 0.046 + i * 0.041, 0.0185 - i * 0.0085, 0.002)
		var edge := 0.0385 - i * 0.0048
		disc(0.0100, 0.0012, steel, post)
		disc(0.0062, 0.0170, steel, post)
		disc(0.0072, 0.0040, wire, post + Vector3(0, 0, 0.0055))
		rod(Vector3(L, string_y(i, L), 0.0132), post + Vector3(-0.0062, 0, 0.0075), GAUGE[i], GAUGE[i], wire)
		rod(Vector3(post.x, edge - 0.004, -0.0050), Vector3(post.x, edge + 0.018, -0.0050), 0.0030, 0.0030, steel)
		box(Vector3(0.0100, 0.0016, 0.0006), black, post + Vector3(0, 0, 0.0171))
		var leaf := range(48).map(func(k): return Vector2.from_angle(k * TAU / 48) * 0.0128 * (1.0 - 0.17 * sin(k * TAU / 16)))
		loft(PackedVector2Array(leaf), [[0.0016, -0.0018], [0.0, -0.0006], [0.0, 0.0006], [0.0016, 0.0018]], steel).position = Vector3(post.x, edge + 0.0275, -0.0050) # 三瓣的旋钮
	for i in 4:
		string(Vector3(0, string_y(i, 0), 0.0150), Vector3(L, string_y(i, L), 0.0132), GAUGE[i], Color(0.50, 0.49, 0.47))
