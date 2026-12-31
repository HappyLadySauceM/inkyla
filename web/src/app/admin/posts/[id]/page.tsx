import { AdminPage } from "@/app/admin/admin-page";
import { Writer } from "@/features/writer/writer";
export default async function Page({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  return (
    <AdminPage section="posts" id={id}>
      <Writer id={id} />
    </AdminPage>
  );
}
