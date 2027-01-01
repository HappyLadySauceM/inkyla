import { AdminPage } from "@/app/admin/admin-page";
import { FriendAdmin } from "@/components/friends";
export default function Page() {
  return (
    <AdminPage section="links">
      <FriendAdmin />
    </AdminPage>
  );
}
