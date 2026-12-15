# tty-kumo

轻量级 AI 桌面助手（Electron + Vite + React + TypeScript）。

## 主要特性

- Electron 主/渲染进程分离与通信（IPC）
- 基于 Vite 的开发与构建流程（支持主进程与渲染进程）
- 使用 React + TypeScript 构建渲染层 UI
- Tailwind CSS 用于快速样式开发

## 系统需求

- Node.js `^20.19.0 || >=22.12.0`（推荐 22 LTS，见 `.nvmrc`）
- yarn 1.22（唯一包管理器；仓库只维护 `yarn.lock`，不使用 npm / pnpm）
- Windows / macOS / Linux

## 快速开始

安装依赖：

```bash
yarn install --frozen-lockfile
```

需要镜像时可先设置 Electron 镜像：

```powershell
$env:ELECTRON_MIRROR='https://npmmirror.com/mirrors/electron/'
yarn install --frozen-lockfile
```

```bash
export ELECTRON_MIRROR='https://npmmirror.com/mirrors/electron/'
yarn install --frozen-lockfile
```

本地开发（启动 Vite + Electron）：

```bash
yarn dev
```

类型检查与测试：

```bash
yarn typecheck
yarn test
```

生产构建并运行（`yarn start` 会经 `prestart` 自动先构建）：

```bash
yarn start
```

打包示例（Windows）：

```bash
yarn pack:win
```

（具体命令请查看 `package.json` 中的 scripts，统一使用 yarn。）

## 项目结构（简要）

- src/
  - main/            Electron 主进程代码（应用生命周期、窗口管理、原生集成）
  - common/          共享工具与类型
  - base/            基础工具函数
  - platform/        平台抽象
  - renderer/        渲染层（React 应用）
    - src/
      - components/  可复用组件
      - store/       状态管理
- build/              构建相关资源（图标、打包配置）

完整结构请查看仓库源码。

## 贡献

欢迎提交 issue 或 PR：

1. Fork 仓库并新建分支
2. 提交变更并发起 Pull Request

请在 PR 中简要描述改动与目的。

## 许可证

本项目采用 ISC 许可证，详见 LICENSE 文件（若存在）。
