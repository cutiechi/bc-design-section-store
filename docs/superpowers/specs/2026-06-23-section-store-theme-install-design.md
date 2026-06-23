# Section Store 风格安全主题安装流程 — 设计文档

## 日期
2026-06-23

## 背景与目的

为 Shopify App 实现 Section Store 风格的主题安全安装流程。核心原则是**绝不直接修改商家的 MAIN（已发布）主题**，而是通过复制主题 → 在副本上写入 section 文件 → 提供预览链接的方式，让商家在确认无误后再手动发布。

## 官方 API 结论

| 问题 | 结论 | 文档 |
|------|------|------|
| GraphQL 是否支持复制 theme | **支持**，`themeDuplicate` mutation | https://shopify.dev/docs/api/admin-graphql/2026-04/mutations/themeDuplicate |
| 复制是否同步 | **同步**，直接返回 `newTheme` 对象 | — |
| 复制后 theme 是否立即可用 | 不一定。`OnlineStoreTheme` 有 `processing` / `processingFailed` 字段，复制后可能处于处理状态 | https://shopify.dev/docs/api/admin-graphql/2026-04/objects/OnlineStoreTheme |
| 写入文件 API | `themeFilesUpsert`，**异步**，返回 `job` 字段用于轮询 | https://shopify.dev/docs/api/admin-graphql/2026-04/mutations/themeFilesUpsert |
| Job 轮询方式 | `job(id: ID!)` 查询，检查 `done: Boolean!` | https://shopify.dev/docs/api/admin-graphql/2026-04/queries/job |
| Preview URL 获取 | `OnlineStoreTheme` **未实现** `OnlineStorePreviewable` 接口，无 `onlineStorePreviewUrl` 字段。需手动构造：`https://{shop}.myshopify.com/?preview_theme_id={numericId}` | — |
| 所需 scopes | `read_themes` + `write_themes` | — |
| 权限限制 | `write_themes` 需要 Shopify **exemption/豁免**，否则 mutation 返回权限错误 | 文档明确标注 |
| 删除 theme API | `themeDelete` mutation 存在于 GraphQL Admin API，同样需要 `write_themes` + exemption | https://shopify.dev/docs/api/admin-graphql/2026-04/mutations/themeDelete |
| 主题数量限制 | Shopify 每个店铺最多 **20 个主题**。超限后 `themeDuplicate` 会失败 | — |

## 架构设计

### 技术栈
- **框架**: Shopify React Router App Template (React Router v7)
- **认证**: `authenticate.admin(request)`
- **API**: Shopify Admin GraphQL API 2026-04
- **UI**: Polaris Web Components (`s-page`, `s-button`, `s-section`, 等)

### 数据流（非阻塞接力轮询，避免 Gateway Timeout）

```
用户点击 "Create Preview Theme + Install Section"
    |
    v
Step 1: Action — 执行复制（阻塞 ≤ 8 秒）
    - authenticate.admin(request)
    - 查询 themes 数量（防 20 个上限）
    - 查询 MAIN theme
    - themeDuplicate 复制主题
    - Action 内短轮询 theme processing 状态（最多 5 次 × 1 秒 = 5 秒）
    |
    ├── 5 秒内就绪 ──→ 直接进入 Step 3
    └── 5 秒未就绪 ──→ 返回 `status: "theme_processing"`（携带 themeId，见返回结果结构）
         |
         v
Step 2: 前端接力轮询 Theme 状态
    - 前端收到 status === "theme_processing"
    - 自动通过 fetcher 向 /app/theme-status?themeId=xxx 轮询
    - 每 2 秒查询一次，直到 theme.processing === false
    - 就绪后自动进入 Step 3
    |
    v
Step 3: Action — 写入 Section 文件（阻塞 ≤ 8 秒）
    - authenticate.admin(request)
    - themeFilesUpsert 写入 sections/bc-demo-banner.liquid
    - Action 内短轮询 job 状态（最多 5 次 × 1 秒 = 5 秒）
    |
    ├── 5 秒内完成 ──→ 返回完整成功结果
    └── 5 秒未完成 ──→ 返回 `status: "job_processing"`（携带 themeId、jobId，见返回结果结构）
         |
         v
Step 4: 前端接力轮询 Job 状态
    - 前端收到 status === "job_processing"
    - 自动通过 fetcher 向 /app/job-status?jobId=xxx&themeId=yyy 轮询
    - 每 2 秒查询一次，直到 job.done === true
    - 完成后自动查询 theme 信息并渲染成功卡片
    |
    v
UI 渲染成功卡片（复制主题名、ID、预览链接、编辑器链接）
```

