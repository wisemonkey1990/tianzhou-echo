# 天轴回响 · Echoes of the Sky Axle

简体中文 | [English](README.en.md)

一款运行在浏览器里的原创开放世界动作冒险游戏，使用 Three.js 构建。它的世界（苍垣）、角色、剧情、服饰和界面均为原创。

## 特性
- 开放世界，可以攀爬、滑翔、游泳和翻滚探索，并通过解锁获得能力（织光手甲）。
- 试炼神殿、敌人、弓、可以进入房屋的村庄，以及可以打碎的物体。
- 元素：火会沿木头和干草蔓延，热气升成可以滑翔的上升气流；冰封住敌人（再打一下碎冰造成双倍伤害）；阵风推开松动的木箱并助长火势。
- 第二章「地脉之章」：研究地脉的砚秋，唤醒三处萤根，再在地脉暗层击败渊瞳（它睁眼时射眼睛，倒地时猛攻）。铁弦的支线（拿下两处营地，再击败岩冠巨像，它的王冠是弱点）和鸣姨的支线（在浮岛找回三块铃铛碎片）。两名同伴会跟随你并协助战斗：砾负责扔石头、按 G 冲撞（能击碎星籽岩石），翎用风斩击、按 G 升起上升气流。可在任务页切换同伴。
- 15 把武器，会磨损并损坏（初始之刃永不损坏），由敌人掉落或在浮岛宝箱中获得。可以把素材熔铸到武器上（雾傀角、雾晶、赤焰椒、霜莲、金叶草）来提升伤害、耐久或附加元素，也可以熔铸到箭矢上获得火焰、寒冰、雷电和疾风箭。
- 缀合：用织光手甲抓起松动的木板、木桩和木箱，在空中移动和旋转，再把它们粘合起来搭桥、搭台阶。
- 更广阔的世界，仅在你走近时按区域逐步构建：21 处试炼（新增压力板、可燃烧的路障与门闩、对决等类型）、西南海岸上空的云阙浮岛链、30 颗星籽（石堆、青苔石、岛屿间的圆环），以及设防营地——营地里的敌人会结队作战（一人发现会叫醒其余敌人，同时只有两人进攻，其余包抄游走），还有地脉暗层：通过裂隙进入的地下黑暗洞窟，唤醒萤根根须可以驱散黑暗。
- 昼夜循环、水面反射、后处理效果和卡通渲染。
- 天气以锋面移动并因地区而异：平原上的晴、多云、雨、雷暴和薄雾，霜脊山的降雪，赤砂原的扬沙，云层之上从不下雨。天空着色器里的云层会随天气变厚。雨水会扑灭火焰、阻止干草被点燃，让岩石变滑更难攀爬，风还能托着你滑翔。暴风雨中闪电会在你周围落下：地面的噼啪声会预警附近的落雷，落雷能伤到敌人，即使在雨中也可能点燃草地和木柴。
- 音乐随你所在的位置和正在发生的事变化（村庄、森林、湖泊、沙漠、山地、天空、地下、夜晚、雨、暴风雨、战斗和首领战），在曲目之间淡入淡出，并叠加雨声、风声、鸟鸣和虫鸣的环境音床。到达新区域时会有钟鸣提示。
- 五种颜色的地图标记（点按地图放置，再点按移除），会显示在罗盘上；可放大的地图视图；地图下方有天气预报；HUD 显示时间和天气；音乐和音效音量可分别调节，较慢的手机可以关闭天气特效。
- 手机触屏控制，支持横屏模式。

## 开发
需要 Node.js 20+。

```bash
npm install
npm run dev          # http://localhost:8123/index.html，热更新
npm run build        # 生产构建输出到 dist/（静态文件、相对路径）
npm run preview      # 在 http://localhost:8124 预览 dist/
npm test             # 单元测试 + lint + 冒烟测试 + 触屏测试 + 主剧情通关测试（使用已安装的 Chrome 或 Edge）
npm test -- --dist   # 同上，但针对生产构建运行
```

