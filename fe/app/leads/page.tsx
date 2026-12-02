import { Suspense } from "react";
import { SystemLeads } from "../../components/system-screens";

export default function LeadsPage() {
  return (
    <Suspense fallback={<p className="page-body">Đang tải…</p>}>
      <SystemLeads />
    </Suspense>
  );
}
