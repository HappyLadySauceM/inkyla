import { AdminPage } from "@/app/admin/admin-page";
import { Files } from "@/features/media/files";
export default function Page() {
  return (
    <AdminPage section="media">
      <Files />
    </AdminPage>
  );
}
