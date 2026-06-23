# Section Store Theme Install Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Implement a safe theme installation flow that duplicates the MAIN theme, writes a banner section to the copy, and returns preview/customizer links — without modifying the original theme.

**Architecture:** Non-blocking relay polling architecture. Action handles duplication + short polling (≤ 5s), frontend auto-polls Loader endpoints for theme processing and job completion. Each request < 8s to avoid HTTP 504 Gateway Timeout.

**Tech Stack:** Shopify React Router App Template (React Router v7), Shopify Admin GraphQL API 2026-04, Polaris Web Components (`s-page`, `s-button`, `s-section`)

---

## File Structure

| File | Responsibility | Action |
|------|---------------|--------|
| `shopify.app.toml` | App configuration — scopes | Modify line 10 |
| `app/shopify.server.js` | Shopify app setup — API version | Modify lines 13, 28 |
| `.graphqlrc.js` | GraphQL codegen config — API version | Modify line 9 |
| `app/sections/bc-demo-banner.liquid` | Banner section template with schema | Create new |
| `app/routes/app.theme-status.jsx` | Loader — polls theme processing status | Create new |
| `app/routes/app.job-status.jsx` | Loader — polls job completion, returns success payload | Create new |
| `app/routes/app._index.jsx` | Main page — Action (intent split) + UI with relay polling | Rewrite entire file |

---

### Task 1: Append scopes to shopify.app.toml

**Files:**
- Modify: `shopify.app.toml`

- [ ] **Step 1: Locate the `scopes` line and append `read_themes,write_themes`**

Search for the line starting with `scopes =` and replace the entire line with:
```toml
scopes = "write_products,write_metaobjects,write_metaobject_definitions,read_themes,write_themes"
```

- [ ] **Step 2: Verify the line reads correctly**

- [ ] **Step 3: Commit**

```bash
git add shopify.app.toml
git commit -m "chore: add read_themes and write_themes scopes"
```

---

### Task 2: Upgrade API version in app/shopify.server.js

**Files:**
- Modify: `app/shopify.server.js:13`
- Modify: `app/shopify.server.js:28`

- [ ] **Step 1: Replace ApiVersion.October25 with ApiVersion.April26 (line 13)**

```javascript
  apiVersion: ApiVersion.April26,
```

- [ ] **Step 2: Replace exported apiVersion (line 28)**

```javascript
export const apiVersion = ApiVersion.April26;
```

- [ ] **Step 3: Verify both lines use ApiVersion.April26**

- [ ] **Step 4: Commit**

```bash
git add app/shopify.server.js
git commit -m "chore: upgrade Shopify API version to April26"
```

---

### Task 3: Upgrade API version in .graphqlrc.js

**Files:**
- Modify: `.graphqlrc.js`

- [ ] **Step 1: Search for `ApiVersion.October25` and replace with `ApiVersion.April26`**

There should be exactly one occurrence. Replace:
```javascript
        apiVersion: ApiVersion.October25,
```
with:
```javascript
        apiVersion: ApiVersion.April26,
```

- [ ] **Step 2: Commit**

```bash
git add .graphqlrc.js
git commit -m "chore: upgrade graphqlrc API version to April26"
```

---

### Task 4: Create banner section file

**Files:**
- Create: `app/sections/bc-demo-banner.liquid`

- [ ] **Step 1: Write the section file**

```liquid
<div class="bc-banner" style="background-color: {{ section.settings.background_color }}; color: {{ section.settings.text_color }};">
  <div class="bc-banner__content">
    <h2 class="bc-banner__heading">{{ section.settings.heading }}</h2>
    <p class="bc-banner__subheading">{{ section.settings.subheading }}</p>
  </div>
</div>

{% schema %}
{
  "name": "BC Demo Banner",
  "tag": "section",
  "class": "section",
  "settings": [
    {
      "type": "text",
      "id": "heading",
      "label": "Heading",
      "default": "Welcome to Our Store"
    },
    {
      "type": "text",
      "id": "subheading",
      "label": "Subheading",
      "default": "Discover amazing products"
    },
    {
      "type": "color",
      "id": "background_color",
      "label": "Background Color",
      "default": "#f5f5f5"
    },
    {
      "type": "color",
      "id": "text_color",
      "label": "Text Color",
      "default": "#333333"
    }
  ],
  "presets": [
    {
      "name": "BC Demo Banner"
    }
  ]
}
{% endschema %}
```

