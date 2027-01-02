import { Suspense } from "react";
import { SystemLeads } from "../../components/system-screens";
import { AppShell } from "../../components/app-shell";

export default function LeadsPage() {
  return (
    <Suspense fallback={<AppShell title="Khách hàng"><div className="page-body"><div className="toolbar"><span className="skeleton skeleton--line" style={{ width: 220 }} /><span className="skeleton skeleton--line" style={{ width: 150 }} /></div><div className="table-wrap"><table className="data-table leads-table"><tbody>{Array.from({ length: 6 }, (_, row) => <tr className="skeleton-row" key={row}>{Array.from({ length: 7 }, (_, cell) => <td key={cell}><span className="skeleton skeleton--line" style={{ width: 84 }} /></td>)}</tr>)}</tbody></table></div></div></AppShell>}>
      <SystemLeads />
    </Suspense>
  );
}
