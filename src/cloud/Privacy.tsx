import type { ReactNode } from 'react'
import { ShieldCheck, Eye, EyeSlash, ChartBar, Trash, DownloadSimple, Lock, ArrowLeft } from '@phosphor-icons/react'

// Política de privacidad en lenguaje sencillo. Página pública (/privacidad):
// se puede abrir sin cuenta, antes de registrarse.
export const PRIVACY_UPDATED = '22 de octubre de 2026'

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
            Solo tú y las personas que invites a tu negocio podéis ver tus ventas, clientes, facturas y fichas.
            El equipo de GEmprende solo ve totales del mes, para ayudarte y para conocer cómo les va a los
            emprendedores del país. Nunca vendemos tus datos.
          </p>
        </div>

        <Block icon={<Lock size={20} weight="duotone" />} title="Qué guardamos y dónde">
          <p>Lo que apuntas en la app: ventas, gastos, facturas, clientes, productos y, si usas ese módulo, fichas.</p>
          <p>Se guarda primero <b>en tu teléfono</b> (por eso funciona sin internet) y, cuando hay conexión, en
            nuestra <b>nube</b> protegida, para que no lo pierdas y puedas usarlo en otro aparato.</p>
          <p>Para entrar usas tu teléfono o tu correo y una contraseña. No te enviamos SMS ni publicidad.</p>
        </Block>

        <Block icon={<Eye size={20} weight="duotone" />} title="Quién puede ver tu negocio">
          <p><b>Tú</b> y las personas que tú invites (por ejemplo, un empleado). Nadie más puede abrir tu negocio.</p>
          <p>El <b>equipo de GEmprende</b> solo puede ver, de cada negocio: el nombre del negocio y de su dueño, el tipo de negocio, cuántas personas lo usan y
            <b> los totales de cada mes</b> (cuánto has vendido, gastado y te deben, y cuántos movimientos has apuntado).</p>
        </Block>

        <Block icon={<EyeSlash size={20} weight="duotone" />} title="Lo que el equipo de GEmprende NO puede ver">
          <ul className="list-disc space-y-1 pl-5">
            <li>Los nombres y teléfonos de tus clientes y proveedores.</li>
            <li>Lo que escribes en cada venta o gasto, ni tus facturas una a una.</li>
            <li>Tus fichas o expedientes.</li>
          </ul>
          <p>No es solo una promesa: la base de datos está configurada para que no podamos leerlo.</p>
        </Block>

        <Block icon={<ChartBar size={20} weight="duotone" />} title="Para qué usamos los totales">
          <p>Para <b>ayudarte</b> (por ejemplo, avisarte si llevas meses gastando más de lo que vendes) y para hacer
            <b> estadísticas anónimas</b> sobre cómo les va a los emprendedores de Guinea Ecuatorial: qué sectores
            crecen y dónde hace falta apoyo.</p>
          <p>Esas estadísticas agrupan como mínimo <b>5 negocios</b> del mismo sector, así que nadie puede saber
            cuánto vende un negocio concreto. Solo compartimos con otras entidades esas cifras anónimas, nunca datos
            de un negocio.</p>
        </Block>

        <Block icon={<DownloadSimple size={20} weight="duotone" />} title="Tus derechos">
          <p>En <b>Ajustes → Privacidad y tus datos</b> puedes:</p>
          <ul className="list-disc space-y-1 pl-5">
            <li><b>Descargar tus datos</b> en un archivo.</li>
            <li><b>Borrar tu cuenta</b>: se borran tus negocios y todos sus datos de nuestra nube.</li>
          </ul>
          <p>Seguimos los principios de la Ley 1/2016 de Protección de Datos Personales de Guinea Ecuatorial:
            consentimiento, finalidad clara y solo los datos necesarios.</p>
        </Block>

        <Block icon={<ShieldCheck size={20} weight="duotone" />} title="Seguridad">
          <p>La conexión va cifrada (https) y cada negocio está separado de los demás. Usa una contraseña que no
            uses en otros sitios y no la compartas: quien la tenga puede entrar en tu negocio.</p>
        </Block>

        <p className="flex items-center justify-center gap-1.5 pt-2 text-center text-xs text-slate-500">
          <Trash size={14} /> Si borras la app del teléfono, tus datos siguen en la nube hasta que borres tu cuenta.
        </p>
      </div>
    </div>
  )
}
