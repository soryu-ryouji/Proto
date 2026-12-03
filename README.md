# Proto

一个简单的产品原型设计工具原型，支持桌面编辑和局域网访问。

![Proto 编辑器](docs/images/editor.png)

## 已实现

- 文本、按钮、输入框、图片占位四类组件，可点击或拖入画布。
- 组件选中、拖动、复制、删除，以及方向键微调。
- 内容、位置、尺寸、字号、颜色、圆角和对齐方式编辑。
- Unity 风格归一化 Anchor Min/Max、4×4 预设、画布连线与可拖动手柄。
- 点锚与拉伸锚对应的动态偏移字段，以及独立 Scale 等比缩放模式。
- 桌面、平板、手机三种画布尺寸，画布缩放与适应窗口。
- 页面预览，预览中的输入框可直接输入。
- Go 服务保存和读取项目；服务不可用时降级到浏览器本地存储。
- Electron 自绘桌面顶栏，支持拖动、最小化、最大化/还原和关闭。
- 可开关的局域网共享。

在「文件」中可以新建空白项目、打开、保存或另存为 `.proto` 文件。桌面版首次保存可选择位置，之后 Ctrl+S 写回该文件。浏览器支持文件选择器时也可直接写回，其他浏览器通过下载保存。局域网演示使用服务端保存的项目副本。

双击左侧图层或选中图层后按 F2 可重命名，也可以直接编辑右侧属性面板顶端的名称。左侧「页面」标签中可编辑页面名称，「我的组件」列表的铅笔可重命名可复用组件。图层名称与画布文案独立保存。

页面和图层可在右侧「交互」中添加事件绑定。每条绑定按顺序执行播放时间轴、跳转页面或返回动作。勾选「等待播放完成」可在淡出结束后跳页。点击由最近的有效绑定处理，悬停按实际跨过的图层边界触发。

多选元素并应用「依次入场」可按间隔生成各对象的透明度关键帧。选中单个组件可应用「悬停反馈」或「按钮状态机」。在状态过渡中设置当前状态和目标状态；初始状态、事件条件和具体动作都保存在项目内。

时间轴支持透明度、水平和垂直偏移、缩放、旋转。双击轨道添加关键帧，Shift 点选或框选多帧后拖动，按 Alt 暂停吸附。帧可设置时间、值和缓动。预览、拖动播放头和只读演示使用同一个取样器。不同播放动作可以引用同一动画，在各实例内设置目标图层、播放倍率与优先级。高优先级的运行轨道优先，同优先级的新动画从当前值接管。缺失的目标可在时间轴左侧重新指定。

选中图层后，Ctrl/Cmd+C 复制，Ctrl/Cmd+V 粘贴，Ctrl/Cmd+X 剪切，Ctrl/Cmd+D 直接生成副本，Ctrl/Cmd+A 全选当前页图层。可以跨页粘贴，成组复制会保留子层与内部动画绑定。编辑文本时使用系统文本快捷键。

画布空白处拖动可框选，也可用 Shift、Ctrl 或 Command 点击元素多选。拖动选区时会吸附到相邻对象的边缘，按住 Alt 可暂停吸附。在图层列表中拖到行边缘可排序，拖到行中央可挂在该图层下，移动父层时子层跟随。将画布选区拖进左侧组件区可创建可复用组件，在其他页面插入。基础图形包括矩形、椭圆、直线、三角形。修改实例的外观会同步至同一组件的对应部分，各实例分别保留文案和交互。使用撤销、重做按钮或 Ctrl/Cmd+Z、Ctrl/Cmd+Shift+Z 恢复编辑。

开启局域网共享会先保存项目。其他设备可以扫描二维码或访问只读演示链接，之后的编辑在保存后可通过刷新演示查看。

## 仓库结构

```text
proto-app/          Vue 3、TypeScript、Vite 与 Electron
  electron/         桌面进程及服务生命周期
  src/              TypeScript 编辑器界面、类型模型与交互
  scripts/          Go 服务及绿色桌面版构建脚本
proto-server/       Go HTTP 服务与接口测试
docs/images/        界面截图
tools/              验证与安装脚本
```

## 环境要求

开发和构建需要：

- Node.js 20 或更高版本
- Go 1.22 或更高版本
- Windows、macOS 或 Linux；当前版本已在 Windows 验证

使用安装脚本生成的 Windows 绿色版已包含运行时，目标机器不需要另装 Node.js 或 Go。

