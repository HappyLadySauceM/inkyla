import { AdminPage } from "@/app/admin/admin-page";
import { PreferencesPage } from "@/features/admin/preferences";
export default function Page() {
  const id = "mcp";
  return (
    <AdminPage section="ai" id={id}>
      <PreferencesPage page="mcp" />
    </AdminPage>
  );
}
