import React, { useState, useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import { supabase } from '../lib/supabase';

export interface ClientRecord {
  id: string;
  name: string;
  nit_ci?: string;
  phone?: string;
  email?: string;
  address?: string;
  notes?: string;
  created_at?: string;
}

interface SaleSummaryRow {
  id: string;
  customer?: string;
  client_name?: string;
  product_name?: string;
  quantity?: number;
  total_amount?: number;
  amount_paid?: number;
  payment_method?: string;
  created_at?: string;
}

const LOCAL_CLIENTS_KEY = 'reutilizanet_clients_v1';

export default function Clients() {
  const navigate = useNavigate();
  const [clients, setClients] = useState<ClientRecord[]>([]);
  const [sales, setSales] = useState<SaleSummaryRow[]>([]);
  const [searchTerm, setSearchTerm] = useState('');
  const [debtFilter, setDebtFilter] = useState<'all' | 'with_debt'>('all');
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [statusBanner, setStatusBanner] = useState('');
  const [companyName, setCompanyName] = useState('ReutilizaNet');
  const [currency, setCurrency] = useState('Bs.');

  // Formulario de creación / edición
  const [editingId, setEditingId] = useState<string | null>(null);
  const [name, setName] = useState('');
  const [nitCi, setNitCi] = useState('');
  const [phone, setPhone] = useState('');
  const [email, setEmail] = useState('');
  const [address, setAddress] = useState('');
  const [notes, setNotes] = useState('');

  // Modal de historial de compras por cliente
  const [selectedClient, setSelectedClient] = useState<ClientRecord | null>(null);

  useEffect(() => {
    loadData();
  }, []);

  const loadLocalClients = (): ClientRecord[] => {
    try {
      const raw = localStorage.getItem(LOCAL_CLIENTS_KEY);
      if (!raw) return [];
      const parsed = JSON.parse(raw);
      return Array.isArray(parsed) ? parsed : [];
    } catch {
      return [];
    }
  };

  const saveLocalClients = (list: ClientRecord[]) => {
    try {
      localStorage.setItem(LOCAL_CLIENTS_KEY, JSON.stringify(list));
    } catch {
      // Ignorar error de almacenamiento
    }
  };

  const loadData = async () => {
    setLoading(true);
    try {
      const [cliRes, salRes, settingsRes] = await Promise.all([
        supabase.from('clients').select('*').order('name', { ascending: true }),
        supabase.from('sales').select('*').order('created_at', { ascending: false }),
        supabase.from('company_settings').select('*').eq('id', 1).maybeSingle()
      ]);

      if (settingsRes.data) {
        const s: any = settingsRes.data;
        if (s.company_name) setCompanyName(s.company_name);
        if (s.currency) setCurrency(s.currency);
      }

      if (!salRes.error && Array.isArray(salRes.data)) {
        setSales(salRes.data);
      }

      const localList = loadLocalClients();
      if (!cliRes.error && Array.isArray(cliRes.data)) {
        const merged = [...cliRes.data];
        localList.forEach(loc => {
          if (
            !merged.some(
              dbItem =>
                String(dbItem.id) === String(loc.id) ||
                dbItem.name.trim().toLowerCase() === loc.name.trim().toLowerCase()
            )
          ) {
            merged.push(loc);
          }
        });
        merged.sort((a, b) => a.name.localeCompare(b.name));
        setClients(merged);
      } else {
        setClients(localList);
      }
    } finally {
      setLoading(false);
    }
  };

  const resetForm = () => {
    setEditingId(null);
    setName('');
    setNitCi('');
    setPhone('');
    setEmail('');
    setAddress('');
    setNotes('');
  };

  const handleEdit = (cli: ClientRecord) => {
    setEditingId(cli.id);
    setName(cli.name || '');
    setNitCi(cli.nit_ci || '');
    setPhone(cli.phone || '');
    setEmail(cli.email || '');
    setAddress(cli.address || '');
    setNotes(cli.notes || '');
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const handleSaveClient = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleanName = name.trim();
    if (!cleanName) {
      alert('Ingresa el nombre o razón social del cliente.');
      return;
    }

    setSaving(true);
    setStatusBanner('');
    try {
      const payload = {
        name: cleanName,
        nit_ci: nitCi.trim(),
        phone: phone.trim(),
        email: email.trim(),
        address: address.trim(),
        notes: notes.trim()
      };

      if (editingId) {
        const { data: updData, error: updErr } = await supabase
          .from('clients')
          .update(payload)
          .eq('id', editingId)
          .select()
          .maybeSingle();

        const updatedRecord: ClientRecord = updData
          ? { ...updData }
          : { id: editingId, ...payload };

        const nextList = clients.map(c => (c.id === editingId ? updatedRecord : c));
        setClients(nextList);
        saveLocalClients(nextList);

        setStatusBanner(
          updErr
            ? `Cliente "${cleanName}" actualizado localmente.`
            : `Cliente "${cleanName}" actualizado.`
        );
        resetForm();
      } else {
        const { data: insData, error: insErr } = await supabase
          .from('clients')
          .insert([payload])
          .select()
          .maybeSingle();

        const createdRecord: ClientRecord = insData
          ? { ...insData }
          : {
              id: `cli-${Date.now()}`,
              ...payload,
              created_at: new Date().toISOString()
            };

        const nextList = [...clients, createdRecord].sort((a, b) =>
          a.name.localeCompare(b.name)
        );
        setClients(nextList);
        saveLocalClients(nextList);

        setStatusBanner(
          insErr
            ? `Cliente "${cleanName}" registrado localmente.`
            : `Cliente "${cleanName}" registrado.`
        );
        resetForm();
      }
    } finally {
      setSaving(false);
    }
  };

  const handleDeleteClient = async (cli: ClientRecord) => {
    if (!window.confirm(`¿Eliminar al cliente "${cli.name}"?`)) return;
    await supabase.from('clients').delete().eq('id', cli.id);
    const nextList = clients.filter(c => c.id !== cli.id);
    setClients(nextList);
    saveLocalClients(nextList);
    if (selectedClient?.id === cli.id) setSelectedClient(null);
    if (editingId === cli.id) resetForm();
    setStatusBanner(`Cliente "${cli.name}" eliminado.`);
  };

  const getSalePaid = (s: SaleSummaryRow): number => {
    if (typeof s.amount_paid === 'number' && !isNaN(s.amount_paid)) {
      return Number(s.amount_paid);
    }
    const pm = String(s.payment_method || '');
    const match = pm.match(/Pagado:\s*([0-9]+(?:\.[0-9]+)?)/i);
    if (match) return Number(match[1]);
    if (pm.toLowerCase().includes('crédito') || pm.toLowerCase().includes('credito')) {
      return 0;
    }
    return Number(s.total_amount) || 0;
  };

  const getClientSales = (clientName: string) => {
    const target = clientName.trim().toLowerCase();
    return sales.filter(s => {
      const cName = String(s.customer || s.client_name || '')
        .trim()
        .toLowerCase();
      return cName !== '' && cName.includes(target);
    });
  };

  const getClientTotals = (clientName: string) => {
    const list = getClientSales(clientName);
    const totalBought = list.reduce((sum, s) => sum + (Number(s.total_amount) || 0), 0);
    const totalPaid = list.reduce((sum, s) => sum + getSalePaid(s), 0);
    const pendingBalance = Math.max(0, Number((totalBought - totalPaid).toFixed(2)));
    return { count: list.length, totalBought, totalPaid, pendingBalance, list };
  };

  const filteredClients = clients.filter(cli => {
    const stats = getClientTotals(cli.name);
    if (debtFilter === 'with_debt' && stats.pendingBalance <= 0.009) return false;
    if (!searchTerm.trim()) return true;
    const q = searchTerm.toLowerCase();
    return (
      cli.name.toLowerCase().includes(q) ||
      String(cli.nit_ci || '').toLowerCase().includes(q) ||
      String(cli.phone || '').toLowerCase().includes(q) ||
      String(cli.email || '').toLowerCase().includes(q)
    );
  });

  const handleLogout = async () => {
    await supabase.auth.signOut();
    navigate('/login');
  };

  return (
    <div className="min-h-screen bg-gray-100 p-4 md:p-6">
      <div className="max-w-7xl mx-auto space-y-6">
        {/* Encabezado */}
        <div className="flex flex-wrap justify-between items-center bg-white p-4 rounded-xl shadow gap-4">
          <div>
            <h1 className="text-xl font-bold text-gray-900">
              Módulo de Clientes — {companyName}
            </h1>
            <p className="text-xs text-gray-500">
              Directorio de clientes, datos NIT/CI, historial de compras y saldos por cobrar
            </p>
          </div>
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              onClick={() => navigate('/')}
              className="bg-slate-600 hover:bg-slate-700 text-white px-3.5 py-2 rounded-lg text-sm font-medium"
            >
              Inicio
            </button>
            <button
              type="button"
              onClick={() => navigate('/inventory')}
              className="bg-blue-600 hover:bg-blue-700 text-white px-3.5 py-2 rounded-lg text-sm font-medium"
            >
              Productos / Inventario
            </button>
            <button
              type="button"
              onClick={() => navigate('/suppliers')}
              className="bg-indigo-600 hover:bg-indigo-700 text-white px-3.5 py-2 rounded-lg text-sm font-medium"
            >
              Proveedores
            </button>
            <button
              type="button"
              onClick={() => navigate('/cashbox')}
              className="bg-green-600 hover:bg-green-700 text-white px-3.5 py-2 rounded-lg text-sm font-medium"
            >
              Caja
            </button>
            <button
              type="button"
              onClick={() => navigate('/reports')}
              className="bg-purple-600 hover:bg-purple-700 text-white px-3.5 py-2 rounded-lg text-sm font-medium"
            >
              Reportes
            </button>
            <button
              type="button"
              onClick={handleLogout}
              className="bg-red-600 hover:bg-red-700 text-white px-3.5 py-2 rounded-lg text-sm font-medium"
            >
              Cerrar Sesión
            </button>
          </div>
        </div>

        {statusBanner && (
          <div className="bg-emerald-50 border border-emerald-300 text-emerald-900 px-4 py-3 rounded-xl flex justify-between items-center text-sm font-medium">
            <span>{statusBanner}</span>
            <button
              type="button"
              onClick={() => setStatusBanner('')}
              className="text-xs font-bold underline"
            >
              Cerrar
            </button>
          </div>
        )}

        {/* Formulario de Registro / Edición de Cliente */}
        <form
          onSubmit={handleSaveClient}
          className="bg-white p-6 rounded-xl shadow border border-gray-100 space-y-4"
        >
          <div className="flex justify-between items-center border-b pb-3">
            <h2 className="text-lg font-bold text-gray-900">
              {editingId ? 'Editar Cliente' : 'Nuevo Cliente'}
            </h2>
            {editingId && (
              <button
                type="button"
                onClick={resetForm}
                className="text-xs font-semibold text-gray-600 hover:underline"
              >
                Cancelar edición
              </button>
            )}
          </div>

          <div className="grid grid-cols-1 md:grid-cols-4 gap-3">
            <div className="md:col-span-2">
              <label className="block text-xs font-semibold text-gray-700 mb-1">
                Nombre Completo o Razón Social *
              </label>
              <input
                type="text"
                value={name}
                onChange={e => setName(e.target.value)}
                placeholder="Ej. Juan Pérez / Empresa ABC"
                className="w-full p-2 border border-gray-300 rounded-lg text-sm"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-gray-700 mb-1">
                NIT / CI
              </label>
              <input
                type="text"
                value={nitCi}
                onChange={e => setNitCi(e.target.value)}
                placeholder="Ej. 4829104 LP"
                className="w-full p-2 border border-gray-300 rounded-lg text-sm"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-gray-700 mb-1">
                Teléfono / WhatsApp
              </label>
              <input
                type="text"
                value={phone}
                onChange={e => setPhone(e.target.value)}
                placeholder="Ej. 70000000"
                className="w-full p-2 border border-gray-300 rounded-lg text-sm"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-gray-700 mb-1">
                Correo Electrónico
              </label>
              <input
                type="email"
                value={email}
                onChange={e => setEmail(e.target.value)}
                placeholder="cliente@correo.com"
                className="w-full p-2 border border-gray-300 rounded-lg text-sm"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-gray-700 mb-1">
                Dirección / Zona
              </label>
              <input
                type="text"
                value={address}
                onChange={e => setAddress(e.target.value)}
                placeholder="Ej. Sopocachi / La Paz"
                className="w-full p-2 border border-gray-300 rounded-lg text-sm"
              />
            </div>

            <div className="md:col-span-2">
              <label className="block text-xs font-semibold text-gray-700 mb-1">
                Notas / Referencias del Cliente
              </label>
              <input
                type="text"
                value={notes}
                onChange={e => setNotes(e.target.value)}
                placeholder="Ej. Cliente frecuente / Requiere factura con NIT"
                className="w-full p-2 border border-gray-300 rounded-lg text-sm"
              />
            </div>
          </div>

          <div className="flex justify-end">
            <button
              type="submit"
              disabled={saving}
              className="bg-cyan-700 hover:bg-cyan-800 text-white py-2.5 px-6 rounded-lg text-sm font-bold disabled:bg-gray-300"
            >
              {saving
                ? 'Guardando...'
                : editingId
                ? 'Guardar Cambios'
                : '+ Agregar Cliente'}
            </button>
          </div>
        </form>

        {/* Listado de Clientes */}
        <div className="bg-white p-6 rounded-xl shadow border border-gray-100 space-y-4">
          <div className="flex flex-wrap justify-between items-center gap-3">
            <h2 className="text-lg font-bold text-gray-900">
              Clientes Registrados ({filteredClients.length})
            </h2>
            <div className="flex flex-wrap gap-2">
              <input
                type="text"
                value={searchTerm}
                onChange={e => setSearchTerm(e.target.value)}
                placeholder="Buscar por nombre, NIT/CI o teléfono..."
                className="border border-gray-300 rounded-lg px-3 py-1.5 text-sm"
              />
              <select
                value={debtFilter}
                onChange={e => setDebtFilter(e.target.value as 'all' | 'with_debt')}
                className="border border-gray-300 rounded-lg px-3 py-1.5 text-sm bg-white"
              >
                <option value="all">Todos los clientes</option>
                <option value="with_debt">Con saldo pendiente por cobrar</option>
              </select>
            </div>
          </div>

          {loading ? (
            <p className="text-sm text-gray-500">Cargando clientes...</p>
          ) : filteredClients.length === 0 ? (
            <p className="text-sm text-gray-500">
              No hay clientes registrados con este filtro.
            </p>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse text-sm">
                <thead>
                  <tr className="bg-gray-50 border-b text-xs uppercase text-gray-600">
                    <th className="p-2.5">Cliente</th>
                    <th className="p-2.5">NIT / CI</th>
                    <th className="p-2.5">Contacto</th>
                    <th className="p-2.5 text-right">Total Compras</th>
                    <th className="p-2.5 text-right">Saldo por Cobrar</th>
                    <th className="p-2.5 text-center">Acciones</th>
                  </tr>
                </thead>
                <tbody className="divide-y">
                  {filteredClients.map(cli => {
                    const stats = getClientTotals(cli.name);
                    return (
                      <tr key={cli.id} className="hover:bg-gray-50">
                        <td className="p-2.5">
                          <p className="font-bold text-gray-900">{cli.name}</p>
                          {cli.address && (
                            <p className="text-xs text-gray-500">{cli.address}</p>
                          )}
                        </td>
                        <td className="p-2.5 font-mono text-xs">{cli.nit_ci || '—'}</td>
                        <td className="p-2.5 text-xs">
                          {cli.phone && <p>{cli.phone}</p>}
                          {cli.email && <p className="text-gray-500">{cli.email}</p>}
                          {!cli.phone && !cli.email && '—'}
                        </td>
                        <td className="p-2.5 text-right font-semibold">
                          {currency} {stats.totalBought.toFixed(2)}
                        </td>
                        <td className="p-2.5 text-right">
                          {stats.pendingBalance > 0.009 ? (
                            <span className="font-bold text-amber-700">
                              {currency} {stats.pendingBalance.toFixed(2)}
                            </span>
                          ) : (
                            <span className="text-xs text-gray-400">
                              {currency} 0.00
                            </span>
                          )}
                        </td>
                        <td className="p-2.5 text-center whitespace-nowrap">
                          <div className="flex items-center justify-center gap-1.5">
                            <button
                              type="button"
                              onClick={() => setSelectedClient(cli)}
                              className="bg-cyan-100 hover:bg-cyan-200 text-cyan-900 text-xs font-semibold px-2.5 py-1 rounded"
                            >
                              Historial ({stats.count})
                            </button>
                            <button
                              type="button"
                              onClick={() => handleEdit(cli)}
                              className="bg-amber-100 hover:bg-amber-200 text-amber-900 text-xs font-semibold px-2.5 py-1 rounded"
                            >
                              Editar
                            </button>
                            <button
                              type="button"
                              onClick={() => handleDeleteClient(cli)}
                              className="bg-red-100 hover:bg-red-200 text-red-700 text-xs font-semibold px-2.5 py-1 rounded"
                            >
                              Eliminar
                            </button>
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </div>
      </div>

      {/* Modal: Detalle e Historial de Ventas del Cliente */}
      {selectedClient && (
        <div className="fixed inset-0 bg-black bg-opacity-60 flex items-center justify-center p-4 z-50 overflow-y-auto">
          <div className="bg-white rounded-xl shadow-2xl max-w-3xl w-full p-6 border border-gray-200 my-8 space-y-4">
            <div className="flex justify-between items-start border-b pb-3">
              <div>
                <h3 className="text-lg font-bold text-gray-900">
                  {selectedClient.name}
                </h3>
                <p className="text-xs text-gray-500">
                  {selectedClient.nit_ci ? `NIT/CI: ${selectedClient.nit_ci} · ` : ''}
                  {selectedClient.phone ? `Tel: ${selectedClient.phone}` : ''}
                </p>
                {selectedClient.notes && (
                  <p className="text-xs text-gray-600 mt-1">{selectedClient.notes}</p>
                )}
              </div>
              <button
                type="button"
                onClick={() => setSelectedClient(null)}
                className="text-sm font-bold text-gray-600 hover:text-gray-900"
              >
                Cerrar
              </button>
            </div>

            {(() => {
              const info = getClientTotals(selectedClient.name);
              return (
                <>
                  <div className="grid grid-cols-3 gap-3 bg-gray-50 p-3 rounded-lg border text-xs">
                    <div>
                      <span className="text-gray-500 block">Total Compras</span>
                      <strong className="text-sm text-gray-900">
                        {currency} {info.totalBought.toFixed(2)}
                      </strong>
                    </div>
                    <div>
                      <span className="text-gray-500 block">Total Cobrado</span>
                      <strong className="text-sm text-emerald-700">
                        {currency} {info.totalPaid.toFixed(2)}
                      </strong>
                    </div>
                    <div>
                      <span className="text-gray-500 block">Saldo por Cobrar</span>
                      <strong className="text-sm text-amber-700">
                        {currency} {info.pendingBalance.toFixed(2)}
                      </strong>
                    </div>
                  </div>

                  <div className="max-h-72 overflow-y-auto border rounded-lg">
                    <table className="w-full text-left border-collapse text-xs">
                      <thead>
                        <tr className="bg-gray-50 border-b uppercase text-gray-600">
                          <th className="p-2">Fecha</th>
                          <th className="p-2">Equipo / Producto</th>
                          <th className="p-2 text-center">Cant.</th>
                          <th className="p-2 text-right">Total</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y">
                        {info.list.length === 0 ? (
                          <tr>
                            <td colSpan={4} className="p-4 text-center text-gray-500">
                              No hay ventas registradas a este cliente.
                            </td>
                          </tr>
                        ) : (
                          info.list.map(s => (
                            <tr key={s.id}>
                              <td className="p-2 text-gray-500">
                                {s.created_at
                                  ? new Date(s.created_at).toLocaleDateString()
                                  : '—'}
                              </td>
                              <td className="p-2 font-medium">
                                {s.product_name || 'Producto'}
                              </td>
                              <td className="p-2 text-center">{s.quantity || 1}</td>
                              <td className="p-2 text-right font-bold">
                                {currency} {Number(s.total_amount || 0).toFixed(2)}
                              </td>
                            </tr>
                          ))
                        )}
                      </tbody>
                    </table>
                  </div>
                </>
              );
            })()}
          </div>
        </div>
      )}
    </div>
  );
}
