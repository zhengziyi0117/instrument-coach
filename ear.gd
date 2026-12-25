extends Node
## 耳朵：听出什么时候拨了弦、每根弦是不是该有的音。
## 麦克风和虚拟琴走同一条链路，所以两种方式判定完全一致。

signal struck(result: Dictionary) ## 拨弦后约 0.2 秒给出 {peaks, before, ago}

const DEC := 4 ## 先降到约 12 kHz，这些乐器的基音都够用
const SKIP := 0.045 ## 秒，跳过拨弦瞬间的噪声
const LATENCY := 0.05 ## 秒，声卡延迟。跟节奏时总说你「晚了」就调大
const PURE := 0.8 ## 0..1，声音要多像弦才算数。说话被当成琴声就调大，拨了弦没反应就调小

var inst: Node3D ## 正在听哪件乐器
var N := 2048 ## 分析窗。2048 约 170 毫秒，分辨率约 6 Hz，够分开尤克里里的相邻半音
var use_mic := false
var offline := false ## 测试用
var level := 0.0 ## 当前音量 0..1，给界面画音量条
var tuner := {} ## 单音音高 {midi, cents}，调音用；没有声音时为空
var want_tuner := false
var deaf := 0.0 ## 麦克风没有数据的秒数。没授权时系统给的是纯零

var _rate := 48000.0
var _ring := PackedFloat32Array() ## 降采样后的声音
var _carry := PackedFloat32Array()
var _clock := 0 ## 已处理的降采样样本数
var _hits: Array = [] ## 等待分析的拨弦时刻
var _env: Array = [] ## 最近若干个 10 毫秒块的响度
var _quiet := 0.001 ## 自适应底噪
var _last := -99999
var _string := -99999 ## 最近一次确实是拨弦的时刻
var _track: Array = [] ## 调音时最近 0.2 秒的 [时刻, 音高]
var _seen := false
var _sim := PackedFloat32Array() ## 虚拟琴排队等着被听的声音
var _made := {} ## 拼好的扫弦，同一个和弦不用重算

var _cos := PackedFloat32Array()
var _sin := PackedFloat32Array()
var _win := PackedFloat32Array()


## 换一件乐器来听
func use(x: Node3D) -> void:
	inst = x
	N = x.window
	_cos.clear()
	_made.clear()
	_sim.clear()
	_hits.clear()
	_track.clear()
	tuner = {}


static func hz(midi: float) -> float:
	return 440.0 * pow(2.0, (midi - 69.0) / 12.0)


static func midi(f: float) -> float:
	return 69.0 + 12.0 * log(f / 440.0) / log(2.0)


func _process(delta: float) -> void:
	if not offline:
		step(delta)


func open_mic() -> void:
	OS.request_permission("macos.permission.RECORD_AUDIO_MICROPHONE")
	AudioServer.set_input_device_active(false) # 授权后要重启输入流才有数据
	AudioServer.set_input_device_active(true)
	deaf = 0.0
	_seen = false


func step(delta: float) -> void:
	var x := PackedFloat32Array()
	if use_mic:
		_rate = AudioServer.get_input_mix_rate()
		var fr := AudioServer.get_input_frames(AudioServer.get_input_frames_available())
		x.resize(fr.size())
		var peak := 0.0
		for i in fr.size():
			x[i] = (fr[i].x + fr[i].y) * 0.5
			peak = maxf(peak, absf(x[i]))
		_seen = _seen or peak > 0.0
		deaf = 0.0 if _seen and fr.size() > 0 else deaf + delta
	else:
		_rate = 48000.0
		deaf = 0.0
		var n := int(delta * _rate)
		x = _sim.slice(0, n)
		_sim = _sim.slice(n)
		var have := x.size()
		x.resize(n)
		for i in n:
			x[i] += randf_range(-0.0006, 0.0006)
	feed(x)


