# CremaFlow · 映杯与鎏金

**为 Decent Espresso 的 Decaid 平板设计的横屏咖啡工作台。** 从选豆、调整方案到萃取复盘，CremaFlow 把同一杯咖啡的准备、制作和记录连在一起。支持简体中文、繁體中文和 English，无需登录即可使用本地功能。

[下载 v1.5.14 安装包](https://github.com/ajkwok322/CremaFlow/releases/download/v1.5.14/cremaflow-1.5.14.zip) · [安装与更新](#安装与更新) · [功能入口](docs/入口速查.md) · [回归记录](docs/回归记录-v1.5.14.md) · [发布说明](https://github.com/ajkwok322/CremaFlow/releases/tag/v1.5.14)

## v1.5.14 · 在同一屏看出杯和曲线

萃取结束后，左侧保留出杯画面和整杯结果，右侧显示压力、进水和液重。点杯图上方的 **本杯分析**，可以查看建议、记录口味和设定参考线。切换左侧内容时，曲线保持原有大小。

- **找关键时刻**　点「初滴」或「峰值压力」，游标会跳到对应的采样点。沿曲线拖动可以查看当时的读数和阶段。左下角的时长、粉液比和出液量始终显示整杯结果。
- **看更多参数**　点右上角「全部曲线」查看杯流、水温、目标与偏差。阻力曲线和参考线仍可在第二栏单独开关。点「主要曲线」回到精简视图。
- **继续做下一杯**　底栏保留六个常用按键。出品单里有拿铁或美式时，点「下一步」可以带入打奶或热水预设。
- **查看以前的记录**　打开「历史记录 → 萃取」，选一杯后展开「本杯分析」。历史页仍支持对比两杯。

以下八张图来自 v1.5.14 正式安装包的离线演示。点击可查看原图。

| 出杯画面与主要曲线 | 本杯分析与初滴定位 |
| --- | --- |
| ![出杯结果与主要曲线](docs/images/v1.5.14/recap.png) | ![切换左侧分析并定位初滴](docs/images/v1.5.14/analysis.png) |
| **复盘时展开全部曲线** | **在历史记录中回看初滴** |
| ![全部曲线和目标偏差](docs/images/v1.5.14/curves.png) | ![历史记录与初滴定位](docs/images/v1.5.14/history.png) |
| **映杯 · 日间萃取** | **鎏金 · 夜间萃取** |
| ![日间液柱与实时曲线](docs/images/v1.5.14/brew.png) | ![夜间液柱与实时曲线](docs/images/v1.5.14/night.png) |
| **蒸汽打奶** | **定量热水** |
| ![蒸汽打奶进度](docs/images/v1.5.14/steam.png) | ![热水目标与剩余量](docs/images/v1.5.14/water.png) |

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
3. 在 **方案库 → 我的方案** 点击副本，核对顶栏名称和阶段参数后再启动。换平板后若没有该分类，可在「全部」刷新并搜索名称。

分享方案请导出 JSON，上传实际出品请到历史记录选择对应的一杯。

**验证范围**　87 项自动化测试通过。正式安装包在桌面 Chrome 中完成 94 个方案各两轮模拟、486 次曲线取样、648 次分析定位与 384 组布局检查。真机控制、平板帧率与真实云端上传仍需上机验证。[查看方法和限制](docs/回归记录-v1.5.14.md)。

## 操作提示

- 萃取、蒸汽和热水操作页共用底栏。前三键仅切换模式，第四、第五键为冲洗和去皮，右侧为当前模式的启动或停止。机身控制开启时按机身按键启动。首页休眠和唤醒入口仅保留在顶栏。

- 首页第二栏直接进入 Decaid 方案库和快捷调节。语言按钮显示当前语言，点按循环切换。
- 长按休眠键 0.8 秒发送休眠指令，提前松开或滑出可取消。休眠后单击唤醒会启动预热。
- 首页首次待机显示 0.0 g，萃取中显示当前出液，返回首页后保留本次会话上一杯的出液值。目标出液在配方栏调节。

- 蒸汽和热水在底栏切换，进度在其上方。快捷调节 → 常用 → 机身冲洗时长可选 3、5、7 秒，默认 5 秒。设置的是机身冲洗时长，实际出水时间可能较短。与机身设置不同会先要求确认，确认后仅修改机身设置，需再次操作才能启动。

## 安装与更新

1. 在 Decaid 的 **Skins → ⚙ → Install skin → GitHub Release** 中填写仓库名 `ajkwok322/CremaFlow`。Asset 留空，选择安装。
2. 也可以下载 [cremaflow-1.5.14.zip](https://github.com/ajkwok322/CremaFlow/releases/download/v1.5.14/cremaflow-1.5.14.zip)，在 **ZIP file** 中直接导入，保留压缩格式。源码归档用于开发，请勿作为皮肤导入。
3. 启用 **映杯 · 鎏金**。首次使用建议先在设置的「演示与关于」中试用。实机启动取决于 Decaid 和机身按键配置，启动方式未知时不会下发启动命令。
4. 升级前可从设置导出工作台快照。演示方案副本存放在当前浏览器本地，清除数据或迁移设备前请另行导出重要方案。

如需回退，在 **ZIP file** 中导入 [v1.5.13 安装包](https://github.com/ajkwok322/CremaFlow/releases/download/v1.5.13/cremaflow-1.5.13.zip)。[v1.5.13 截图与说明](https://github.com/ajkwok322/CremaFlow/tree/v1.5.13) 和 [回归记录](docs/回归记录-v1.5.13.md) 已保留。

更早的版本也可下载 [v1.4.5 原安装包](https://github.com/ajkwok322/CremaFlow/releases/download/v1.4.5/cremaflow-1.4.5.zip)。[旧版截图与说明](https://github.com/ajkwok322/CremaFlow/tree/v1.4.5) 和 [旧版测试记录](docs/回归记录-v1.4.5.md) 仍可查看。

## 版本对应

| Git 标签 | 皮肤版本 | 安装包 | 主要变化 |
| --- | --- | --- | --- |
| [v1.5.14](https://github.com/ajkwok322/CremaFlow/tree/v1.5.14) | 1.5.14 | cremaflow-1.5.14.zip | 左侧切换出杯和分析、主要与全部曲线、短屏阶段回放 |
| [v1.5.13](https://github.com/ajkwok322/CremaFlow/tree/v1.5.13) | 1.5.13 | cremaflow-1.5.13.zip | 高清动画、杯流联动、本杯分析、曲线定位、短屏复盘 |
| [v1.4.5](https://github.com/ajkwok322/CremaFlow/tree/v1.4.5) | 1.4.5 | cremaflow-1.4.5.zip | 曲线草稿、撤销、我的方案、方案回读修复、简化蒸汽与热水页 |
| [v1.4.4](https://github.com/ajkwok322/CremaFlow/tree/v1.4.4) | 1.4.4 | cremaflow-1.4.4.zip | 三模式固定底栏、统一停止键和小屏复盘优化 |
| [v1.4.3](https://github.com/ajkwok322/CremaFlow/tree/v1.4.3) | 1.4.3 | cremaflow-1.4.3.zip | 统一蒸汽和热水底栏，可选冲洗时长 |
| [v1.4.2](https://github.com/ajkwok322/CremaFlow/tree/v1.4.2) | 1.4.2 | cremaflow-1.4.2.zip | 修复历史刷新干扰配方同步，新增首页方案库、上杯出液、长按休眠和三语导航 |
| [v1.4.1](https://github.com/ajkwok322/CremaFlow/tree/v1.4.1) | 1.4.1 | cremaflow-1.4.1.zip | 放大快捷控制入口、同步提示面板内显示、休眠时只读同步、Decent 自动续期 |
| [v1.4.0](https://github.com/ajkwok322/CremaFlow/tree/v1.4.0) | 1.4.0 | cremaflow-1.4.0.zip | E2 快捷面板、配方锁持久化、演示方案与设备状态、外部启动时收起弹窗、当前杯记录匹配、OAuth2 |
| [v1.3.3](https://github.com/ajkwok322/CremaFlow/releases/tag/v1.3.3) | 1.3.3 | cremaflow-1.3.3.zip | 历史发行版，采用旧登录流程 |

自 v1.4.0 起，标签中的 `skin/` 文件原样放在安装包根目录，另含仓库的 `LICENSE`。没有混淆、压缩改写或代码合并。源码附件 `CremaFlow-1.5.14-source.tar.gz` 还包括构建脚本、测试和独立部署的回调页。

## 本地构建与验证

使用 Node.js 22.16+、npm、Info-ZIP 的 zip 和 unzip。在 macOS 或 Linux 上运行以下命令。

```sh
git clone --branch v1.5.14 --depth 1 https://github.com/ajkwok322/CremaFlow.git
cd CremaFlow
npm ci
npm test
npm run build
cd dist
shasum -a 256 -c cremaflow-1.5.14.zip.sha256
```

构建脚本检查版本和资源引用，并把压缩包中的每个文件与源码逐字节比较。核对下载文件时，将安装包及其同名 .sha256 放在同一目录执行最后一行。测试使用模拟数据，不能代替真机验收。

## Decent 云端登录

Decent 已确认注册 `cremaflow`。授权页已返回 HTTP 200，令牌接口也已返回跨域访问所需的 CORS 响应头。这两项检查没有覆盖真实账号登录、续期和上传的完整流程。本地功能无需登录。

在快捷面板选择「云端同步」，或打开设置中的「演示与关于」，点击「使用 Decent 账号登录」。等待授权时按钮显示「等待 Decent 登录…」。只在 `decentespresso.com` 输入密码。连接后可从复盘页和历史页手动上传曲线。开启自动上传后，仅真机模式正常完成的萃取会自动上传。

- **授权**　皮肤使用 [OAuth2 Authorization Code + PKCE](https://decentespresso.com/support/api/#oauth2) 的 S256 方法和随机 state。回调页只向完成握手的原窗口发送一次性授权结果。皮肤核对来源、窗口和 state 后交换令牌，通过 Bearer 认证访问云端。
- **续期**　访问令牌通常有效 1 小时，以服务器返回的有效期为准。皮肤运行时会提前约 5 分钟尝试续期。刷新令牌只能使用一次，每次续期都会保存新的一对令牌。旧版登录若没有刷新令牌，到期后需重新登录。若刷新授权失效，也请重新登录。
- **本机存储与退出**　访问令牌和刷新令牌保存在当前浏览器的本地存储中。同源脚本可以读取这些数据，请只在可信设备和环境中登录。清除站点数据或更换浏览器后需重新登录。共用设备上请主动退出。退出时会清除本地凭据，并尝试向 Decent 发送退出和撤销请求。离线或请求失败时，服务端令牌仍可能有效。

主界面的「同步」用于读取机器状态。真机已连接、状态数据仍新鲜且没有正在执行的操作时，休眠中也可只读同步，不会唤醒机器或上传曲线。

部署要求包括支持 Web Crypto 的安全上下文（HTTPS 或 localhost）、弹窗与 window.opener、允许跨域读取令牌响应的服务端配置。客户端标识为 `cremaflow`，固定回调地址为 [https://ajkwok322.github.io/CremaFlow/callback.html](https://ajkwok322.github.io/CremaFlow/callback.html)。该页面由 gh-pages 分支提供，对应仓库根目录的 [callback.html](callback.html)。自行部署时请向 Decent 申请自己的客户端与精确回调地址，并同步更新 [OAuth 配置](skin/js/decent-cloud.js)。

## 许可证

Copyright © 2026 AJ. 本版本采用 [GNU General Public License v3.0 或更新版本](LICENSE)（GPL-3.0-or-later）。欢迎按许可证条款使用、修改和分发。