- [ ] **Step 2: Verify file exists**

```bash
ls -la app/sections/bc-demo-banner.liquid
```

- [ ] **Step 3: Commit**

```bash
git add app/sections/bc-demo-banner.liquid
git commit -m "feat: add bc-demo-banner section template"
```

---

### Task 5: Create theme-status Loader route

**Files:**
- Create: `app/routes/app.theme-status.jsx`

- [ ] **Step 1: Write the theme-status Loader**

```jsx
import { authenticate } from "../shopify.server";

export async function loader({ request }) {
  const { admin } = await authenticate.admin(request);
  const url = new URL(request.url);
  const themeId = url.searchParams.get("themeId");

  if (!themeId) {
    return Response.json({ status: "error", errors: [{ message: "Missing themeId" }] }, { status: 400 });
  }

  const response = await admin.graphql(
    `#graphql
    query theme($id: ID!) {
      theme(id: $id) {
        id
        name
        role
        processing
        processingFailed
      }
    }`,
    { variables: { id: themeId } }
  );
  const data = await response.json();
  if (data.errors?.length) {
    return Response.json(
      { status: "error", errors: data.errors.map((e) => ({ message: e.message })) },
      { status: 500 }
    );
  }
  const theme = data.data?.theme;

  if (!theme) {
    return Response.json({ status: "error", errors: [{ message: "Theme not found" }] }, { status: 404 });
  }

  if (theme.processingFailed) {
    return Response.json({
      status: "theme_failed",
      theme: { id: theme.id, name: theme.name, role: theme.role },
      errors: [{ message: "Theme processing failed" }],
    });
  }

  if (theme.processing) {
    return Response.json({
      status: "theme_processing",
      theme: { id: theme.id, name: theme.name, role: theme.role },
    });
  }

  return Response.json({
    status: "theme_ready",
    theme: { id: theme.id, name: theme.name, role: theme.role },
  });
}
```

- [ ] **Step 2: Commit**

```bash
git add app/routes/app.theme-status.jsx
git commit -m "feat: add theme-status loader for relay polling"
```

---

### Task 6: Create job-status Loader route

**Files:**
- Create: `app/routes/app.job-status.jsx`

- [ ] **Step 1: Write the job-status Loader**

```jsx
import { authenticate } from "../shopify.server";

export async function loader({ request }) {
  const { admin, session } = await authenticate.admin(request);
  const url = new URL(request.url);
  const jobId = url.searchParams.get("jobId");
  const themeId = url.searchParams.get("themeId");

  if (!jobId || !themeId) {
    return Response.json({ status: "error", errors: [{ message: "Missing jobId or themeId" }] }, { status: 400 });
  }

  const jobResponse = await admin.graphql(
    `#graphql
    query job($id: ID!) {
      job(id: $id) {
        id
        done
      }
    }`,
    { variables: { id: jobId } }
  );
  const jobData = await jobResponse.json();
  if (jobData.errors?.length) {
    return Response.json(
      { status: "error", errors: jobData.errors.map((e) => ({ message: e.message })) },
      { status: 500 }
    );
  }
  const job = jobData.data?.job;

  if (!job || !job.done) {
    return Response.json({ status: "job_processing" });
  }

  const themeResponse = await admin.graphql(
    `#graphql
    query theme($id: ID!) {
      theme(id: $id) {
        id
        name
      }
    }`,
    { variables: { id: themeId } }
  );
  const themeData = await themeResponse.json();
  if (themeData.errors?.length) {
    return Response.json(
      { status: "error", errors: themeData.errors.map((e) => ({ message: e.message })) },
      { status: 500 }
    );
  }
  const theme = themeData.data?.theme;

  const numericId = themeId.split("/").pop();
  const shop = session.shop;
  const shopName = shop.replace(".myshopify.com", "");

  return Response.json({
    status: "completed",
    copiedThemeName: theme?.name || "BC Preview Theme",
    copiedThemeId: themeId,
    installedFilename: "sections/bc-demo-banner.liquid",
    previewUrl: `https://${shop}/?preview_theme_id=${numericId}`,
    customizerUrl: `https://admin.shopify.com/store/${shopName}/themes/${numericId}/editor`,
  });
}
```

- [ ] **Step 2: Commit**

```bash
git add app/routes/app.job-status.jsx
git commit -m "feat: add job-status loader for relay polling"
```

---

### Task 7: Rewrite app._index.jsx — Action intent="create_preview"

**Files:**
- Rewrite: `app/routes/app._index.jsx`

- [ ] **Step 1: Write the imports and loader (keep existing pattern)**

```jsx
import { useEffect, useRef, useState } from "react";
import { useFetcher } from "react-router";
import { useAppBridge } from "@shopify/app-bridge-react";
import { boundary } from "@shopify/shopify-app-react-router/server";
import { authenticate } from "../shopify.server";
import path from "path";
import fs from "fs";

