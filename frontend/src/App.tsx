import { BrowserRouter, Route, Routes, Link, useLocation } from "react-router-dom";
import Layout from "./components/Layout";
import InventarioLayout from "./components/InventarioLayout";
import TiendaLayout from "./components/TiendaLayout";
import HelpdeskLayout from "./components/HelpdeskLayout";
import HelpdeskLayoutSidebar from "./components/HelpdeskLayoutSidebar";
import BasesDeDatosLayout from "./components/BasesDeDatosLayout";
import ProtectedRoute from "./components/ProtectedRoute";
import Login from "./pages/Login";
import Register from "./pages/Register";
import Inicio from "./pages/Inicio";
import Dashboard from "./pages/Dashboard";
import Facturas from "./pages/Facturas";
import Factura from "./pages/Factura";
import NuevaFactura from "./pages/NuevaFactura";
import Productos from "./pages/Productos";
import ProductoDetalleInventario from "./pages/ProductoDetalleInventario";
import GestionTienda from "./pages/GestionTienda";
import EditarProductoTienda from "./pages/EditarProductoTienda";
import Gastos from "./pages/Gastos";
import Compras from "./pages/Compras";
import NuevaCompra from "./pages/NuevaCompra";
import CompraDetalle from "./pages/CompraDetalle";
import NotasCredito from "./pages/NotasCredito";
import NuevaNotaCredito from "./pages/NuevaNotaCredito";
import NuevaVenta from "./pages/NuevaVenta";
import VentasItems from "./pages/VentasItems";
import GastosPorVentaItem from "./pages/GastosPorVentaItem";
import Inventario from "./pages/Inventario";
import MovimientosInventario from "./pages/MovimientosInventario";
import IngresosInventario from "./pages/IngresosInventario";
import NuevoIngresoInventario from "./pages/NuevoIngresoInventario";
import Utilidad from "./pages/Utilidad";
import Ingresos from "./pages/Ingresos";
import Cartera from "./pages/Cartera";
import Pagos from "./pages/Pagos";
import NuevoPago from "./pages/NuevoPago";
import Anticipos from "./pages/Anticipos";
import NuevoAnticipo from "./pages/NuevoAnticipo";
import Retenciones from "./pages/Retenciones";
import Terceros from "./pages/Terceros";
import Contactos from "./pages/Contactos";
import NuevoTercero from "./pages/NuevoTercero";
import NuevoGasto from "./pages/NuevoGasto";
import NuevoProducto from "./pages/NuevoProducto";
import Usuarios from "./pages/Usuarios";
import UsuarioForm from "./pages/UsuarioForm";
import Roles from "./pages/Roles";
import Backup from "./pages/Backup";
import HelpdeskClientes from "./pages/helpdesk/Clientes";
import ClienteDetalle from "./pages/helpdesk/ClienteDetalle";
import ClienteDashboard from "./pages/helpdesk/ClienteDashboard";
import RecursoDetalle from "./pages/helpdesk/RecursoDetalle";
import Recursos from "./pages/helpdesk/Recursos";
import RegistrarPC from "./pages/helpdesk/RegistrarPC";
import Casos from "./pages/helpdesk/Casos";
import CasoDetalle from "./pages/helpdesk/CasoDetalle";
import CasoNuevo from "./pages/helpdesk/CasoNuevo";
import Reportes from "./pages/helpdesk/Reportes";
import ReporteDetalle from "./pages/helpdesk/ReporteDetalle";
import NuevoRecurso from "./pages/helpdesk/NuevoRecurso";
import Mantenimientos from "./pages/helpdesk/Mantenimientos";
import MantenimientoNuevo from "./pages/helpdesk/MantenimientoNuevo";
import MantenimientoDetalle from "./pages/helpdesk/MantenimientoDetalle";
import CategoriasCaso from "./pages/helpdesk/CategoriasCaso";
import TiposDetalle from "./pages/helpdesk/TiposDetalle";
import ConfiguracionHelpdesk from "./pages/helpdesk/ConfiguracionHelpdesk";
import RecursosGlobal from "./pages/helpdesk/RecursosGlobal";
import CRM from "./pages/CRM";
import { ApiProvider } from "./context/ApiContext";
import { DashboardProvider } from "./context/DashboardContext";
import { HelpdeskProvider, useHelpdesk } from "./context/HelpdeskContext";
import { useAuth } from "./context/AuthContext";

