# 智慧树自动刷课 & 平时测试 AI 作答 (`zhihuishu-auto`)

一款面向智慧树（知到）共享课与平时测试/作业的 **Chrome / Edge 浏览器扩展（Manifest V3）**，在自动刷课基础上集成了 **1.5 倍速播放** 与 **AI 自动刷题插件**，支持用户自由配置各大主流大模型 API。

> 本项目基于 [Troy0408/zhihuishu-auto](https://github.com/Troy0408/zhihuishu-auto) 二次优化，刷题模块集成自 [jellyfish-p/shuakejiang](https://github.com/jellyfish-p/shuakejiang)（MIT License）。

---

## v1.0.0 主要更新内容

- **新增 1.5 倍速播放**：支持在插件弹窗中切换 `1.5x`（推荐）/ `1.25x` / `1.0x` 倍速，原生接管播放器倍速设置。
- **集成平时测试 / 作业 AI 自动刷题插件**：
  - 自动巡检作业考试列表、自动打开未提交测试、穿透 Shadow-DOM 提取题目并自动作答与提交。
  - 兼容视频随堂弹题与章节测验自动处理。
- **内置免费联网检索增强（TinyFish）**：
  - 刷题搜索增强内置免费 **TinyFish API Key**，开箱即用、无需用户自行注册配置（可在插件弹窗「高级设置」中自由开关）。
- **答题大模型支持自定义各大平台 API**：
  - 答题模型接口需使用各平台 API（按各平台计费或免费额度，需自行填写自己的 API Key）：
    - **硅基流动 (SiliconFlow)**、**DeepSeek**、**OpenAI (ChatGPT)**、**Claude (Anthropic / Claude Code)**、**Google Gemini**
    - **通义千问 (阿里云百炼)**、**智谱 AI (GLM)**、**月之暗面 (Kimi)**、**OpenRouter**、**xAI (Grok)**、**Groq**
    - **自定义中转站 / 本地 Ollama**（支持自定义 Base URL 与 OpenAI / Anthropic / Gemini 三种协议）
  - 输入 API Key 点击 **「提交」** 后，自动拉取该账号下所有可用的对话模型列表，选哪个就用哪个答题。
  - 支持密钥前缀自动识别（如粘贴 `AIza...` 自动切 Gemini、`sk-ant-...` 自动切 Claude、`sk-proj-...` 自动切 OpenAI 等）。
  - 你的 API Key 仅保存在本地浏览器的扩展隔离存储（`chrome.storage.local`）中，不会暴露给第三方网页。
- **延续原版稳定刷课特性**：自动静音、切后台防暂停与防进度折半、未出对勾自动从头重播、出对勾自动切换下一节、自动跳过已完成章节。

---

## 安装步骤（Chrome / Edge）

1. 在本仓库右侧 **Releases** 下载最新版本压缩包并解压（或点击 `Code → Download ZIP` 解压）。
2. 打开浏览器扩展管理页：
   - Chrome：`chrome://extensions/`
   - Edge：`edge://extensions/`
3. 开启右上角 **「开发者模式」**。
4. 点击 **「加载已解压的扩展程序」**，选择包含 `manifest.json` 的文件夹即可完成安装。

---

## 配置 AI 答题模型

1. 点击浏览器右上角扩展图标，打开控制面板。
2. 在 **「AI 答题模型配置」** 卡片中选择你的 **模型服务商**（如硅基流动、DeepSeek、OpenAI、Claude、Gemini 等；若是 Gemini/Claude 等特有前缀密钥，直接粘贴即可自动识别）。
3. 输入自己的 **API Key**，点击 **「提交」**。
4. 验证通过后，下方 **「答题模型」** 下拉框会自动列出你的可用模型，选择一个即可立即生效（可点 **「测试当前模型」** 验证连通性）。
   - 如果使用第三方中转站、Claude Code 代理或本地 Ollama，可展开 **「高级设置」** 修改 `API 接口地址 (Base URL)` 与接口协议。
   - **TinyFish 联网检索增强** 已内置免费 Key 并默认开启，无需任何额外配置。

---

## 常见问题

- **为什么提示“未配置 API Key”？**  
  刷题所需的答题大模型没有内置共享密钥，必须由你在扩展弹窗中输入自己的大模型 API Key 并点击「提交」选择模型后才能自动答题；如果只用于刷视频课则无需配置大模型 API。
- **安全验证弹窗怎么处理？**  
  遇到网易易盾安全验证时，请在网页弹窗中手动点击完成验证，验证通过后插件会自动继续运行。
- **中转站点击「提交」提示不支持拉取模型列表？**  
  点击下拉框右上角的 **「手动填模型」**，直接输入目标模型 ID 点击「应用」即可。

---

## 开源致谢与免责声明

- 刷课扩展主体基于 [Troy0408/zhihuishu-auto](https://github.com/Troy0408/zhihuishu-auto) 开发与优化。
- 刷题插件核心集成自 [jellyfish-p/shuakejiang](https://github.com/jellyfish-p/shuakejiang)（MIT License）。
- 本工具仅供个人学习效率辅助与技术研究使用，请遵守学习平台与学校相关规定。