export const loader = async ({ request }) => {
  await authenticate.admin(request);
  return null;
};
```

- [ ] **Step 2: Add helpers**

```jsx
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

function checkGraphQLErrors(responseBody, hint) {
  if (responseBody.errors && responseBody.errors.length > 0) {
    const mapped = responseBody.errors.map((e) => ({ message: e.message }));
    if (hint) mapped.push({ message: hint });
    return {
      success: false,
      status: "error",
      errors: mapped,
    };
  }
  return null;
}
```

- [ ] **Step 3: Write the create_preview action handler**

```jsx
async function handleCreatePreview(admin, shop) {
  const themesResponse = await admin.graphql(
    `#graphql
    query {
      themes(first: 21) {
        nodes {
          id
          name
          role
        }
      }
    }`
  );
  const themesData = await themesResponse.json();
  const gqlError = checkGraphQLErrors(themesData);
  if (gqlError) return gqlError;
  const themes = themesData.data?.themes?.nodes || [];

  if (themes.length >= 20) {
    return {
      success: false,
      status: "error",
      errors: [{ message: "Your store has reached the 20 theme limit. Please delete unused themes and try again." }],
    };
  }

  const mainTheme = themes.find((t) => t.role === "MAIN");
  if (!mainTheme) {
    return {
      success: false,
      status: "error",
      errors: [{ message: "No MAIN theme found in the store." }],
    };
  }

  const timestamp = new Date().toISOString().replace(/[:.]/g, "-");
  const copyName = `BC Preview - ${mainTheme.name} - ${timestamp}`;

  const duplicateResponse = await admin.graphql(
    `#graphql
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
    }`,
    { variables: { id: mainTheme.id, name: copyName } }
  );
  const dupData = await duplicateResponse.json();
  const dupError = checkGraphQLErrors(dupData, "Theme API access failed. write_themes may require Shopify exemption.");
  if (dupError) return dupError;
  const duplicateResult = dupData.data?.themeDuplicate;

  if (duplicateResult?.userErrors?.length > 0) {
    return {
      success: false,
      status: "error",
      errors: duplicateResult.userErrors,
    };
  }

  const newTheme = duplicateResult?.newTheme;
  if (!newTheme) {
    return {
      success: false,
      status: "error",
      errors: [{ message: "Theme duplication failed" }],
    };
  }

  for (let i = 0; i < 5; i++) {
    if (!newTheme.processing && !newTheme.processingFailed) {
      return await handleUpsertFile(admin, shop, newTheme.id);
    }

    if (newTheme.processingFailed) {
      return {
        success: false,
        status: "error",
        copiedThemeId: newTheme.id,
        errors: [{ message: "Theme processing failed." }],
      };
    }

    await sleep(1000);

    try {
      const pollResponse = await admin.graphql(
        `#graphql
        query theme($id: ID!) {
          theme(id: $id) {
            processing
            processingFailed
          }
        }`,
        { variables: { id: newTheme.id } }
      );
      const pollData = await pollResponse.json();
      const pollError = checkGraphQLErrors(pollData);
      if (pollError) {
        return {
          ...pollError,
          copiedThemeId: newTheme.id,
          rollbackStatus: "not_attempted",
        };
      }
      const polled = pollData.data?.theme;
      if (polled) {
        newTheme.processing = polled.processing;
        newTheme.processingFailed = polled.processingFailed;
      }
    } catch (err) {
      return {
        success: false,
        status: "error",
        copiedThemeId: newTheme.id,
        rollbackStatus: "not_attempted",
        errors: [{ message: err.message || "Theme polling failed" }],
      };
    }
  }

  return {
    success: true,
    status: "theme_processing",
    themeId: newTheme.id,
    message: "Theme is still processing. Please wait...",
  };
}
```

---

### Task 8: Rewrite app._index.jsx — Action intent="upsert_file"

**Files:**
- Rewrite: `app/routes/app._index.jsx` (continued)

- [ ] **Step 1: Write the upsert_file action handler**

```jsx
async function handleUpsertFile(admin, shop, themeId) {
  const numericId = themeId.split("/").pop();
  const shopName = shop.replace(".myshopify.com", "");
  const fallbackCustomizerUrl = `https://admin.shopify.com/store/${shopName}/themes/${numericId}/editor`;

  try {
    const sectionPath = path.join(process.cwd(), "app/sections/bc-demo-banner.liquid");
    let liquidContent;
    try {
      liquidContent = fs.readFileSync(sectionPath, "utf-8");
    } catch (err) {
      return {
        success: false,
        status: "error",
        copiedThemeId: themeId,
        customizerUrl: fallbackCustomizerUrl,
        rollbackStatus: "not_attempted",
        errors: [{ message: `Failed to read section file: ${err.message}` }],
      };
    }

    const upsertResponse = await admin.graphql(
    `#graphql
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
    }`,
    {
      variables: {
        themeId,
        files: [
          {
            filename: "sections/bc-demo-banner.liquid",
            body: {
              type: "TEXT",
              value: liquidContent,
            },
          },
        ],
      },
    }
  );
  const upsertData = await upsertResponse.json();
  const upsertError = checkGraphQLErrors(upsertData, "Theme file write failed. write_themes may require Shopify exemption.");
  if (upsertError) {
    return { ...upsertError, copiedThemeId: themeId, customizerUrl: fallbackCustomizerUrl, rollbackStatus: "not_attempted" };
  }
  const upsertResult = upsertData.data?.themeFilesUpsert;
  const userErrors = upsertResult?.userErrors || [];
  const jobId = upsertResult?.job?.id;

  const hasBannerFile = (upsertResult?.upsertedThemeFiles || []).some(
    (file) => file.filename === "sections/bc-demo-banner.liquid"
  );

  if (userErrors.length > 0 && !jobId) {
    const deleteResult = await attemptThemeDelete(admin, themeId);
    return {
      success: false,
      status: "error",
      rollbackStatus: deleteResult.status,
      deletedThemeId: deleteResult.status === "deleted" ? themeId : undefined,
      deleteErrors: deleteResult.errors,
      errors: userErrors,
    };
  }

  if (userErrors.length > 0 && jobId) {
    return {
      success: false,
      status: "error",
      copiedThemeId: themeId,
      customizerUrl: fallbackCustomizerUrl,
      rollbackStatus: "not_attempted",
      errors: userErrors,
    };
  }

  if (!hasBannerFile && !jobId) {
    const deleteResult = await attemptThemeDelete(admin, themeId);
    return {
      success: false,
      status: "error",
      rollbackStatus: deleteResult.status,
      deletedThemeId: deleteResult.status === "deleted" ? themeId : undefined,
      deleteErrors: deleteResult.errors,
      errors: [{ message: "Section file was not accepted by Shopify" }],
    };
  }

  for (let i = 0; i < 5; i++) {
    if (!jobId) {
      const numericId = themeId.split("/").pop();
      const shopName = shop.replace(".myshopify.com", "");
      const themeResponse = await admin.graphql(
        `#graphql
        query theme($id: ID!) {
          theme(id: $id) {
            id
            name
          }
        }`,
        { variables: { id: themeId } }
      );
      const themeData = await themeResponse.json();
      const themeError = checkGraphQLErrors(themeData);
      if (themeError) {
        return { ...themeError, copiedThemeId: themeId, customizerUrl: fallbackCustomizerUrl, rollbackStatus: "not_attempted" };
      }
      const theme = themeData.data?.theme;
      return {
        success: true,
        status: "completed",
        copiedThemeName: theme?.name || "BC Preview Theme",
        copiedThemeId: themeId,
        installedFilename: "sections/bc-demo-banner.liquid",
        previewUrl: `https://${shop}/?preview_theme_id=${numericId}`,
        customizerUrl: `https://admin.shopify.com/store/${shopName}/themes/${numericId}/editor`,
      };
    }

    const jobResponse = await admin.graphql(
      `#graphql
      query job($id: ID!) {
        job(id: $id) {
          id
          done
        }
      }`,
      { variables: { id: jobId } }
    );
    const jobData = await jobResponse.json();
    const jobError = checkGraphQLErrors(jobData);
    if (jobError) {
      return { ...jobError, copiedThemeId: themeId, customizerUrl: fallbackCustomizerUrl, rollbackStatus: "not_attempted" };
    }
    const job = jobData.data?.job;

    if (job?.done) {
      const themeResponse = await admin.graphql(
        `#graphql
        query theme($id: ID!) {
          theme(id: $id) {
            id
            name
          }
        }`,
        { variables: { id: themeId } }
      );
      const themeData = await themeResponse.json();
      const themeError = checkGraphQLErrors(themeData);
      if (themeError) {
        return { ...themeError, copiedThemeId: themeId, customizerUrl: fallbackCustomizerUrl, rollbackStatus: "not_attempted" };
      }
      const theme = themeData.data?.theme;
      return {
        success: true,
        status: "completed",
        copiedThemeName: theme?.name || "BC Preview Theme",
        copiedThemeId: themeId,
        installedFilename: "sections/bc-demo-banner.liquid",
        previewUrl: `https://${shop}/?preview_theme_id=${numericId}`,
        customizerUrl: `https://admin.shopify.com/store/${shopName}/themes/${numericId}/editor`,
      };
    }

    await sleep(1000);
  }

  return {
    success: true,
    status: "job_processing",
    themeId,
    jobId,
    installedFilename: "sections/bc-demo-banner.liquid",
    message: "File write job is still processing. Please wait...",
  };
  } catch (err) {
    return {
      success: false,
      status: "error",
      copiedThemeId: themeId,
      customizerUrl: fallbackCustomizerUrl,
      rollbackStatus: "not_attempted",
      errors: [{ message: err.message || "Unknown error occurred during section installation" }],
    };
  }
}