**关键设计原则**:
- 每个 Action / Loader 请求目标耗时 **< 8 秒**（Action 内最多 5 次 1 秒等待 + GraphQL 开销），显著降低 HTTP 504 Gateway Timeout 风险
- 前端自动处理接力轮询，用户仍然只需要**点击一次按钮**
- 支持大主题（复制耗时 10-40 秒也能顺利完成）

## 文件修改清单

### 1. `shopify.app.toml`
- **修改类型**: 追加 scopes
- **内容**: 在现有 `scopes = "write_products,write_metaobjects,write_metaobject_definitions"` 后追加 `read_themes,write_themes`
- **注意**: 不删除已有 scopes

### 2. `app/shopify.server.js`
- **修改类型**: 升级 API 版本
- **内容**: 两处均需替换（第 13 行 `apiVersion` 和第 28 行 `export const apiVersion`）
  - `ApiVersion.October25` → `ApiVersion.April26`
- **原因**: `themeDuplicate` 和 `themeFilesUpsert` 在 2026-04 文档中已明确确认

### 3. `.graphqlrc.js`
- **修改类型**: 升级 API 版本
- **内容**: 第 9 行 `ApiVersion.October25` → `ApiVersion.April26`
- **后续**: 运行 `npm run graphql-codegen` 重新生成类型

### 4. `app/sections/bc-demo-banner.liquid`
- **修改类型**: 新建文件
- **内容**: 一个简单可编辑的 banner section
  - `schema` 定义
  - `presets` 预设
  - `heading` setting (text)
  - `subheading` setting (text)
  - `background_color` setting (color)
  - `text_color` setting (color)
  - Liquid 渲染逻辑

### 5. `app/routes/app._index.jsx`
- **修改类型**: 重写
- **Action 逻辑（按 `intent` 分流）**:

  **`intent = "create_preview"`（Step 1）:**
  1. `authenticate.admin(request)` 获取 `admin` GraphQL client 和 `session.shop`
  2. 查询 `themes(first: 21)` 统计总数（防 20 个上限）
  3. 查询 MAIN theme
  4. `themeDuplicate` 复制主题
  5. Action 内短轮询 `processing` 状态（最多 5 次 × 1 秒）
     - 就绪 → **自动继续执行 `upsert_file` 逻辑**（同一次 Action 内完成，无需前端再次提交）
     - 未就绪 → 返回 `{ status: "theme_processing", themeId }`

  **`intent = "upsert_file"`（Step 3）:**
  1. `authenticate.admin(request)`
  2. 从 formData 获取 `themeId`
  3. 读取 `app/sections/bc-demo-banner.liquid` 内容（使用 `path.join(process.cwd(), "app/sections/bc-demo-banner.liquid")`，确保生产容器部署时 `app/sections` 源文件随部署包一起发布）
  4. `themeFilesUpsert` 写入 section 文件
  5. Action 内短轮询 `job.done` 状态（最多 5 次 × 1 秒）
     - 完成 → 查询 theme 信息，构造 previewUrl / customizerUrl，返回完整成功结果
     - 未完成 → 返回 `{ status: "job_processing", themeId, jobId }`
  6. **回滚策略**:
     - 如果 `themeFilesUpsert` **明确返回 `userErrors` 且没有 `job.id`** → 调用 `themeDelete` 回滚删除已复制的主题，返回 `rollbackStatus: "deleted"` + `deletedThemeId`
     - 如果 `themeFilesUpsert` 返回 userErrors 但**有 `job.id`** → 不自动删除（job 可能已在处理中），返回 `copiedThemeId` 供商家手动排查
     - 如果发生**网络异常 / timeout / 未捕获异常** → 不自动删除，返回 `copiedThemeId` 和 `customizerUrl` 供商家手动处理
