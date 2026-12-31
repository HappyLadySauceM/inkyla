import { AdminPage } from "@/app/admin/admin-page";
import { SecurityAdmin } from "@/components/security-admin";
export default function Page() {
  return (
    <AdminPage section="security">
      <SecurityAdmin />
    </AdminPage>
  );
}
