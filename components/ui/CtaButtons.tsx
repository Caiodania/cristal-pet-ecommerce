import { FaEnvelope, FaWhatsapp } from "react-icons/fa6";
import { buildMailtoUrl, buildWhatsAppUrl } from "@/lib/contato";
import { Button, type ButtonSize, type ButtonVariant } from "./Button";
import { ArrowRightIcon } from "./icons";

type CtaProps = {
  variant?: ButtonVariant;
  size?: ButtonSize;
  className?: string;
};

type ContactButtonProps = CtaProps & {
  /** Mensagem já escrita (na conversa do WhatsApp ou no corpo do e-mail). */
  message: string;
  /** Assunto do e-mail, quando a loja está sem WhatsApp. */
  subject?: string;
  /** Texto do botão; sem ele, "Falar no WhatsApp" ou "Mandar um e-mail". */
  children?: string;
};

/**
 * Botão de contato com a loja, com a mensagem pronta: abre o WhatsApp (em nova
 * aba) se a loja tiver um; senão, o e-mail (lib/contato.ts).
 */
export function ContactButton({
  message,
  subject,
  children,
  variant = "primary",
  size = "lg",
  className,
}: ContactButtonProps) {
  const whatsapp = buildWhatsAppUrl(message);
  return (
    <Button
      href={whatsapp ?? buildMailtoUrl(subject, message)}
      variant={variant}
      size={size}
      className={className}
      icon={whatsapp ? <FaWhatsapp aria-hidden="true" className="text-xl" /> : <FaEnvelope aria-hidden="true" className="text-lg" />}
    >
      {children ?? (whatsapp ? "Falar no WhatsApp" : "Mandar um e-mail")}
    </Button>
  );
}

/** CTA principal da loja: leva ao configurador. `tamanho` já chega escolhido. */
export function CreateButton({
  variant = "primary",
  size = "lg",
  className,
  children = "Criar minha escultura",
  sizeId,
}: CtaProps & { children?: string; sizeId?: string }) {
  return (
    <Button
      href={sizeId ? `/personalizar?tamanho=${encodeURIComponent(sizeId)}` : "/personalizar"}
      variant={variant}
      size={size}
      className={className}
      icon={<ArrowRightIcon className="text-lg" />}
      iconPosition="end"
    >
      {children}
    </Button>
  );
}
