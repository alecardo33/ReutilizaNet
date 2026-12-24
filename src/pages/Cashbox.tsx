import React, { useState, useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import { jsPDF } from 'jspdf';
import autoTable from 'jspdf-autotable';
import { supabase } from '../lib/supabase';

interface InventoryItem {
  id: string;
  name: string;
  category: string;
  condition: string;
  cost: number;
  price: number;
  stock: number;
  serial_number?: string;
}

interface ClientOption {
  id: string;
  name: string;
  nit_ci?: string;
  phone?: string;
}

interface SaleDraftItem {
  tempId: string;
  productId: string;
  productName: string;
  quantity: number;
  unitPrice: number;
  subtotal: number;
  serialNumber?: string;
}

interface CompletedSaleNote {
  noteNumber: string;
  createdAt: string;
  clientName: string;
  clientNitCi?: string;
  paymentMethod: string;
  paymentCondition?: 'Contado' | 'Crédito Pendiente';
  amountPaid: number;
  totalAmount: number;
  pendingBalance: number;
  notes?: string;
  items: SaleDraftItem[];
}

interface ExpenseRow {
  id: string;
  description: string;
  amount: number;
  category?: string;
  created_at?: string;
}

interface MiscIncomeRow {
  id: string;
  description: string;
  amount: number;
  category?: string;
  created_at?: string;
}

interface CompanyConfig {
  companyName: string;
  nit: string;
  address: string;
  phone: string;
  logoUrl: string;
  currency: string;
  qrCodeUrl: string;
  bankDetails: string;
  warrantyNotes: string;
}

const LOCAL_CLIENTS_KEY = 'reutilizanet_clients_v1';
const LOCAL_SALES_NOTES_KEY = 'reutilizanet_sales_notes_v1';

export default function Cashbox() {
  const navigate = useNavigate();
  const [items, setItems] = useState<InventoryItem[]>([]);
  const [clientsList, setClientsList] = useState<ClientOption[]>([]);
  const [expenses, setExpenses] = useState<ExpenseRow[]>([]);
  const [miscIncomes, setMiscIncomes] = useState<MiscIncomeRow[]>([]);
  const [salesNotes, setSalesNotes] = useState<CompletedSaleNote[]>([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [statusBanner, setStatusBanner] = useState('');

  // Datos de la Nota de Venta
  const [saleNoteNumber, setSaleNoteNumber] = useState('NV-0001');
  const [clientName, setClientName] = useState('');
  const [clientNitCi, setClientNitCi] = useState('');
  const [paymentMethod, setPaymentMethod] = useState('Efectivo');
  const [paymentCondition, setPaymentCondition] = useState<'Contado' | 'Crédito Pendiente'>('Contado');
  const [amountPaidInput, setAmountPaidInput] = useState('');
  const [saleNotesText, setSaleNotesText] = useState('');

  // Selección de producto o servicio para agregar a la nota de venta
  const [selectedProductId, setSelectedProductId] = useState('');
  const [saleQty, setSaleQty] = useState('1');
  const [saleUnitPrice, setSaleUnitPrice] = useState('');
  const [saleSerialNumber, setSaleSerialNumber] = useState('');
  const [draftItems, setDraftItems] = useState<SaleDraftItem[]>([]);

  // Registro rápido de ingreso vario / intereses bancarios
  const [incomeCategory, setIncomeCategory] = useState('Intereses bancarios');
  const [incomeDesc, setIncomeDesc] = useState('');
  const [incomeAmount, setIncomeAmount] = useState('');

  // Registro rápido de gasto
  const [expenseDesc, setExpenseDesc] = useState('');
  const [expenseAmount, setExpenseAmount] = useState('');
  const [expenseCategory, setExpenseCategory] = useState('Operativo');

  // Vista imprimible de nota de venta
  const [activeSaleNote, setActiveSaleNote] = useState<CompletedSaleNote | null>(null);
  const [showSalesHistory, setShowSalesHistory] = useState(false);
  const [saleHistorySearch, setSaleHistorySearch] = useState('');

  const [companyConfig, setCompanyConfig] = useState<CompanyConfig>({
    companyName: 'ReutilizaNet',
    nit: '',
    address: 'La Paz - Bolivia',
    phone: '',
    logoUrl: '',
    currency: 'Bs.',
    qrCodeUrl: '',
    bankDetails: '',
    warrantyNotes: ''
  });

  useEffect(() => {
    loadInitialData();
  }, []);

  const computeNextSaleNumber = (notesList: CompletedSaleNote[]): string => {
    let maxNum = 0;
    notesList.forEach(n => {
      const match = String(n.noteNumber || '').match(/(\d+)/g);
      if (match && match.length > 0) {
        const lastDigits = parseInt(match[match.length - 1], 10);
        if (!isNaN(lastDigits) && lastDigits < 1000000 && lastDigits > maxNum) {
          maxNum = lastDigits;
        }
      }
    });
    return `NV-${String(maxNum + 1).padStart(4, '0')}`;
  };

  const loadLocalClients = (): ClientOption[] => {
    try {
      const raw = localStorage.getItem(LOCAL_CLIENTS_KEY);
      if (!raw) return [];
      const parsed = JSON.parse(raw);
      return Array.isArray(parsed) ? parsed : [];
    } catch {
      return [];
    }
  };

  const loadLocalSalesNotes = (): CompletedSaleNote[] => {
    try {
      const raw = localStorage.getItem(LOCAL_SALES_NOTES_KEY);
      if (!raw) return [];
      const parsed = JSON.parse(raw);
      return Array.isArray(parsed) ? parsed : [];
    } catch {
      return [];
    }
  };

  const saveLocalSalesNotes = (notes: CompletedSaleNote[]) => {
    try {
      localStorage.setItem(LOCAL_SALES_NOTES_KEY, JSON.stringify(notes));
    } catch {
      // Ignorar error de almacenamiento
    }
  };

  const loadInitialData = async () => {
    setLoading(true);
    try {
      const [invRes, cliRes, expRes, incRes, settingsRes] = await Promise.all([
        supabase.from('inventory').select('*').order('name', { ascending: true }),
        supabase.from('clients').select('id, name, nit_ci, phone').order('name', { ascending: true }),
        supabase.from('expenses').select('*').order('created_at', { ascending: false }),
        supabase
          .from('sales')
          .select('id, product_name, customer, total_amount, total, created_at')
          .is('inventory_id', null)
          .order('created_at', { ascending: false }),
        supabase.from('company_settings').select('*').eq('id', 1).maybeSingle()
      ]);

      if (!invRes.error && Array.isArray(invRes.data)) {
        setItems(invRes.data);
      }

      const localClients = loadLocalClients();
      if (!cliRes.error && Array.isArray(cliRes.data)) {
        const mergedClients = [...cliRes.data];
        localClients.forEach(lc => {
          if (!mergedClients.some(c => c.name.trim().toLowerCase() === lc.name.trim().toLowerCase())) {
            mergedClients.push(lc);
          }
        });
        mergedClients.sort((a, b) => a.name.localeCompare(b.name));
        setClientsList(mergedClients);
      } else {
        setClientsList(localClients);
      }

      if (!expRes.error && Array.isArray(expRes.data)) {
        setExpenses(expRes.data);
      }

      if (!incRes.error && Array.isArray(incRes.data)) {
        setMiscIncomes(
          incRes.data.map((row: any) => ({
            id: String(row.id),
            description: row.product_name || row.customer || 'Ingreso vario',
            amount: Number(row.total_amount ?? row.total ?? 0) || 0,
            category: row.customer || 'Ingreso vario',
            created_at: row.created_at
          }))
        );
      }

      if (!settingsRes.error && settingsRes.data) {
        const s: any = settingsRes.data;
        setCompanyConfig({
          companyName: s.company_name || 'ReutilizaNet',
          nit: s.nit || '',
          address: s.address || 'La Paz - Bolivia',
          phone: s.phone || '',
          logoUrl: s.logo_url || '',
          currency: s.currency || 'Bs.',
          qrCodeUrl: s.qr_code_url || s.qr_url || '',
          bankDetails: s.bank_details || '',
          warrantyNotes: s.warranty_notes || ''
        });
      }

      const localSales = loadLocalSalesNotes();
      setSalesNotes(localSales);
      setSaleNoteNumber(computeNextSaleNumber(localSales));
    } finally {
      setLoading(false);
    }
  };

  const handleSelectClientName = (val: string) => {
    setClientName(val);
    const matched = clientsList.find(
      c => c.name.trim().toLowerCase() === val.trim().toLowerCase()
    );
    if (matched && matched.nit_ci) {
      setClientNitCi(matched.nit_ci);
    }
  };

  const handleSelectProduct = (prodId: string) => {
    setSelectedProductId(prodId);
    const found = items.find(i => String(i.id) === String(prodId));
    if (found) {
      setSaleUnitPrice(String(found.price ?? ''));
      setSaleSerialNumber(found.category === 'Servicios' ? '' : found.serial_number || '');
    } else {
      setSaleUnitPrice('');
      setSaleSerialNumber('');
    }
  };

  const handleAddDraftItem = (e: React.FormEvent) => {
    e.preventDefault();
    const found = items.find(i => String(i.id) === String(selectedProductId));
    if (!found) {
      alert('Selecciona un producto o servicio del inventario.');
      return;
    }

    const qty = Math.max(1, Number(saleQty) || 0);
    if (found.category !== 'Servicios') {
      const currentInDraft = draftItems
        .filter(d => d.productId === found.id)
        .reduce((acc, d) => acc + d.quantity, 0);

      if (qty + currentInDraft > Number(found.stock || 0)) {
        alert(`Stock insuficiente para "${found.name}". Disponible: ${found.stock}.`);
        return;
      }
    }

    const unitPrice = saleUnitPrice !== '' ? Number(saleUnitPrice) : Number(found.price || 0);
    if (isNaN(unitPrice) || unitPrice < 0) {
      alert('Ingresa un precio unitario válido.');
      return;
    }

    const newEntry: SaleDraftItem = {
      tempId: `sale-line-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      productId: found.id,
      productName: found.name,
      quantity: qty,
      unitPrice,
      subtotal: Number((qty * unitPrice).toFixed(2)),
      serialNumber:
        found.category === 'Servicios' ? '' : saleSerialNumber.trim() || found.serial_number || ''
    };

    setDraftItems(prev => [...prev, newEntry]);
    setSelectedProductId('');
    setSaleQty('1');
    setSaleUnitPrice('');
    setSaleSerialNumber('');
  };

  const totalSaleAmount = draftItems.reduce((sum, item) => sum + item.subtotal, 0);

  const computedPaid = (() => {
    if (paymentCondition === 'Crédito Pendiente') {
      const parsed = Number(amountPaidInput);
      return isNaN(parsed) ? 0 : Math.min(totalSaleAmount, Math.max(0, parsed));
    }
    return totalSaleAmount;
  })();

  const computedPending = Math.max(0, Number((totalSaleAmount - computedPaid).toFixed(2)));

  const handleRegisterSale = async () => {
    if (draftItems.length === 0) {
      alert('Agrega al menos un producto o servicio a la nota de venta.');
      return;
    }

    setSaving(true);
    setStatusBanner('');
    const cleanNoteNum = saleNoteNumber.trim() || computeNextSaleNumber(salesNotes);
    const cleanClient = clientName.trim() || 'Cliente General';
    const nowIso = new Date().toISOString();

    try {
      const updatedInv = [...items];

      for (const line of draftItems) {
        const idx = updatedInv.findIndex(i => String(i.id) === String(line.productId));
        if (idx >= 0 && updatedInv[idx].category !== 'Servicios') {
          const currentStock = Number(updatedInv[idx].stock || 0);
          const nextStock = Math.max(0, currentStock - line.quantity);

          await supabase
            .from('inventory')
            .update({ stock: nextStock })
            .eq('id', updatedInv[idx].id);

          updatedInv[idx] = { ...updatedInv[idx], stock: nextStock };
        }

        const methodLabel =
          paymentCondition === 'Crédito Pendiente'
            ? `${paymentMethod} (Crédito — Pagado: ${computedPaid.toFixed(2)} / Saldo: ${computedPending.toFixed(2)})`
            : paymentMethod;

        const linePaidShare =
          totalSaleAmount > 0
            ? Number(((line.subtotal / totalSaleAmount) * computedPaid).toFixed(2))
            : line.subtotal;

        await supabase.from('sales').insert([
          {
            inventory_id: line.productId,
            product_name: line.productName,
            quantity: line.quantity,
            unit_cost: line.unitPrice,
            total_amount: line.subtotal,
            total: line.subtotal,
            amount_paid: linePaidShare,
            customer: cleanClient,
            client_name: cleanClient,
            customer_name: cleanClient,
            serial_number: line.serialNumber || null,
            payment_method: methodLabel,
            created_at: nowIso
          }
        ]);
      }

      setItems(updatedInv);

      const completedNote: CompletedSaleNote = {
        noteNumber: cleanNoteNum,
        createdAt: nowIso,
        clientName: cleanClient,
        clientNitCi: clientNitCi.trim(),
        paymentMethod,
        paymentCondition,
        amountPaid: computedPaid,
        totalAmount: Number(totalSaleAmount.toFixed(2)),
        pendingBalance: computedPending,
        notes: saleNotesText.trim(),
        items: draftItems
      };

      const nextNotes = [completedNote, ...salesNotes];
      setSalesNotes(nextNotes);
      saveLocalSalesNotes(nextNotes);
      setActiveSaleNote(completedNote);

      setStatusBanner(`Nota de venta ${cleanNoteNum} registrada y stock actualizado.`);
      setDraftItems([]);
      setClientName('');
      setClientNitCi('');
      setAmountPaidInput('');
      setSaleNotesText('');
      setPaymentCondition('Contado');
      setSaleNoteNumber(computeNextSaleNumber(nextNotes));
    } finally {
      setSaving(false);
    }
  };

  const handleDownloadSaleNotePdf = (note: CompletedSaleNote) => {
    const doc = new jsPDF({ unit: 'pt', format: 'a4' });
    const currency = companyConfig.currency || 'Bs.';
    const marginX = 40;
    let y = 46;

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(16);
    doc.text((companyConfig.companyName || 'REUTILIZANET').toUpperCase(), marginX, y);

    doc.setFontSize(10);
    doc.setFillColor(17, 24, 39);
    doc.setTextColor(255, 255, 255);
    doc.rect(415, y - 14, 140, 22, 'F');
    doc.text('NOTA DE VENTA', 485, y + 1, { align: 'center' });
    doc.setTextColor(17, 24, 39);

    y += 18;
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(9.5);
    if (companyConfig.nit) {
      doc.text(`NIT: ${companyConfig.nit}`, marginX, y);
      y += 13;
    }
    if (companyConfig.address) {
      doc.text(companyConfig.address, marginX, y);
      y += 13;
    }
    if (companyConfig.phone) {
      doc.text(`Tel: ${companyConfig.phone}`, marginX, y);
      y += 13;
    }

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(10.5);
    doc.text(`N° ${note.noteNumber}`, 555, 66, { align: 'right' });
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(9);
    doc.text(new Date(note.createdAt).toLocaleString(), 555, 80, { align: 'right' });

    y = Math.max(y, 96) + 8;
    doc.setDrawColor(31, 41, 55);
    doc.setLineWidth(1.5);
    doc.line(marginX, y, 555, y);

    y += 18;
    doc.setFillColor(249, 250, 251);
    doc.setDrawColor(209, 213, 219);
    doc.setLineWidth(0.75);
    doc.rect(marginX, y - 10, 515, note.notes ? 56 : 42, 'FD');

    doc.setFontSize(9.5);
    doc.setFont('helvetica', 'bold');
    doc.text('Cliente:', marginX + 10, y + 4);
    doc.setFont('helvetica', 'normal');
    doc.text(note.clientName || 'Cliente General', marginX + 55, y + 4);

    doc.setFont('helvetica', 'bold');
    doc.text('NIT/CI:', 310, y + 4);
    doc.setFont('helvetica', 'normal');
    doc.text(note.clientNitCi || '—', 350, y + 4);

    doc.setFont('helvetica', 'bold');
    doc.text('Pago:', marginX + 10, y + 20);
    doc.setFont('helvetica', 'normal');
    doc.text(note.paymentMethod || 'Efectivo', marginX + 55, y + 20);

    const conditionLabel =
      note.paymentCondition ||
      (note.pendingBalance > 0.009 ? 'Crédito Pendiente' : 'Contado');
    doc.setFont('helvetica', 'bold');
    doc.text('Condición:', 310, y + 20);
    doc.setFont('helvetica', 'normal');
    doc.text(conditionLabel, 365, y + 20);

    if (note.notes) {
      doc.setFont('helvetica', 'bold');
      doc.text('Observaciones:', marginX + 10, y + 36);
      doc.setFont('helvetica', 'normal');
      doc.text(note.notes, marginX + 82, y + 36, { maxWidth: 460 });
    }

    y += note.notes ? 72 : 58;

    const tableRows = note.items.map(it => [
      String(it.quantity),
      `${it.productName}${it.serialNumber ? ` (S/N: ${it.serialNumber})` : ''}`,
      `${currency} ${Number(it.unitPrice || 0).toFixed(2)}`,
      `${currency} ${Number(it.subtotal || 0).toFixed(2)}`
    ]);

    autoTable(doc, {
      startY: y,
      margin: { left: marginX, right: marginX },
      head: [['CANT.', 'PRODUCTO / SERVICIO', 'P. UNIT.', 'SUBTOTAL']],
      body: tableRows,
      styles: { fontSize: 9, cellPadding: 6, textColor: [17, 24, 39] },
      headStyles: { fillColor: [243, 244, 246], textColor: [17, 24, 39], fontStyle: 'bold' },
      columnStyles: {
        0: { halign: 'center', cellWidth: 55 },
        1: { halign: 'left' },
        2: { halign: 'right', cellWidth: 95 },
        3: { halign: 'right', cellWidth: 95 }
      }
    });

    const finalY = ((doc as any).lastAutoTable?.finalY ?? y + 40) + 12;
    let footerY = finalY;

    if (note.pendingBalance > 0.009) {
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(9.5);
      doc.text(
        `Pagado / A cuenta: ${currency} ${Number(note.amountPaid || 0).toFixed(2)}`,
        555,
        footerY,
        { align: 'right' }
      );
      footerY += 15;
      doc.text(
        `Saldo Pendiente: ${currency} ${Number(note.pendingBalance || 0).toFixed(2)}`,
        555,
        footerY,
        { align: 'right' }
      );
      footerY += 18;
    }

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(11.5);
    doc.text(
      `TOTAL: ${currency} ${Number(note.totalAmount || 0).toFixed(2)}`,
      555,
      footerY,
      { align: 'right' }
    );

    footerY += 24;
    if (companyConfig.bankDetails) {
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(9);
      doc.text('Datos para Transferencia / Pago QR:', marginX, footerY);
      footerY += 13;
      doc.setFont('helvetica', 'normal');
      doc.text(companyConfig.bankDetails, marginX, footerY, { maxWidth: 515 });
      footerY += 20;
    }

    if (companyConfig.warrantyNotes) {
      doc.setDrawColor(209, 213, 219);
      doc.line(marginX, footerY - 6, 555, footerY - 6);
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(8.5);
      doc.text('Garantía:', marginX, footerY + 6);
      doc.setFont('helvetica', 'normal');
      doc.text(companyConfig.warrantyNotes, marginX + 44, footerY + 6, { maxWidth: 470 });
    }

    doc.save(`${note.noteNumber || 'Nota-de-Venta'}.pdf`);
  };

  const handleAddMiscIncome = async (e: React.FormEvent) => {
    e.preventDefault();
    const amountNum = Number(incomeAmount);
    const cleanDesc = incomeDesc.trim() || incomeCategory;

    if (isNaN(amountNum) || amountNum <= 0) {
      alert('Ingresa un monto válido mayor a 0 para el ingreso.');
      return;
    }

    setSaving(true);
    setStatusBanner('');
    try {
      const nowIso = new Date().toISOString();
      const { data } = await supabase
        .from('sales')
        .insert([
          {
            inventory_id: null,
            product_name: cleanDesc,
            customer: incomeCategory,
            client_name: incomeCategory,
            customer_name: incomeCategory,
            payment_method: 'Banco / Caja',
            quantity: 1,
            unit_cost: 0,
            total_amount: amountNum,
            total: amountNum,
            amount_paid: amountNum,
            created_at: nowIso
          }
        ])
        .select('id, product_name, customer, total_amount, total, created_at')
        .maybeSingle();

      const row: MiscIncomeRow = {
        id: data?.id ? String(data.id) : `inc-${Date.now()}`,
        description: data?.product_name || cleanDesc,
        amount: Number(data?.total_amount ?? data?.total ?? amountNum) || amountNum,
        category: data?.customer || incomeCategory,
        created_at: data?.created_at || nowIso
      };

      setMiscIncomes(prev => [row, ...prev]);
      setIncomeDesc('');
      setIncomeAmount('');
      setStatusBanner(`${incomeCategory} registrado por ${companyConfig.currency} ${amountNum.toFixed(2)}.`);
    } finally {
      setSaving(false);
    }
  };

  const handleAddExpense = async (e: React.FormEvent) => {
    e.preventDefault();
    const amountNum = Number(expenseAmount);
    if (!expenseDesc.trim() || isNaN(amountNum) || amountNum <= 0) {
      alert('Ingresa una descripción y un monto válido para el gasto.');
      return;
    }

    setSaving(true);
    try {
      const nowIso = new Date().toISOString();
      const { data, error } = await supabase
        .from('expenses')
        .insert([
          {
            description: expenseDesc.trim(),
            amount: amountNum,
            category: expenseCategory,
            created_at: nowIso
          }
        ])
        .select()
        .maybeSingle();

      const row: ExpenseRow = data || {
        id: `exp-${Date.now()}`,
        description: expenseDesc.trim(),
        amount: amountNum,
        category: expenseCategory,
        created_at: nowIso
      };

      if (!error || !data) {
        setExpenses(prev => [row, ...prev]);
      }
      setExpenseDesc('');
      setExpenseAmount('');
      setStatusBanner('Gasto registrado en caja.');
    } finally {
      setSaving(false);
    }
  };

  const totalMiscIncome = miscIncomes.reduce((sum, i) => sum + (Number(i.amount) || 0), 0);
  const totalExpenses = expenses.reduce((sum, e) => sum + (Number(e.amount) || 0), 0);
  const totalSalesFromNotes = salesNotes.reduce((sum, n) => sum + (Number(n.totalAmount) || 0), 0);

  const filteredSalesHistory = salesNotes.filter(n => {
    if (!saleHistorySearch.trim()) return true;
    const q = saleHistorySearch.toLowerCase();
    return (
      n.noteNumber.toLowerCase().includes(q) ||
      n.clientName.toLowerCase().includes(q) ||
      n.items.some(i => i.productName.toLowerCase().includes(q))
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
          <div className="flex items-center gap-3">
            {companyConfig.logoUrl && (
              <img
                src={companyConfig.logoUrl}
                alt="Logo"
                className="w-11 h-11 object-contain rounded"
              />
            )}
            <div>
              <h1 className="text-xl font-bold text-gray-900">
                Caja y Ventas — {companyConfig.companyName}
              </h1>
              <p className="text-xs text-gray-500">
                Emite notas de venta (equipos y servicios), registra ingresos varios / intereses bancarios y gastos, e imprime comprobantes
              </p>
            </div>
          </div>

          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              onClick={() => setShowSalesHistory(true)}
              className="bg-indigo-600 hover:bg-indigo-700 text-white px-3.5 py-2 rounded-lg text-sm font-semibold"
            >
              Notas de Venta ({salesNotes.length})
            </button>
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
              onClick={() => navigate('/suppliers')}
              className="bg-blue-800 hover:bg-blue-900 text-white px-3.5 py-2 rounded-lg text-sm font-medium"
            >
              Proveedores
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
          <div className="bg-emerald-50 border border-emerald-300 text-emerald-900 px-4 py-3 rounded-xl flex flex-wrap justify-between items-center gap-2 text-sm font-medium">
            <span>{statusBanner}</span>
            <div className="flex items-center gap-3">
              {salesNotes[0] && (
                <button
                  type="button"
                  onClick={() => setActiveSaleNote(salesNotes[0])}
                  className="underline font-bold text-emerald-950"
                >
                  Imprimir Última Nota ({salesNotes[0].noteNumber})
                </button>
              )}
              <button
                type="button"
                onClick={() => setStatusBanner('')}
                className="text-xs font-bold underline"
              >
                Cerrar
              </button>
            </div>
          </div>
        )}

        {/* Resumen rápido */}
        <div className="grid grid-cols-1 md:grid-cols-4 gap-4">
          <div className="bg-white p-4 rounded-xl shadow border border-gray-100">
            <span className="text-xs text-gray-500 block">Notas de Venta Emitidas</span>
            <strong className="text-xl font-extrabold text-emerald-700">
              {companyConfig.currency} {totalSalesFromNotes.toFixed(2)}
            </strong>
          </div>
          <div className="bg-white p-4 rounded-xl shadow border border-gray-100">
            <span className="text-xs text-gray-500 block">Ingresos Varios / Intereses</span>
            <strong className="text-xl font-extrabold text-teal-700">
              {companyConfig.currency} {totalMiscIncome.toFixed(2)}
            </strong>
          </div>
          <div className="bg-white p-4 rounded-xl shadow border border-gray-100">
            <span className="text-xs text-gray-500 block">Gastos Registrados</span>
            <strong className="text-xl font-extrabold text-rose-700">
              {companyConfig.currency} {totalExpenses.toFixed(2)}
            </strong>
          </div>
          <div className="bg-white p-4 rounded-xl shadow border border-gray-100">
            <span className="text-xs text-gray-500 block">Clientes en Directorio</span>
            <strong className="text-xl font-extrabold text-cyan-800">
              {clientsList.length} cliente(s)
            </strong>
          </div>
        </div>

        {/* Formulario de Nota de Venta */}
        <div className="bg-white p-6 rounded-xl shadow border border-gray-100 space-y-5">
          <div className="flex flex-wrap justify-between items-center border-b pb-3 gap-2">
            <div>
              <h2 className="text-lg font-bold text-gray-900">
                Nueva Nota de Venta
              </h2>
              <p className="text-xs text-gray-500">
                Selecciona o escribe un cliente registrado y agrega productos o servicios (los servicios no descuentan stock)
              </p>
            </div>
            {salesNotes.length > 0 && (
              <button
                type="button"
                onClick={() => setActiveSaleNote(salesNotes[0])}
                className="bg-gray-900 hover:bg-black text-white text-xs font-semibold px-3.5 py-2 rounded-lg"
              >
                Imprimir Última Nota de Venta
              </button>
            )}
          </div>

          <div className="grid grid-cols-1 md:grid-cols-6 gap-3 bg-gray-50 p-4 rounded-lg border">
            <div>
              <label className="block text-xs font-bold text-indigo-900 mb-1">
                N° Nota de Venta
              </label>
              <input
                type="text"
                value={saleNoteNumber}
                onChange={e => setSaleNoteNumber(e.target.value)}
                className="w-full p-2 border border-indigo-300 rounded-lg text-sm font-mono font-bold bg-white"
              />
            </div>

            <div className="md:col-span-2">
              <div className="flex justify-between items-center mb-1">
                <label className="block text-xs font-semibold text-gray-700">
                  Cliente
                </label>
                <button
                  type="button"
                  onClick={() => navigate('/clients')}
                  className="text-[11px] text-cyan-700 hover:underline font-semibold"
                >
                  + Gestionar Clientes
                </button>
              </div>
              <input
                type="text"
                list="registered-clients-list"
                value={clientName}
                onChange={e => handleSelectClientName(e.target.value)}
                placeholder="Selecciona o escribe el nombre del cliente"
                className="w-full p-2 border border-gray-300 rounded-lg text-sm bg-white"
              />
              <datalist id="registered-clients-list">
                {clientsList.map(cli => (
                  <option key={cli.id} value={cli.name}>
                    {cli.nit_ci ? `NIT/CI: ${cli.nit_ci}` : ''}
                  </option>
                ))}
              </datalist>
            </div>

            <div>
              <label className="block text-xs font-semibold text-gray-700 mb-1">
                NIT / CI Cliente
              </label>
              <input
                type="text"
                value={clientNitCi}
                onChange={e => setClientNitCi(e.target.value)}
                placeholder="Opcional"
                className="w-full p-2 border border-gray-300 rounded-lg text-sm bg-white"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-gray-700 mb-1">
                Método de Pago
              </label>
              <select
                value={paymentMethod}
                onChange={e => setPaymentMethod(e.target.value)}
                className="w-full p-2 border border-gray-300 rounded-lg text-sm bg-white"
              >
                <option value="Efectivo">Efectivo</option>
                <option value="QR / Transferencia">QR / Transferencia</option>
                <option value="Tarjeta">Tarjeta</option>
              </select>
            </div>

            <div>
              <label className="block text-xs font-semibold text-gray-700 mb-1">
                Observaciones / Garantía
              </label>
              <input
                type="text"
                value={saleNotesText}
                onChange={e => setSaleNotesText(e.target.value)}
                placeholder="Opcional"
                className="w-full p-2 border border-gray-300 rounded-lg text-sm bg-white"
              />
            </div>
          </div>

          <form
            onSubmit={handleAddDraftItem}
            className="grid grid-cols-1 md:grid-cols-12 gap-3 items-end"
          >
            <div className="md:col-span-5">
              <label className="block text-xs font-semibold text-gray-700 mb-1">
                Producto o Servicio del Inventario
              </label>
              <select
                value={selectedProductId}
                onChange={e => handleSelectProduct(e.target.value)}
                className="w-full p-2 border border-gray-300 rounded-lg text-sm bg-white"
              >
                <option value="">-- Selecciona un producto o servicio --</option>
                {items
                  .filter(i => i.category === 'Servicios' || Number(i.stock || 0) > 0)
                  .map(prod => (
                    <option key={prod.id} value={prod.id}>
                      {prod.name}{' '}
                      {prod.category === 'Servicios'
                        ? `(Servicio — ${companyConfig.currency} ${Number(prod.price || 0).toFixed(2)})`
                        : `(Stock: ${prod.stock} — ${companyConfig.currency} ${Number(prod.price || 0).toFixed(2)})`}
                    </option>
                  ))}
              </select>
            </div>

            <div className="md:col-span-2">
              <label className="block text-xs font-semibold text-gray-700 mb-1">
                Cantidad
              </label>
              <input
                type="number"
                min="1"
                value={saleQty}
                onChange={e => setSaleQty(e.target.value)}
                className="w-full p-2 border border-gray-300 rounded-lg text-sm"
              />
            </div>

            <div className="md:col-span-2">
              <label className="block text-xs font-semibold text-gray-700 mb-1">
                Precio Unit. ({companyConfig.currency})
              </label>
              <input
                type="number"
                step="0.01"
                min="0"
                value={saleUnitPrice}
                onChange={e => setSaleUnitPrice(e.target.value)}
                className="w-full p-2 border border-gray-300 rounded-lg text-sm"
              />
            </div>

            <div className="md:col-span-3 flex gap-2">
              <div className="flex-1">
                <label className="block text-xs font-semibold text-gray-700 mb-1">
                  N° Serie
                </label>
                <input
                  type="text"
                  value={saleSerialNumber}
                  onChange={e => setSaleSerialNumber(e.target.value)}
                  placeholder="Opcional"
                  className="w-full p-2 border border-gray-300 rounded-lg text-sm font-mono"
                />
              </div>
              <button
                type="submit"
                className="bg-blue-600 hover:bg-blue-700 text-white px-3.5 py-2 rounded-lg text-sm font-bold shrink-0"
              >
                + Agregar
              </button>
            </div>
          </form>

          {draftItems.length > 0 && (
            <div className="border rounded-lg overflow-hidden">
              <table className="w-full text-left border-collapse text-sm">
                <thead>
                  <tr className="bg-gray-100 border-b text-xs uppercase text-gray-600">
                    <th className="p-2.5">Producto / Servicio</th>
                    <th className="p-2.5">N° Serie</th>
                    <th className="p-2.5 text-center">Cant.</th>
                    <th className="p-2.5 text-right">P. Unit.</th>
                    <th className="p-2.5 text-right">Subtotal</th>
                    <th className="p-2.5 text-center">Quitar</th>
                  </tr>
                </thead>
                <tbody className="divide-y">
                  {draftItems.map(line => (
                    <tr key={line.tempId}>
                      <td className="p-2.5 font-semibold">{line.productName}</td>
                      <td className="p-2.5 font-mono text-xs text-blue-700">
                        {line.serialNumber || '—'}
                      </td>
                      <td className="p-2.5 text-center font-bold">{line.quantity}</td>
                      <td className="p-2.5 text-right">
                        {companyConfig.currency} {line.unitPrice.toFixed(2)}
                      </td>
                      <td className="p-2.5 text-right font-bold">
                        {companyConfig.currency} {line.subtotal.toFixed(2)}
                      </td>
                      <td className="p-2.5 text-center">
                        <button
                          type="button"
                          onClick={() =>
                            setDraftItems(prev => prev.filter(d => d.tempId !== line.tempId))
                          }
                          className="text-xs text-red-600 hover:underline font-semibold"
                        >
                          Quitar
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>

              <div className="flex flex-wrap justify-between items-center bg-gray-50 p-4 border-t gap-3">
                <div className="flex flex-wrap items-center gap-3 text-sm">
                  <span>Condición:</span>
                  <select
                    value={paymentCondition}
                    onChange={e =>
                      setPaymentCondition(e.target.value as 'Contado' | 'Crédito Pendiente')
                    }
                    className="border border-gray-300 rounded px-2 py-1 text-xs bg-white"
                  >
                    <option value="Contado">Contado</option>
                    <option value="Crédito Pendiente">Crédito Pendiente</option>
                  </select>
                  {paymentCondition === 'Crédito Pendiente' && (
                    <input
                      type="number"
                      step="0.01"
                      min="0"
                      value={amountPaidInput}
                      onChange={e => setAmountPaidInput(e.target.value)}
                      placeholder="A cuenta / Pagado"
                      className="border border-gray-300 rounded px-2 py-1 text-xs w-32 bg-white"
                    />
                  )}
                  <span>
                    Total:{' '}
                    <strong>
                      {companyConfig.currency} {totalSaleAmount.toFixed(2)}
                    </strong>
                  </span>
                  {computedPending > 0 && (
                    <span className="text-amber-700 font-semibold">
                      Saldo: {companyConfig.currency} {computedPending.toFixed(2)}
                    </span>
                  )}
                </div>

                <button
                  type="button"
                  disabled={saving}
                  onClick={handleRegisterSale}
                  className="bg-emerald-600 hover:bg-emerald-700 text-white px-5 py-2.5 rounded-lg text-sm font-bold disabled:bg-gray-300"
                >
                  {saving ? 'Registrando...' : 'Emitir Nota de Venta'}
                </button>
              </div>
            </div>
          )}
        </div>

        {/* Registro de Ingresos Varios / Intereses Bancarios */}
        <form
          onSubmit={handleAddMiscIncome}
          className="bg-white p-6 rounded-xl shadow border border-gray-100 space-y-4"
        >
          <h2 className="text-lg font-bold text-gray-900 border-b pb-2">
            Registrar Ingreso Vario / Intereses Bancarios
          </h2>
          <div className="grid grid-cols-1 md:grid-cols-4 gap-3 items-end">
            <div>
              <label className="block text-xs font-semibold text-gray-700 mb-1">
                Tipo de Ingreso
              </label>
              <select
                value={incomeCategory}
                onChange={e => setIncomeCategory(e.target.value)}
                className="w-full p-2 border border-gray-300 rounded-lg text-sm bg-white"
              >
                <option value="Intereses bancarios">Intereses bancarios</option>
                <option value="Ingresos varios">Ingresos varios</option>
                <option value="Reembolsos">Reembolsos</option>
              </select>
            </div>

            <div>
              <label className="block text-xs font-semibold text-gray-700 mb-1">
                Descripción / Detalle
              </label>
              <input
                type="text"
                value={incomeDesc}
                onChange={e => setIncomeDesc(e.target.value)}
                placeholder="Ej. Intereses cuenta bancaria / Rendimiento"
                className="w-full p-2 border border-gray-300 rounded-lg text-sm"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-gray-700 mb-1">
                Monto ({companyConfig.currency})
              </label>
              <input
                type="number"
                step="0.01"
                min="0"
                value={incomeAmount}
                onChange={e => setIncomeAmount(e.target.value)}
                placeholder="0.00"
                className="w-full p-2 border border-gray-300 rounded-lg text-sm"
              />
            </div>

            <div>
              <button
                type="submit"
                disabled={saving}
                className="w-full bg-teal-600 hover:bg-teal-700 text-white px-4 py-2 rounded-lg text-sm font-bold"
              >
                + Registrar Ingreso
              </button>
            </div>
          </div>
          {!loading && (
            <p className="text-xs text-gray-500">
              Total ingresos varios / intereses: {companyConfig.currency} {totalMiscIncome.toFixed(2)}
            </p>
          )}
        </form>

        {/* Registro de Gastos */}
        <form
          onSubmit={handleAddExpense}
          className="bg-white p-6 rounded-xl shadow border border-gray-100 space-y-4"
        >
          <h2 className="text-lg font-bold text-gray-900 border-b pb-2">
            Registrar Gasto de Caja
          </h2>
          <div className="grid grid-cols-1 md:grid-cols-4 gap-3 items-end">
            <div className="md:col-span-2">
              <label className="block text-xs font-semibold text-gray-700 mb-1">
                Descripción del Gasto
              </label>
              <input
                type="text"
                value={expenseDesc}
                onChange={e => setExpenseDesc(e.target.value)}
                placeholder="Ej. Transporte / Insumos de limpieza"
                className="w-full p-2 border border-gray-300 rounded-lg text-sm"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-gray-700 mb-1">
                Monto ({companyConfig.currency})
              </label>
              <input
                type="number"
                step="0.01"
                min="0"
                value={expenseAmount}
                onChange={e => setExpenseAmount(e.target.value)}
                placeholder="0.00"
                className="w-full p-2 border border-gray-300 rounded-lg text-sm"
              />
            </div>
            <div className="flex gap-2">
              <select
                value={expenseCategory}
                onChange={e => setExpenseCategory(e.target.value)}
                className="p-2 border border-gray-300 rounded-lg text-sm bg-white flex-1"
              >
                <option value="Operativo">Operativo</option>
                <option value="Transporte">Transporte</option>
                <option value="Servicios">Servicios</option>
              </select>
              <button
                type="submit"
                disabled={saving}
                className="bg-rose-600 hover:bg-rose-700 text-white px-4 py-2 rounded-lg text-sm font-bold shrink-0"
              >
                + Gasto
              </button>
            </div>
          </div>
          {loading ? null : (
            <p className="text-xs text-gray-500">
              Total gastos registrados: {companyConfig.currency} {totalExpenses.toFixed(2)}
            </p>
          )}
        </form>
      </div>

      {/* Modal Historial de Notas de Venta */}
      {showSalesHistory && (
        <div className="fixed inset-0 bg-black bg-opacity-60 flex items-center justify-center p-4 z-50 overflow-y-auto">
          <div className="bg-white rounded-xl shadow-2xl max-w-4xl w-full p-6 border border-gray-200 my-8 space-y-4">
            <div className="flex justify-between items-center border-b pb-3">
              <h2 className="text-lg font-bold text-gray-900">
                Historial de Notas de Venta
              </h2>
              <button
                type="button"
                onClick={() => setShowSalesHistory(false)}
                className="text-sm font-bold text-gray-600 hover:text-gray-900"
              >
                Cerrar
              </button>
            </div>
            <input
              type="text"
              value={saleHistorySearch}
              onChange={e => setSaleHistorySearch(e.target.value)}
              placeholder="Buscar por N° nota, cliente o producto..."
              className="w-full p-2.5 border border-gray-300 rounded-lg text-sm"
            />
            <div className="max-h-96 overflow-y-auto border rounded-lg">
              <table className="w-full text-left border-collapse text-sm">
                <thead>
                  <tr className="bg-gray-50 border-b text-xs uppercase text-gray-600">
                    <th className="p-2.5">N° Nota</th>
                    <th className="p-2.5">Fecha</th>
                    <th className="p-2.5">Cliente</th>
                    <th className="p-2.5 text-right">Total</th>
                    <th className="p-2.5 text-center">Comprobante</th>
                  </tr>
                </thead>
                <tbody className="divide-y">
                  {filteredSalesHistory.length === 0 ? (
                    <tr>
                      <td colSpan={5} className="p-4 text-center text-gray-500">
                        No hay notas de venta en el historial local.
                      </td>
                    </tr>
                  ) : (
                    filteredSalesHistory.map(n => (
                      <tr key={n.noteNumber}>
                        <td className="p-2.5 font-mono text-xs font-bold">{n.noteNumber}</td>
                        <td className="p-2.5 text-xs text-gray-500">
                          {new Date(n.createdAt).toLocaleString()}
                        </td>
                        <td className="p-2.5 font-medium">{n.clientName}</td>
                        <td className="p-2.5 text-right font-bold">
                          {companyConfig.currency} {n.totalAmount.toFixed(2)}
                        </td>
                        <td className="p-2.5 text-center">
                          <button
                            type="button"
                            onClick={() => {
                              setShowSalesHistory(false);
                              setActiveSaleNote(n);
                            }}
                            className="bg-blue-600 hover:bg-blue-700 text-white text-xs font-semibold px-3 py-1 rounded"
                          >
                            Ver / Imprimir
                          </button>
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {/* Modal Imprimible: Nota de Venta */}
      {activeSaleNote && (
        <div className="fixed inset-0 bg-black bg-opacity-60 flex items-center justify-center p-4 z-50 overflow-y-auto">
          <div className="bg-white rounded-xl shadow-2xl max-w-2xl w-full p-6 border border-gray-300 my-8">
            <style>{`
              @media print {
                body * { visibility: hidden; }
                #printable-sale-note, #printable-sale-note * { visibility: visible; }
                #printable-sale-note { position: absolute; left: 0; top: 0; width: 100%; padding: 20px; }
                .no-print-sale-note { display: none !important; }
              }
            `}</style>
            <div id="printable-sale-note" className="space-y-4 text-gray-900">
              <div className="flex justify-between items-start border-b-2 border-gray-800 pb-4">
                <div>
                  <h2 className="text-lg font-extrabold uppercase">
                    {companyConfig.companyName}
                  </h2>
                  {companyConfig.nit && (
                    <p className="text-xs text-gray-600">NIT: {companyConfig.nit}</p>
                  )}
                  {companyConfig.address && (
                    <p className="text-xs text-gray-600">{companyConfig.address}</p>
                  )}
                  {companyConfig.phone && (
                    <p className="text-xs text-gray-600">Tel: {companyConfig.phone}</p>
                  )}
                </div>
                <div className="text-right">
                  <span className="inline-block bg-gray-900 text-white text-xs font-bold px-3 py-1 rounded uppercase">
                    Nota de Venta
                  </span>
                  <p className="text-sm font-mono font-bold mt-1">
                    N° {activeSaleNote.noteNumber}
                  </p>
                  <p className="text-xs text-gray-500">
                    {new Date(activeSaleNote.createdAt).toLocaleString()}
                  </p>
                </div>
              </div>

              <div className="grid grid-cols-2 gap-2 bg-gray-50 p-3 rounded border text-xs">
                <div>
                  <span className="font-bold">Cliente:</span> {activeSaleNote.clientName}
                </div>
                <div>
                  <span className="font-bold">NIT/CI:</span>{' '}
                  {activeSaleNote.clientNitCi || '—'}
                </div>
                <div>
                  <span className="font-bold">Pago:</span> {activeSaleNote.paymentMethod}
                </div>
                <div>
                  <span className="font-bold">Condición:</span>{' '}
                  {activeSaleNote.paymentCondition ||
                    (activeSaleNote.pendingBalance > 0.009 ? 'Crédito Pendiente' : 'Contado')}
                </div>
                {activeSaleNote.notes && (
                  <div className="col-span-2">
                    <span className="font-bold">Observaciones:</span> {activeSaleNote.notes}
                  </div>
                )}
              </div>

              <table className="w-full text-left border-collapse border border-gray-300 text-xs">
                <thead>
                  <tr className="bg-gray-100 border-b border-gray-300 font-bold uppercase">
                    <th className="p-2 border-r border-gray-300 text-center">Cant.</th>
                    <th className="p-2 border-r border-gray-300">Producto / Servicio</th>
                    <th className="p-2 border-r border-gray-300 text-right">P. Unit.</th>
                    <th className="p-2 text-right">Subtotal</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-gray-300">
                  {activeSaleNote.items.map(it => (
                    <tr key={it.tempId}>
                      <td className="p-2 border-r border-gray-300 text-center font-bold">
                        {it.quantity}
                      </td>
                      <td className="p-2 border-r border-gray-300">
                        {it.productName}
                        {it.serialNumber ? ` (S/N: ${it.serialNumber})` : ''}
                      </td>
                      <td className="p-2 border-r border-gray-300 text-right">
                        {companyConfig.currency} {it.unitPrice.toFixed(2)}
                      </td>
                      <td className="p-2 text-right font-semibold">
                        {companyConfig.currency} {it.subtotal.toFixed(2)}
                      </td>
                    </tr>
                  ))}
                </tbody>
                <tfoot>
                  {activeSaleNote.pendingBalance > 0.009 && (
                    <>
                      <tr className="bg-gray-50 font-bold">
                        <td colSpan={3} className="p-2 border-r border-gray-300 text-right">
                          Pagado / A cuenta:
                        </td>
                        <td className="p-2 text-right text-emerald-700">
                          {companyConfig.currency} {Number(activeSaleNote.amountPaid || 0).toFixed(2)}
                        </td>
                      </tr>
                      <tr className="bg-amber-50 font-bold">
                        <td colSpan={3} className="p-2 border-r border-gray-300 text-right text-amber-900">
                          Saldo Pendiente:
                        </td>
                        <td className="p-2 text-right text-amber-800">
                          {companyConfig.currency} {Number(activeSaleNote.pendingBalance || 0).toFixed(2)}
                        </td>
                      </tr>
                    </>
                  )}
                  <tr className="bg-gray-100 border-t-2 border-gray-800 font-extrabold text-sm">
                    <td colSpan={3} className="p-2 border-r border-gray-300 text-right uppercase">
                      Total:
                    </td>
                    <td className="p-2 text-right">
                      {companyConfig.currency} {activeSaleNote.totalAmount.toFixed(2)}
                    </td>
                  </tr>
                </tfoot>
              </table>

              {(companyConfig.bankDetails || companyConfig.qrCodeUrl) && (
                <div className="bg-blue-50/60 border border-blue-200 rounded p-3 text-xs text-gray-700 space-y-2">
                  <p className="font-bold text-blue-900 uppercase">Datos para Transferencia / Pago QR:</p>
                  {companyConfig.bankDetails && <p>{companyConfig.bankDetails}</p>}
                  {companyConfig.qrCodeUrl && (
                    <div className="flex justify-center pt-1">
                      <img
                        src={companyConfig.qrCodeUrl}
                        alt="Código QR de Pago"
                        className="w-32 h-32 object-contain bg-white p-1 border rounded"
                      />
                    </div>
                  )}
                </div>
              )}

              {companyConfig.warrantyNotes && (
                <div className="border-t pt-2 text-[11px] text-gray-600">
                  <span className="font-bold">Garantía:</span> {companyConfig.warrantyNotes}
                </div>
              )}
            </div>

            <div className="flex justify-end gap-2 pt-4 mt-4 border-t no-print-sale-note">
              <button
                type="button"
                onClick={() => handleDownloadSaleNotePdf(activeSaleNote)}
                className="bg-emerald-600 hover:bg-emerald-700 text-white px-4 py-2 rounded text-sm font-semibold"
              >
                Descargar PDF
              </button>
              <button
                type="button"
                onClick={() => window.print()}
                className="bg-gray-900 hover:bg-black text-white px-4 py-2 rounded text-sm font-semibold"
              >
                Imprimir Nota
              </button>
              <button
                type="button"
                onClick={() => setActiveSaleNote(null)}
                className="bg-blue-600 hover:bg-blue-700 text-white px-4 py-2 rounded text-sm font-semibold"
              >
                Cerrar
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}