function FinancieroRoutes() {
  return (
    <Layout>
      <Routes>
        <Route path="/" element={<ProtectedRoute><Dashboard /></ProtectedRoute>} />
        <Route path="facturas" element={<ProtectedRoute permiso="facturas.ver"><Facturas /></ProtectedRoute>} />
        <Route path="factura/:id" element={<ProtectedRoute permiso="facturas.ver"><Factura /></ProtectedRoute>} />
        <Route path="nueva-factura" element={<ProtectedRoute permiso="facturas.crear"><NuevaFactura /></ProtectedRoute>} />
        <Route path="gastos" element={<ProtectedRoute permiso="gastos.ver"><Gastos /></ProtectedRoute>} />
        <Route path="nuevo-gasto" element={<ProtectedRoute permiso="gastos.gestionar"><NuevoGasto /></ProtectedRoute>} />
        <Route path="compras" element={<ProtectedRoute permiso="compras.ver"><Compras /></ProtectedRoute>} />
        <Route path="nueva-compra" element={<ProtectedRoute permiso="compras.crear"><NuevaCompra /></ProtectedRoute>} />
        <Route path="compra/:id" element={<ProtectedRoute permiso="compras.ver"><CompraDetalle /></ProtectedRoute>} />
        <Route path="notas-credito" element={<ProtectedRoute permiso="notas_credito.ver"><NotasCredito /></ProtectedRoute>} />
        <Route path="notas-credito/nueva" element={<ProtectedRoute permiso="notas_credito.gestionar"><NuevaNotaCredito /></ProtectedRoute>} />
        <Route path="nueva-venta" element={<ProtectedRoute permiso="ventas.crear"><NuevaVenta /></ProtectedRoute>} />
        <Route path="nueva-venta/:id" element={<ProtectedRoute permiso="ventas.crear"><NuevaVenta /></ProtectedRoute>} />
        <Route path="ventas-items" element={<ProtectedRoute permiso="ventas.ver"><VentasItems /></ProtectedRoute>} />
        <Route path="ventas-items/:id/gastos" element={<ProtectedRoute permiso="gastos.ver"><GastosPorVentaItem /></ProtectedRoute>} />
        <Route path="utilidad" element={<ProtectedRoute permiso="utilidad.ver"><Utilidad /></ProtectedRoute>} />
        <Route path="ingresos" element={<ProtectedRoute permiso="cartera.ver"><Ingresos /></ProtectedRoute>} />
        <Route path="cartera" element={<ProtectedRoute permiso="cartera.ver"><Cartera /></ProtectedRoute>} />
        <Route path="cartera/pagos" element={<ProtectedRoute permiso="cartera.ver"><Pagos /></ProtectedRoute>} />
        <Route path="cartera/nuevo-pago" element={<ProtectedRoute permiso="cartera.gestionar"><NuevoPago /></ProtectedRoute>} />
        <Route path="cartera/anticipos" element={<ProtectedRoute permiso="cartera.ver"><Anticipos /></ProtectedRoute>} />
        <Route path="cartera/anticipos/nuevo" element={<ProtectedRoute permiso="cartera.gestionar"><NuevoAnticipo /></ProtectedRoute>} />
        <Route path="cartera/retenciones" element={<ProtectedRoute permiso="cartera.ver"><Retenciones /></ProtectedRoute>} />
        <Route path="terceros" element={<ProtectedRoute permiso="terceros.ver"><Terceros /></ProtectedRoute>} />
      </Routes>
    </Layout>
  );
}

function InventarioRoutes() {
  return (
    <InventarioLayout>
      <Routes>
        <Route path="productos" element={<ProtectedRoute permiso="productos.ver"><Productos /></ProtectedRoute>} />
        <Route path="productos/:id" element={<ProtectedRoute permiso="productos.ver"><ProductoDetalleInventario /></ProtectedRoute>} />
        <Route path="nuevo-producto" element={<ProtectedRoute permiso="productos.gestionar"><NuevoProducto /></ProtectedRoute>} />
        <Route path="stock" element={<ProtectedRoute permiso="inventario.ver"><Inventario /></ProtectedRoute>} />
        <Route path="movimientos" element={<ProtectedRoute permiso="inventario.ver"><MovimientosInventario /></ProtectedRoute>} />
        <Route path="ingresos" element={<ProtectedRoute permiso="inventario.ver"><IngresosInventario /></ProtectedRoute>} />
        <Route path="ingresos/nuevo" element={<ProtectedRoute permiso="inventario.gestionar"><NuevoIngresoInventario /></ProtectedRoute>} />
      </Routes>
    </InventarioLayout>
  );
}

