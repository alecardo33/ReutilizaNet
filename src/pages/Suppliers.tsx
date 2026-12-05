import React, { useState, useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import { supabase } from '../lib/supabase';

export interface SupplierRecord {
  id: string;
  name: string;
  nit?: string;
  phone?: string;
  email?: string;
  address?: string;
  supply_category?: string;
  payment_terms?: string;
  notes?: string;
  created_at?: string;
}

interface PurchaseSummaryRow {
  id: string;
  supplier?: string;
  item_name?: string;
  quantity?: number;
  total_cost?: number;
  amount_paid?: number;
  payment_status?: string;
  created_at?: string;
}

const LOCAL_SUPPLIERS_KEY = 'reutilizanet_suppliers_v1';

export default function Suppliers() {
  const navigate = useNavigate();
  const [suppliers, setSuppliers] = useState<SupplierRecord[]>([]);
  const [purchases, setPurchases] = useState<PurchaseSummaryRow[]>([]);
  const [searchTerm, setSearchTerm] = useState('');
  const [categoryFilter, setCategoryFilter] = useState('Todas');
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [statusBanner, setStatusBanner] = useState('');
  const [companyName, setCompanyName] = useState('ReutilizaNet');
  const [currency, setCurrency] = useState('Bs.');

  // Formulario de creación / edición
  const [editingId, setEditingId] = useState<string | null>(null);
  const [name, setName] = useState('');
  const [nit, setNit] = useState('');
  const [phone, setPhone] = useState('');
  const [email, setEmail] = useState('');
  const [address, setAddress] = useState('');
  const [supplyCategory, setSupplyCategory] = useState('Laptops y PCs');
  const [paymentTerms, setPaymentTerms] = useState('Contado');
  const [notes, setNotes] = useState('');

  // Modal de detalle e historial de compras por proveedor
  const [selectedSupplier, setSelectedSupplier] = useState<SupplierRecord | null>(null);

  useEffect(() => {
    loadData();
  }, []);

  const loadLocalSuppliers = (): SupplierRecord[] => {
    try {
      const raw = localStorage.getItem(LOCAL_SUPPLIERS_KEY);
      if (!raw) return [];
      const parsed = JSON.parse(raw);
      return Array.isArray(parsed) ? parsed : [];
    } catch {
      return [];
    }
  };

  const saveLocalSuppliers = (list: SupplierRecord[]) => {
    try {
      localStorage.setItem(LOCAL_SUPPLIERS_KEY, JSON.stringify(list));
    } catch {
      // Ignorar error de almacenamiento
    }
  };

  const loadData = async () => {
    setLoading(true);
    try {
      const [supRes, purRes, settingsRes] = await Promise.all([
        supabase.from('suppliers').select('*').order('name', { ascending: true }),
        supabase.from('purchases').select('*').order('created_at', { ascending: false }),
        supabase.from('company_settings').select('*').eq('id', 1).maybeSingle()
      ]);

      if (settingsRes.data) {
        const s: any = settingsRes.data;
        if (s.company_name) setCompanyName(s.company_name);
        if (s.currency) setCurrency(s.currency);
      }

      if (!purRes.error && Array.isArray(purRes.data)) {
        setPurchases(purRes.data);
      }

      const localList = loadLocalSuppliers();
      if (!supRes.error && Array.isArray(supRes.data)) {
        const merged = [...supRes.data];
        localList.forEach(loc => {
          if (!merged.some(dbItem => String(dbItem.id) === String(loc.id) || dbItem.name.toLowerCase() === loc.name.toLowerCase())) {
            merged.push(loc);
          }
        });
        merged.sort((a, b) => a.name.localeCompare(b.name));
        setSuppliers(merged);
      } else {
        setSuppliers(localList);
      }
    } finally {
      setLoading(false);
    }
  };

  const resetForm = () => {
    setEditingId(null);
    setName('');
    setNit('');
    setPhone('');
    setEmail('');
    setAddress('');
    setSupplyCategory('Laptops y PCs');
    setPaymentTerms('Contado');
    setNotes('');
  };

  const handleEdit = (sup: SupplierRecord) => {
    setEditingId(sup.id);
    setName(sup.name || '');
    setNit(sup.nit || '');
    setPhone(sup.phone || '');
    setEmail(sup.email || '');
    setAddress(sup.address || '');
    setSupplyCategory(sup.supply_category || 'Laptops y PCs');
    setPaymentTerms(sup.payment_terms || 'Contado');
    setNotes(sup.notes || '');
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const handleSaveSupplier = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleanName = name.trim();
    if (!cleanName) {
      alert('Ingresa el nombre o razón social del proveedor.');
      return;
    }

    setSaving(true);
    setStatusBanner('');
    try {
      const payload = {
        name: cleanName,
        nit: nit.trim(),
        phone: phone.trim(),
        email: email.trim(),
        address: address.trim(),
        supply_category: supplyCategory,
        payment_terms: paymentTerms,
        notes: notes.trim()
      };

      if (editingId) {
        const { data: updData, error: updErr } = await supabase
          .from('suppliers')
          .update(payload)
          .eq('id', editingId)
          .select()
          .maybeSingle();

        const updatedRecord: SupplierRecord = updData
          ? { ...updData }
          : { id: editingId, ...payload };

        const nextList = suppliers.map(s => (s.id === editingId ? updatedRecord : s));
        setSuppliers(nextList);
        saveLocalSuppliers(nextList);

        setStatusBanner(
          updErr
            ? `Proveedor "${cleanName}" actualizado localmente.`
            : `Proveedor "${cleanName}" actualizado.`
        );
        resetForm();
      } else {
        const { data: insData, error: insErr } = await supabase
          .from('suppliers')
          .insert([payload])
          .select()
          .maybeSingle();

        const createdRecord: SupplierRecord = insData
          ? { ...insData }
          : {
              id: `sup-${Date.now()}`,
              ...payload,
              created_at: new Date().toISOString()
            };

        const nextList = [...suppliers, createdRecord].sort((a, b) =>
          a.name.localeCompare(b.name)
        );
        setSuppliers(nextList);
        saveLocalSuppliers(nextList);

        setStatusBanner(
          insErr
            ? `Proveedor "${cleanName}" registrado localmente.`
            : `Proveedor "${cleanName}" registrado.`
        );
        resetForm();
      }
    } finally {
      setSaving(false);
    }
  };

  const handleDeleteSupplier = async (sup: SupplierRecord) => {
    if (!window.confirm(`¿Eliminar al proveedor "${sup.name}"?`)) return;
    await supabase.from('suppliers').delete().eq('id', sup.id);
    const nextList = suppliers.filter(s => s.id !== sup.id);
    setSuppliers(nextList);
    saveLocalSuppliers(nextList);
    if (selectedSupplier?.id === sup.id) setSelectedSupplier(null);
    if (editingId === sup.id) resetForm();
    setStatusBanner(`Proveedor "${sup.name}" eliminado.`);
  };

  const getSupplierPurchases = (supplierName: string) => {
    const target = supplierName.trim().toLowerCase();
    return purchases.filter(p =>
      String(p.supplier || '').trim().toLowerCase().includes(target)
    );
  };

  const getSupplierTotals = (supplierName: string) => {
    const list = getSupplierPurchases(supplierName);
    const totalPurchased = list.reduce((sum, p) => sum + (Number(p.total_cost) || 0), 0);
    const totalPaid = list.reduce((sum, p) => {
      if (typeof p.amount_paid === 'number' && !isNaN(p.amount_paid)) {
        return sum + p.amount_paid;
      }
      return p.payment_status === 'Crédito Pendiente' ? sum : sum + (Number(p.total_cost) || 0);
    }, 0);
    const pendingDebt = Math.max(0, Number((totalPurchased - totalPaid).toFixed(2)));
    return { count: list.length, totalPurchased, totalPaid, pendingDebt, list };
  };

  const categories = Array.from(
    new Set([
      'Laptops y PCs',
      'Componentes y RAM/SSD',
      'Monitores y Periféricos',
      'Repuestos y Cargadores',
      'General',
      ...suppliers.map(s => s.supply_category).filter(Boolean)
    ])
  ) as string[];

  const filteredSuppliers = suppliers.filter(sup => {
    const matchesCat =
      categoryFilter === 'Todas' || sup.supply_category === categoryFilter;
    if (!matchesCat) return false;
    if (!searchTerm.trim()) return true;
    const q = searchTerm.toLowerCase();
    return (
      sup.name.toLowerCase().includes(q) ||
      String(sup.nit || '').toLowerCase().includes(q) ||
      String(sup.phone || '').toLowerCase().includes(q) ||
      String(sup.supply_category || '').toLowerCase().includes(q)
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
              Módulo de Proveedores — {companyName}
            </h1>
            <p className="text-xs text-gray-500">
              Directorio de proveedores, condiciones de pago e historial de compras / cuentas por pagar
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
              onClick={() => navigate('/clients')}
              className="bg-cyan-700 hover:bg-cyan-800 text-white px-3.5 py-2 rounded-lg text-sm font-medium"
            >
              Clientes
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

        {/* Formulario de Registro / Edición de Proveedor */}
        <form
          onSubmit={handleSaveSupplier}
          className="bg-white p-6 rounded-xl shadow border border-gray-100 space-y-4"
        >
          <div className="flex justify-between items-center border-b pb-3">
            <h2 className="text-lg font-bold text-gray-900">
              {editingId ? 'Editar Proveedor' : 'Nuevo Proveedor'}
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
                Nombre o Razón Social *
              </label>
              <input
                type="text"
                value={name}
                onChange={e => setName(e.target.value)}
                placeholder="Ej. Importadora TecnoAndes SRL"
                className="w-full p-2 border border-gray-300 rounded-lg text-sm"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-gray-700 mb-1">
                NIT / Identificación
              </label>
              <input
                type="text"
                value={nit}
                onChange={e => setNit(e.target.value)}
                placeholder="Ej. 1029384019"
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
                Rubro / Suministros
              </label>
              <select
                value={supplyCategory}
                onChange={e => setSupplyCategory(e.target.value)}
                className="w-full p-2 border border-gray-300 rounded-lg text-sm bg-white"
              >
                {categories.map(cat => (
                  <option key={cat} value={cat}>
                    {cat}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="block text-xs font-semibold text-gray-700 mb-1">
                Condición Habitual
              </label>
              <select
                value={paymentTerms}
                onChange={e => setPaymentTerms(e.target.value)}
                className="w-full p-2 border border-gray-300 rounded-lg text-sm bg-white"
              >
                <option value="Contado">Contado</option>
                <option value="Crédito 15 días">Crédito 15 días</option>
                <option value="Crédito 30 días">Crédito 30 días</option>
                <option value="Mixto / A acordar">Mixto / A acordar</option>
              </select>
            </div>

            <div>
              <label className="block text-xs font-semibold text-gray-700 mb-1">
                Correo Electrónico
              </label>
              <input
                type="email"
                value={email}
                onChange={e => setEmail(e.target.value)}
                placeholder="contacto@proveedor.com"
                className="w-full p-2 border border-gray-300 rounded-lg text-sm"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-gray-700 mb-1">
                Dirección / Ciudad
              </label>
              <input
                type="text"
                value={address}
                onChange={e => setAddress(e.target.value)}
                placeholder="Ej. Av. Camacho / La Paz"
                className="w-full p-2 border border-gray-300 rounded-lg text-sm"
              />
            </div>

            <div className="md:col-span-3">
              <label className="block text-xs font-semibold text-gray-700 mb-1">
                Notas / Cuentas Bancarias / Observaciones
              </label>
              <input
                type="text"
                value={notes}
                onChange={e => setNotes(e.target.value)}
                placeholder="Ej. Cuenta QR / Garantía de 30 días en equipos usados"
                className="w-full p-2 border border-gray-300 rounded-lg text-sm"
              />
            </div>

            <div className="flex items-end">
              <button
                type="submit"
                disabled={saving}
                className="w-full bg-blue-600 hover:bg-blue-700 text-white py-2.5 px-4 rounded-lg text-sm font-bold disabled:bg-gray-300"
              >
                {saving
                  ? 'Guardando...'
                  : editingId
                  ? 'Guardar Cambios'
                  : '+ Agregar Proveedor'}
              </button>
            </div>
          </div>
        </form>

        {/* Listado de Proveedores */}
        <div className="bg-white p-6 rounded-xl shadow border border-gray-100 space-y-4">
          <div className="flex flex-wrap justify-between items-center gap-3">
            <h2 className="text-lg font-bold text-gray-900">
              Proveedores Registrados ({filteredSuppliers.length})
            </h2>
            <div className="flex flex-wrap gap-2">
              <input
                type="text"
                value={searchTerm}
                onChange={e => setSearchTerm(e.target.value)}
                placeholder="Buscar por nombre, NIT o teléfono..."
                className="border border-gray-300 rounded-lg px-3 py-1.5 text-sm"
              />
              <select
                value={categoryFilter}
                onChange={e => setCategoryFilter(e.target.value)}
                className="border border-gray-300 rounded-lg px-3 py-1.5 text-sm bg-white"
              >
                <option value="Todas">Todos los rubros</option>
                {categories.map(cat => (
                  <option key={cat} value={cat}>
                    {cat}
                  </option>
                ))}
              </select>
            </div>
          </div>

          {loading ? (
            <p className="text-sm text-gray-500">Cargando proveedores...</p>
          ) : filteredSuppliers.length === 0 ? (
            <p className="text-sm text-gray-500">
              No hay proveedores registrados con este filtro.
            </p>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse text-sm">
                <thead>
                  <tr className="bg-gray-50 border-b text-xs uppercase text-gray-600">
                    <th className="p-2.5">Proveedor</th>
                    <th className="p-2.5">NIT</th>
                    <th className="p-2.5">Contacto</th>
                    <th className="p-2.5">Rubro / Condición</th>
                    <th className="p-2.5 text-right">Total Comprado</th>
                    <th className="p-2.5 text-right">Saldo Deuda</th>
                    <th className="p-2.5 text-center">Acciones</th>
                  </tr>
                </thead>
                <tbody className="divide-y">
                  {filteredSuppliers.map(sup => {
                    const stats = getSupplierTotals(sup.name);
                    return (
                      <tr key={sup.id} className="hover:bg-gray-50">
                        <td className="p-2.5">
                          <p className="font-bold text-gray-900">{sup.name}</p>
                          {sup.address && (
                            <p className="text-xs text-gray-500">{sup.address}</p>
                          )}
                        </td>
                        <td className="p-2.5 font-mono text-xs">{sup.nit || '—'}</td>
                        <td className="p-2.5 text-xs">
                          {sup.phone && <p>{sup.phone}</p>}
                          {sup.email && <p className="text-gray-500">{sup.email}</p>}
                          {!sup.phone && !sup.email && '—'}
                        </td>
                        <td className="p-2.5 text-xs">
                          <span className="inline-block bg-blue-50 text-blue-800 px-2 py-0.5 rounded font-semibold">
                            {sup.supply_category || 'General'}
                          </span>
                          <p className="text-gray-500 mt-0.5">
                            {sup.payment_terms || 'Contado'}
                          </p>
                        </td>
                        <td className="p-2.5 text-right font-semibold">
                          {currency} {stats.totalPurchased.toFixed(2)}
                        </td>
                        <td className="p-2.5 text-right">
                          {stats.pendingDebt > 0.009 ? (
                            <span className="font-bold text-amber-700">
                              {currency} {stats.pendingDebt.toFixed(2)}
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
                              onClick={() => setSelectedSupplier(sup)}
                              className="bg-indigo-100 hover:bg-indigo-200 text-indigo-900 text-xs font-semibold px-2.5 py-1 rounded"
                            >
                              Historial ({stats.count})
                            </button>
                            <button
                              type="button"
                              onClick={() => handleEdit(sup)}
                              className="bg-amber-100 hover:bg-amber-200 text-amber-900 text-xs font-semibold px-2.5 py-1 rounded"
                            >
                              Editar
                            </button>
                            <button
                              type="button"
                              onClick={() => handleDeleteSupplier(sup)}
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

      {/* Modal: Detalle e Historial de Compras del Proveedor */}
      {selectedSupplier && (
        <div className="fixed inset-0 bg-black bg-opacity-60 flex items-center justify-center p-4 z-50 overflow-y-auto">
          <div className="bg-white rounded-xl shadow-2xl max-w-3xl w-full p-6 border border-gray-200 my-8 space-y-4">
            <div className="flex justify-between items-start border-b pb-3">
              <div>
                <h3 className="text-lg font-bold text-gray-900">
                  {selectedSupplier.name}
                </h3>
                <p className="text-xs text-gray-500">
                  {selectedSupplier.nit ? `NIT: ${selectedSupplier.nit} · ` : ''}
                  {selectedSupplier.phone ? `Tel: ${selectedSupplier.phone}` : ''}
                </p>
                {selectedSupplier.notes && (
                  <p className="text-xs text-gray-600 mt-1">{selectedSupplier.notes}</p>
                )}
              </div>
              <button
                type="button"
                onClick={() => setSelectedSupplier(null)}
                className="text-sm font-bold text-gray-600 hover:text-gray-900"
              >
                Cerrar
              </button>
            </div>

            {(() => {
              const info = getSupplierTotals(selectedSupplier.name);
              return (
                <>
                  <div className="grid grid-cols-3 gap-3 bg-gray-50 p-3 rounded-lg border text-xs">
                    <div>
                      <span className="text-gray-500 block">Total Comprado</span>
                      <strong className="text-sm text-gray-900">
                        {currency} {info.totalPurchased.toFixed(2)}
                      </strong>
                    </div>
                    <div>
                      <span className="text-gray-500 block">Total Pagado</span>
                      <strong className="text-sm text-emerald-700">
                        {currency} {info.totalPaid.toFixed(2)}
                      </strong>
                    </div>
                    <div>
                      <span className="text-gray-500 block">Saldo Pendiente</span>
                      <strong className="text-sm text-amber-700">
                        {currency} {info.pendingDebt.toFixed(2)}
                      </strong>
                    </div>
                  </div>

                  <div className="max-h-72 overflow-y-auto border rounded-lg">
                    <table className="w-full text-left border-collapse text-xs">
                      <thead>
                        <tr className="bg-gray-50 border-b uppercase text-gray-600">
                          <th className="p-2">Fecha</th>
                          <th className="p-2">Ítem</th>
                          <th className="p-2 text-center">Cant.</th>
                          <th className="p-2 text-right">Total</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y">
                        {info.list.length === 0 ? (
                          <tr>
                            <td colSpan={4} className="p-4 text-center text-gray-500">
                              No hay compras registradas a este proveedor.
                            </td>
                          </tr>
                        ) : (
                          info.list.map(p => (
                            <tr key={p.id}>
                              <td className="p-2 text-gray-500">
                                {p.created_at
                                  ? new Date(p.created_at).toLocaleDateString()
                                  : '—'}
                              </td>
                              <td className="p-2 font-medium">{p.item_name || 'Ítem'}</td>
                              <td className="p-2 text-center">{p.quantity || 1}</td>
                              <td className="p-2 text-right font-bold">
                                {currency} {Number(p.total_cost || 0).toFixed(2)}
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