## 吃进一段原始声音
func feed(x: PackedFloat32Array) -> void:
	_carry.append_array(x)
	var m := _carry.size() / DEC
	var y := PackedFloat32Array()
	y.resize(m)
	for i in m:
		var o := i * DEC
		y[i] = (_carry[o] + _carry[o + 1] + _carry[o + 2] + _carry[o + 3]) * 0.25
	_carry = _carry.slice(m * DEC)
	var r := _rate / DEC
	var block := int(r * 0.01)
	_ring.append_array(y)
	_clock += m
	# 每 10 毫秒看一次响度有没有突然跳起来
	while _clock - _done >= block:
		var from := _ring.size() - (_clock - _done)
		_done += block
		if from < 0:
			continue
		var e := 0.0
		for i in range(from, from + block): # 滤掉 180 Hz 以下，空调声、碰桌子不算拨弦
			_hp = 0.91 * (_hp + _ring[i] - _prev)
			_prev = _ring[i]
			e += _hp * _hp
		e = sqrt(e / block)
		var up: bool = leap(from + block) if inst.deep else _env.size() >= 8 and e > _env.min() * 2.0 + _quiet * 1.5
		if up and e > _quiet * 3.0 and _done - _last > r * (0.2 if inst.deep else 0.13):
			_last = _done
			_hits.append(_done - block)
		_env.append(e)
		if _env.size() > 8:
			_env.pop_front()
		_quiet = minf(_quiet * 1.0005, clampf(e, 0.0003, 0.002)) # 变安静时立刻跟下去；涨得慢且有上限，否则一直弹会把琴声当成底噪
		level = maxf(level * 0.93, clampf(inverse_lerp(-60.0, -8.0, linear_to_db(e + 0.00001)), 0.0, 1.0))
	if _ring.size() > N * 5:
		_ring = _ring.slice(_ring.size() - N * 5)
	while _hits.size() and _clock - _hits[0] >= int(r * SKIP) + N:
		var at: int = _hits.pop_front()
		var s := _ring.size() - (_clock - at)
		var before := {}
		if s - N - 60 >= 0:
			before = peaks(_ring.slice(s - N - 60, s - 60), r)
		var a := s + int(r * SKIP)
		if a >= 0:
			var now := peaks(_ring.slice(a, a + N), r)
			if now.pure >= PURE + (0.05 if inst.deep else 0.0): # 说话、咳嗽、敲桌子不算
				_string = at
				struck.emit({peaks = now, before = before, ago = (_clock - at) / r + LATENCY})
	if want_tuner:
		tuner = steady(r)


var _done := 0
var _hp := 0.0
var _prev := 0.0
var _bars := [] ## 低音乐器用：最近 80 毫秒的小频谱


## 低音响得久，新弹的盖不过旧的，看总响度看不出来：分开看每个频率，和刚才 80 毫秒里的最低点比，跳起来多少
func leap(to: int) -> bool:
	if to < 1024:
		return false
	var now := spectrum(half(_ring.slice(to - 1024, to)))
	var new := 0.0
	var old := 0.0
	for k in range(12, 172): # 140 到 2000 Hz
		var low := now[k]
		for b in _bars:
			low = minf(low, b[k])
		new += now[k] - low
		old += low
	_bars.append(now)
	if _bars.size() > 8:
		_bars.pop_front()
	return new > old * 1.3


## 频谱里的尖峰 → {MIDI 半音: 强度}，最强的为 1。不在半音附近的不要。
## pure：最强 8 个尖峰（低音泛音密，16 个）占总能量多少。弦的音高稳，能量集中成细线；人声会滑，能量是糊的
func peaks(x: PackedFloat32Array, r: float) -> Dictionary:
	var mag := spectrum(half(x) if inst.deep else x)
	var out := {}
	var top := 0.0
	var low: int = inst.low if inst.low else inst.open.min() - 5
	var high: int = inst.high if inst.high else inst.open.max() + 27
	var lo := maxi(1, int(hz(low - 0.5) / r * N))
	var hi := mini(int(hz(high + 0.5) / r * N), N / 2 - 2)
	for k in range(lo, hi):
		if mag[k] > mag[k - 1] and mag[k] >= mag[k + 1]:
			var a := mag[k - 1]
			var b := mag[k]
			var c := mag[k + 1]
			var f := (k + 0.5 * (a - c) / (a - 2.0 * b + c)) * r / N
			var m := midi(f)
			var p := roundi(m)
			if absf(m - p) < 0.45:
				out[p] = maxf(out.get(p, 0.0), b)
				top = maxf(top, b)
	for p in out:
		out[p] /= maxf(top, 1e-9)
	out["top"] = top
	var tops := []
	var lines := []
	var all := 0.0
	for k in range(maxi(1, int((110.0 if inst.deep else hz(low) * 0.765) / r * N)), int(2500.0 / r * N)):
		all += mag[k] * mag[k]
		if mag[k] > mag[k - 1] and mag[k] >= mag[k + 1]:
			tops.append(mag[k - 1] * mag[k - 1] + mag[k] * mag[k] + mag[k + 1] * mag[k + 1])
			var side := maxf(mag[k - 1], mag[k + 1]) / mag[k]
			lines.append([mag[k], (k + (2.0 * side - 1.0) / (side + 1.0) * (1 if mag[k + 1] > mag[k - 1] else -1)) * r / N]) # 汉宁窗下的精确公式，上面的抛物线会差几个音分
	tops.sort()
	var strong: float = tops.slice(-16 if inst.deep else -8).reduce(func(a, b): return a + b, 0.0)
	out["pure"] = strong / maxf(all, 1e-12)
	if inst.deep: # 低音的力气分散在一串泛音上，只看最响的一条会嫌它太轻
		out["top"] = sqrt(strong)
	out["lines"] = lines # 每个尖峰的 [强度, 频率]，低音乐器靠它
	return out


