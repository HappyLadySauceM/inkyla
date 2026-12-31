import { AdminPage } from "@/app/admin/admin-page";
import { ReaderAdmin } from "@/components/reader-admin";
export default function Page() {
  return (
    <AdminPage section="users">
      <ReaderAdmin />
    </AdminPage>
  );
}
