import { AdminPage } from "@/app/admin/admin-page";
export default async function Page({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  return <AdminPage section="pages" id={id} />;
}
