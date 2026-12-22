# CremaFlow · 映杯与鎏金

**为 Decent Espresso 的 Decaid 平板设计的横屏咖啡工作台。** 从选豆、调整方案到萃取复盘，CremaFlow 把同一杯咖啡的准备、制作和记录连在一起。支持简体中文、繁體中文和 English，无需登录即可使用本地功能。

[下载 v1.6.1 安装包](https://github.com/ajkwok322/CremaFlow/releases/download/v1.6.1/cremaflow-1.6.1.zip) · [安装与更新](#安装与更新) · [功能入口](docs/入口速查.md) · [回归记录](docs/回归记录-v1.6.0.md) · [发布说明](https://github.com/ajkwok322/CremaFlow/releases/tag/v1.6.1)

## v1.6.0 · 全屏萃取与快捷调节

**点萃取中的杯子放大画面。** 液柱和杯子沿屏幕中线排列。左上角显示方案和咖啡豆，底部集中显示配方、时间、重量、压力、进水流速、杯流和水温。点「退出大屏」或右上角的关闭键可回到曲线页，萃取仍会继续。要结束萃取，请点右下角的「停止」。

![全屏萃取中的液柱、杯子和底部数据栏](docs/images/v1.6.0/fullscreen.png)

**待机时，点第二栏的「快捷调节」。** 面板正文使用不透明底色，后方的数字与曲线不会透进来。支持折射效果的浏览器仍在边缘显示玻璃效果。日间和夜间都可以切换常用、设备和更多三个分页。

![快捷控制中心的配方、主题、语言和提示音调节](docs/images/v1.6.0/quick.png)

## 从选方案到复盘

**待机时，点曲线左上角的方案名查看详情。** 想换方案，点第二栏的「方案库」或「常用方案」。长名称只占一行，点开可读全名。左下方并排显示时长、粉液比和出液量。

**萃取时，方案名移到杯子下方。** 点名称可原地展开或收起全名，停止键始终保留。右侧默认显示压力、进水和液重，点「全部曲线」可展开更多读数，切换时采样继续。

萃取结束后，左侧保留出杯画面和整杯结果，右侧显示压力、进水和液重。点杯图上方的 **本杯分析**，可以查看建议、记录口味和设定参考线。切换左侧内容时，曲线保持原有大小。

- **找关键时刻**　点「初滴」或「峰值压力」，游标会跳到对应的采样点。沿曲线拖动可以查看当时的读数和阶段。左下角的时长、粉液比和出液量始终显示整杯结果。
- **看更多参数**　点右上角「全部曲线」查看杯流、水温、目标与偏差。阻力曲线和参考线仍可在第二栏单独开关。点「主要曲线」回到精简视图。
- **继续做下一杯**　底栏保留六个常用按键。出品单里有拿铁或美式时，点「下一步」可以带入打奶或热水预设。
- **查看以前的记录**　打开「历史记录 → 萃取」，选一杯后展开「本杯分析」。历史页仍支持对比两杯。

本页十一张图均来自 v1.6.0 正式安装包的离线演示。点击可查看原图。

![待机页的自适应 v3 方案入口、计划曲线与分段参数](docs/images/v1.6.0/ready.png)

| 出杯画面与主要曲线 | 本杯分析与初滴定位 |
| --- | --- |
| ![出杯结果与主要曲线](docs/images/v1.6.0/recap.png) | ![切换左侧分析并定位初滴](docs/images/v1.6.0/analysis.png) |
| **复盘时展开全部曲线** | **在历史记录中回看初滴** |
| ![全部曲线和目标偏差](docs/images/v1.6.0/curves.png) | ![历史记录与初滴定位](docs/images/v1.6.0/history.png) |
| **映杯 · 日间萃取** | **鎏金 · 夜间萃取** |
| ![日间液柱与实时曲线](docs/images/v1.6.0/brew.png) | ![夜间液柱与实时曲线](docs/images/v1.6.0/night.png) |
| **蒸汽打奶** | **定量热水** |
| ![蒸汽打奶进度](docs/images/v1.6.0/steam.png) | ![热水目标与剩余量](docs/images/v1.6.0/water.png) |

## 从选豆到复盘

| 想做什么 | 从哪里开始 |
| --- | --- |
| 准备一杯 | 在豆仓选豆、查看库存和专属配方。连续制作多杯时，用出品单安排顺序。 |
| 调整方案 | 进入 Decaid 方案库，搜索、收藏或导入 JSON。在首页调粉量、目标出液与温度，按阶段编辑压力、流速和时间。 |
| 观察萃取 | 日夜主题下都能看出液动画、实时压力、水温、流速与杯重。打开萃取参考线，对比这杯和上一条参考曲线。 |
| 打奶与出水 | 用固定底栏切换蒸汽、热水，选择预设或微调参数。冲洗与去皮也在底栏。 |
| 复盘与分享 | 拖动曲线回看时间点，记录风味、评分和笔记，设为参考线、导出图片或上传萃取记录。 |

## 把调好的曲线留给下一杯

1. 在 **萃取 → 编辑曲线** 上下拖圆点调压力或流速，左右拖分隔线调前段时长。草稿可撤销，离开页面前请先保存。
2. 点 **另存 / 导出 → 另存为新方案**，为副本命名。原方案保留。连接时保存至 Decaid 本地，离线演示时保存在演示环境。
3. 在 **方案库 → 我的方案** 点击副本，核对曲线左上角的名称和阶段参数后再启动。换平板后若没有该分类，可在「全部」刷新并搜索名称。

分享方案请导出 JSON，上传实际出品请到历史记录选择对应的一杯。

**验证范围**　93 项自动化测试通过。桌面 Chrome 加载安装包完成两轮全量回归，94 个内置方案各跑四次，共 972 次复盘曲线取样、1,296 次初滴与峰值定位、1,824 组页面检查。真机控制、平板触摸响应和真实云端上传仍需实机验证。[方法与完整结果](docs/回归记录-v1.6.0.md)

## 操作提示

- 萃取、蒸汽和热水操作页共用底栏。前三键仅切换模式，第四、第五键为冲洗和去皮，右侧为当前模式的启动或停止。机身控制开启时按机身按键启动。首页休眠和唤醒入口仅保留在顶栏。

- 首页第二栏直接进入 Decaid 方案库和快捷调节。语言按钮显示当前语言，点按循环切换。
- 长按休眠键 0.8 秒发送休眠指令，提前松开或滑出可取消。休眠后单击唤醒会启动预热。
- 首页首次待机显示 0.0 g，萃取中显示当前出液，返回首页后保留本次会话上一杯的出液值。目标出液在配方栏调节。

- 蒸汽和热水在底栏切换，进度在其上方。快捷调节 → 常用 → 机身冲洗时长可选 3、5、7 秒，默认 5 秒。设置的是机身冲洗时长，实际出水时间可能较短。与机身设置不同会先要求确认，确认后仅修改机身设置，需再次操作才能启动。

## 安装与更新

1. 在 Decaid 的 **Skins → ⚙ → Install skin → GitHub Release** 中填写仓库名 `ajkwok322/CremaFlow`。Asset 留空，选择安装。
2. 也可以下载 [cremaflow-1.6.1.zip](https://github.com/ajkwok322/CremaFlow/releases/download/v1.6.1/cremaflow-1.6.1.zip)，在 **ZIP file** 中直接导入，保留压缩格式。源码归档用于开发，请勿作为皮肤导入。
3. 启用 **映杯 · 鎏金**。首次使用建议先在设置的「演示与关于」中试用。实机启动取决于 Decaid 和机身按键配置，启动方式未知时不会下发启动命令。
4. 升级前可从设置导出工作台快照。演示方案副本存放在当前浏览器本地，清除数据或迁移设备前请另行导出重要方案。

如需回退，在 **ZIP file** 中导入 [v1.5.18 安装包](https://github.com/ajkwok322/CremaFlow/releases/download/v1.5.18/cremaflow-1.5.18.zip)。[v1.5.18 截图与说明](https://github.com/ajkwok322/CremaFlow/tree/v1.5.18) 和 [回归记录](docs/回归记录-v1.5.18.md) 已保留。

更早的版本也可下载 [v1.4.5 原安装包](https://github.com/ajkwok322/CremaFlow/releases/download/v1.4.5/cremaflow-1.4.5.zip)。[旧版截图与说明](https://github.com/ajkwok322/CremaFlow/tree/v1.4.5) 和 [旧版测试记录](docs/回归记录-v1.4.5.md) 仍可查看。

## 版本对应

| Git 标签 | 皮肤版本 | 安装包 | 主要变化 |
| --- | --- | --- | --- |
| [v1.6.1](https://github.com/ajkwok322/CremaFlow/tree/v1.6.1) | 1.6.1 | cremaflow-1.6.1.zip | 移除皮肤独立 OAuth 与令牌存储，改用 Decaid 只读账号代理与 Shot Uploader 插件，升级自动清除旧凭据 |
| [v1.6.0](https://github.com/ajkwok322/CremaFlow/tree/v1.6.0) | 1.6.0 | cremaflow-1.6.0.zip | 全屏液柱居中、底部实时参数栏、快捷面板正文遮挡 |
| [v1.5.18](https://github.com/ajkwok322/CremaFlow/tree/v1.5.18) | 1.5.18 | cremaflow-1.5.18.zip | 提示音空闲预备、玻璃滑块、放大萃取动画和底部读数 |
| [v1.5.15](https://github.com/ajkwok322/CremaFlow/tree/v1.5.15) | 1.5.15 | cremaflow-1.5.15.zip | 方案名直达详情、待机大曲线、实时曲线切换、短屏适配 |
| [v1.5.14](https://github.com/ajkwok322/CremaFlow/tree/v1.5.14) | 1.5.14 | cremaflow-1.5.14.zip | 左侧切换出杯和分析、主要与全部曲线、短屏阶段回放 |
| [v1.5.13](https://github.com/ajkwok322/CremaFlow/tree/v1.5.13) | 1.5.13 | cremaflow-1.5.13.zip | 高清动画、杯流联动、本杯分析、曲线定位、短屏复盘 |
| [v1.4.5](https://github.com/ajkwok322/CremaFlow/tree/v1.4.5) | 1.4.5 | cremaflow-1.4.5.zip | 曲线草稿、撤销、我的方案、方案回读修复、简化蒸汽与热水页 |
| [v1.4.4](https://github.com/ajkwok322/CremaFlow/tree/v1.4.4) | 1.4.4 | cremaflow-1.4.4.zip | 三模式固定底栏、统一停止键和小屏复盘优化 |
| [v1.4.3](https://github.com/ajkwok322/CremaFlow/tree/v1.4.3) | 1.4.3 | cremaflow-1.4.3.zip | 统一蒸汽和热水底栏，可选冲洗时长 |
| [v1.4.2](https://github.com/ajkwok322/CremaFlow/tree/v1.4.2) | 1.4.2 | cremaflow-1.4.2.zip | 修复历史刷新干扰配方同步，新增首页方案库、上杯出液、长按休眠和三语导航 |
| [v1.4.1](https://github.com/ajkwok322/CremaFlow/tree/v1.4.1) | 1.4.1 | cremaflow-1.4.1.zip | 放大快捷控制入口、同步提示面板内显示、休眠时只读同步、Decent 自动续期 |
| [v1.4.0](https://github.com/ajkwok322/CremaFlow/tree/v1.4.0) | 1.4.0 | cremaflow-1.4.0.zip | E2 快捷面板、配方锁持久化、演示方案与设备状态、外部启动时收起弹窗、当前杯记录匹配、OAuth2 |
| [v1.3.3](https://github.com/ajkwok322/CremaFlow/releases/tag/v1.3.3) | 1.3.3 | cremaflow-1.3.3.zip | 历史发行版，采用旧登录流程 |

自 v1.4.0 起，标签中的 `skin/` 文件原样放在安装包根目录，另含仓库的 `LICENSE`。没有混淆、压缩改写或代码合并。源码附件 `CremaFlow-1.6.1-source.tar.gz` 还包括构建脚本与测试。

## 本地构建与验证

使用 Node.js 22.16+、npm、Info-ZIP 的 zip 和 unzip。在 macOS 或 Linux 上运行以下命令。

```sh
git clone --branch v1.6.1 --depth 1 https://github.com/ajkwok322/CremaFlow.git
cd CremaFlow
npm ci
npm test
npm run build
cd dist
shasum -a 256 -c cremaflow-1.6.1.zip.sha256
```

构建脚本检查版本和资源引用，并把压缩包中的每个文件与源码逐字节比较。核对下载文件时，将安装包及其同名 .sha256 放在同一目录执行最后一行。测试使用模拟数据，不能代替真机验收。

## Decent 账号与 Shot Uploader 集成

CremaFlow 不再内置独立 OAuth 登录流程，也不在浏览器存储中保存任何 Decent 访问令牌或刷新令牌。升级到 1.6.1 后会自动清除旧版保存的 `cremaflow.decentCloud.v1` 凭据数据。本地功能（演示、冲煮、方案、历史分析、分享卡片与快照备份）均无需登录即可使用。

- **账号状态与只读代理**　皮肤仅通过 Decaid 的 `GET /api/v1/account/decent` 检查账号是否关联。如需读取 `decentespresso.com` 账号信息，仅在用户主动点击「通过只读代理核验账号」时，携带 Decaid 注入的内存只读令牌（`window.__REA_PROXY_TOKEN__` / `meta[name="reaprime-proxy-token"]`）发起 `GET /api/v1/account/proxy/support/api/account`，并遵循 Decaid 原生授权弹窗。账号未关联、未授权或不可用时，保持本地功能正常工作，并引导用户在 Decaid 的 **Decent Account** 设置中管理登录。
- **曲线上传与自动同步**　完全交由 Decaid 的 **Decent shot upload** 插件（`shot-upload.reaplugin`）负责，遵守其设置与授权：
  - 皮肤通过 `GET /api/v1/plugins/shot-upload.reaplugin/status` 只读展示插件状态、自动上传开关、未关联序列号暂停与认证暂停提示，并提供最近上传记录页面链接。
  - 在真机模式下，仅对最新一杯且尚未上传的记录启用 `POST /api/v1/plugins/shot-upload.reaplugin/upload`。
  - **暂未支持并保持禁用的工作流**（不申请更宽的代理权限，也不回退到直接认证）：指定任意历史记录 ID 手动上传、从皮肤手动重传/替换已上传记录、以及在皮肤内切换自动上传开关（请在 Decaid 插件设置中管理）。

主界面的「同步」用于读取机器状态。真机已连接、状态数据仍新鲜且没有正在执行的操作时，休眠中也可只读同步，不会唤醒机器或上传曲线。

## 许可证

Copyright © 2026 AJ. 本版本采用 [GNU General Public License v3.0 或更新版本](LICENSE)（GPL-3.0-or-later）。欢迎按许可证条款使用、修改和分发。
