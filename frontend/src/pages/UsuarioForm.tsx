import { useEffect, useState } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import { useApi } from "../context/ApiContext";

// Página de creación (/configuracion/usuarios/nuevo) y edición
// (/configuracion/usuarios/:id) de usuarios. Reemplaza el antiguo modal.

interface Usuario {
  id: number;
  username: string;
  email: string;
  nombres: string;
  apellidos: string;
  activo: boolean;
  roles: { id: number; nombre: string }[];
  tercero_id: number | null;
  tercero_nombre: string | null;
  contacto_id: number | null;
}

interface Rol {
  id: number;
  nombre: string;
  descripcion: string | null;
  externo: boolean;
}

interface Tercero {
  id: number;
  razon_social: string;
  numero_documento: string | null;
}

interface Contacto {
  id: number;
  nombre: string;
  cargo: string | null;
}

// Rol de los usuarios de empresas cliente (portal de soporte): exige empresa.
// Los roles de cliente (externo) se combinan entre sí, nunca con roles del
// equipo Maxan (el backend aplica las mismas reglas).
const ROL_CLIENTE_HELPDESK = "Cliente Helpdesk";

const FORM_VACIO = { username: "", email: "", nombres: "", apellidos: "", password: "", activo: true, tercero_id: "", contacto_id: "" };

const inputCls = "w-full px-3 py-2 text-sm border border-gray-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500";
const labelCls = "block text-xs font-medium text-gray-500 mb-1";

function Seccion({ titulo, ayuda, children }: { titulo: string; ayuda: string; children: React.ReactNode }) {
  return (
    <section className="grid gap-4 md:grid-cols-3 py-6 border-b border-gray-200 last:border-b-0">
      <div>
        <h2 className="text-sm font-semibold text-gray-800">{titulo}</h2>
        <p className="mt-1 text-xs text-gray-500">{ayuda}</p>
      </div>
      <div className="md:col-span-2">{children}</div>
    </section>
  );
}

