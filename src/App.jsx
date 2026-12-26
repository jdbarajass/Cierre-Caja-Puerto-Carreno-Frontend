import React, { Suspense } from 'react';
import { BrowserRouter as Router, Routes, Route, Navigate } from 'react-router-dom';
import { AuthProvider } from './contexts/AuthContext';
import ProtectedRoute from './components/ProtectedRoute';
import CuentasGate from './components/accounts/CuentasGate';
import ErrorBoundary from './components/common/ErrorBoundary';
import Login from './components/Login';
import Unauthorized from './components/Unauthorized';
import MainLayout from './components/layout/MainLayout';
import AppLoader from './components/common/AppLoader';
import ExperienceLayer from './experience/ExperienceLayer';
import { lazyWithReload } from './utils/chunkReload';

// Lazy loading de componentes existentes
const Dashboard = lazyWithReload(() => import('./components/Dashboard'));
const MonthlySales = lazyWithReload(() => import('./components/MonthlySales'));
const ProductosLayout = lazyWithReload(() => import('./components/productos/ProductosLayout'));
const AnalyticsLayout = lazyWithReload(() => import('./components/analytics/AnalyticsLayout'));
const UnifiedInventoryAnalysis = lazyWithReload(() => import('./components/inventory/UnifiedInventoryAnalysis'));
const StoreComparison = lazyWithReload(() => import('./pages/StoreComparison'));
const CustomerInsights = lazyWithReload(() => import('./pages/CustomerInsights'));
const Garments = lazyWithReload(() => import('./pages/Garments'));
const Arrivals = lazyWithReload(() => import('./pages/Arrivals'));
const SalesPatterns = lazyWithReload(() => import('./pages/SalesPatterns'));
const SellerGoals = lazyWithReload(() => import('./pages/SellerGoals'));
const History2025 = lazyWithReload(() => import('./pages/History2025'));
const FactsBackup = lazyWithReload(() => import('./pages/FactsBackup'));

// Lazy loading de componentes de Estadísticas Avanzadas (APIs Directas)
const DirectStatsDashboard = lazyWithReload(() => import('./components/direct/DirectStatsDashboard'));
const DirectSalesTotals = lazyWithReload(() => import('./components/direct/DirectSalesTotals'));
const DirectSalesDocuments = lazyWithReload(() => import('./components/direct/DirectSalesDocuments'));

// Lazy loading de páginas de administración
const UsersManagement = lazyWithReload(() => import('./pages/UsersManagement'));
const KoajCodes = lazyWithReload(() => import('./pages/KoajCodes'));
const EmployeesLayout = lazyWithReload(() => import('./components/employees/EmployeesLayout'));
const CuentasRecompras = lazyWithReload(() => import('./pages/CuentasRecompras'));
const CuentasLayout = lazyWithReload(() => import('./pages/CuentasLayout'));
const NotesTasksLayout = lazyWithReload(() => import('./pages/NotesTasksLayout'));
const InventoryAdjustments = lazyWithReload(() => import('./pages/InventoryAdjustments'));

// Componente de carga
const LoadingFallback = () => <AppLoader label="Cargando…" />;

