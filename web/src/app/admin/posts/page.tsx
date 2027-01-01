import { AdminPage } from "@/app/admin/admin-page";
import { Articles } from "@/features/articles/articles";
export default function Page() {
  return (
    <AdminPage section="posts">
      <Articles />
    </AdminPage>
  );
}
