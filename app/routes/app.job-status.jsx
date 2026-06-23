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
    query GetThemeForJob($id: ID!) {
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