const App = () => {
  return (
    <ErrorBoundary>
      <AuthProvider>
        <Router>
          {/* Capa visual WebGL persistente entre rutas (solo presentación) */}
          <ExperienceLayer />
          <Suspense fallback={<LoadingFallback />}>
            <Routes>
              {/* Rutas públicas */}
              <Route path="/login" element={<Login />} />
              <Route path="/unauthorized" element={<Unauthorized />} />

              {/* Rutas compartidas (Admin y Sales) */}
              <Route
                path="/dashboard"
                element={
                  <ProtectedRoute allowedRoles={['admin', 'sales']}>
                    <MainLayout>
                      <Dashboard />
                    </MainLayout>
                  </ProtectedRoute>
                }
              />
              <Route
                path="/monthly-sales"
                element={
                  <ProtectedRoute allowedRoles={['admin', 'sales']}>
                    <MainLayout>
                      <MonthlySales />
                    </MainLayout>
                  </ProtectedRoute>
                }
              />

              {/* Cuentas (Solo Admin) */}
              <Route
                path="/cuentas"
                element={
                  <ProtectedRoute allowedRoles={['admin']}>
                    <MainLayout>
                      <CuentasGate><CuentasLayout /></CuentasGate>
                    </MainLayout>
                  </ProtectedRoute>
                }
              />

              {/* Cuentas Recompras (Solo Admin) */}
              <Route
                path="/cuentas-recompras"
                element={
                  <ProtectedRoute allowedRoles={['admin']}>
                    <MainLayout>
                      <CuentasGate><CuentasRecompras /></CuentasGate>
                    </MainLayout>
                  </ProtectedRoute>
                }
              />

              {/* Control de Empleadas (Admin y Sales) */}
              <Route
                path="/empleadas"
                element={
                  <ProtectedRoute allowedRoles={['admin', 'sales']}>
                    <MainLayout>
                      <EmployeesLayout />
                    </MainLayout>
                  </ProtectedRoute>
                }
              />

              {/* Notas y Pendientes (Admin y Sales) */}
              <Route
                path="/notas-pendientes"
                element={
                  <ProtectedRoute allowedRoles={['admin', 'sales']}>
                    <MainLayout>
                      <NotesTasksLayout />
                    </MainLayout>
                  </ProtectedRoute>
                }
              />

              {/* Ajustes de inventario: las vendedoras piden, el admin acepta (Admin y Sales) */}
              <Route
                path="/ajustes-inventario"
                element={
                  <ProtectedRoute allowedRoles={['admin', 'sales']}>
                    <MainLayout>
                      <InventoryAdjustments />
                    </MainLayout>
                  </ProtectedRoute>
                }
              />

              {/* Gestión de Usuarios (Solo Admin) */}
              <Route
                path="/usuarios"
                element={
                  <ProtectedRoute allowedRoles={['admin']}>
                    <MainLayout>
                      <UsersManagement />
                    </MainLayout>
                  </ProtectedRoute>
                }
              />

              {/* Códigos KOAJ (Admin y Sales) */}
              <Route
                path="/codigos-koaj"
                element={
                  <ProtectedRoute allowedRoles={['admin', 'sales']}>
                    <MainLayout>
                      <KoajCodes />
                    </MainLayout>
                  </ProtectedRoute>
                }
              />

              {/* Estadísticas Avanzadas - APIs Directas de Alegra (Solo Admin) */}
              <Route
                path="/estadisticas-avanzadas"
                element={
                  <ProtectedRoute allowedRoles={['admin']}>
                    <MainLayout>
                      <DirectStatsDashboard />
                    </MainLayout>
                  </ProtectedRoute>
                }
              />
              <Route
                path="/estadisticas-avanzadas/ventas-totales"
                element={
                  <ProtectedRoute allowedRoles={['admin']}>
                    <MainLayout>
                      <DirectSalesTotals />
                    </MainLayout>
                  </ProtectedRoute>
                }
              />
              <Route
                path="/estadisticas-avanzadas/documentos"
                element={
                  <ProtectedRoute allowedRoles={['admin']}>
                    <MainLayout>
                      <DirectSalesDocuments />
                    </MainLayout>
                  </ProtectedRoute>
                }
              />

              {/* Estadísticas Estándar - Rutas reorganizadas (Solo Admin) */}
              <Route
                path="/estadisticas-estandar/productos"
                element={
                  <ProtectedRoute allowedRoles={['admin']}>
                    <MainLayout>
                      <ProductosLayout />
                    </MainLayout>
                  </ProtectedRoute>
                }
              />
              <Route
                path="/estadisticas-estandar/analytics"
                element={
                  <ProtectedRoute allowedRoles={['admin']}>
                    <MainLayout>
                      <AnalyticsLayout />
                    </MainLayout>
                  </ProtectedRoute>
                }
              />
              <Route
                path="/estadisticas-estandar/inventario"
                element={
                  <ProtectedRoute allowedRoles={['admin']}>
                    <MainLayout>
                      <UnifiedInventoryAnalysis />
                    </MainLayout>
                  </ProtectedRoute>
                }
              />

              {/* Multi-tienda: comparativo entre tiendas (solo admin) */}
              <Route
                path="/estadisticas-estandar/comparativo-tiendas"
                element={
                  <ProtectedRoute allowedRoles={['admin']}>
                    <MainLayout>
                      <StoreComparison />
                    </MainLayout>
                  </ProtectedRoute>
                }
              />

              {/* Dashboard de clientes (reportes de Alegra, por tienda; solo admin) */}
              <Route
                path="/estadisticas-estandar/clientes"
                element={
                  <ProtectedRoute allowedRoles={['admin']}>
                    <MainLayout>
                      <CustomerInsights />
                    </MainLayout>
                  </ProtectedRoute>
                }
              />

              {/* Prendas vendidas, agotados, tallas y rotación (por tienda; solo admin) */}
              <Route
                path="/estadisticas-estandar/prendas"
                element={
                  <ProtectedRoute allowedRoles={['admin']}>
                    <MainLayout>
                      <Garments />
                    </MainLayout>
                  </ProtectedRoute>
                }
              />

              {/* Llegadas de mercancía y cuánto se vendió de cada una (por tienda; solo admin) */}
              <Route
                path="/estadisticas-estandar/llegadas"
                element={
                  <ProtectedRoute allowedRoles={['admin']}>
                    <MainLayout>
                      <Arrivals />
                    </MainLayout>
                  </ProtectedRoute>
                }
              />

              {/* Ventas por día de la semana y hora (por tienda; solo admin) */}
              <Route
                path="/estadisticas-estandar/dia-hora"
                element={
                  <ProtectedRoute allowedRoles={['admin']}>
                    <MainLayout>
                      <SalesPatterns />
                    </MainLayout>
                  </ProtectedRoute>
                }
              />

              {/* Metas del mes por vendedora y su avance (por tienda; solo admin) */}
              <Route
                path="/estadisticas-estandar/metas"
                element={
                  <ProtectedRoute allowedRoles={['admin']}>
                    <MainLayout>
                      <SellerGoals />
                    </MainLayout>
                  </ProtectedRoute>
                }
              />

              {/* Reconstrucción 2025 tras la anulación masiva de POS (por tienda; solo admin) */}
              <Route
                path="/estadisticas-estandar/reconstruccion-2025"
                element={
                  <ProtectedRoute allowedRoles={['admin']}>
                    <MainLayout>
                      <History2025 />
                    </MainLayout>
                  </ProtectedRoute>
                }
              />

              {/* Respaldo de facturas: copia propia y congelarla antes de una anulación masiva (solo admin) */}
              <Route
                path="/estadisticas-estandar/respaldo-facturas"
                element={
                  <ProtectedRoute allowedRoles={['admin']}>
                    <MainLayout>
                      <FactsBackup />
                    </MainLayout>
                  </ProtectedRoute>
                }
              />

              {/* Redirecciones de URLs antiguas a nuevas */}
              <Route path="/productos" element={<Navigate to="/estadisticas-estandar/productos" replace />} />
              <Route path="/analytics" element={<Navigate to="/estadisticas-estandar/analytics" replace />} />
              <Route path="/inventario" element={<Navigate to="/estadisticas-estandar/inventario" replace />} />

              {/* Rutas por defecto */}
              <Route path="/" element={<Navigate to="/dashboard" replace />} />
              <Route path="*" element={<Navigate to="/dashboard" replace />} />
            </Routes>
          </Suspense>
        </Router>
      </AuthProvider>
    </ErrorBoundary>
  );
};

export default App;
