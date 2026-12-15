import { AuthDialogHost } from "@/components/conta/AuthDialog";
import { DemoBanner } from "@/components/layout/DemoBanner";
import { ScrollProgress } from "@/components/layout/ScrollProgress";
import { MobileTabBar } from "@/components/layout/MobileTabBar";
import { PromoBar } from "@/components/layout/PromoBar";
import { SiteFooter } from "@/components/layout/SiteFooter";
import { SiteHeader } from "@/components/layout/SiteHeader";
import { VoucherBanner } from "@/components/layout/VoucherBanner";
import { WhatsAppFloat } from "@/components/ui/WhatsAppFloat";

// Área pública da loja: vitrine, personalizar, carrinho, pedidos e páginas legais.
export default function LojaLayout({ children }: { children: React.ReactNode }) {
  return (
    // no celular a barra de abas fixa ocupa 4rem no rodapé
    <div className="pb-[calc(4rem+env(safe-area-inset-bottom))] md:pb-0">
      <ScrollProgress />
      <PromoBar />
      <SiteHeader />
      {/* quem chegou pelo link do voucher do dono vê que o presente está guardado */}
      <VoucherBanner />
      <DemoBanner />
      {children}
      <SiteFooter />
      <MobileTabBar />
      {/* "Entrar / Criar conta" abre aqui, de qualquer página, sem tirar a pessoa de onde está */}
      <AuthDialogHost />
      {/* só com WhatsApp da loja; no celular, a barra de abas já leva ao contato */}
      <WhatsAppFloat className="max-md:hidden" />
    </div>
  );
}