function TiendaRoutes() {
  return (
    <TiendaLayout>
      <Routes>
        <Route index element={<ProtectedRoute permiso="tienda.gestionar"><GestionTienda /></ProtectedRoute>} />
        <Route path="editarProducto/:id" element={<ProtectedRoute permiso="tienda.gestionar"><EditarProductoTienda /></ProtectedRoute>} />
      </Routes>
    </TiendaLayout>
  );
}

function HelpdeskNav() {
  const location = useLocation();
  const { cliente } = useHelpdesk();
  const { hasPermiso } = useAuth();
  const puedeCasos = hasPermiso("helpdesk.casos.ver");
  const puedeVer = hasPermiso("helpdesk.ver");
  const puedeGestionarCasos = hasPermiso("helpdesk.casos.gestionar");
  const tabs = [
    ...(cliente ? [{ ruta: "/helpdesk", label: "Inicio" }] : []),
    ...(cliente && puedeCasos ? [{ ruta: "/helpdesk/casos", label: "Casos" }] : []),
    ...(cliente && puedeVer ? [{ ruta: "/helpdesk/recursos", label: "Recursos" }] : []),
    ...(puedeVer || puedeGestionarCasos ? [{ ruta: "/helpdesk/configuracion", label: "Configuración" }] : []),
  ];

  return (
    <nav className="flex gap-1 mb-6 border-b border-gray-200">
      {tabs.map((t) => (
        <Link
          key={t.ruta}
          to={t.ruta}
          className={`px-4 py-2 text-sm font-medium border-b-2 transition-colors ${
            (location.pathname === t.ruta || (t.ruta !== "/helpdesk" && location.pathname.startsWith(t.ruta + "/")))
              ? "border-amber-600 text-amber-700"
              : "border-transparent text-gray-500 hover:text-gray-700 hover:border-gray-300"
          }`}
        >
          {t.label}
        </Link>
      ))}
    </nav>
  );
}

function HelpdeskRoutes() {
  const { cliente } = useHelpdesk();
  return (
    <HelpdeskLayoutSidebar>
      <Routes>
        <Route path="/" element={
          <ProtectedRoute permiso="helpdesk.ver">
            {cliente ? <ClienteDashboard /> : <HelpdeskClientes />}
          </ProtectedRoute>
        } />
        <Route path="clientes/:id" element={<ProtectedRoute permiso="helpdesk.ver"><ClienteDetalle /></ProtectedRoute>} />
        <Route path="recursos" element={<ProtectedRoute permiso="helpdesk.ver"><Recursos /></ProtectedRoute>} />
        <Route path="recursos/:id" element={<ProtectedRoute permiso="helpdesk.ver"><RecursoDetalle /></ProtectedRoute>} />
        <Route path="obtener-pc" element={<ProtectedRoute permiso="helpdesk.gestionar"><RegistrarPC /></ProtectedRoute>} />
        <Route path="nuevo-recurso" element={<ProtectedRoute permiso="helpdesk.gestionar"><NuevoRecurso /></ProtectedRoute>} />
        <Route path="casos" element={<ProtectedRoute permiso="helpdesk.casos.ver"><Casos /></ProtectedRoute>} />
        <Route path="casos/nuevo" element={<ProtectedRoute permiso="helpdesk.casos.gestionar"><CasoNuevo /></ProtectedRoute>} />
        <Route path="casos/:id" element={<ProtectedRoute permiso="helpdesk.casos.ver"><CasoDetalle /></ProtectedRoute>} />
        <Route path="reportes" element={<ProtectedRoute permiso="helpdesk.reportes.ver"><Reportes /></ProtectedRoute>} />
        <Route path="reportes/:id" element={<ProtectedRoute permiso="helpdesk.reportes.ver"><ReporteDetalle /></ProtectedRoute>} />
        <Route path="mantenimientos" element={<ProtectedRoute permiso="helpdesk.ver"><Mantenimientos /></ProtectedRoute>} />
        <Route path="mantenimientos/nuevo" element={<ProtectedRoute permiso="helpdesk.gestionar"><MantenimientoNuevo /></ProtectedRoute>} />
        <Route path="mantenimientos/:id" element={<ProtectedRoute permiso="helpdesk.ver"><MantenimientoDetalle /></ProtectedRoute>} />
        <Route path="configuracion" element={<ProtectedRoute permiso="helpdesk.ver"><ConfiguracionHelpdesk /></ProtectedRoute>} />
        <Route path="categorias-caso" element={<ProtectedRoute permiso="helpdesk.casos.gestionar"><CategoriasCaso /></ProtectedRoute>} />
        <Route path="tipos-detalle" element={<ProtectedRoute permiso="helpdesk.casos.gestionar"><TiposDetalle /></ProtectedRoute>} />
      </Routes>
    </HelpdeskLayoutSidebar>
  );
}