- **UI 逻辑**:
  - 按钮: "Create Preview Theme + Install Section"
  - Loading 状态（自动处理多阶段：复制中 → 写入中 → 完成）
  - 成功结果展示（含 preview link + customizer link）
  - 错误详情展示

### 6. `app/routes/app.theme-status.jsx`（新建）
- **修改类型**: 新建 Loader
- **作用**: 前端接力轮询 Theme processing 状态
- **逻辑**: `authenticate.admin(request)` → `theme(id)` 查询 → 返回显式状态：
  ```typescript
  type ThemeStatusResult =
    | { status: "theme_processing"; theme: { id: string; name: string; role: string } }
    | { status: "theme_ready"; theme: { id: string; name: string; role: string } }
    | { status: "theme_failed"; theme: { id: string; name: string; role: string }; errors: Array<{ message: string }> };
  ```
- **前端行为**:
  - 遇到 `theme_failed` 立即停止轮询，展示错误和已创建的 `copiedThemeId`
  - `theme_failed` 时 `theme` 字段必传（包含 `id`、`name`、`role`），供前端展示和提供手动删除入口

### 7. `app/routes/app.job-status.jsx`（新建）
- **修改类型**: 新建 Loader
- **作用**: 前端接力轮询 Job done 状态，完成后返回完整成功结果
- **逻辑**: `authenticate.admin(request)` → `job(id)` 查询
  - `done === false` → 返回 `{ status: "job_processing" }`
  - `done === true` → 查询 theme 信息，构造完整成功 payload：
    ```typescript
    {
      status: "completed";
      copiedThemeName: string;
      copiedThemeId: string;
      installedFilename: string;  // 服务端常量："sections/bc-demo-banner.liquid"
      previewUrl: string;
      customizerUrl: string;
    }
    ```
    - **注意**: `installedFilename` 是服务端预设常量，不从 `job` 查询结果或 query string 获取。

## 轮询策略（精确参数）

### Action 内短轮询（单请求 ≤ 5 秒）

**Theme 处理状态轮询（在 Action 中）**
- **触发条件**: `themeDuplicate` 返回后 `newTheme.processing === true`
- **查询**: `theme(id: $themeId) { processing processingFailed }`
- **间隔**: 1000ms
- **最大次数**: 5 次（约 5 秒）
- **成功条件**: `processing === false` 且 `processingFailed === false`
- **未就绪处理**: 返回 `status: "theme_processing"`，携带 `themeId`

**Job 完成状态轮询（在 Action 中）**
- **触发条件**: `themeFilesUpsert` 返回 `job.id`
- **查询**: `job(id: $jobId) { id done }`
- **间隔**: 1000ms
- **最大次数**: 5 次（约 5 秒）
- **成功条件**: `done === true`
- **未完成处理**: 返回 `status: "job_processing"`，携带 `themeId`、`jobId`、`installedFilename`（服务端常量，供前端展示）

### 前端接力轮询（Loader 端点）

**Theme 状态 Loader**: `GET /app/theme-status?themeId={themeId}`
- 查询 `theme(id)` 的 `processing` / `processingFailed` 字段
- 返回显式状态（同文件修改清单第 6 节的 `ThemeStatusResult` 类型）：
  ```typescript
  type ThemeStatusResult =
    | { status: "theme_processing"; theme: { id: string; name: string; role: string } }
    | { status: "theme_ready"; theme: { id: string; name: string; role: string } }
    | { status: "theme_failed"; theme: { id: string; name: string; role: string }; errors: Array<{ message: string }> };
  ```

