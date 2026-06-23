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

async function handleCreatePreview(admin, shop) {
  const themesResponse = await admin.graphql(
    `#graphql
    query ListThemes {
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
        query PollThemeForCreate($id: ID!) {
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
        query GetThemeForUpsert($id: ID!) {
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
        query GetThemeAfterJob($id: ID!) {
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
