/**
 * Botón "Actualizar": vuelve a pedir los datos al servidor sin recargar la página,
 * por lo que se conservan los filtros, el orden y la posición del usuario.
 * Útil porque el sistema se usa en varios equipos a la vez.
 */
export default function BotonActualizar({ onClick, loading = false }: { onClick: () => void; loading?: boolean }) {
  return (
    <button
      type="button"
      onClick={() => onClick()}
      disabled={loading}
      title="Recargar la información manteniendo los filtros"
      className="px-4 py-2 text-sm rounded-lg border border-gray-300 text-gray-700 bg-white hover:bg-gray-50 disabled:opacity-50 shrink-0"
    >
      {loading ? "Actualizando..." : "↻ Actualizar"}
    </button>
  );
}