## 开发模式

```powershell
cd proto-app
npm install
npm run dev
```

该命令会编译 Go 服务，同时启动 Vite 和 Electron。Vite 仅监听本机 `127.0.0.1:5173`，Go 服务使用端口 `3210`。

## 本地生产模式

```powershell
cd proto-app
npm start
```

该命令会执行 TypeScript 类型检查、构建前端和 Go 服务，然后打开 Electron。它用于直接运行，不会生成桌面安装目录。

## 一键编译安装（Windows）

在仓库根目录执行：

```powershell
.\tools\install.ps1 "D:\Apps\Proto"
```

脚本会依次安装锁定的 npm 依赖、运行 `vue-tsc` 严格类型检查和约束单元测试、构建 Vue 前端、编译 Go 服务并组装 Electron 绿色版，最后复制到指定目录。路径包含空格时需要加引号。

安装目录中的 `Proto.exe` 可直接运行。重复执行会覆盖应用文件，但不会清空安装目录或删除其他文件；项目数据保存在系统用户数据目录，不随应用更新被覆盖。该脚本不需要管理员权限，不写注册表，也不会创建桌面快捷方式。

只构建绿色目录、不复制安装时，可执行：

```powershell
cd proto-app
npm run build:desktop
```

构建产物位于 `proto-app/release/win-unpacked`。

## 局域网访问

1. 使用 `npm start` 启动应用，确保前端已经完成构建。
2. 在顶部打开「局域网共享」，开启「允许其他设备访问」。
3. 复制链接并发送到同一网络中的其他设备。

共享默认关闭，关闭时非本机请求会收到 403。首次开启时，需要在系统防火墙中允许 `proto-server` 访问专用网络。没有登录和传输加密，请只在可信网络中使用。

项目默认保存在 `proto-server/data/project.json`。打包后的桌面应用将数据保存在系统用户数据目录。

## 检查与测试

```powershell
# TypeScript 严格类型检查、约束单元测试与前端构建
cd proto-app
npm run typecheck
npm test
npm run build

# Go 单元测试和静态检查
cd ../proto-server
go test ./...
go vet ./...
```

`tools/smoke-electron.cjs` 是真实 Electron 界面冒烟测试，覆盖首次加载、添加组件、属性编辑、画布拖动、归一化锚点与手柄、复制删除、预览和保存。运行时需先构建前端，并用一个空数据文件启动 Go 服务：

```powershell
# 在仓库根目录启动服务
.\proto-server\bin\proto-server.exe -addr :3210 -data .\proto-server\data\smoke-project.json -web .\proto-app\dist

# 在另一个终端执行
.\proto-app\node_modules\electron\dist\electron.exe .\tools\smoke-electron.cjs
```

测试截图输出到 `docs/images/editor.png`，结果输出到 `tools/smoke-result.json`。锚点选中状态截图输出到 `docs/images/anchors.png`。

`tools/smoke-shell.cjs` 是独立 Electron 桌面壳测试，覆盖自绘按钮、顶栏拖动区域、最大化、还原和关闭。关闭后还会验证其启动的 Go 服务已清理：

```powershell
# 避免与正在运行的应用端口冲突时使用独立端口
$env:PROTO_SERVER_PORT = '3211'
.\proto-app\node_modules\electron\dist\electron.exe .\tools\smoke-shell.cjs
```

顶栏截图输出到 `docs/images/titlebar.png`，结果输出到 `tools/shell-smoke-result.json`。

## 应用图标

- `proto-app/build/icon.svg`：几何矢量源文件。
- `proto-app/build/icon.png`：1024 × 1024 透明 PNG。
- `proto-app/build/icon.ico`：16–256 像素多尺寸 Windows 图标。
- `proto-app/public/icon.png`：浏览器 favicon 与窗口图标。

需要重建图标资源时，可在已安装 Pillow 的 Python 环境运行以下命令；正常编译安装不依赖 Python：

```powershell
python .\tools\build_icon.py
```

## API

| 方法 | 路径 | 用途 |
| --- | --- | --- |
| GET | `/api/health` | 健康检查 |
| GET | `/api/project` | 读取项目；首次未保存返回 404 |
| PUT | `/api/project` | 校验并保存项目 |
| GET | `/api/network` | 获取共享状态和访问地址 |
| PUT | `/api/network` | 本机开关局域网共享 |
