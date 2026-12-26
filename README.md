# RK K99 Studio

[![License: MIT](https://img.shields.io/badge/License-MIT-green.svg)](LICENSE)
![Version](https://img.shields.io/badge/version-1.14.0-orange.svg)
![Platform](https://img.shields.io/badge/platform-Windows%2010%20%7C%2011-blue.svg)
![Frontend](https://img.shields.io/badge/frontend-Vanilla%20JS-yellow.svg)

**RK K99 Studio**（「键盘软件」）是一个本地优先、开源的 **RK K99 键盘配置中心**。它把键盘灯效、灯箱灯效、逐键改色、按键映射、宏、性能设置和配置管理整合到一个现代的本地 Web 界面中，所有数据保存在你自己的电脑上，不依赖云端账号。

> 本项目是独立的第三方开源实现，与 RK（Royal Kludge）官方没有任何隶属或授权关系。原厂驱动、原厂软件及其数据文件均不包含在本仓库中。

![首页预览](docs/screenshots/ui-1140-home.png)

## 功能特性

- **本地 Web 控制台**：Python 标准库 HTTP 服务 + 无框架原生前端，默认只监听 `127.0.0.1:52799`，不向任何远程服务器上传数据。
- **K99 专属 101 键预览**：首页按 RK K99 真实布局渲染 101 个键帽，支持物理键盘按下与鼠标点击键帽按压反馈、最近按键预览，并实时同步当前灯效。
- **键盘灯效**：26 种灯效模式，支持速度、亮度、方向、混色、单色与逐键颜色自定义，卡片实时预览动画。
- **灯箱灯效**：12 种独立灯箱模式，配合 Canvas 3D 预览场景（3 点钟方向轻微仰角机位、墙面光幕反射），不同模式一一对应不同光效。
- **逐键改色与配置库**：每一套配置独立保存、可随时切回、支持导入导出；每次写入键盘前自动备份当前状态。
- **按键映射与 Fn 层**：可视化改键、Fn 层配置、宏管理与极光联动。
- **性能设置**：回报率、锁定键、Fn 层等性能相关开关与参数。
- **按键测试**：实时显示按下/抬起的按键、响应与锁定状态。
- **界面体验**：浅色 / 深色 / 跟随系统主题；首页与主要标题带逐字解密文字效果；支持独立应用窗口（Edge `--app`）与普通浏览器标签页模式；关闭最后一个页面后后台服务自动退出（可在设置中关闭）。
- **隐私友好**：没有遥测、没有账号体系、没有广告，所有配置、预设、备份和日志都在本地 `data/` 或你自定义的目录中。

| 深色主题 | 灯光效果页 |
| --- | --- |
| ![深色主题首页](docs/screenshots/ui-1140-home-dark.png) | ![灯光效果页](docs/screenshots/ui-1140-page-light.png) |

![按键预览](docs/screenshots/ui-1140-keypress.png)

## 支持的语言

### 界面语言

软件界面完整支持以下 4 种语言，可在「设置 → 界面语言」中随时切换并立即生效：

| 语言 | Language | 代码 |
| --- | --- | --- |
| 简体中文 | Simplified Chinese | `zh-CN` |
| 繁體中文 | Traditional Chinese | `zh-TW` |
| 日本語 | Japanese | `ja` |
| English | English | `en` |

### 项目语言与技术栈

- **界面语言**：简体中文、繁體中文、日本語、English
- **后端**：Python 3（仅使用标准库 + `hidapi` 依赖）
- **前端**：HTML5、CSS3、原生 JavaScript（ES Modules，无 React/Vue 等框架）
- **脚本**：Windows CMD（`.cmd` 启动/停止脚本）
- **文档**：简体中文

## 快速开始

### 环境要求

- Windows 10 / 11（64 位）
- Python 3.10 及以上（已在 Python 3.13 上测试）
- Microsoft Edge 或其他现代浏览器（独立窗口模式使用 Edge）
- RK K99 键盘（支持有线 USB 与 2.4G 无线接收器；不连接键盘也可浏览界面与配置）

### 从源码运行

```powershell
git clone https://github.com/Boscohahaha/rk-k99-studio.git
cd rk-k99-studio

# 安装唯一的外部依赖（hidapi，用于访问键盘 HID 接口）
python -m pip install -r requirements.txt

# 启动本地服务并打开独立窗口
python app/main.py --open
```

如果不想自动打开窗口，可以直接运行 `python app/main.py`，然后手动在浏览器访问 <http://127.0.0.1:52799>。

Windows 用户也可以直接双击仓库中的启动脚本：

- `启动键盘软件.cmd`：本地服务 + Edge 独立应用窗口（无地址栏）
- `启动键盘软件(浏览器模式).cmd`：本地服务 + 普通浏览器标签页
- `停止键盘软件.cmd`：向本地服务发送退出请求

> 说明：启动脚本会优先使用项目目录下的 `runtime\python\pythonw.exe`（便携运行环境），不存在时回退到系统 PATH 中的 `pythonw.exe`。本仓库不附带便携 Python 运行时和预编译的 `_deps`，使用脚本前请确保已安装 Python 并执行过 `pip install -r requirements.txt`。

### 关闭软件

- 直接关闭软件窗口/最后一个标签页：后台服务会在几秒后自动停止（可在「设置」中关闭该行为，让服务常驻后台）；
- 在软件「关于」页面点击 **退出软件**；
- 或运行 `停止键盘软件.cmd`。

退出只会停止本地服务，不会改动键盘上已有的配置。

## 项目结构

```text
rk-k99-studio/
├── app/
│   ├── main.py              # 本地 HTTP 服务、静态资源托管与设备 API
│   ├── rk_k99.py            # K99 HID 协议读写实现
│   ├── store.py             # 配置、预设、备份的本地存储
│   ├── macro_bank.py        # 宏录制与回放支持
│   └── static/
│       ├── index.html       # 单页应用入口
│       ├── data/            # K99 布局数据（101 键）
│       └── assets/
│           ├── app.css      # 主题与全部界面样式
│           ├── img/         # 各页面预览图
│           └── js/          # 原生 JS 模块（视图、灯效、3D 灯箱、i18n 等）
├── docs/screenshots/        # README 截图
├── requirements.txt         # Python 依赖
├── LICENSE                  # MIT 开源协议
└── *.cmd                    # Windows 启动/停止脚本
```

## 数据与隐私

- 服务默认绑定 `127.0.0.1`，只供本机访问，不对外网暴露端口。
- 所有配置、预设、备份、日志和设置均保存在本地 `data/` 目录；可以在「设置」中修改软件数据路径与预设保存路径。
- 软件不包含遥测、自动更新、远程账号登录或任何数据上传逻辑。
- 写键盘操作只会在你主动点击应用/写入，或在灯效页选择实时写入相关选项时发生；软件会在写入前自动备份当前键盘状态。

## 兼容性与已知边界

- **仅支持 RK K99**（USB 有线设备 `0xA01C` / 2.4G 接收器 `0x8F0B`），未针对其他型号做适配。
- **仅面向 Windows** 设计与测试；其他操作系统未经验证。
- 灯光动画预览是基于官方灯效枚举与参数实时绘制的软件示意，不等同于固件逐帧输出；真实效果以键盘硬件显示为准。
- 界面语言、灯效名称与配置项基于 K99/K97 系列灯效表与原厂协议校准，具体固件差异请以你的键盘实际表现为准。
- 本项目与 RK 官方无关，修改键盘配置存在常规硬件风险，请自行评估并在写入前使用软件内置备份功能。

## 参与贡献

欢迎提交 Issue 和 Pull Request：

1. Fork 本仓库并创建你的功能分支；
2. 保持界面语言、代码风格与现有模块划分一致；
3. 提交前确保 Python 语法检查和前端基本流程（各页面渲染、主题切换、灯效预览）正常；
4. 在 PR 中清晰说明改动内容、验证方式和涉及的语言文案。

如果发现了安全问题，请通过 Issue 或维护者公开联系方式私下沟通后再公开细节。

## 致谢

- 灯效与键盘通信协议参考了 RK K99 原厂配置行为并经过独立校准；感谢所有开源 HID 工具与社区的公开资料。
- 首页键帽按压缩放、最近按键预览与逐字解密文字的交互灵感来自 [Aceternity UI](https://ui.aceternity.com/) 的 [Keyboard](https://ui.aceternity.com/components/keyboard) 与 [Encrypted Text](https://ui.aceternity.com/components/encrypted-text) 组件；本项目为面向纯原生 JS 的独立实现，不包含 React/Tailwind 源码。
- HID 访问依赖开源库 [hidapi](https://github.com/libusb/hidapi)。

## 开源协议

本项目采用 **MIT License** 开源——这是最宽松的主流开源协议之一：你可以自由使用、复制、修改、合并、发布、分发、再许可和/或销售本软件的副本，包括闭源商业用途，唯一要求是保留版权声明和许可声明。完整条款见 [LICENSE](LICENSE)。

```text
MIT License

Copyright (c) 2026 Boscohahaha
```

---

**当前版本：1.14.0**