// Contraseñas demasiado fáciles. Además de ser inseguras, Chrome avisa al usuario
// de que «la contraseña apareció en una filtración de datos», y la gente cree que
// la filtración es de GEmprende. Por eso no se aceptan al crear la cuenta.
const COMMON = new Set([
  '123456', '1234567', '12345678', '123456789', '1234567890', '0123456789', '654321', '987654321',
  '123123', '123321', '112233', '121212', '159753', '147258', '147258369', '111222', '102030',
  'password', 'contraseña', 'contrasena', 'qwerty', 'qwertyuiop', 'azerty', 'abc123', 'abcdef', 'abcd1234',
  'iloveyou', 'teamo', 'guinea', 'malabo', 'bata', 'gemprende', 'emprende',
])

function isSequence(p: string): boolean {
  if (p.length < 6) return false
  const codes = [...p].map((c) => c.charCodeAt(0))
  const step = codes[1] - codes[0]
  return Math.abs(step) === 1 && codes.every((c, i) => i === 0 || c - codes[i - 1] === step)
}

/** Motivo por el que la contraseña es demasiado fácil, o null si vale. */
export function weakPasswordReason(password: string, identifier: string): string | null {
  const p = password.trim().toLowerCase()
  if (p.length < 6) return 'La contraseña debe tener al menos 6 caracteres.'
  if (COMMON.has(p) || /^(.)\1+$/.test(p) || isSequence(p)) {
    return 'Esa contraseña es demasiado fácil (por ejemplo 123456). Usa una que solo sepas tú, mezclando números y letras.'
  }
  const id = identifier.toLowerCase().split('@')[0].replace(/\D/g, '') || identifier.toLowerCase().split('@')[0]
  if (id && (p === id || p === id.slice(-6) || p === id.slice(-8))) {
    return 'No uses tu número de teléfono como contraseña.'
  }
  return null
}
