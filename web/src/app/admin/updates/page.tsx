import { AdminPage } from "@/app/admin/admin-page";
import { Overview } from "@/components/overview";
export default function Page() {
  return (
    <AdminPage section="updates">
      <Overview />
    </AdminPage>
  );
}
