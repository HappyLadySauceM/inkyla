import { AdminPage } from "@/app/admin/admin-page";
import { PreferencesPage } from "@/features/admin/preferences";
export default function Page() {
  return (
    <AdminPage section="settings">
      <PreferencesPage page="settings" />
    </AdminPage>
  );
}
