import { Suspense } from "react";
import { AdminGate } from "@/components/admin/AdminGate";
import { Vouchers } from "@/components/admin/Vouchers";
import { Loading } from "@/components/ui/Status";

// Vouchers de presente (painel do dono). A proteção de verdade está no servidor.
// A busca pode vir na query string (?q=CÓDIGO), por isso o Suspense.
export default function AdminVouchersPage() {
  return (
    <AdminGate>
      <Suspense fallback={<Loading>Carregando…</Loading>}>
        <Vouchers />
      </Suspense>
    </AdminGate>
  );
}
