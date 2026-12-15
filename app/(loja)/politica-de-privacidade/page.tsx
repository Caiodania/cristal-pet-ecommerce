import type { Metadata } from "next";
import { ContactChannels, LegalPage, StoreIdentity, TextLink, type LegalSection } from "@/components/sections/LegalPage";
import { site } from "@/content/site";

// Texto escrito a partir do que o site faz de verdade (dados, serviços e prazos
// conferidos no código em 14/12/2026). Mudou um serviço (ex.: ligou o login com
// Google ou o Cloudflare Turnstile) ou um prazo? Atualize aqui também.
// noindex até a revisão jurídica (TODO-CLIENTE).
export const metadata: Metadata = {
  title: "Política de privacidade",
  description: `Como a ${site.name} trata os seus dados e as fotos do seu pet, de acordo com a LGPD.`,
  robots: { index: false, follow: true },
};

const sections: LegalSection[] = [
  {
    id: "quem-somos",
    title: "Quem cuida dos seus dados",
    content: (
      <>
        <p>
          Quem decide como e para que os seus dados pessoais são usados neste site (a &quot;controladora&quot;, na
          linguagem da lei) é <StoreIdentity />.
        </p>
        <p>
          Para qualquer assunto sobre os seus dados, fale com a gente <ContactChannels />.
        </p>
      </>
    ),
  },
  {
    id: "dados",
    title: "Quais dados coletamos",
    content: (
      <ul>
        <li>
          <strong>Conta:</strong> nome, e-mail e senha. A senha fica com o nosso serviço de login (Supabase), guardada de
          forma protegida: nem a nossa equipe consegue vê-la.
        </li>
        <li>
          <strong>Fotos e escolhas:</strong> a foto do seu pet, o nome que vai na base, o tamanho, o tipo e a cor, as
          prévias criadas a partir da foto e o arquivo 3D da escultura.
        </li>
        <li>
          <strong>Pedido:</strong> nome de quem recebe, WhatsApp, e-mail da conta, forma de entrega, endereço (na
          entrega), observações, as esculturas, os valores, o frete e o voucher usado.
        </li>
        <li>
          <strong>Pagamento:</strong> o pagamento é feito no site do Mercado Pago. Recebemos dele só a situação do
          pagamento, a forma (Pix, cartão ou saldo), as parcelas, o valor, a data e o número do pagamento.{" "}
          <strong>Não recebemos nem guardamos os dados do seu cartão.</strong>
        </li>
        <li>
          <strong>Dados técnicos:</strong> o endereço IP de quem gera uma prévia é guardado só como um código embaralhado
          (não dá para voltar ao número), para limitar abusos. O serviço de hospedagem do site também registra dados
          técnicos de acesso, como IP, data e hora.
        </li>
      </ul>
    ),
  },
  {
    id: "uso",
    title: "Para que usamos os dados",
    content: (
      <>
        <p>Cada uso tem uma base na Lei Geral de Proteção de Dados (LGPD, Lei 13.709/2018):</p>
        <ul>
          <li>
            Criar e manter a sua conta e deixar você entrar nela: <strong>execução do contrato</strong> (art. 7º, V).
          </li>
          <li>
            Criar a prévia com inteligência artificial e produzir a escultura do seu pedido:{" "}
            <strong>execução do contrato</strong>.
          </li>
          <li>
            Receber o pagamento, entregar a escultura e falar com você sobre o pedido, inclusive pelo WhatsApp:{" "}
            <strong>execução do contrato</strong>.
          </li>
          <li>
            Limitar o número de prévias e evitar abusos e fraudes: <strong>legítimo interesse</strong> (art. 7º, IX), para
            o serviço continuar funcionando para todos.
          </li>
          <li>
            Cumprir obrigações legais, como as fiscais e as do Código de Defesa do Consumidor:{" "}
            <strong>obrigação legal</strong> (art. 7º, II).
          </li>
          <li>
            Mostrar a escultura do seu pet nos exemplos do site ou nas redes sociais: <strong>só com a sua autorização</strong>{" "}
            (consentimento, art. 7º, I), que você pode retirar quando quiser.
          </li>
        </ul>
        <p>
          Não vendemos os seus dados e não os usamos para propaganda de outras empresas. Os únicos e-mails automáticos
          do site são os da conta: a confirmação do cadastro e a recuperação de senha.
        </p>
      </>
    ),
  },
  {
    id: "ia",
    title: "A foto do seu pet e a inteligência artificial",
    content: (
      <>
        <p>
          A prévia é criada por um serviço de inteligência artificial do Google (Gemini): enviamos a foto do seu pet e
          as opções escolhidas, e ele devolve a imagem da escultura. Depois do pedido, a prévia aprovada (não a foto
          original) vai para outro serviço de inteligência artificial, o Meshy, que cria o modelo 3D usado na
          impressão.
        </p>
        <p>
          Esses serviços recebem as imagens só para fazer esse trabalho e as tratam de acordo com as condições de uso
          deles. Por isso, envie só fotos do seu pet: evite fotos em que apareçam pessoas, documentos ou outras
          informações pessoais.
        </p>
        <p>
          Como a inteligência artificial interpreta a foto, a escultura não é uma cópia exata do seu pet: veja o que
          esperar nos <TextLink href="/termos-de-uso#ia">Termos de uso</TextLink>.
        </p>
      </>
    ),
  },
  {
    id: "compartilhamento",
    title: "Com quem compartilhamos",
    content: (
      <>
        <p>Só com quem precisamos para o site e o seu pedido funcionarem:</p>
        <ul>
          <li>
            <strong>Supabase:</strong> banco de dados, arquivos (fotos, prévias e modelos 3D) e login.
          </li>
          <li>
            <strong>Netlify:</strong> hospedagem do site e do servidor.
          </li>
          <li>
            <strong>Google (Gemini):</strong> criação da prévia.
          </li>
          <li>
            <strong>Meshy:</strong> criação do modelo 3D a partir da prévia.
          </li>
          <li>
            <strong>Mercado Pago:</strong> pagamento. Recebe o seu nome, e-mail e telefone e os itens do pedido.
          </li>
          <li>
            <strong>ViaCEP:</strong> preenchimento do endereço pelo CEP (só o CEP é enviado).
          </li>
          <li>
            <strong>Quem faz a entrega</strong> (Correios ou transportadora): nome, endereço e telefone de quem recebe.
          </li>
          <li>
            <strong>Autoridades públicas</strong>, quando a lei exigir.
          </li>
        </ul>
      </>
    ),
  },
  {
    id: "fora-do-brasil",
    title: "Dados fora do Brasil",
    content: (
      <p>
        Alguns desses serviços guardam ou processam dados em servidores fora do Brasil (por exemplo, nos Estados
        Unidos). Essa transferência é necessária para prestar o serviço que você contratou e segue as regras do artigo
        33 da LGPD.
      </p>
    ),
  },
  {
    id: "prazos",
    title: "Por quanto tempo guardamos",
    content: (
      <ul>
        <li>
          <strong>Conta:</strong> enquanto ela existir.
        </li>
        <li>
          <strong>Fotos, prévias e arquivos 3D:</strong> enquanto a sua conta existir, para você ver as suas criações e
          para a gente produzir e, se for preciso, refazer a escultura. Você pode pedir para apagar quando quiser.
        </li>
        <li>
          <strong>Pedidos</strong> (dados da compra, da entrega e do pagamento): pelo prazo exigido pelas leis fiscais e
          de defesa do consumidor (em geral, 5 anos), mesmo que a conta seja excluída.
        </li>
        <li>
          <strong>Login:</strong> você continua conectado no aparelho por até 30 dias.
        </li>
      </ul>
    ),
  },
  {
    id: "cookies",
    title: "Cookies e dados no navegador",
    content: (
      <>
        <p>Usamos só o necessário para o site funcionar:</p>
        <ul>
          <li>um cookie de sessão, que mantém você conectado à conta por até 30 dias;</li>
          <li>o armazenamento do próprio navegador, para guardar o carrinho, o voucher e a criação em andamento.</li>
        </ul>
        <p>Não usamos cookies de propaganda nem de análise de visitas.</p>
      </>
    ),
  },
  {
    id: "seguranca",
    title: "Segurança",
    content: (
      <p>
        O site usa conexão segura (HTTPS). As fotos e os arquivos ficam num armazenamento privado e só abrem por links
        temporários, e os dados dos pedidos só aparecem para a conta do dono da loja. Nenhum sistema é 100% seguro: se
        acontecer um incidente que possa trazer risco a você, avisaremos você e a Autoridade Nacional de Proteção de
        Dados (ANPD), como manda a lei.
      </p>
    ),
  },
  {
    id: "direitos",
    title: "Os seus direitos",
    content: (
      <>
        <p>Pela LGPD (art. 18), você pode pedir a qualquer momento:</p>
        <ul>
          <li>a confirmação de que tratamos os seus dados e o acesso a eles;</li>
          <li>a correção de dados incompletos, errados ou desatualizados;</li>
          <li>a anonimização, o bloqueio ou a eliminação de dados desnecessários ou tratados em desacordo com a lei;</li>
          <li>a portabilidade dos dados para outro fornecedor;</li>
          <li>a informação sobre com quem compartilhamos os seus dados;</li>
          <li>a retirada do consentimento e a eliminação dos dados tratados com ele;</li>
          <li>a exclusão da sua conta, com as fotos e as prévias (os pedidos ficam guardados pelo prazo da lei).</li>
        </ul>
        <p>
          Para isso, fale com a gente <ContactChannels />. Respondemos em até 15 dias. Você também pode reclamar à
          Autoridade Nacional de Proteção de Dados (ANPD).
        </p>
      </>
    ),
  },
  {
    id: "menores",
    title: "Menores de idade",
    content: <p>Para criar uma conta e comprar no site, é preciso ter 18 anos ou mais.</p>,
  },
  {
    id: "mudancas",
    title: "Mudanças nesta política",
    content: (
      <p>
        Podemos atualizar esta política quando o site mudar. A data da última atualização fica no topo da página e, se a
        mudança for importante, avisamos no site.
      </p>
    ),
  },
];

export default function PoliticaDePrivacidadePage() {
  return (
    <LegalPage
      title="Política de privacidade"
      intro={`Como a ${site.name} trata os seus dados e as fotos do seu pet, de acordo com a Lei Geral de Proteção de Dados (LGPD).`}
      sections={sections}
    />
  );
}