## 两点并一点。频谱每格还是那么宽，只是高的那一半没了（低音用不着），省一半时间
static func half(x: PackedFloat32Array) -> PackedFloat32Array:
	var out := PackedFloat32Array()
	out.resize(x.size() / 2)
	for i in out.size():
		out[i] = (x[i * 2] + x[i * 2 + 1]) * 0.5
	return out


## 加窗 FFT，返回幅度谱。x 的长度是 2 的幂，不超过 N
func spectrum(x: PackedFloat32Array) -> PackedFloat32Array:
	if _cos.is_empty():
		_cos.resize(N / 2)
		_sin.resize(N / 2)
		_win.resize(N)
		for i in N / 2:
			_cos[i] = cos(TAU * i / N)
			_sin[i] = -sin(TAU * i / N)
		for i in N:
			_win[i] = 0.5 - 0.5 * cos(TAU * i / N)
	var n := x.size()
	var re := PackedFloat32Array()
	var im := PackedFloat32Array()
	re.resize(n)
	im.resize(n)
	var j := 0
	for i in n:
		re[j] = x[i] * _win[i * (N / n)]
		var bit := n >> 1
		while bit and j & bit:
			j ^= bit
			bit >>= 1
		j |= bit
	var size := 2
	while size <= n:
		var half := size >> 1
		var hop := N / size
		for s in range(0, n, size):
			for k in half:
				var c := _cos[k * hop]
				var d := _sin[k * hop]
				var u := s + k
				var v := u + half
				var tr := re[v] * c - im[v] * d
				var ti := re[v] * d + im[v] * c
				re[v] = re[u] - tr
				im[v] = im[u] - ti
				re[u] += tr
				im[u] += ti
		size <<= 1
	var out := PackedFloat32Array()
	out.resize(n / 2)
	for i in n / 2:
		out[i] = sqrt(re[i] * re[i] + im[i] * im[i]) * 4.0 / n
	return out


# ---------- 判定 ----------

## 对照应该按的品格，逐根弦给结论。frets 里 -1 表示这根弦不弹。
## 返回 {ok, strings: [{state, fret}], heard}；state："good" 对 / "open" 没按实，响的是空弦 / "wrong" 按错格 / "weak" 没怎么响 / "off" 不用弹
func judge(hit: Dictionary, frets: Array) -> Dictionary:
	if inst.is_single(frets):
		return judge_note(hit, frets)
	var pk: Dictionary = hit.peaks
	var want: Array = inst.pitches(frets)
	var st := []
	var open: Array = inst.open
	for i in open.size():
		st.append({state = "off" if frets[i] < 0 else "good", fret = frets[i]})
	var extra := []
	for p in pk:
		if p is String or pk[p] < 0.16 or p > open.max() + 15:
			continue
		if p in want or p - 12 in want or p - 19 in want or p - 24 in want:
			continue
		extra.append(p)
	extra.sort_custom(func(a, b): return pk[a] > pk[b])
	# 多出来的音归到最可能的那根弦：先看是不是某根该按的弦在响空弦，再看是不是按偏了
	for p in extra:
		var best := -1
		var far := 99
		for i in open.size():
			if frets[i] > 0 and p == open[i] and st[i].state == "good":
				best = i
				far = 0
				break
			var f: int = p - open[i]
			if frets[i] >= 0 and (f >= 0 or inst.keyed) and absi(f - frets[i]) < far and absi(f - frets[i]) <= 3 and st[i].state == "good":
				best = i
				far = absi(f - frets[i])
		if best >= 0:
			var f: int = p - open[best]
			st[best] = {state = "open" if f == 0 and frets[best] > 0 else "wrong", fret = f}
	for i in open.size():
		if st[i].state == "good" and pk.get(want[i], 0.0) < 0.045:
			st[i].state = "weak"
	var bad := st.filter(func(s): return s.state in ["open", "wrong"]).size()
	var weak := st.filter(func(s): return s.state == "weak").size()
	var out := {ok = bad == 0 and extra.is_empty() and weak <= 1, strings = st, heard = ""}
	if bad >= 2 or (not out.ok and bad == 0):
		out.heard = guess(pk)
	return out


