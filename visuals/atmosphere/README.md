# Atmosphere Engine 2.0 — Technical Overview

Вторая итерация атмосферного рендеринга для **Cursed Apple** (WebGL 1, линейный HDR-конвейер, без сторонних библиотек).

## Реализованные технологии

| Технология | Модуль | Реализация |
| --- | --- | --- |
| **Readable Scene Depth** | `postprocess.js`, `depth-utils.js` | `WEBGL_depth_texture` (`UNSIGNED_INT`) + отдельный `colorOnlyFbo` для чтения глубины без WebGL feedback loop; автоматический fallback на `DEPTH_COMPONENT16` Renderbuffer. |
| **Ray-Marched Volumetric Fog** | `volumetric-fog.js`, `atmospheric-scattering.js` | Полноценный GLSL Ray Marching (6 / 12 / 24 шага в 1/4 или 1/2 разрешения), восстановление мировой позиции из `uSceneDepth`, экспоненциальный Height-based Fog, 3D fBM шум по ветру, сэмплирование `MoonShadows`, Henyey–Greenstein Phase, Beer–Lambert Law, Blue Noise Dithering, 4-tap Depth-Aware Bilateral Upsample. |
| **God Rays** | `god-rays.js` | Screen-space радиальный маршинг (16 / 32 шага) с окклюзией по `uSceneDepth` для луны, грозовых вспышек и мистического ядра босса. |
| **Local Fog Volumes** | `fog-volumes.js` | До 16 сферических и прямоугольных (SDF) локальных зон тумана с плавными границами, шумом и влиянием ветра (`addFogVolume`, `updateFogVolume`, `removeFogVolume`). |
| **Temporal Reprojection** | `temporal-filter.js` | Ping-pong FBO репроекция прошлого кадра по `prevVP` с проверкой границ и 4-соседним AABB-клампингом для подавления гостинга и шума дитеринга. |
| **Soft Particles & Smoke Lighting** | `soft-particles.js`, `particles.js` | Мягкое затухание пересечения частиц с геометрией по `uSceneDepth` + освещение дыма/пара 8 ближайшими динамическими точечными источниками света. |
| **Dynamic Weather 2.0** | `weather.js`, `atmosphere-manager.js` | Приближение грозы, плавная смена направления ветра, микро-события (`squall`, `fog_bank`, `clearing`), замедленное высыхание, 5 уникальных профилей районов. |

## Масштабирование качества

| Параметр | Low | Medium | High | Ultra |
| --- | --- | --- | --- | --- |
| Ray Marching | Выкл. (имитация) | 6 шагов | 12 шагов | 24 шага |
| Разрешение тумана | — | 1/4 | 1/2 | 1/2 |
| God Rays | Выкл. | 16 шагов | 32 шага | 32 шага |
| Soft Particles | Выкл. | Вкл. | Вкл. | Вкл. |
| Local Fog Volumes | 2 | 4 | 8 | 16 |
| Temporal Reprojection | Выкл. | Выкл. | Опционально | Вкл. |
| Доп. Draw Calls (типовые) | 3 | 6 | 6 | 7 |
