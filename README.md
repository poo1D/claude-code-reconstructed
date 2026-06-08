# Claude Code Reconstructed

> A faithful architectural reconstruction of the Claude Code harness — built for learning how agentic CLI tools work under the hood.

**Claude Code** is Anthropic's agentic CLI tool that helps developers with software engineering tasks. It is **not open source** — the source code is not publicly available. This project reconstructs its architecture from publicly observable behavior, system prompts, and API patterns, building a fully functional harness that demonstrates every major subsystem.

**This is a learning project.** The goal is to understand the patterns, not to replace Claude Code.

---

## Architecture

The harness is the **orchestration layer** between the user, the LLM, and the operating system:

```
User Input → Context Assembly → LLM Call → Tool Call Parsing
    → Permission Check → Tool Execution → Result Formatting → Loop
```

### Subsystems Implemented

| System | Description | Claude Code Parity |
|--------|-------------|-------------------|
| **Tool System** | JSON Schema tool definitions, registry, validation, execution | 25+ tools reconstructed |
| **Permission Engine** | allow/deny/ask modes, wildcard rules, two-layer settings | Full match |
| **Memory System** | File-based .md storage with YAML frontmatter, MEMORY.md index | Full match |
| **Agent Orchestration** | Sub-agent spawning, context isolation, agent type restrictions | 5 agent types |
| **Task Tracking** | Structured tasks, dependency management, background execution | 6 task tools |
| **Plan Mode** | Read-only exploration mode, plan file management | Full match |
| **Skills** | Extensible slash command framework | Plugin architecture |
| **Cron Scheduler** | 5-field cron, recurring + one-shot, auto-expiry | Full match |
| **Monitor** | Background command monitoring with event streaming | Core pattern |

---

## Project Structure

```
src/
├── index.ts                    # CLI entry point (readline interface)
├── test-harness.ts             # Automated test runner (11 tests)
├── harness/
│   ├── loop.ts                 # Core agent loop (the heart)
│   └── session.ts              # Session state, context assembly
├── tools/
│   ├── types.ts                # Tool interface + JSON Schema validation
│   ├── registry.ts             # Central tool directory
│   ├── bash.ts                 # Shell execution (7 parameters)
│   ├── read.ts                 # File reading (4 parameters)
│   ├── write.ts                # File writing (2 parameters)
│   ├── edit.ts                 # Exact string replacement (3 parameters)
│   ├── agent.ts                # Sub-agent spawning (6 parameters)
│   ├── task-tools.ts           # TaskCreate/Update/List/Get/Output/Stop
│   └── memory.ts               # MemoryWrite + MemoryRead
├── permissions/
│   ├── engine.ts               # Permission check with caching
│   ├── rules.ts                # Wildcard rule matching
│   ├── settings.ts             # .claude/settings.json loader
│   └── types.ts                # Permission modes + config
├── llm/
│   ├── provider.ts             # LLM provider interface
│   ├── mock.ts                 # Pattern-matching mock (zero-cost learning)
│   └── real-providers.ts       # Anthropic + OpenAI stubs (swap in later)
├── memory/
│   ├── store.ts                # File-based CRUD with frontmatter
│   ├── index.ts                # MEMORY.md index manager
│   └── types.ts                # Memory types
├── agents/
│   ├── types.ts                # Agent types + tool restrictions
│   └── spawn.ts                # Agent spawner with isolation
├── tasks/
│   ├── types.ts                # Task types + lifecycle
│   └── store.ts                # In-memory task store
├── plan-mode/
│   └── manager.ts              # Plan mode enter/exit tools
├── scheduling/
│   ├── cron.ts                 # Cron scheduler + tools
│   └── monitor.ts              # Monitor manager + tool
├── skills/
│   └── registry.ts             # Skill registry
└── types/
    └── messages.ts             # Anthropic API message types
```

---

## Getting Started

### Prerequisites

- Node.js ≥ 18
- npm

### Install & Run

```bash
git clone <this-repo>
cd claude-code-reconstructed
npm install
npm run build
npm start
```

### Run Tests

```bash
npm run build
node dist/test-harness.js
```

This runs 11 tests covering all subsystems.

### Mock LLM Mode

By default, the harness uses a **pattern-matching mock LLM** — no API keys, no costs, just learning. Try:

