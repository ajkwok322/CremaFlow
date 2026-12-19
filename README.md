# CremaFlow · 映杯与鎏金

CremaFlow 是为 Decent Espresso 的 Decaid 控制软件设计的横屏皮肤。可以在日间和夜间主题下查看萃取压力、温度、流量与杯重，管理咖啡豆和出品单，编辑分段方案，复盘历史曲线。演示模式可在没有咖啡机时体验萃取、蒸汽和热水。

[下载 v1.4.0](https://github.com/ajkwok322/CremaFlow/releases/tag/v1.4.0) · [皮肤源码](skin/) · [开源许可证](LICENSE)

| 日间 · CremaGlass | 夜间 · NakedFlow |
| --- | --- |
| ![日间界面](docs/images/cremaglass-pro.jpg) | ![夜间界面](docs/images/nakedflow-pro.jpg) |

## 安装与更新

1. 在 Decaid 的 **Skins → ⚙ → Install skin → GitHub Release** 中填写仓库名 `ajkwok322/CremaFlow`。Asset 留空，选择安装。
2. 也可以下载 [cremaflow-1.4.0.zip](https://github.com/ajkwok322/CremaFlow/releases/download/v1.4.0/cremaflow-1.4.0.zip)，在 **ZIP file** 中直接导入，保留压缩格式。源码归档用于开发，请勿作为皮肤导入。
3. 启用 **映杯 · 鎏金**。首次使用建议先在设置的「演示与关于」中试用。实机启动取决于 Decaid 和机身按键配置，启动方式未知时不会下发启动命令。
4. 升级前可从设置导出工作台快照。演示方案副本存放在当前浏览器本地，清除数据或迁移设备前请另行导出重要方案。

## 版本对应

| Git 标签 | 皮肤版本 | 安装包 | 主要变化 |
| --- | --- | --- | --- |
| [v1.4.0](https://github.com/ajkwok322/CremaFlow/tree/v1.4.0) | 1.4.0 | cremaflow-1.4.0.zip | E2 快捷面板、配方锁持久化、演示方案与设备状态、外部启动时收起弹窗、当前杯记录匹配、OAuth2 |
| [v1.3.3](https://github.com/ajkwok322/CremaFlow/releases/tag/v1.3.3) | 1.3.3 | cremaflow-1.3.3.zip | 历史发行版，采用旧登录流程 |

自 v1.4.0 起，标签中的 `skin/` 文件原样放在安装包根目录，另含仓库的 `LICENSE`。没有混淆、压缩改写或代码合并。源码附件 `CremaFlow-1.4.0-source.tar.gz` 还包括构建脚本、测试和独立部署的回调页。

## 本地构建与验证

使用 Node.js 22.16+、npm、Info-ZIP 的 zip 和 unzip。在 macOS 或 Linux 上运行以下命令。

```sh
git clone --branch v1.4.0 --depth 1 https://github.com/ajkwok322/CremaFlow.git
cd CremaFlow
npm ci
npm test
npm run build
cd dist
shasum -a 256 -c cremaflow-1.4.0.zip.sha256
```

构建脚本检查版本和资源引用，并把压缩包中的每个文件与源码逐字节比较。核对下载文件时，将安装包及其同名 .sha256 放在同一目录执行最后一行。测试使用模拟数据，不能代替真机验收。

## Decent 云端登录

**发布时云端登录尚待 Decent 确认注册和浏览器跨域支持。** 本地功能可独立使用。不要在皮肤里输入 Decent 密码。

在「演示与关于」点击登录后，浏览器会打开 Decent 官网。皮肤通过 [OAuth2 Authorization Code + PKCE](https://decentespresso.com/support/api/#oauth2) 使用 S256 和随机 state。回调页仅向完成握手的原窗口发送一次性授权结果。皮肤核对来源、窗口和 state 后交换令牌，通过 Bearer 认证读取账号和上传萃取记录。失效后需要重新授权。令牌保存在当前浏览器本地，退出登录会清除本地凭据。仅在希望同步记录时开启自动上传。

部署要求包括支持 Web Crypto 的安全上下文（HTTPS 或 localhost）、弹窗与 window.opener、允许跨域读取令牌响应的服务端配置。客户端标识为 `cremaflow`，固定回调地址为 [https://ajkwok322.github.io/CremaFlow/callback.html](https://ajkwok322.github.io/CremaFlow/callback.html)。该页面由 gh-pages 分支提供，对应仓库根目录的 [callback.html](callback.html)。自行部署时请向 Decent 申请自己的客户端与精确回调地址，并同步更新 [OAuth 配置](skin/js/decent-cloud.js)。

## 许可证

Copyright © 2026 AJ. 本版本采用 [GNU General Public License v3.0 或更新版本](LICENSE)（GPL-3.0-or-later）。欢迎按许可证条款使用、修改和分发。
