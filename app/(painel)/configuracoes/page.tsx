import Link from "next/link";
import { redirect } from "next/navigation";
import { auth } from "@/lib/auth";
import { carregarConfiguracoes } from "@/lib/settings";
import TopBar from "@/components/TopBar";
import FormConfiguracoes from "@/components/FormConfiguracoes";

export default async function ConfiguracoesPage() {
  const session = await auth();
  if (!session?.user) {
    redirect("/login");
  }
  if (session.user.role !== "OWNER") {
    redirect("/dashboard");
  }

  const config = await carregarConfiguracoes(session.user.establishmentId);
  if (!config) {
    redirect("/dashboard");
  }

  return (
    <div className="min-h-screen">
      <TopBar establishmentName={config.name} role={session.user.role} />

      <main className="mx-auto max-w-4xl px-6 py-10">
        <Link
          href="/dashboard"
          className="mb-4 inline-flex items-center gap-1 rounded-lg px-3 py-1.5 text-sm font-medium text-accent transition-colors hover:bg-accentSoft focus:outline-none focus-visible:ring-2 focus-visible:ring-accent"
        >
          ← Voltar ao painel
        </Link>

        <h1 className="text-2xl font-semibold text-slate-900">Configurações</h1>
        <p className="mb-6 mt-1 text-sm text-slate-600">
          Defina como o seu estabelecimento funciona. O atendimento pelo WhatsApp
          passa a usar estes valores na hora.
        </p>
        <FormConfiguracoes inicial={config} />
      </main>
    </div>
  );
}