`tests/unit.mjs` 在纯 Node 环境里检查纯规则，不需要浏览器：元素状态（`src/sim/elements.js`）以及存档格式和 v1 → v2 迁移（`src/game/save-format.js`）。
`tests/lint.mjs` 会在局部变量遮蔽模块导入时失败（曾经有个局部 `const S` 抢占了共享状态读取 `S.x`，导致第一次攻击就卡死游戏）。
`tests/touch.mjs` 模拟手机（触屏按钮、旋转）和触屏笔记本（鼠标与触屏切换）。
`npm test` 会启动游戏，走一遍关键流程（新游戏、攻击与弓箭、试炼、菜单、烹饪），并把生成世界的指纹与 `tests/fingerprint.json` 对比。世界由一个带种子的随机序列构建，指纹变化意味着世界生成逻辑变了；如果这是有意改动，运行 `npm test -- --update` 并提交新的指纹。
`tests/story.mjs` 从新游戏一路打通主线到结局：与墨衡对话、通过四处试炼（中途刷新页面并从存档继续）、乘天风之柱的上升气流滑翔到天轴之冠、击败蚀心、播放结局，并检查通关后的存档可以加载。也可以单独运行：`node tests/story.mjs [--dist]`。
在 Pull Request 上，CI 还会构建 base 分支，对比每帧 GL 调用、draw call、着色器程序和 JS 压缩后大小（`tests/perf-compare.mjs`），明显增加会检查失败。
`node tests/screenshot.mjs [out.png]` 会保存一张主角跑过村庄的截图。

## 项目结构
```
index.html            页面、HUD 和菜单（标记与 CSS）
src/main.js           入口：按世界构建顺序导入所有模块，运行主循环
src/core/             util（带种子的随机、噪声、共享状态 S、延迟绑定调用 fn）、
                      renderer、state（玩家/任务/昼夜状态）、hud、particles、audio
src/sim/              不含 three.js 和 DOM 的纯游戏规则（elements；gear：武器、磨损、
                      熔铸；atlas：第二阶段世界数据；squad：营地小队战术；story：第三阶段任务、
                      首领和同伴；weather：锋面、气候、闪电和音乐片段），由 Node 单元测试覆盖
src/world/            terrain、sky、water、grass、colliders、things（所有物理对象的登记表）、
                      vegetation、structures（房屋）、breakables、points of interest、
                      updrafts、sky islands、shrines、props、physics、elemental（元素运行时）、
                      timber（用于缀合的散落木板和木桩）；zones（延迟构建）、frontier
                      （第二阶段试炼、浮岛链、裂隙、营地、星籽）和 darklayer（地脉暗层），
                      在 game/shrine-flow 之后加载
src/player/           player、input、camera、locomotion、animation
src/combat/           enemies、arrows、abilities（织光手甲）、boss 蚀心
src/game/             NPC、物品与烹饪、试炼流程、昼夜、save（v2 格式，加载时迁移 v1 存档）、
                      标题/剧情流程、quality、触摸控制；quests（第三阶段：新人物、支线任务、
                      岩冠巨像和渊瞳、同伴）以及 weather（第四阶段：雨、雪、沙、闪电、光照、
                      雾和音乐片段），这些模块最后加载
src/ui/               HUD 渲染、菜单、地图
src/render/           程序化模型、glTF 加载、蒙皮角色、村庄套件、后处理效果
vendor/               three.js r170 + addons、Rapier（打包副本）
public/assets/        glTF 模型（内嵌 buffer 的 JSON）
tests/                unit、lint、smoke、touch 和 story 测试；perf（含 CI 对比）、profile 和
                      screenshot 辅助脚本
```

模块按 `src/main.js` 中导入的顺序求值，这也正是世界构建的顺序。一个模块只能导入列表中位于它之前的模块。当较早的模块需要调用较晚的模块时，由较晚的模块把函数注册到 `fn` 上（见 `src/core/util.js`），调用方使用 `fn.name(...)`。多个模块写入的值统一放在 `S` 上。

3D 资源以 glTF JSON 加内嵌 buffer 的形式发布（`public/assets/*.json`），这样即使托管环境不会提供 `.glb` 文件也能正常加载。

## 制作名单
见 [public/CREDITS.txt](public/CREDITS.txt)：
- 角色骨骼、动画和村庄套件：Quaternius（CC0）。
- 渲染：three.js（MIT）。
- 物理：Rapier（Apache-2.0）。

## 部署

线上地址：https://tianzhou.lightos.wiki/ ，部署在 Cloudflare，是一个只有静态资源的 Worker `tianzhou`，配置在 `cloudflare.config.ts`。

```
npm run build
npx cf deploy ./dist --force
```

缓存头写在 `public/_headers`：`js/` 缓存一年 immutable，其余文件每次回源校验。
部署后验收手机按钮：`node tests/touch.mjs --url=https://tianzhou.lightos.wiki/ --gpu`。

旧地址 https://43.143.236.182/tianzhou/ 已于 2026-12-16 下线，现在 301 跳到新域名。存档放在浏览器的 localStorage 里，按域名隔离，旧地址上的进度不会自动带过来。
