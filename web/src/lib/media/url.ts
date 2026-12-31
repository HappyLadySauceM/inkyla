export const file = (id: string) =>
  "/api/v1/files/" + encodeURIComponent(id) + "/bytes";
