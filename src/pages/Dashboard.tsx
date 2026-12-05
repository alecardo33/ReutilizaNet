import React, { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { supabase } from '../lib/supabase';

interface NamedEntity {
  id?: string | number;
  name?: string;
}

export default function Dashboard() {
  const navigate = useNavigate();
  const [companyName, setCompanyName] = useState('ReutilizaNet');
  const [currency, setCurrency] = useState('Bs.');
  const [loading, setLoading] = useState(true);
  const [stats, setStats] = useState({
    productsCount: 0,
    totalStock: 0,
    suppliersCount: 0,
    clientsCount: 0,
    salesTotal: 0,
    expensesTotal: 0
  });

  useEffect(() => {
    loadDashboard();
  }, []);

  const mergeUniqueEntities = (dbRows: NamedEntity[], localRows: NamedEntity[]): number => {
    const merged = [...dbRows];
    localRows.forEach(loc => {
      const locId = String(loc?.id ?? '').trim();
      const locName = String(loc?.name ?? '').trim().toLowerCase();
      const alreadyExists = merged.some(dbItem => {
        const dbId = String(dbItem?.id ?? '').trim();
        const dbName = String(dbItem?.name ?? '').trim().toLowerCase();
        return (locId !== '' && dbId === locId) || (locName !== '' && dbName === locName);
      });
      if (!alreadyExists) {
        merged.push(loc);
      }
    });
    return merged.length;
  };

  const loadLocalArray = (key: string): NamedEntity[] => {
    try {
      const raw = localStorage.getItem(key);
      if (!raw) return [];
      const parsed = JSON.parse(raw);
      return Array.isArray(parsed) ? parsed : [];
    } catch {
      return [];
    }
  };

  const loadDashboard = async () => {
    setLoading(true);
    try {
      const [invRes, supRes, cliRes, salRes, expRes, setRes] = await Promise.all([
        supabase.from('inventory').select('stock'),
        supabase.from('suppliers').select('id, name'),
        supabase.from('clients').select('id, name'),
        supabase.from('sales').select('total_amount'),
        supabase.from('expenses').select('amount'),
        supabase.from('company_settings').select('*').eq('id', 1).maybeSingle()
      ]);

      if (!setRes.error && setRes.data) {
        const s: any = setRes.data;
        if (s.company_name) setCompanyName(s.company_name);
        if (s.currency) setCurrency(s.currency);
      }

      const invRows = !invRes.error && Array.isArray(invRes.data) ? invRes.data : [];
      const totalStock = invRows.reduce((sum, r: any) => sum + (Number(r.stock) || 0), 0);

      const localSups = loadLocalArray('reutilizanet_suppliers_v1');
      const localClis = loadLocalArray('reutilizanet_clients_v1');

      const dbSups = !supRes.error && Array.isArray(supRes.data) ? supRes.data : [];
      const dbClis = !cliRes.error && Array.isArray(cliRes.data) ? cliRes.data : [];

      const salesRows = !salRes.error && Array.isArray(salRes.data) ? salRes.data : [];
      const expRows = !expRes.error && Array.isArray(expRes.data) ? expRes.data : [];

      setStats({
        productsCount: invRows.length,
        totalStock,
        suppliersCount: mergeUniqueEntities(dbSups, localSups),
        clientsCount: mergeUniqueEntities(dbClis, localClis),
        salesTotal: salesRows.reduce((sum, r: any) => sum + (Number(r.total_amount) || 0), 0),
        expensesTotal: expRows.reduce((sum, r: any) => sum + (Number(r.amount) || 0), 0)
      });
    } finally {
      setLoading(false);
    }
  };

  const handleLogout = async () => {
    await supabase.auth.signOut();
    navigate('/login');
  };

  const modules = [
    {
      title: 'Productos e Inventario',
      desc: 'Catálogo de equipos, stock, números de serie y notas de compra imprimibles.',
      path: '/inventory',
      badge: `${stats.totalStock} und. (${stats.productsCount} ítems)`,
      btnClass: 'bg-blue-600 hover:bg-blue-700'
    },
    {
      title: 'Proveedores',
      desc: 'Directorio de proveedores, rubros, condiciones de pago e historial de compras.',
      path: '/suppliers',
      badge: `${stats.suppliersCount} registrados`,
      btnClass: 'bg-indigo-600 hover:bg-indigo-700'
    },
    {
      title: 'Clientes',
      desc: 'Directorio de clientes, NIT/CI, historial de compras y saldos por cobrar.',
      path: '/clients',
      badge: `${stats.clientsCount} registrados`,
      btnClass: 'bg-cyan-700 hover:bg-cyan-800'
    },
    {
      title: 'Caja y Ventas',
      desc: 'Emisión de notas de venta, registro de gastos e impresión de comprobantes.',
      path: '/cashbox',
      badge: `${currency} ${stats.salesTotal.toFixed(2)}`,
      btnClass: 'bg-emerald-600 hover:bg-emerald-700'
    },
    {
      title: 'Reportes',
      desc: 'Balances, movimientos, cuentas por cobrar/pagar y respaldo en Excel.',
      path: '/reports',
      badge: `Gastos: ${currency} ${stats.expensesTotal.toFixed(2)}`,
      btnClass: 'bg-purple-600 hover:bg-purple-700'
    },
    {
      title: 'Configuración',
      desc: 'Datos de la empresa, NIT, moneda, logo y código QR de cobro.',
      path: '/settings',
      badge: 'Sistema',
      btnClass: 'bg-slate-700 hover:bg-slate-800'
    }
  ];

  return (
    <div className="min-h-screen bg-gray-100 p-4 md:p-6">
      <div className="max-w-7xl mx-auto space-y-6">
        <div className="flex flex-wrap justify-between items-center bg-white p-5 rounded-xl shadow gap-4">
          <div>
            <h1 className="text-2xl font-bold text-gray-900">{companyName}</h1>
            <p className="text-xs text-gray-500">
              Panel principal organizado por módulos: Productos, Proveedores, Clientes, Caja y Reportes
            </p>
          </div>
          <button
            type="button"
            onClick={handleLogout}
            className="bg-red-600 hover:bg-red-700 text-white px-4 py-2 rounded-lg text-sm font-medium"
          >
            Cerrar Sesión
          </button>
        </div>

        {loading && (
          <div className="text-xs text-gray-500 px-1">Actualizando indicadores del panel...</div>
        )}

        <div className="grid grid-cols-1 md:grid-cols-3 gap-5">
          {modules.map(mod => (
            <div
              key={mod.path}
              className="bg-white p-6 rounded-xl shadow border border-gray-100 flex flex-col justify-between space-y-4"
            >
              <div className="space-y-2">
                <div className="flex justify-between items-center gap-2">
                  <h2 className="text-lg font-bold text-gray-900">{mod.title}</h2>
                  <span className="text-xs font-semibold bg-gray-100 text-gray-700 px-2.5 py-1 rounded">
                    {mod.badge}
                  </span>
                </div>
                <p className="text-sm text-gray-600">{mod.desc}</p>
              </div>
              <button
                type="button"
                onClick={() => navigate(mod.path)}
                className={`w-full text-white py-2.5 px-4 rounded-lg text-sm font-bold ${mod.btnClass}`}
              >
                Abrir {mod.title}
              </button>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}