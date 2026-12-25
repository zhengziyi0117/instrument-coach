extends Node3D
## 乐器公用：搭模型的小零件（材质、方块、圆杆）和采样发声。

var _voices := {}


static func mat(c: Color, rough: float, metal := 0.0, coat := 0.0) -> StandardMaterial3D:
	var m := StandardMaterial3D.new()
	m.albedo_color = c
	m.roughness = rough
	m.metallic = metal
	if coat > 0.0:
		m.clearcoat_enabled = true
		m.clearcoat = coat
		m.clearcoat_roughness = 0.04
	return m


func add(mesh: Mesh, m: Material, pos := Vector3.ZERO, rot := Vector3.ZERO, parent: Node3D = self) -> MeshInstance3D:
	var mi := MeshInstance3D.new()
	mi.mesh = mesh
	mi.material_override = m
	mi.position = pos
	mi.rotation = rot
	parent.add_child(mi)
	return mi


func box(size: Vector3, m: Material, pos: Vector3, rot := Vector3.ZERO, parent: Node3D = self) -> MeshInstance3D:
	var b := BoxMesh.new()
	b.size = size
	return add(b, m, pos, rot, parent)


func rod(a: Vector3, b: Vector3, r0: float, r1: float, m: Material) -> void:
	var c := CylinderMesh.new()
	c.bottom_radius = r0
	c.top_radius = r1
	c.height = a.distance_to(b)
	var mi := add(c, m, (a + b) * 0.5)
	mi.quaternion = Quaternion(Vector3.UP, (b - a).normalized())


# ---------- 声音 ----------

## 带音乐厅混响的总线
func hall(room: float, wet: float) -> void:
	if AudioServer.get_bus_index("Hall") >= 0: # 换乐器时用同一个房间
		return
	var bus := AudioServer.bus_count
	AudioServer.add_bus(bus)
	AudioServer.set_bus_name(bus, "Hall")
	var rev := AudioEffectReverb.new()
	rev.room_size = room
	rev.damping = 0.45
	rev.wet = wet
	rev.predelay_msec = 28.0
	AudioServer.add_bus_effect(bus, rev)
	AudioServer.add_bus_effect(bus, AudioEffectHardLimiter.new())


## 同一根弦再响时，先收掉上一声
func sound(id_: Variant, stream: AudioStream, pitch: float, db: float) -> void:
	damp(id_, 0.06)
	var p := AudioStreamPlayer.new()
	p.stream = stream
	p.pitch_scale = pitch
	p.volume_db = db
	p.bus = "Hall"
	add_child(p)
	p.finished.connect(p.queue_free)
	p.play()
	_voices[id_] = p


func damp(id_: Variant, sec: float) -> void:
	if not _voices.has(id_):
		return
	var p = _voices[id_]
	_voices.erase(id_)
	if is_instance_valid(p):
		var tw := create_tween()
		tw.tween_property(p, "volume_db", -60.0, sec)
		tw.tween_callback(p.queue_free)


func hush() -> void:
	for k in _voices.keys():
		damp(k, 0.25)
