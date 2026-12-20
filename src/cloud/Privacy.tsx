import type { ReactNode } from 'react'
import { ShieldCheck, Eye, Trash, DownloadSimple, Lock, ArrowLeft } from '@phosphor-icons/react'

// Política de privacidad en lenguaje sencillo. Página pública (/privacidad):
// se puede abrir sin cuenta, antes de registrarse.
export const PRIVACY_UPDATED = '21 de diciembre de 2026'

function Block({ icon, title, children }: { icon: ReactNode; title: string; children: ReactNode }) {
  return (
    <section className="rounded-2xl bg-white p-5 shadow-[0_8px_24px_-14px_rgba(43,39,34,0.2)] ring-1 ring-slate-200/70">
      <h2 className="mb-2 flex items-center gap-2 text-lg font-bold text-slate-900">
        <span className="grid h-9 w-9 shrink-0 place-items-center rounded-xl bg-teal-50 text-teal-700">{icon}</span>
        {title}
      </h2>
      <div className="space-y-2 text-[15px] leading-relaxed text-slate-700">{children}</div>
    </section>
  )
}

export default function Privacy() {
  return (
    <div className="min-h-dvh bg-cream px-4 pb-12 pt-[calc(1.25rem+env(safe-area-inset-top))]">
      <div className="mx-auto max-w-2xl space-y-4">
        <a href="#/" className="inline-flex min-h-10 items-center gap-1.5 text-sm font-semibold text-teal-700"><ArrowLeft size={16} weight="bold" /> Volver a GEmprende</a>
        <div className="flex items-center gap-3">
          <img src="/logo-mark.png" alt="" className="h-12 w-12 rounded-2xl" />
          <div>
            <h1 className="text-[1.8rem] font-bold leading-tight text-slate-900">Tu privacidad</h1>
            <p className="text-sm text-slate-500">Actualizada el {PRIVACY_UPDATED}</p>
          </div>
        </div>

        <div className="rounded-2xl bg-teal-700 p-5 text-white">
          <p className="text-lg font-bold">Tus datos son tuyos.</p>
          <p className="mt-1 text-[15px] text-teal-50">
            Se guardan en la nube solo para protegerlos y para que puedas usar GEmprende en otro teléfono,
            un ordenador o donde estés. Nunca los vendemos.
          </p>
        </div>

        <Block icon={<Lock size={20} weight="duotone" />} title="Dónde se guardan">
          <p>Primero <b>en tu teléfono</b> (por eso funciona sin internet) y, cuando hay conexión, en nuestra
            <b> nube</b>, para que no los pierdas aunque se rompa o cambies de teléfono.</p>
          <p>Para entrar usas tu teléfono o tu correo y una contraseña. No te enviamos SMS ni publicidad.</p>
        </Block>

        <Block icon={<Eye size={20} weight="duotone" />} title="Quién ve tu negocio">
          <p><b>Tú</b> y las personas que tú invites, por ejemplo un empleado.</p>
          <p>Para mantener y mejorar la app, el equipo de GEmprende puede ver información general de los negocios
            registrados (nombre, tipo y actividad). Nunca vendemos ni compartimos los datos de tu negocio.</p>
        </Block>

        <Block icon={<DownloadSimple size={20} weight="duotone" />} title="Tus derechos">
          <p>En <b>Ajustes → Privacidad y tus datos</b> puedes descargar tus datos o borrar tu cuenta.</p>
          <p>Seguimos la Ley 1/2016 de Protección de Datos Personales de Guinea Ecuatorial.</p>
        </Block>

        <Block icon={<ShieldCheck size={20} weight="duotone" />} title="Seguridad">
          <p>La conexión va cifrada y cada negocio está separado de los demás. Usa una contraseña que no uses en
            otros sitios y no la compartas.</p>
        </Block>

        <p className="flex items-center justify-center gap-1.5 pt-2 text-center text-xs text-slate-500">
          <Trash size={14} /> Si borras la app del teléfono, tus datos siguen en la nube hasta que borres tu cuenta.
        </p>
      </div>
    </div>
  )
}
