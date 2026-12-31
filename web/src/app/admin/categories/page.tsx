import { AdminPage } from "@/app/admin/admin-page";
import { Terms } from "@/features/articles/terms";
export default function Page() {
  return (
    <AdminPage section="categories">
      <Terms kind="categories" />
    </AdminPage>
  );
}
