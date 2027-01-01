import { AdminPage } from "@/app/admin/admin-page";
import { Comments } from "@/features/articles/comments";
export default function Page() {
  return (
    <AdminPage section="comments">
      <Comments />
    </AdminPage>
  );
}