function ConfiguracionRoutes() {
  const location = useLocation();
  const tabs = [
    { ruta: "/configuracion/usuarios", label: "Usuarios" },
    { ruta: "/configuracion/roles", label: "Roles" },
    { ruta: "/configuracion/backup", label: "Copia de Seguridad" },
  ];
  return (
    <HelpdeskLayout titulo="Configuración" color="bg-gray-600" mostrarCliente={false}>
      <div>
        <nav className="flex gap-1 mb-6 border-b border-gray-200">
          {tabs.map((t) => (
            <Link
              key={t.ruta}
              to={t.ruta}
              className={`px-4 py-2 text-sm font-medium border-b-2 transition-colors ${
                location.pathname === t.ruta || location.pathname.startsWith(`${t.ruta}/`)
                  ? "border-blue-600 text-blue-700"
                  : "border-transparent text-gray-500 hover:text-gray-700 hover:border-gray-300"
              }`}
            >
              {t.label}
            </Link>
          ))}
        </nav>
        <Routes>
          <Route index element={<ProtectedRoute permiso="usuarios.gestionar"><Usuarios /></ProtectedRoute>} />
          <Route path="usuarios" element={<ProtectedRoute permiso="usuarios.gestionar"><Usuarios /></ProtectedRoute>} />
          <Route path="usuarios/nuevo" element={<ProtectedRoute permiso="usuarios.gestionar"><UsuarioForm /></ProtectedRoute>} />
          <Route path="usuarios/:id" element={<ProtectedRoute permiso="usuarios.gestionar"><UsuarioForm /></ProtectedRoute>} />
          <Route path="roles" element={<ProtectedRoute permiso="usuarios.gestionar"><Roles /></ProtectedRoute>} />
          <Route path="backup" element={<ProtectedRoute permiso="usuarios.gestionar"><Backup /></ProtectedRoute>} />
        </Routes>
      </div>
    </HelpdeskLayout>
  );
}

function BasesDeDatosRoutes() {
  return (
    <BasesDeDatosLayout>
      <Routes>
        <Route path="terceros" element={<ProtectedRoute permiso="terceros.ver"><Terceros /></ProtectedRoute>} />
        <Route path="contactos" element={<ProtectedRoute permiso="helpdesk.casos.ver"><Contactos /></ProtectedRoute>} />
      </Routes>
    </BasesDeDatosLayout>
  );
}

function App() {
  return (
    <BrowserRouter>
      <ApiProvider>
        <DashboardProvider>
          <Routes>
            <Route path="/login" element={<Login />} />
            <Route path="/register" element={<Register />} />
            <Route path="/" element={<ProtectedRoute><Inicio /></ProtectedRoute>} />
            <Route path="/financiero/*" element={<FinancieroRoutes />} />
            <Route path="/inventario/*" element={<InventarioRoutes />} />
            <Route path="/gestionTienda/*" element={<TiendaRoutes />} />
            <Route path="/helpdesk/*" element={<HelpdeskProvider><HelpdeskRoutes /></HelpdeskProvider>} />
            <Route path="/configuracion/*" element={<HelpdeskProvider><ConfiguracionRoutes /></HelpdeskProvider>} />
            <Route path="/crm" element={<ProtectedRoute><CRM /></ProtectedRoute>} />
            <Route path="/nuevo-tercero" element={<BasesDeDatosLayout><ProtectedRoute permiso="terceros.gestionar"><NuevoTercero /></ProtectedRoute></BasesDeDatosLayout>} />

            <Route path="/terceros" element={<HelpdeskProvider><HelpdeskLayout titulo="Clientes" color="bg-blue-600" mostrarCliente={false}><ProtectedRoute permiso="terceros.ver"><Terceros /></ProtectedRoute></HelpdeskLayout></HelpdeskProvider>} />
            <Route path="/recursos" element={<HelpdeskProvider><HelpdeskLayout titulo="Todos los Recursos" color="bg-amber-600" mostrarCliente={false}><div><HelpdeskNav /><ProtectedRoute permiso="helpdesk.ver"><RecursosGlobal /></ProtectedRoute></div></HelpdeskLayout></HelpdeskProvider>} />
            <Route path="/bases-de-datos/*" element={<HelpdeskProvider><BasesDeDatosRoutes /></HelpdeskProvider>} />
          </Routes>
        </DashboardProvider>
      </ApiProvider>
    </BrowserRouter>
  );
}

export default App;