**Job 状态 Loader**: `GET /app/job-status?jobId={jobId}&themeId={themeId}`
- **安全设计**: 不通过 URL query 传递展示上下文（避免篡改和编码问题）
- job done 后由服务端查询 theme 获取 `copiedThemeName`
- 查询 `job(id)` 的 `done` 字段
- `done === false` → 返回 `{ status: "job_processing" }`
- `done === true` → 查询 theme 信息，构造并返回完整成功 payload（含 previewUrl / customizerUrl）

## 错误处理策略

| 场景 | 行为 |
|------|------|
| 主题数量达到 20 个上限 | 返回明确错误: "Your store has reached the 20 theme limit. Please delete unused themes and try again." |
| 无 MAIN theme | 返回明确错误: "No MAIN theme found in the store." |
| `themeDuplicate` 返回 userErrors（含主题超限） | 立即返回错误，终止流程，识别并提示具体原因 |
| `themeDuplicate` 返回 GraphQL errors（如权限不足） | 立即返回错误，提示 `write_themes` 可能需要 exemption |
| Theme 在 Action 内 5 秒未就绪 | 不报错，返回 `status: "theme_processing"`，前端自动接力轮询 |
| Theme 处理失败 (`processingFailed: true`) | 返回错误: "Theme processing failed."（同时返回已创建的 `copiedThemeId`，提示商家可手动删除） |
| `themeFilesUpsert` 明确返回 `userErrors` 且**无 `job.id`** | 返回错误，终止流程；**调用 `themeDelete` 回滚删除已复制的主题**，错误 payload 包含 `rollbackStatus: "deleted"` 和 `deletedThemeId` |
| `themeFilesUpsert` 返回 userErrors 但**有 `job.id`** | 返回错误，不自动删除（job 可能已在处理中），返回 `copiedThemeId` 供商家手动排查 |
| 网络异常 / timeout / 未捕获异常 | 返回通用错误，包含原始错误信息；若异常发生在 theme 创建前，返回无主题上下文错误；若异常发生在 theme 创建后，**不自动删除**，返回 `copiedThemeId` 和 `customizerUrl` 供商家手动处理 |
| Job 在 Action 内 5 秒未完成 | 不报错，返回 `status: "job_processing"`，前端自动接力轮询 |
| 重复点击/提交 | UI 提交中禁用按钮；成功后按钮文案改为 "Preview Theme Created"，避免再次复制 |

## 返回结果结构

```typescript
// 完整成功结果（不含 originalThemeName，因为服务端无法从 theme 反查原 MAIN 主题名）
// 注意：status "completed" 表示 Shopify 写入 job 已完成，不代表 section 已自动显示在 storefront 页面上。
// 商家仍需前往 Theme Customizer 手动添加该 section。
{
  success: true;
  status: "completed";
  copiedThemeName: string;
  copiedThemeId: string;
  installedFilename: string;
  previewUrl: string;
  customizerUrl: string;
}

// Theme 仍在处理中（前端需接力轮询）
{
  success: true;
  status: "theme_processing";
  themeId: string;
  message: string;
}

// Job 仍在处理中（前端需接力轮询）
{
  success: true;
  status: "job_processing";
  themeId: string;
  jobId: string;
  installedFilename: string;
  message: string;
}

// 错误结果（包含可选的已创建主题信息和回滚状态）
{
  success: false;
  status: "error";
  copiedThemeId?: string;
  copiedThemeName?: string;
  previewUrl?: string;
  customizerUrl?: string;
  rollbackStatus?: "deleted" | "delete_failed" | "not_attempted";
  deletedThemeId?: string;
  errors: Array<{ field?: string; message: string }>;
}
```

## Preview URL 构造

从 `gid://shopify/OnlineStoreTheme/1234567890` 提取 `1234567890`：

