import { AdminPage } from "@/app/admin/admin-page";
import { CallDetails } from "@/components/call-details";
export default function Page() {
  return (
    <AdminPage section="calls">
      <CallDetails mcpOnly={false} />
    </AdminPage>
  );
}