```
> read package.json
> run npm test
> write a new file hello.ts with console.log('hello')
> git status
> help
```

### Slash Commands

```
/help          Show help
/tools         List all tools
/skills        List registered skills
/plan          Enter plan mode (read-only)
/exit-plan     Exit plan mode
/reset         Reset conversation
/echo <text>   Echo skill
/status        Session status skill
/memory-list   List stored memories
```

---

## Implementation Phases

| Phase | Content | Commit |
|-------|---------|--------|
| 1 | Core skeleton: types, tools, mock LLM, main loop | `e2f3ce5` |
| 2 | Permission system: allow/deny/ask, rules, settings | (squashed into 1) |
| 3 | Context & memory: file-based storage, MEMORY.md | (squashed into 1) |
| 4 | Agent system: sub-agents, isolation, agent types | `1c211f5` |
| 5 | Task system: CRUD, dependencies, background tasks | `ab8632b` |
| 6 | Advanced: plan mode, skills, cron, monitor | `8cee2d4` |
| 7 | Custom version: docs, real provider stubs | current |

---

## Key Design Decisions

### Why TypeScript?
Same stack as Claude Code. Excellent for CLI tools, async I/O, and JSON Schema tool definitions.

### Why Mock LLM?
Eliminates API costs during learning. The harness loop, tool execution, permissions, and context management are all **real** — only the LLM responses are simulated. Swap in a real provider later with a one-line change.

### Why File-Based Memory?
Claude Code stores memories as individual `.md` files with YAML frontmatter. This is portable, transparent, and version-controllable — no database needed.

### Why JSON Schema Tools?
Tools are defined with JSON Schema input specifications. The LLM uses these schemas to decide what arguments to pass. This is the Anthropic tool-use pattern, and our harness validates inputs before execution.

---

## What This Teaches

Building this project teaches you:

1. **Harness architecture** — How an agentic CLI orchestrates LLM calls, tool execution, and context management
2. **Tool-use patterns** — JSON Schema tool definitions, tool_use/tool_result message flow, multi-turn loops
3. **Permission models** — How to build a security layer for LLM-driven tool execution
4. **Prompt engineering** — How system prompts are composed from tools, memory, environment, and guidance
5. **Agent orchestration** — Sub-agent spawning, context isolation, parallel execution patterns
6. **State management** — Conversation history, memory persistence, task tracking

---

## License

MIT — use this to learn, build upon, and create your own agentic tools.

---

## 中文说明

### Claude Code 架构复现

本项目是对 Claude Code（Anthropic 的智能 CLI 工具）的架构级复现。Claude Code **不是开源软件**，但它的架构通过系统提示、API 交互模式、公开文档大量暴露。本项目从这些信息中逆向工程，重建了一个功能完整的 harness 框架。

### 核心理念

```
用户输入 → 上下文组装 → LLM调用 → 工具调用解析
    → 权限检查 → 工具执行 → 结果格式化 → 循环
```

### 已实现的子系统

- **25+ 工具**: Bash, Read, Write, Edit, Agent, TaskCreate/Update/List/Get/Output/Stop, MemoryWrite/Read, EnterPlanMode, ExitPlanMode, CronCreate/Delete/List, Monitor
- **权限系统**: allow/deny/ask 三种模式，通配符规则匹配，项目/用户双层配置
- **记忆系统**: 基于文件的 .md 存储，YAML frontmatter，MEMORY.md 索引，[[wikilink]] 交叉引用
- **Agent 系统**: 5种 agent 类型，上下文隔离，工具集限制
- **Task 系统**: 结构化任务追踪，依赖管理，后台执行
- **Plan 模式**: 只读探索模式
- **Skills**: 可扩展的斜杠命令框架
- **Cron/Monitor**: 定时任务调度 + 后台命令监控

### Mock LLM

默认使用模式匹配的 Mock LLM——零 API 成本学习。输入自然语言，mock 会生成对应的 tool_use 调用，真正的 harness 循环执行工具并返回结果。随时可换成真实的 Anthropic/OpenAI provider。

### 为什么做这个项目

> "要想真正理解一个系统，最好的方式就是自己实现它。"

通过重建 Claude Code 的每一个子系统，深入理解 agentic CLI 工具的架构模式。