```javascript
// 方式一：提取最后一级（更健壮）
const numericId = themeId.split("/").pop();
// 方式二：正则提取数字
// const numericId = themeId.match(/\d+/)?.[0];

// shop 格式为 "my-shop.myshopify.com"，需提取子域名
const shopName = shop.replace(".myshopify.com", "");

const previewUrl = `https://${shop}/?preview_theme_id=${numericId}`;
const customizerUrl = `https://admin.shopify.com/store/${shopName}/themes/${numericId}/editor`;
```

## 关键约束清单

- [x] **不修改 MAIN theme** — 只读取 MAIN theme 信息用于复制
- [x] **不自动 publish** — 新 theme 默认 role 为 UNPUBLISHED
- [x] **不创建 Theme App Extension** — 直接使用 Theme Files API
- [x] **复制 theme 名称格式**: `BC Preview - {原主题名} - {timestamp}`
- [x] **正确按官方文档处理异步操作** — `themeDuplicate` 同步但需轮询 `processing`，`themeFilesUpsert` 异步需轮询 `job`
- [x] **Gateway Timeout 防范** — 每个 Action / Loader 请求目标耗时 < 8 秒（Action 内最多 5 次 1 秒等待 + GraphQL 开销），前端接力轮询，显著降低 504 风险
- [x] **scopes 正确** — `read_themes, write_themes` 追加到 `shopify.app.toml`
- [x] **主题数量检查** — 复制前查询主题总数，达到 20 个时友好提示
- [x] **主题编辑器链接** — 成功结果中包含 "Go to Theme Customizer" 链接

## 已知风险

1. **`write_themes` Exemption**: Shopify 要求 `write_themes` 需要申请 exemption。如果 App 没有豁免，`themeDuplicate` 和 `themeFilesUpsert` 都会返回权限错误。需要在 UI 中清晰提示此错误。
2. **Theme 处理时间不确定**: 复制大型主题可能需要较长时间，轮询超时设置需合理。
3. **Gateway Timeout 风险**: 已采用非阻塞接力轮询方案解决。每个 Action / Loader 请求目标耗时 < 8 秒，前端自动接力，显著降低 504 风险。
4. **失败后残留 Theme**: 默认策略是**保留**已复制的 preview theme，让商家手动排查或删除。仅在 `themeFilesUpsert` 明确返回 userErrors 且无 job.id 时，才自动调用 `themeDelete` 回滚清理。网络异常、timeout 等不确定场景不自动删除，避免误删正在处理中的主题。
5. **重复点击**: 快速多次点击可能创建多个预览主题。UI 需在提交期间禁用按钮，成功后将按钮改为非重复操作状态。
6. **Section 不会自动渲染**: 仅写入 `sections/bc-demo-banner.liquid` 不会在页面上自动显示。用户需要前往主题编辑器手动添加该 section。成功结果中必须包含主题编辑器链接和操作指引。
7. **API Version**: 已将 `app/shopify.server.js` 和 `.graphqlrc.js` 从 `ApiVersion.October25` 升级到 `ApiVersion.April26`，确保 `themeDuplicate`、`themeFilesUpsert` 和 `themeDelete` 可用。`shop` 域名必须来自 `authenticate.admin(request)` 返回的 `session.shop`（格式为 `my-shop.myshopify.com`），不可使用请求 host 或 storefront custom domain。升级后需重新运行 `shopify app dev` 触发重新授权，并运行 `npm run graphql-codegen` 重新生成类型。

## 测试步骤

1. 确保 `shopify.app.toml` 包含 `read_themes,write_themes`
2. 升级 `app/shopify.server.js` 和 `.graphqlrc.js` 的 API 版本至 `ApiVersion.April26`
3. 运行 `npm run graphql-codegen` 重新生成类型
4. 运行 `npm run typecheck` 检查类型一致性
5. 运行 `shopify app dev` 启动开发服务器（会触发重新授权）
6. 访问 App 首页
7. **Happy Path 测试**: 点击按钮，验证完整流程（复制 → 写入 → 预览链接）
8. **分阶段测试**: 模拟 theme processing > 5s，确认前端接力轮询 `theme-status`，不重复 duplicate
9. **Job 接力测试**: 模拟 job > 5s，确认 `job-status` 最终返回完整成功 payload
10. **回滚测试（无 job.id）**: 模拟 `themeFilesUpsert` userErrors 且无 `job.id`，确认自动调用 `themeDelete` 清理，错误 payload 包含 `rollbackStatus: "deleted"`
10b. **回滚测试（有 job.id）**: 模拟 `themeFilesUpsert` userErrors 但有 `job.id`，确认**不自动删除**，返回 `copiedThemeId` 供商家手动排查
11. **防重复测试**: 快速重复点击，确认只创建一个 preview theme
12. **验证清单**:
    - MAIN theme 未被修改
    - 新 unpublished theme 被创建（名称格式正确）
    - `sections/bc-demo-banner.liquid` 被写入新 theme
    - Preview URL 可正常打开
    - 主题编辑器链接可正常跳转
    - 新 theme 未自动 publish
    - Section 需手动在编辑器中添加（符合预期）

## 本地执行命令

```bash
# 启动开发服务器
npm run dev
# 或
shopify app dev
```

## 附录：GraphQL 操作摘要

### 查询主题总数（防 20 个上限）
```graphql
query {
  themes(first: 21) {
    nodes {
      id
      name
      role
    }
  }
}
```
- 取 `themes.nodes.length`，如果 `>= 20` 则提前返回错误。

### 查询 MAIN Theme
```graphql
query {
  themes(first: 1, roles: [MAIN]) {
    nodes {
      id
      name
      role
    }
  }
}
```

### 复制 Theme
```graphql
mutation themeDuplicate($id: ID!, $name: String) {
  themeDuplicate(id: $id, name: $name) {
    newTheme {
      id
      name
      role
      processing
      processingFailed
    }
    userErrors {
      field
      message
    }
  }
}
```

### 轮询 Theme 状态
```graphql
query theme($id: ID!) {
  theme(id: $id) {
    id
    processing
    processingFailed
  }
}
```

### 写入文件
```graphql
mutation themeFilesUpsert($files: [OnlineStoreThemeFilesUpsertFileInput!]!, $themeId: ID!) {
  themeFilesUpsert(files: $files, themeId: $themeId) {
    job {
      id
    }
    upsertedThemeFiles {
      filename
    }
    userErrors {
      field
      message
    }
  }
}
```

**Variables 示例：**
```json
{
  "themeId": "gid://shopify/OnlineStoreTheme/1234567890",
  "files": [
    {
      "filename": "sections/bc-demo-banner.liquid",
      "body": {
        "type": "TEXT",
        "value": "<div class=\"bc-banner\">...</div>\n{% schema %}...{% endschema %}"
      }
    }
  ]
}
```

**初始响应校验（Step 3 Action 内）**:
- `themeFilesUpsert` 返回后，立即校验 `upsertedThemeFiles.some(file => file.filename === "sections/bc-demo-banner.liquid")`
- 若校验失败且**无 `job.id`** → 视为写入未提交，按回滚策略处理
- 若校验失败但**有 `job.id`** → 视为 job 已创建但响应不完整，进入 job 轮询流程

**阶段职责分离**:
- **Action 阶段（Step 3）**: 负责 `themeFilesUpsert` 初始响应校验（确认 `upsertedThemeFiles` 包含目标文件名）。若校验通过且 5 秒内 job 完成，直接返回 `status: "completed"`。
- **Job 接力阶段（Step 4）**: `job-status` Loader 仅确认 `job.done === true`，不重复校验 `upsertedThemeFiles`（该数据在 Action 结束后已不可访问）。
- **成功文案**: 无论哪个阶段完成，UI 统一使用保守措辞 "写入任务已完成"，并展示 `installedFilename` / `previewUrl` / `customizerUrl` 供商家验证。

### 回滚删除 Theme（写入失败时清理）
```graphql
mutation themeDelete($id: ID!) {
  themeDelete(id: $id) {
    deletedThemeId
    userErrors {
      field
      message
    }
  }
}
```
- **触发条件**: 仅在 `themeFilesUpsert` **明确返回 `userErrors` 且无 `job.id`** 时调用 `themeDelete` 回滚清理。网络异常、timeout 或未捕获异常等状态不确定场景**不自动删除**，避免误删正在处理中的主题。

### 轮询 Job 状态
```graphql
query job($id: ID!) {
  job(id: $id) {
    id
    done
  }
}
```