func judge_note(hit: Dictionary, frets: Array) -> Dictionary:
	var i := 0
	while frets[i] < 0:
		i += 1
	var want: int = inst.open[i] + frets[i]
	var got := heard_low(hit, want) if inst.deep else heard_note(hit, want)
	var ok := got == want
	var f: int = got - inst.open[i]
	var st := frets.map(func(_f): return {state = "off", fret = -1})
	st[i] = {state = "good" if ok else ("open" if f == 0 and not inst.keyed else "wrong"), fret = f}
	return {ok = ok, strings = st, heard = "" if ok else inst.where(got)}


## 拨弦前后新冒出来的最强的音。want 够响就算它
func heard_note(hit: Dictionary, want: int) -> int:
	var pk: Dictionary = hit.peaks
	var old: Dictionary = hit.before
	var fresh := {}
	var top := 0.0
	for p in pk:
		if p is String:
			continue
		# 之前就在响的音会衰减，扣掉它剩下的部分
		var v: float = pk[p] * pk.top - old.get(p, 0.0) * old.get("top", 0.0) * 0.75
		if v > 0.0:
			fresh[p] = v
			top = maxf(top, v)
	if fresh.get(want, 0.0) > top * 0.35:
		return want
	var got := want
	for p in fresh:
		if fresh[p] == top:
			got = p
	return got - 12 if fresh.get(got - 12, 0.0) > top * 0.12 else got # 八度泛音有时比基音还响


## 低音乐器：基音麦克风收不到，把拨弦前就在响的扣掉，剩下的尖峰一起猜
func heard_low(hit: Dictionary, want: int) -> int:
	var lines := []
	for l in hit.peaks.lines:
		var v: float = l[0]
		for o in hit.before.get("lines", []):
			if absf(o[1] - l[1]) < 7.0:
				v = maxf(l[0] * 0.1, v - o[0] * 0.75)
		lines.append([v, l[1]])
	return roundi(comb(lines, want).midi)


## 只看泛音猜音高：哪个音的整数倍最对得上这些尖峰。返回 {like 有多像 0..1, midi 带小数}
func comb(lines: Array, want := -1) -> Dictionary:
	lines = lines.filter(func(l): return l[1] < 900.0)
	lines.sort_custom(func(a, b): return a[0] > b[0])
	lines = lines.slice(0, 12).filter(func(l): return l[0] > lines[0][0] * 0.05)
	var best := {like = 0.0, midi = 0.0}
	for l in lines.slice(0, 6):
		for h in range(1, 13): # 假设它是第 h 个泛音
			var m := midi(l[1] / h)
			if m > inst.open.min() - 7 and m < inst.open.max() + inst.top_fret + 1:
				var c := fit(lines, l[1] / h)
				if c.like > best.like:
					best = c
	if want >= 0: # 要弹的那个也差不多像，就信它（会拿不准的只有高低八度）
		var c := fit(lines, hz(want + best.midi - roundf(best.midi)))
		if c.like > best.like - 0.1:
			return c
	return best


## 基音是 f0 的话，这些尖峰有多少对得上；该有却没有的泛音要扣分，不然低八度的音什么都对得上
func fit(lines: Array, f0: float) -> Dictionary:
	var has := {}
	var good := 0.0
	var all := 0.0
	var num := 0.0
	var den := 0.0
	for l in lines:
		var w := sqrt(l[0])
		var h := roundi(l[1] / f0)
		all += w
		if h > 0 and absf(l[1] - h * f0) < 1.2 + l[1] * 0.008:
			has[h] = true
			good += w
			num += w * l[1] / h / h
			den += w / h
	if has.is_empty():
		return {like = 0.0, midi = 0.0}
	var due := range(ceili(130.0 / f0), has.keys().max() + 1) # 130 Hz 以下收不到不算缺
	var miss := due.filter(func(h): return not has.has(h)).size()
	return {like = good / all - 0.5 * miss / maxi(1, due.size()), midi = midi(num / den)}


