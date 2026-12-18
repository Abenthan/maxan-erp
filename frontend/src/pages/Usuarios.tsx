import { useEffect, useState, useCallback } from "react";
import { Link, useNavigate } from "react-router-dom";
import { useApi } from "../context/ApiContext";
import { usePermiso } from "../context/AuthContext";

// Listado de usuarios. Crear y editar se hacen en UsuarioForm
// (/configuracion/usuarios/nuevo y /configuracion/usuarios/:id).

interface Usuario {
  id: number;
  username: string;
  email: string;
  nombres: string;
  apellidos: string;
  activo: boolean;
  roles: { id: number; nombre: string }[];
  tercero_nombre: string | null;
  contacto_nombre: string | null;
}

export default function Usuarios() {
  const api = useApi();
  const navigate = useNavigate();
  const puedeGestionar = usePermiso("usuarios.gestionar");

  const [usuarios, setUsuarios] = useState<Usuario[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  const cargar = useCallback(() => {
    setLoading(true);
    api.get<Usuario[]>("/usuarios")
      .then(setUsuarios)
      .catch((e) => setError(e.message))
      .finally(() => setLoading(false));
  }, [api]);

  useEffect(() => { cargar(); }, [cargar]);

  async function handleEliminar(id: number) {
    if (!confirm("¿Eliminar este usuario?")) return;
    try {
      await api.del(`/usuarios/${id}`);
      cargar();
    } catch (e: any) {
      setError(e.message);
    }
  }

  if (!puedeGestionar) return <div className="p-8 text-center text-red-500">No tienes permiso para gestionar usuarios</div>;
  if (loading && usuarios.length === 0) return <p className="text-gray-500">Cargando...</p>;

  return (
    <div>
      <div className="flex items-center justify-between mb-6">
        <h1 className="text-2xl font-bold text-gray-900">Usuarios</h1>
        <Link to="/configuracion/usuarios/nuevo" className="px-4 py-2 text-sm rounded-lg bg-blue-600 text-white font-semibold hover:bg-blue-700">
          + Nuevo Usuario
        </Link>
      </div>

      {error && <div className="mb-4 p-3 bg-red-50 border border-red-200 rounded text-sm text-red-700">{error}</div>}

      <div className="bg-white rounded-xl border border-gray-200 overflow-hidden">
        <table className="w-full text-sm">
          <thead>
            <tr className="bg-gray-50 border-b text-left">
              <th className="p-3 font-semibold text-gray-600">Usuario</th>
              <th className="p-3 font-semibold text-gray-600">Nombre</th>
              <th className="p-3 font-semibold text-gray-600">Email</th>
              <th className="p-3 font-semibold text-gray-600">Roles</th>
              <th className="p-3 font-semibold text-gray-600">Empresa cliente</th>
              <th className="p-3 font-semibold text-gray-600">Estado</th>
              <th className="p-3 font-semibold text-gray-600">Acción</th>
            </tr>
          </thead>
          <tbody>
            {usuarios.length === 0 ? (
              <tr><td colSpan={7} className="p-8 text-center text-gray-400">No hay usuarios registrados</td></tr>
            ) : usuarios.map((u) => (
              <tr key={u.id} onClick={() => navigate(`/configuracion/usuarios/${u.id}`)} className="border-b hover:bg-gray-50 cursor-pointer">
                <td className="p-3 font-medium">{u.username}</td>
                <td className="p-3">{u.nombres} {u.apellidos}</td>
                <td className="p-3 text-gray-600">{u.email}</td>
                <td className="p-3">{u.roles.map((r) => r.nombre).join(", ") || "-"}</td>
                <td className="p-3">
                  {u.tercero_nombre ? (
                    <>
                      <span>{u.tercero_nombre}</span>
                      {u.contacto_nombre && <span className="block text-xs text-gray-500">{u.contacto_nombre}</span>}
                    </>
                  ) : <span className="text-gray-400">-</span>}
                </td>
                <td className="p-3">
                  <span className={`inline-block px-2 py-0.5 rounded text-xs font-medium ${u.activo ? "bg-green-100 text-green-800" : "bg-red-100 text-red-800"}`}>
                    {u.activo ? "Activo" : "Inactivo"}
                  </span>
                </td>
                <td className="p-3" onClick={(e) => e.stopPropagation()}>
                  <div className="flex gap-1">
                    <Link to={`/configuracion/usuarios/${u.id}`} className="px-3 py-1 text-xs font-medium text-blue-700 bg-blue-100 rounded-lg hover:bg-blue-200">Editar</Link>
                    <button onClick={() => handleEliminar(u.id)} className="px-3 py-1 text-xs font-medium text-red-700 bg-red-100 rounded-lg hover:bg-red-200">Eliminar</button>
                  </div>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
