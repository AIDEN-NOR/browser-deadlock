# 3D Hero Models (.glb / glTF 2.0)

Движок **Cursed Apple** автоматически подгружает скелетные (или статичные) 3D-модели героев в формате **glTF 2.0 (`.glb`)** с PBR-текстурами и GPU-скиннингом до 64 костей (полная совместимость с Mixamo / Blender).

## Имена файлов

Положите готовые `.glb`-файлы в эту папку (`assets/heroes/`):

| Герой | Файл | Авто-высота |
| --- | --- | --- |
| **Маэстро Нуар** | `assets/heroes/maestro.glb` | `1.94 м` |
| **Сестра Сера** | `assets/heroes/sulfur.glb` | `1.88 м` |
| **Кобб Утопленник** | `assets/heroes/cobb.glb` | `2.12 м` |

Модель определяется героем. Запускайте игру через HTTP. При недоступности файла используется процедурная модель.

Исходники для иконок крипов хранятся отдельно в `assets/creeps/`: `sentinel.glb` из model-1.7z и `marshal.glb` из model2.7z. Они не входят в список героев.

### Close meshes and motion data

Run Blender in background mode from this directory's repository root with
`blender -b --python-exit-code 1 -P scripts/maestro.py` (also sulfur, cobb, ren).
The .near.glb files share the standard models' skeleton or Ren's part names.
Hold Alt/Option with WASD to walk. Normal movement runs.

Hip and knee tracks are adapted from [CMU 07_01 and 09_01](https://github.com/una-dinosauria/cmu-mocap/tree/master/data),
BVH conversion by Bruce Hahne. See [usage and attribution](https://github.com/una-dinosauria/cmu-mocap/blob/master/READMEFIRST.txt).
The data used in this project was obtained from mocap.cs.cmu.edu.
The database was created with funding from NSF EIA-0196217.
Regenerate with `python3 scripts/capture.py DIR` using the two BVH files in DIR.
Strafing, water clearance, turns, jumps and combat use game-authored layers.