async function attemptThemeDelete(admin, themeId) {
  try {
    const response = await admin.graphql(
      `#graphql
      mutation themeDelete($id: ID!) {
        themeDelete(id: $id) {
          deletedThemeId
          userErrors {
            field
            message
          }
        }
      }`,
      { variables: { id: themeId } }
    );
    const data = await response.json();
    const deleteError = checkGraphQLErrors(data);
    if (deleteError) {
      return { status: "delete_failed", errors: deleteError.errors };
    }
    const result = data.data?.themeDelete;
    if (result?.userErrors?.length > 0) {
      return { status: "delete_failed", errors: result.userErrors };
    }
    if (result?.deletedThemeId) {
      return { status: "deleted", errors: [] };
    }
    return { status: "delete_failed", errors: [{ message: "Theme deletion did not return deletedThemeId" }] };
  } catch (err) {
    return { status: "delete_failed", errors: [{ message: err.message }] };
  }
}
```

---

### Task 9: Rewrite app._index.jsx — Action dispatcher

**Files:**
- Rewrite: `app/routes/app._index.jsx` (continued)

- [ ] **Step 1: Write the action dispatcher**

```jsx
export const action = async ({ request }) => {
  const { admin, session } = await authenticate.admin(request);
  const formData = await request.formData();
  const intent = formData.get("intent");

  try {
    if (intent === "create_preview") {
      return await handleCreatePreview(admin, session.shop);
    }

    if (intent === "upsert_file") {
      const themeId = formData.get("themeId");
      if (!themeId) {
        return {
          success: false,
          status: "error",
          errors: [{ message: "Missing themeId" }],
        };
      }
      return await handleUpsertFile(admin, session.shop, themeId);
    }

    return {
      success: false,
      status: "error",
      errors: [{ message: "Unknown intent" }],
    };
  } catch (err) {
    return {
      success: false,
      status: "error",
      errors: [{ message: err.message || "Unknown error occurred" }],
    };
  }
};
```

---

### Task 10: Rewrite app._index.jsx — UI component

**Files:**
- Rewrite: `app/routes/app._index.jsx` (continued)

- [ ] **Step 1: Write the default export UI component**

```jsx
export default function Index() {
  const fetcher = useFetcher();
  const shopify = useAppBridge();
  const [phase, setPhase] = useState("idle");
  const [result, setResult] = useState(null);
  const [error, setError] = useState(null);
  const pollRef = useRef(null);

  const isLoading =
    ["loading", "submitting"].includes(fetcher.state) &&
    fetcher.formMethod === "POST";

  useEffect(() => {
    if (fetcher.data) {
      const data = fetcher.data;

      if (data.success === false) {
        setPhase("error");
        setError(data);
        setResult(null);
        return;
      }

      if (data.status === "completed") {
        setPhase("success");
        setResult(data);
        setError(null);
        shopify.toast.show("Preview theme created successfully");
        return;
      }

      if (data.status === "theme_processing") {
        setPhase("theme_polling");
        startThemePolling(data.themeId);
        return;
      }

      if (data.status === "job_processing") {
        setPhase("job_polling");
        startJobPolling(data.themeId, data.jobId);
        return;
      }
    }
  }, [fetcher.data]);

  function startThemePolling(themeId) {
    if (pollRef.current) clearInterval(pollRef.current);
    pollRef.current = setInterval(async () => {
      try {
        const res = await fetch(`/app/theme-status?themeId=${themeId}`);
        const data = await res.json();

        if (!res.ok || data.status === "error") {
          throw new Error(data.errors?.[0]?.message || `Polling failed: ${res.status}`);
        }

        if (data.status === "theme_ready") {
          clearInterval(pollRef.current);
          pollRef.current = null;
          fetcher.submit(
            { intent: "upsert_file", themeId },
            { method: "POST" }
          );
        } else if (data.status === "theme_failed") {
          clearInterval(pollRef.current);
          pollRef.current = null;
          setPhase("error");
          setError({ success: false, status: "error", copiedThemeId: themeId, errors: data.errors });
        }
      } catch (err) {
        clearInterval(pollRef.current);
        pollRef.current = null;
        setPhase("error");
        setError({ success: false, status: "error", errors: [{ message: err.message }] });
      }
    }, 2000);
  }

  function startJobPolling(themeId, jobId) {
    if (pollRef.current) clearInterval(pollRef.current);
    pollRef.current = setInterval(async () => {
      try {
        const res = await fetch(`/app/job-status?jobId=${jobId}&themeId=${themeId}`);
        const data = await res.json();

        if (!res.ok || data.status === "error") {
          throw new Error(data.errors?.[0]?.message || `Polling failed: ${res.status}`);
        }

        if (data.status === "completed") {
          clearInterval(pollRef.current);
          pollRef.current = null;
          setPhase("success");
          setResult(data);
          shopify.toast.show("Section installed successfully");
        }
      } catch (err) {
        clearInterval(pollRef.current);
        pollRef.current = null;
        setPhase("error");
        setError({ success: false, status: "error", errors: [{ message: err.message }] });
      }
    }, 2000);
  }

  useEffect(() => {
    return () => {
      if (pollRef.current) clearInterval(pollRef.current);
    };
  }, []);

  const handleCreate = () => {
    setPhase("creating");
    setError(null);
    setResult(null);
    fetcher.submit({ intent: "create_preview" }, { method: "POST" });
  };

  const getButtonText = () => {
    if (phase === "creating" || isLoading) return "Creating preview...";
    if (phase === "theme_polling") return "Waiting for theme...";
    if (phase === "job_polling") return "Installing section...";
    if (phase === "success") return "Preview Theme Created";
    return "Create Preview Theme + Install Section";
  };

  return (
    <s-page heading="Section Store Theme Install">
      <s-button
        slot="primary-action"
        onClick={handleCreate}
        disabled={isLoading || phase === "theme_polling" || phase === "job_polling" || phase === "success"}
        {...(isLoading || phase === "theme_polling" || phase === "job_polling" ? { loading: true } : {})}
      >
        {getButtonText()}
      </s-button>

      {error && (
        <s-section heading="Error">
          <s-stack direction="block" gap="base">
            {error.errors?.map((err, i) => (
              <s-text key={i} tone="critical">{err.message}</s-text>
            ))}
            {error.rollbackStatus === "deleted" && (
              <s-text tone="subdued">The preview theme has been automatically deleted.</s-text>
            )}
            {error.copiedThemeId && error.rollbackStatus !== "deleted" && (
              <s-text tone="subdued">
                A preview theme was created but the section could not be installed.
                You can manually delete it from your themes page.
              </s-text>
            )}
          </s-stack>
        </s-section>
      )}

      {result && (
        <s-section heading="Preview Theme Created">
          <s-stack direction="block" gap="base">
            <s-text><strong>Theme Name:</strong> {result.copiedThemeName}</s-text>
            <s-text><strong>Theme ID:</strong> {result.copiedThemeId}</s-text>
            <s-text><strong>Installed File:</strong> {result.installedFilename}</s-text>
            <s-stack direction="inline" gap="base">
              <s-button
                href={result.previewUrl}
                target="_blank"
                variant="primary"
              >
                Preview Theme
              </s-button>
              <s-button
                href={result.customizerUrl}
                target="_blank"
                variant="secondary"
              >
                Open Theme Editor
              </s-button>
            </s-stack>
            <s-text tone="subdued">
              Note: The section has been written to the theme but will not appear on the storefront
              until you manually add it in the Theme Editor.
            </s-text>
          </s-stack>
        </s-section>
      )}
    </s-page>
  );
}