export default function UsuarioForm() {
  const api = useApi();
  const navigate = useNavigate();
  const { id } = useParams();
  const esNuevo = !id;

  const [usuario, setUsuario] = useState<Usuario | null>(null);
  const [roles, setRoles] = useState<Rol[]>([]);
  const [terceros, setTerceros] = useState<Tercero[]>([]);
  const [contactos, setContactos] = useState<Contacto[]>([]);
  const [form, setForm] = useState(FORM_VACIO);
  const [selectedRoles, setSelectedRoles] = useState<number[]>([]);
  const [loading, setLoading] = useState(true);
  const [errorCarga, setErrorCarga] = useState("");
  const [error, setError] = useState("");
  const [guardando, setGuardando] = useState(false);

  useEffect(() => {
    let vigente = true;
    setLoading(true);
    Promise.all([
      api.get<Rol[]>("/roles"),
      api.get<Tercero[]>("/terceros?tipo=cliente"),
      esNuevo ? Promise.resolve(null) : api.get<Usuario>(`/usuarios/${id}`),
    ])
      .then(([r, t, u]) => {
        if (!vigente) return;
        setRoles(r);
        setTerceros([...t].sort((a, b) => a.razon_social.localeCompare(b.razon_social, "es")));
        setUsuario(u);
        if (u) {
          setForm({
            username: u.username, email: u.email, nombres: u.nombres, apellidos: u.apellidos,
            password: "", activo: u.activo,
            tercero_id: u.tercero_id ? String(u.tercero_id) : "",
            contacto_id: u.contacto_id ? String(u.contacto_id) : "",
          });
          setSelectedRoles(u.roles.map((x) => x.id));
        }
      })
      .catch((e) => { if (vigente) setErrorCarga(e.message || "No se pudo cargar el usuario"); })
      .finally(() => { if (vigente) setLoading(false); });
    return () => { vigente = false; };
  }, [api, id, esNuevo]);

  // Contactos de la empresa elegida
  useEffect(() => {
    if (!form.tercero_id) { setContactos([]); return; }
    let vigente = true;
    api.get<Contacto[]>(`/generales/contactos?cliente_id=${form.tercero_id}`)
      .then((c) => { if (vigente) setContactos(c); })
      .catch(() => { if (vigente) setContactos([]); });
    return () => { vigente = false; };
  }, [api, form.tercero_id]);

  const rolClienteId = roles.find((r) => r.nombre === ROL_CLIENTE_HELPDESK)?.id ?? null;
  const esCliente = rolClienteId !== null && selectedRoles.includes(rolClienteId);

  // Si la empresa del usuario ya no figura como cliente, se agrega para no perderla en el select.
  const opcionesTercero = usuario?.tercero_id && !terceros.some((t) => t.id === usuario.tercero_id)
    ? [{ id: usuario.tercero_id, razon_social: usuario.tercero_nombre ?? `Tercero ${usuario.tercero_id}`, numero_documento: null }, ...terceros]
    : terceros;

  function handleChange(k: string, v: string | boolean) {
    setForm((prev) => ({ ...prev, [k]: v, ...(k === "tercero_id" ? { contacto_id: "" } : {}) }));
  }

  function toggleRol(rolId: number) {
    setSelectedRoles((prev) => {
      if (prev.includes(rolId)) return prev.filter((r) => r !== rolId);
      // Elegir un rol del otro grupo (cliente / equipo Maxan) quita los del grupo contrario.
      const externo = roles.find((r) => r.id === rolId)?.externo ?? false;
      const mismoGrupo = prev.filter((x) => (roles.find((r) => r.id === x)?.externo ?? false) === externo);
      return [...mismoGrupo, rolId];
    });
  }

  async function handleGuardar(e: React.FormEvent) {
    e.preventDefault();
    if (esCliente && !form.tercero_id) {
      setError(`El rol ${ROL_CLIENTE_HELPDESK} necesita la empresa del usuario`);
      return;
    }
    setGuardando(true);
    setError("");
    const vinculo = {
      tercero_id: form.tercero_id ? Number(form.tercero_id) : null,
      contacto_id: form.contacto_id ? Number(form.contacto_id) : null,
    };
    try {
      if (usuario) {
        const body: any = { username: form.username, email: form.email, nombres: form.nombres, apellidos: form.apellidos, activo: form.activo, ...vinculo };
        if (form.password) body.password = form.password;
        // El backend no deja quitar la empresa a un Cliente Helpdesk ni darle el rol sin empresa:
        // si el rol queda, primero los datos (empresa); si se quita, primero los roles.
        if (esCliente) {
          await api.put(`/usuarios/${usuario.id}`, body);
          await api.put(`/usuarios/${usuario.id}/roles`, { roles: selectedRoles });
        } else {
          await api.put(`/usuarios/${usuario.id}/roles`, { roles: selectedRoles });
          await api.put(`/usuarios/${usuario.id}`, body);
        }
      } else {
        const result = await api.post<{ usuario_id: number }>("/usuarios", { ...form, ...vinculo, empresa_id: 1 });
        await api.put(`/usuarios/${result.usuario_id}/roles`, { roles: selectedRoles });
      }
      navigate("/configuracion/usuarios");
    } catch (e: any) {
      setError(e.message || "Error al guardar");
      setGuardando(false);
    }
  }

  if (loading) return <p className="text-gray-500">Cargando...</p>;
  if (errorCarga) {
    return (
      <div className="max-w-4xl">
        <div className="p-3 bg-red-50 border border-red-200 rounded text-sm text-red-700">{errorCarga}</div>
        <Link to="/configuracion/usuarios" className="inline-block mt-4 text-sm text-blue-700 hover:underline">← Volver a usuarios</Link>
      </div>
    );
  }

  const grupos = [
    { titulo: "Equipo Maxan", lista: roles.filter((r) => !r.externo) },
    { titulo: "Clientes", lista: roles.filter((r) => r.externo) },
  ].filter((g) => g.lista.length > 0);

  return (
    <div className="max-w-4xl">
      <Link to="/configuracion/usuarios" className="text-sm text-gray-500 hover:text-gray-700">← Usuarios</Link>
      <h1 className="mt-1 text-2xl font-bold text-gray-900">
        {usuario ? `${usuario.nombres} ${usuario.apellidos}` : "Nuevo usuario"}
      </h1>
      {usuario && <p className="text-sm text-gray-500">{usuario.username}</p>}

      <form onSubmit={handleGuardar} className="mt-4 bg-white rounded-xl border border-gray-200 px-6">
        <Seccion titulo="Datos de acceso" ayuda="Con el usuario o el email y la contraseña se inicia sesión.">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className={labelCls}>Usuario *</label>
              <input type="text" value={form.username} onChange={(e) => handleChange("username", e.target.value)} required autoFocus={esNuevo} className={inputCls} />
            </div>
            <div>
              <label className={labelCls}>Email *</label>
              <input type="email" value={form.email} onChange={(e) => handleChange("email", e.target.value)} required className={inputCls} />
            </div>
            <div>
              <label className={labelCls}>Nombres *</label>
              <input type="text" value={form.nombres} onChange={(e) => handleChange("nombres", e.target.value)} required className={inputCls} />
            </div>
            <div>
              <label className={labelCls}>Apellidos *</label>
              <input type="text" value={form.apellidos} onChange={(e) => handleChange("apellidos", e.target.value)} required className={inputCls} />
            </div>
            <div>
              <label className={labelCls}>Contraseña {usuario ? "(vacío = mantener la actual)" : "*"}</label>
              <input type="password" value={form.password} onChange={(e) => handleChange("password", e.target.value)} required={!usuario} minLength={6} autoComplete="new-password" className={inputCls} />
            </div>
            <div className="flex items-end pb-2">
              <label className="flex items-center gap-2 text-sm">
                <input type="checkbox" checked={form.activo} onChange={(e) => handleChange("activo", e.target.checked)} className="rounded border-gray-300" />
                <span className="text-gray-700">Usuario activo</span>
              </label>
            </div>
          </div>
        </Seccion>

        <Seccion titulo="Roles" ayuda="Los roles de cliente se pueden combinar entre sí, pero no con los del equipo Maxan.">
          <div className="space-y-4">
            {grupos.map((grupo) => (
              <div key={grupo.titulo}>
                <p className="text-xs font-medium text-gray-400 uppercase tracking-wide mb-2">{grupo.titulo}</p>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                  {grupo.lista.map((rol) => (
                    <label key={rol.id} className="flex items-start gap-2 text-sm cursor-pointer">
                      <input
                        type="checkbox"
                        checked={selectedRoles.includes(rol.id)}
                        onChange={() => toggleRol(rol.id)}
                        className="mt-0.5 rounded border-gray-300"
                      />
                      <span>
                        <span className="text-gray-800">{rol.nombre}</span>
                        {rol.descripcion && <span className="block text-xs text-gray-400">{rol.descripcion}</span>}
                      </span>
                    </label>
                  ))}
                </div>
              </div>
            ))}
          </div>
        </Seccion>

        <Seccion
          titulo="Portal de soporte"
          ayuda="Empresa cliente del usuario: en el portal solo verá los casos y equipos de esta empresa. Obligatoria con el rol Cliente Helpdesk."
        >
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className={labelCls}>Empresa cliente {esCliente && "*"}</label>
              <select value={form.tercero_id} onChange={(e) => handleChange("tercero_id", e.target.value)} required={esCliente} className={`${inputCls} bg-white`}>
                <option value="">Sin empresa</option>
                {opcionesTercero.map((t) => (
                  <option key={t.id} value={t.id}>
                    {t.razon_social}{t.numero_documento ? ` (${t.numero_documento})` : ""}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className={labelCls}>Contacto</label>
              <select
                value={form.contacto_id}
                onChange={(e) => handleChange("contacto_id", e.target.value)}
                disabled={!form.tercero_id}
                className={`${inputCls} bg-white disabled:bg-gray-100 disabled:text-gray-400`}
              >
                <option value="">{form.tercero_id ? (contactos.length ? "Sin contacto" : "La empresa no tiene contactos") : "Elige primero la empresa"}</option>
                {contactos.map((c) => (
                  <option key={c.id} value={c.id}>{c.nombre}{c.cargo ? ` · ${c.cargo}` : ""}</option>
                ))}
              </select>
              <p className="mt-1 text-xs text-gray-400">Los casos que cree desde el portal quedan a nombre de este contacto.</p>
            </div>
          </div>
        </Seccion>

        {error && <div className="mb-4 p-3 bg-red-50 border border-red-200 rounded text-sm text-red-700">{error}</div>}

        <div className="flex justify-end gap-3 py-4 border-t border-gray-200">
          <Link to="/configuracion/usuarios" className="px-4 py-2 text-sm rounded-lg border border-gray-300 text-gray-700 hover:bg-gray-50">Cancelar</Link>
          <button type="submit" disabled={guardando} className="px-6 py-2 text-sm rounded-lg bg-blue-600 text-white font-semibold hover:bg-blue-700 disabled:opacity-50">
            {guardando ? "Guardando..." : usuario ? "Guardar cambios" : "Crear usuario"}
          </button>
        </div>
      </form>
    </div>
  );
}
