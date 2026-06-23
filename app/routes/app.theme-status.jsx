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
    query GetThemeStatus($id: ID!) {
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