export const headers = (headersArgs) => {
  return boundary.headers(headersArgs);
};
```

- [ ] **Step 2: Commit the full rewrite**

```bash
git add app/routes/app._index.jsx
git commit -m "feat: rewrite index route with theme duplication and section install flow"
```

---

### Task 11: Run graphql-codegen and typecheck

**Files:**
- None (verification step)

- [ ] **Step 1: Regenerate GraphQL types**

```bash
npm run graphql-codegen
```

Expected: generates types in `./app/types` without errors

- [ ] **Step 2: Run typecheck**

```bash
npm run typecheck
```

Expected: passes with no errors

- [ ] **Step 3: Commit type updates**

```bash
git add app/types
git commit -m "chore: regenerate graphql types for April26 API"
```

---

### Task 12: Self-Review

- [ ] **Spec coverage:**
  - Theme duplication without modifying MAIN → Task 7
  - Unpublished copy → Shopify default behavior
  - Section file write → Task 8
  - Preview URL construction → Task 8, Task 6
  - Customizer URL → Task 8, Task 6
  - 20 theme limit check → Task 7
  - Non-blocking relay polling → Tasks 5, 6, 10
  - Rollback on failure → Task 8
  - No auto-publish → Shopify default behavior
  - `write_themes` exemption error handling → Task 7, 8 (userErrors pass through)

- [ ] **Placeholder scan:** No TBD/TODO/implement later. All steps contain complete code.

- [ ] **Type consistency:**
  - `themeId` used consistently as GID string everywhere
  - `jobId` used consistently as GID string
  - `status` values match design doc: `theme_processing`, `theme_ready`, `theme_failed`, `job_processing`, `completed`, `error`
  - `installedFilename` is always `"sections/bc-demo-banner.liquid"`
  - `rollbackStatus` values: `deleted`, `not_attempted`

---

## Execution Handoff

**Plan complete and saved to `docs/superpowers/plans/2026-06-23-section-store-theme-install.md`. Two execution options:**

**1. Subagent-Driven (recommended)** — I dispatch a fresh subagent per task, review between tasks, fast iteration

**2. Inline Execution** — Execute tasks in this session, batch execution with checkpoints for review

**Which approach?**
