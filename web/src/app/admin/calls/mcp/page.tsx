import { AdminPage } from "@/app/admin/admin-page";
import { CallDetails } from "@/components/call-details";
export default function Page() {
  const id = "mcp";
  return (
    <AdminPage section="calls" id={id}>
      <CallDetails mcpOnly={true} />
    </AdminPage>
  );
}