## 听起来最像哪个和弦
func guess(pk: Dictionary) -> String:
	var best := ""
	var top := 0.0
	for name in inst.chords():
		var want: Array = inst.pitches(inst.find(name).frets).filter(func(p): return p >= 0)
		var s := 0.0
		for p in pk:
			if p is String or p > inst.open.max() + 7:
				continue
			var v: float = minf(pk[p], 0.6)
			s += v if p in want else (0.0 if p - 12 in want else -v)
		for p in want:
			if pk.get(p, 0.0) < 0.05:
				s -= 0.3
		if s > top:
			top = s
			best = name
	return best


# ---------- 调音 ----------

## 只认拨弦之后、已经稳住 0.2 秒的音高；说话的音高一直在滑，稳不住
func steady(r: float) -> Dictionary:
	var t := listen_one(r) if _clock - _string < r * 2.5 else {}
	if t.is_empty():
		_track.clear()
		return {}
	_track.append([_clock, t.midi])
	while _clock - _track[0][0] > r * 0.2:
		_track.pop_front()
	var m := _track.map(func(v): return v[1])
	m.sort()
	if _clock - _track[0][0] < r * 0.15 or m[-1] - m[0] > 0.12:
		return {}
	return {midi = m[m.size() / 2]}


## 最近一段声音的单音音高（YIN；低音乐器看泛音，YIN 又慢又要基音）
func listen_one(r: float) -> Dictionary:
	if inst.deep:
		if _ring.size() < N or level < 0.05: # 不插电的贝斯比尤克里里轻得多，门槛放低
			return {}
		var c := comb(peaks(_ring.slice(-N), r).lines)
		if _track and absf(c.midi - _track[-1][1] - 12.0) < 0.5: # 余音里单数泛音先没了，会听成高八度
			c.midi -= 12.0
		return c if c.like > 0.6 else {}
	var lo := int(r / (hz(inst.open.max()) * 1.6))
	var hi := int(r / (hz(inst.open.min()) * 0.573))
	if _ring.size() < hi + 1120 or level < 0.22:
		return {}
	var x := _ring.slice(_ring.size() - hi - 1120)
	var w := x.size() - hi - 1
	var d := PackedFloat32Array()
	d.resize(hi + 2)
	d[0] = 1.0
	var acc := 0.0
	for t in range(1, hi + 1):
		var s := 0.0
		for j in range(0, w, 2):
			var e := x[j] - x[j + t]
			s += e * e
		acc += s
		d[t] = s * t / maxf(acc, 1e-12)
		if t > lo and d[t - 1] < 0.12 and d[t] >= d[t - 1]:
			var a := d[t - 2]
			var c := d[t]
			var lag := t - 1 + 0.5 * (a - c) / maxf(a - 2.0 * d[t - 1] + c, 1e-9)
			return {midi = midi(r / lag)}
	return {}


# ---------- 虚拟琴 ----------

## 用真实录音拼出一次扫弦（或单音），排队送给耳朵
func strum(frets: Array, up := false, gain := 1.0) -> void:
	var key := str(frets, up, gain)
	if not _made.has(key):
		_made[key] = render(frets, up, gain, 0.016)
	var add: PackedFloat32Array = _made[key]
	for i in _sim.size(): # 重新拨弦会盖掉前一次的余音
		_sim[i] *= 0.25 * exp(-i / 4000.0)
	if _sim.size() < add.size():
		_sim.resize(add.size())
	for i in add.size():
		_sim[i] += add[i]


func render(frets: Array, up: bool, gain: float, gap: float, detune := [], gains := []) -> PackedFloat32Array:
	var out := PackedFloat32Array()
	out.resize(60000)
	var order := 0
	for k in frets.size():
		var i: int = frets.size() - 1 - k if up else k
		if frets[i] < 0:
			continue
		var n0: int = inst.pick(i)
		var src: PackedFloat32Array = inst.raw(n0)
		var rate: float = inst.ratio(i, frets[i] + (detune[i] / 100.0 if detune else 0.0)) * inst.wav(n0).mix_rate / 48000.0
		var o := int(order * gap * 48000.0)
		order += 1
		var g: float = gain * (gains[i] if gains else 1.0) * 0.22
		for j in mini(out.size() - o, int((src.size() - 2) / rate)):
			var q := j * rate
			var n := int(q)
			out[o + j] += (src[n] + (src[n + 1] - src[n]) * (q - n)) * g
	return out
